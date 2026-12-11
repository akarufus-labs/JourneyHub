// In-app "Connect Claude" onboarding for the claude-code explore provider.
//
// When Claude Code is installed but not logged in, the page can connect it
// without a terminal:
//   1. start()   runs `claude setup-token` under a pseudo-terminal (the CLI is
//                interactive) and returns the sign-in URL it prints
//   2. the user opens the URL, authorizes Claude and copies the code shown
//   3. submitCode() types the code into the waiting CLI, which prints a
//                long-lived OAuth token; the token is verified with a tiny
//                test request, stored as CLAUDE_CODE_OAUTH_TOKEN in the
//                project's .env (so it survives restarts) and applied to the
//                running process
//
// The token never leaves the server: it is not logged and not returned to
// the browser. The CLI's terminal output is never logged either (it carries
// the token once the code is accepted).
//
// The pseudo-terminal comes from the `script` utility (util-linux on Linux,
// BSD script on macOS) so no native module is needed.

import { spawn, type ChildProcess } from "child_process";
import { randomUUID } from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { envPath } from "./env";
import {
  childEnv,
  cliExecutable,
  resetClaudeCodeStatus,
  verifyClaudeCodeToken,
} from "./explore-provider-claude-code";

// How long to wait for the CLI to print the sign-in URL
const URL_TIMEOUT_MS = 45_000;
// How long a started login waits for its code before it is abandoned
const SESSION_TTL_MS = 15 * 60_000;
// How long to wait for the CLI to exchange the code for a token
const CODE_TIMEOUT_MS = 60_000;

const TOKEN_PATTERN = /sk-ant-oat\d*-[A-Za-z0-9_-]{20,}/;

export class ClaudeLoginError extends Error {
  constructor(
    message: string,
    readonly status: number = 400,
  ) {
    super(message);
  }
}

type SessionState = "awaiting_code" | "submitting" | "done";

interface LoginSession {
  id: string;
  child: ChildProcess;
  // Raw terminal output (may contain the token — never log or return it)
  output: string;
  exited: boolean;
  exitCode: number | null;
  state: SessionState;
  ttlTimer: NodeJS.Timeout;
  // Woken whenever output arrives or the process exits
  listeners: Set<() => void>;
}

let current: LoginSession | null = null;

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

// Wrap `claude setup-token` in a pseudo-terminal. A very wide terminal keeps
// the URL and the token on one line each.
function spawnUnderPty(): ChildProcess {
  const inner = `stty cols 2000 rows 50 2>/dev/null; exec ${shellQuote(cliExecutable())} setup-token`;
  const args =
    process.platform === "darwin"
      ? ["-q", "/dev/null", "sh", "-c", inner]
      : ["-qfec", inner, "/dev/null"];

  const env = childEnv();
  // A token in the environment would make setup-token pointless (and must
  // not reach a process whose output we parse), and there is no browser on
  // a server: make the CLI fall back to printing the URL right away.
  delete env.CLAUDE_CODE_OAUTH_TOKEN;
  env.BROWSER = "/bin/false";
  env.TERM = env.TERM && env.TERM !== "dumb" ? env.TERM : "xterm-256color";

  return spawn("script", args, {
    env,
    cwd: os.tmpdir(),
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });
}

// Terminal output → plain text: cursor-column jumps become spaces, every
// other escape sequence is dropped.
function toPlainText(raw: string): string {
  return raw
    .replace(/\x1b\][\s\S]*?(?:\x07|\x1b\\)/g, "") // OSC (hyperlinks, queries)
    .replace(/\x1b\[\d*G/g, " ") // cursor to column
    .replace(/\x1b\[[0-9;?<>=]*[ -/]*[@-~]/g, "") // other CSI
    .replace(/\x1b[()][A-Za-z0-9]/g, "")
    .replace(/\x1b./g, "")
    .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, (c) => (c === "\r" ? "" : " "))
    .replace(/[ \t]+/g, " ");
}

// The manual sign-in URL: the target of the OSC 8 hyperlink the CLI prints
// under "Browser didn't open? Use the URL below", or any printed URL. URLs
// that redirect to localhost are for the (unusable) browser callback flow.
function findAuthUrl(raw: string): string | null {
  const candidates: string[] = [];
  for (const match of Array.from(raw.matchAll(/\x1b\]8;[^;\x07\x1b]*;(https:\/\/[^\x07\x1b\s]+)/g))) {
    candidates.push(match[1]);
  }
  for (const match of Array.from(toPlainText(raw).matchAll(/https:\/\/[^\s"'<>]+/g))) {
    candidates.push(match[0]);
  }
  const usable = candidates.filter(
    (url) => !/localhost|127\.0\.0\.1/.test(decodeURIComponentSafe(url)),
  );
  return usable.length ? usable[usable.length - 1] : null;
}

function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

// A short, token-free excerpt of the CLI output for error messages.
function outputExcerpt(raw: string, max = 300): string {
  const text = toPlainText(raw)
    .replace(new RegExp(TOKEN_PATTERN, "g"), "[token]")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !/^[·✢*✶✻✽]$/.test(line))
    .join(" ")
    .trim();
  return text.length > max ? `…${text.slice(-max)}` : text;
}

function waitFor<T>(
  session: LoginSession,
  check: () => T | null,
  timeoutMs: number,
): Promise<T | "timeout" | "exited"> {
  return new Promise((resolve) => {
    let timer: NodeJS.Timeout;
    const done = (value: T | "timeout" | "exited") => {
      clearTimeout(timer);
      session.listeners.delete(listener);
      resolve(value);
    };
    const listener = () => {
      const value = check();
      if (value !== null) return done(value);
      if (session.exited) return done("exited");
    };
    timer = setTimeout(() => done("timeout"), timeoutMs);
    session.listeners.add(listener);
    listener();
  });
}

function endSession(session: LoginSession): void {
  session.state = "done";
  clearTimeout(session.ttlTimer);
  if (!session.exited) {
    session.child.kill("SIGTERM");
    setTimeout(() => {
      if (!session.exited) session.child.kill("SIGKILL");
    }, 3_000).unref();
  }
  session.output = "";
  if (current === session) current = null;
}

export function cancelLogin(sessionId?: string): void {
  if (current && (!sessionId || current.id === sessionId)) endSession(current);
}

// Start a login and return the URL the user opens to authorize Claude.
// Replaces any login still waiting for its code.
export async function startLogin(): Promise<{ sessionId: string; url: string }> {
  cancelLogin();

  let child: ChildProcess;
  try {
    child = spawnUnderPty();
  } catch (error: any) {
    throw new ClaudeLoginError(`Could not start the Claude login: ${error?.message}`, 500);
  }

  const session: LoginSession = {
    id: randomUUID(),
    child,
    output: "",
    exited: false,
    exitCode: null,
    state: "awaiting_code",
    ttlTimer: setTimeout(() => endSession(session), SESSION_TTL_MS),
    listeners: new Set(),
  };
  session.ttlTimer.unref();
  current = session;

  const notify = () => session.listeners.forEach((listener) => listener());
  let spawnError: NodeJS.ErrnoException | null = null;
  child.stdout?.on("data", (chunk) => {
    if (session.state === "done") return;
    session.output += chunk;
    // Spinner frames add up; only the recent part matters
    if (session.output.length > 200_000) session.output = session.output.slice(-100_000);
    notify();
  });
  child.stderr?.on("data", (chunk) => {
    if (session.state !== "done") session.output += chunk;
    notify();
  });
  child.stdin?.on("error", () => {
    // the process went away — the exit handler reports it
  });
  child.on("error", (error: NodeJS.ErrnoException) => {
    spawnError = error;
    session.exited = true;
    notify();
  });
  child.on("close", (code) => {
    session.exited = true;
    session.exitCode = code;
    notify();
  });

  const outcome = await waitFor(session, () => findAuthUrl(session.output), URL_TIMEOUT_MS);
  if (typeof outcome === "string" && outcome !== "timeout" && outcome !== "exited") {
    return { sessionId: session.id, url: outcome };
  }

  const excerpt = outputExcerpt(session.output);
  const exitCode = session.exitCode;
  endSession(session);

  if (spawnError && (spawnError as NodeJS.ErrnoException).code === "ENOENT") {
    throw new ClaudeLoginError(
      "The `script` utility (needed to run the Claude login) is not installed on the server",
      500,
    );
  }
  if (exitCode === 127 || /not found|No such file/i.test(excerpt)) {
    throw new ClaudeLoginError(
      `Claude Code CLI not found (looked for "${cliExecutable()}" — install Claude Code or set CLAUDE_CODE_PATH)`,
      503,
    );
  }
  if (outcome === "timeout") {
    throw new ClaudeLoginError(
      "Claude Code did not show a sign-in link in time — please try again",
      504,
    );
  }
  throw new ClaudeLoginError(
    `The Claude login stopped before showing a sign-in link${excerpt ? `: ${excerpt}` : ""}`,
    502,
  );
}

// Feed the authorization code to the waiting login, then verify and store
// the resulting token. Resolves when Claude is connected.
export async function submitCode(sessionId: string, rawCode: string): Promise<void> {
  const session = current;
  if (!session || session.id !== sessionId || session.state === "done") {
    throw new ClaudeLoginError(
      "This sign-in attempt has expired — start the connection again to get a new link",
      410,
    );
  }
  if (session.state !== "awaiting_code") {
    throw new ClaudeLoginError("The code is already being checked", 409);
  }
  const code = rawCode.trim();
  if (!code || code.length > 2_000 || /[\r\n\x00-\x1f]/.test(code)) {
    throw new ClaudeLoginError("Please paste the authorization code shown by Claude");
  }
  if (session.exited) {
    endSession(session);
    throw new ClaudeLoginError(
      "The sign-in attempt is no longer running — start the connection again",
      410,
    );
  }

  session.state = "submitting";
  const before = session.output.length;
  session.child.stdin?.write(code);
  // Enter as a separate keystroke, like a paste followed by Return
  await new Promise((resolve) => setTimeout(resolve, 300));
  session.child.stdin?.write("\r");

  const outcome = await waitFor(
    session,
    () => {
      const token = session.output.match(TOKEN_PATTERN)?.[0];
      if (token) return { token, error: null };
      const after = toPlainText(session.output.slice(before));
      const error = after.match(/(?:OAuth error|Error)[:\s][^\n]*/)?.[0];
      return error ? { token: null, error: error.trim() } : null;
    },
    CODE_TIMEOUT_MS,
  );

  if (outcome === "timeout" || outcome === "exited" || outcome.token === null) {
    const excerpt = outcome === "exited" ? outputExcerpt(session.output.slice(before)) : "";
    endSession(session);
    if (outcome === "timeout") {
      throw new ClaudeLoginError(
        "Claude did not confirm the code in time — start the connection again",
        504,
      );
    }
    if (outcome === "exited") {
      throw new ClaudeLoginError(
        `The Claude login ended without a token${excerpt ? `: ${excerpt}` : ""} — start the connection again`,
        502,
      );
    }
    throw new ClaudeLoginError(
      /wasn't accepted|invalid|expired/i.test(outcome.error ?? "")
        ? "That code wasn't accepted — it may be incomplete, expired or from an earlier attempt. Start the connection again to get a new link and code."
        : `${(outcome.error ?? "").replace(/^OAuth error:?\s*/i, "Claude login failed: ")} — start the connection again`,
    );
  }

  const { token } = outcome;
  endSession(session);

  await verifyClaudeCodeToken(token).catch((error: any) => {
    throw new ClaudeLoginError(error?.message ?? "The test request to Claude failed", 502);
  });

  persistToken(token);
  process.env.CLAUDE_CODE_OAUTH_TOKEN = token;
  resetClaudeCodeStatus();
  console.log(`Claude Code connected via the in-app login (token stored in ${envPath})`);
}

// Store the token in the project's .env (keeping every other line), readable
// by the owner only. Written to a temp file first so a crash can't leave a
// truncated .env behind.
function persistToken(token: string): void {
  let lines: string[] = [];
  try {
    lines = fs.readFileSync(envPath, "utf-8").split("\n");
    if (lines[lines.length - 1] === "") lines.pop();
  } catch (error: any) {
    if (error?.code !== "ENOENT") {
      throw new ClaudeLoginError(`Could not read ${path.basename(envPath)}: ${error?.message}`, 500);
    }
  }

  const entry = `CLAUDE_CODE_OAUTH_TOKEN=${token}`;
  const index = lines.findIndex((line) => /^\s*CLAUDE_CODE_OAUTH_TOKEN\s*=/.test(line));
  if (index === -1) {
    lines.push("# Claude Code login for activity exploration (set via the in-app Connect Claude flow)");
    lines.push(entry);
  } else {
    lines[index] = entry;
  }

  const tmpPath = `${envPath}.tmp-${process.pid}`;
  try {
    fs.writeFileSync(tmpPath, `${lines.join("\n")}\n`, { mode: 0o600 });
    fs.renameSync(tmpPath, envPath);
    fs.chmodSync(envPath, 0o600);
  } catch (error: any) {
    try {
      fs.rmSync(tmpPath, { force: true });
    } catch {
      // ignore
    }
    throw new ClaudeLoginError(
      `Claude works, but the login could not be saved to ${path.basename(envPath)}: ${error?.message}`,
      500,
    );
  }
}

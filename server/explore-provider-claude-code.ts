// Research provider: the locally installed Claude Code CLI, run headless
// (`claude -p`). Requests are billed to the claude.ai subscription of the
// user logged in to Claude Code on this machine — no API key involved.
//
// This is what the Claude Agent SDK does under the hood as well; driving the
// CLI directly avoids pulling the SDK's ~300 MB platform binary into the
// project while the CLI has to be installed anyway (it is how you log in).
//
// Requirements on the machine running the server:
//   - Claude Code installed (`claude` on PATH, or CLAUDE_CODE_PATH pointing
//     to the executable)
//   - logged in: run `claude` once and use /login, or set
//     CLAUDE_CODE_OAUTH_TOKEN (from `claude setup-token`)

import { spawn } from "child_process";
import os from "os";
import type { ExploreCategoryKey, ExploredActivity } from "@shared/explore";
import type { Location } from "@shared/schema";
import {
  MAX_SEARCHES_PER_CATEGORY,
  buildResearchPrompt,
  extractJsonObject,
  getResearchModel,
  parseResearchAnswer,
  researchAnswerJsonSchema,
  type ExploreProviderStatus,
  type ResearchProvider,
} from "./explore-research";

// One category = one CLI process (~300 MB RSS each) and one agent loop on the
// subscription's rate limit — keep the parallelism moderate by default.
const DEFAULT_CONCURRENCY = 4;
// Wall-clock cap per category, then the process is killed and the category fails
const RESEARCH_TIMEOUT_MS = 10 * 60_000;
const STATUS_TIMEOUT_MS = 20_000;
const VERIFY_TIMEOUT_MS = 90_000;
// Every tool call is a turn; generous headroom above the search/fetch budget
// in the prompt so the agent stops by itself instead of being cut off.
const MAX_TURNS = 30;
const MAX_FETCHES_PER_CATEGORY = 4;
// Re-check an unconfigured setup at most this often (the user may log in
// while the server is running)
const STATUS_RECHECK_MS = 15_000;

// Environment variables that identify an enclosing Claude Code session (the
// dev server is often started from a Claude Code terminal). The CLI refuses
// to run nested, so they must not leak into the child.
const SESSION_MARKER_VARS = new Set([
  "CLAUDECODE",
  "CLAUDE_CODE_ENTRYPOINT",
  "CLAUDE_CODE_SESSION_ID",
  "CLAUDE_CODE_CHILD_SESSION",
  "CLAUDE_CODE_MESSAGING_SOCKET",
  "CLAUDE_CODE_MESSAGING_TOKEN",
  "CLAUDE_CODE_BRIDGE_SESSION_ID",
  "CLAUDE_CODE_EXECPATH",
  "CLAUDE_PID",
  "CLAUDE_EFFORT",
]);

export function cliExecutable(): string {
  return process.env.CLAUDE_CODE_PATH?.trim() || "claude";
}

export function childEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined) continue;
    // The whole point of this provider is the subscription login: an API key
    // in the environment would take precedence over it and bill the API
    // (an invalid one even stalls the CLI), so it never reaches the child.
    if (key === "ANTHROPIC_API_KEY" || key === "ANTHROPIC_AUTH_TOKEN") continue;
    if (SESSION_MARKER_VARS.has(key)) continue;
    env[key] = value;
  }
  return env;
}

interface CliRun {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  timedOut: boolean;
}

export const CLI_MISSING_MESSAGE_PREFIX = "Claude Code CLI not found";

function runCli(
  args: string[],
  stdin: string | null,
  timeoutMs: number,
  extraEnv: NodeJS.ProcessEnv = {},
): Promise<CliRun> {
  return new Promise((resolve, reject) => {
    const child = spawn(cliExecutable(), args, {
      env: { ...childEnv(), ...extraEnv },
      // A neutral working directory: the research has nothing to do with the
      // project checkout (and must not pick up its CLAUDE.md or settings)
      cwd: os.tmpdir(),
      stdio: [stdin === null ? "ignore" : "pipe", "pipe", "pipe"],
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      setTimeout(() => {
        if (!settled) child.kill("SIGKILL");
      }, 5_000).unref();
    }, timeoutMs);

    child.stdout?.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr?.on("data", (chunk) => {
      stderr += chunk;
      // Only the tail is ever shown — don't accumulate a verbose log forever
      if (stderr.length > 16_000) stderr = stderr.slice(-8_000);
    });
    child.on("error", (error: NodeJS.ErrnoException) => {
      settled = true;
      clearTimeout(timer);
      if (error.code === "ENOENT") {
        reject(
          new Error(
            `${CLI_MISSING_MESSAGE_PREFIX} (looked for "${cliExecutable()}" — install Claude Code or set CLAUDE_CODE_PATH)`,
          ),
        );
      } else {
        reject(new Error(`Could not start the Claude Code CLI: ${error.message}`));
      }
    });
    child.on("close", (exitCode, signal) => {
      settled = true;
      clearTimeout(timer);
      resolve({ stdout, stderr, exitCode, signal, timedOut });
    });

    if (stdin !== null && child.stdin) {
      child.stdin.on("error", () => {
        // The CLI exited before reading the prompt (e.g. bad flags) — the
        // 'close' handler reports that; nothing to do here
      });
      child.stdin.end(stdin);
    }
  });
}

// Shape of the single JSON object `claude -p --output-format json` prints
interface CliResult {
  type?: string;
  subtype?: string;
  is_error?: boolean;
  result?: unknown;
  structured_output?: unknown;
  errors?: unknown;
  terminal_reason?: string;
  permission_denials?: unknown[];
  api_error_status?: number | null;
}

function parseCliResult(stdout: string): CliResult | null {
  const text = stdout.trim();
  if (!text) return null;
  const candidates = [text, text.slice(text.lastIndexOf("\n") + 1)];
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === "object" && parsed.type === "result") {
        return parsed as CliResult;
      }
    } catch {
      // try the next candidate
    }
  }
  return null;
}

function tail(text: string, max = 400): string {
  const trimmed = text.trim();
  return trimmed.length > max ? `…${trimmed.slice(-max)}` : trimmed;
}

function describeFailure(result: CliResult): string {
  const resultText = typeof result.result === "string" ? result.result : "";
  if (/not logged in/i.test(resultText)) {
    return "Claude Code is not logged in — run `claude` and use /login (or set CLAUDE_CODE_OAUTH_TOKEN)";
  }
  switch (result.terminal_reason) {
    case "blocking_limit":
    case "rapid_refill_breaker":
      return "Your Claude subscription usage limit is reached — please try again later";
    case "prompt_too_long":
      return "The research conversation grew too long — please retry";
  }
  switch (result.subtype) {
    case "error_max_turns":
      return "The web research did not finish within its turn budget — please retry";
    case "error_max_structured_output_retries":
      return "The agent's answer did not match the expected format — please retry";
  }
  const errors = Array.isArray(result.errors)
    ? result.errors.filter((e): e is string => typeof e === "string")
    : [];
  if (errors.length) return `Claude Code reported: ${tail(errors.join("; "))}`;
  if (resultText) return `Claude Code reported: ${tail(resultText)}`;
  if (Array.isArray(result.permission_denials) && result.permission_denials.length) {
    return "Claude Code was not allowed to use its web tools";
  }
  return `Claude Code failed (${result.subtype ?? "unknown error"})`;
}

async function researchCategory(
  location: Location,
  category: ExploreCategoryKey,
): Promise<ExploredActivity[]> {
  const prompt = [
    buildResearchPrompt(location, category),
    ``,
    `Tool budget: use the WebSearch tool at most ${MAX_SEARCHES_PER_CATEGORY} times and the WebFetch tool at most ${MAX_FETCHES_PER_CATEGORY} times, then answer.`,
  ].join("\n");

  const args = [
    "-p",
    "--output-format", "json",
    "--model", getResearchModel(),
    // Only the two read-only web tools exist for this run, and they are
    // pre-approved — headless runs cannot answer permission prompts
    "--tools", "WebSearch,WebFetch",
    "--allowedTools", "WebSearch,WebFetch",
    "--json-schema", JSON.stringify(researchAnswerJsonSchema),
    "--max-turns", String(MAX_TURNS),
    // Nothing from the user's interactive setup should influence the
    // research: no hooks, CLAUDE.md, plugins, MCP servers or settings —
    // auth and built-in tools keep working. (Not --bare: that disables the
    // claude.ai login.) Sessions are throwaway, don't persist them.
    "--safe-mode",
    "--setting-sources", "",
    "--strict-mcp-config",
    "--no-session-persistence",
  ];

  const run = await runCli(args, prompt, RESEARCH_TIMEOUT_MS);
  if (run.timedOut) {
    throw new Error(
      `The web research did not finish within ${RESEARCH_TIMEOUT_MS / 60_000} minutes — please retry`,
    );
  }

  const result = parseCliResult(run.stdout);
  if (!result) {
    const reason = tail(run.stderr) || tail(run.stdout) || `exit code ${run.exitCode ?? run.signal}`;
    throw new Error(`Claude Code produced no result: ${reason}`);
  }
  if (result.is_error || result.subtype !== "success") {
    throw new Error(describeFailure(result));
  }

  // --json-schema makes the CLI validate the final answer; fall back to the
  // plain text answer should the field ever be missing
  const raw =
    result.structured_output !== undefined && result.structured_output !== null
      ? result.structured_output
      : extractJsonObject(typeof result.result === "string" ? result.result : "");
  return parseResearchAnswer(raw, category);
}

// ---------------------------------------------------------------------------
// Status: is the CLI installed and logged in?
// ---------------------------------------------------------------------------

let cachedStatus: { value: ExploreProviderStatus; checkedAt: number } | null = null;
let statusInFlight: Promise<ExploreProviderStatus> | null = null;

async function probeStatus(): Promise<ExploreProviderStatus> {
  const unconfigured = (
    detail: string,
    reason?: ExploreProviderStatus["reason"],
  ): ExploreProviderStatus => ({
    provider: "claude-code",
    configured: false,
    detail,
    ...(reason ? { reason } : {}),
  });

  let run: CliRun;
  try {
    run = await runCli(["auth", "status", "--json"], null, STATUS_TIMEOUT_MS);
  } catch (error: any) {
    const message: string = error?.message ?? "Claude Code CLI could not be started";
    return unconfigured(
      message,
      message.startsWith(CLI_MISSING_MESSAGE_PREFIX) ? "cli_missing" : undefined,
    );
  }
  if (run.timedOut) {
    return unconfigured("Claude Code CLI did not respond to `claude auth status`");
  }

  let auth: any = null;
  try {
    auth = JSON.parse(run.stdout.trim());
  } catch {
    // fall through: treated as not logged in
  }
  if (!auth || typeof auth !== "object") {
    return unconfigured(
      `Could not read the Claude Code login status: ${tail(run.stderr) || tail(run.stdout) || `exit code ${run.exitCode}`}`,
    );
  }
  if (!auth.loggedIn) {
    return unconfigured(
      "Claude Code is installed but not logged in — run `claude` and use /login (or set CLAUDE_CODE_OAUTH_TOKEN from `claude setup-token`)",
      "not_logged_in",
    );
  }

  const parts = [
    typeof auth.authMethod === "string" ? `${auth.authMethod} login` : null,
    typeof auth.subscriptionType === "string" ? `${auth.subscriptionType} plan` : null,
    `model ${getResearchModel()}`,
  ].filter(Boolean);
  return {
    provider: "claude-code",
    configured: true,
    detail: `Claude Code CLI (${parts.join(", ")})`,
  };
}

async function status(): Promise<ExploreProviderStatus> {
  const now = Date.now();
  if (
    cachedStatus &&
    (cachedStatus.value.configured || now - cachedStatus.checkedAt < STATUS_RECHECK_MS)
  ) {
    return cachedStatus.value;
  }
  if (!statusInFlight) {
    statusInFlight = probeStatus()
      .then((value) => {
        cachedStatus = { value, checkedAt: Date.now() };
        return value;
      })
      .finally(() => {
        statusInFlight = null;
      });
  }
  return statusInFlight;
}

// Forget the cached status so the next check probes the CLI again (after the
// in-app login stored a new token).
export function resetClaudeCodeStatus(): void {
  cachedStatus = null;
}

// Cheap end-to-end check that a long-lived OAuth token (from
// `claude setup-token`) actually works: one tiny tool-less prompt on a small
// model. Resolves on success, rejects with a user-facing message otherwise.
// The token only ever travels through the child's environment.
export async function verifyClaudeCodeToken(token: string): Promise<void> {
  const run = await runCli(
    [
      "-p",
      "--output-format", "json",
      "--model", "haiku",
      "--tools", "",
      "--max-turns", "1",
      "--safe-mode",
      "--setting-sources", "",
      "--strict-mcp-config",
      "--no-session-persistence",
    ],
    "Reply with the single word OK.",
    VERIFY_TIMEOUT_MS,
    { CLAUDE_CODE_OAUTH_TOKEN: token },
  );
  if (run.timedOut) {
    throw new Error("Claude did not answer the test request in time — please try again");
  }
  const result = parseCliResult(run.stdout);
  if (!result) {
    const reason = tail(run.stderr) || tail(run.stdout) || `exit code ${run.exitCode ?? run.signal}`;
    throw new Error(`The test request to Claude failed: ${reason}`);
  }
  if (result.is_error || result.subtype !== "success") {
    if (result.api_error_status === 401) {
      throw new Error("Claude rejected the new login (401) — please connect again");
    }
    throw new Error(`The test request to Claude failed: ${describeFailure(result)}`);
  }
}

export const claudeCodeProvider: ResearchProvider = {
  name: "claude-code",
  defaultConcurrency: DEFAULT_CONCURRENCY,
  status,
  research: researchCategory,
};

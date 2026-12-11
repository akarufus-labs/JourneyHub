import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ExternalLink, Loader2, RefreshCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

// "Connect Claude" onboarding: shown when activity exploration uses the local
// Claude Code CLI and it isn't logged in. The server runs the Claude login,
// hands back the sign-in URL, takes the code the user copies from Claude,
// then verifies and stores the login. The token itself never reaches the page.

type Step =
  | { kind: "starting" }
  | { kind: "awaiting_code"; sessionId: string; url: string }
  | { kind: "verifying"; sessionId: string; url: string }
  | { kind: "connected" }
  | { kind: "error"; message: string };

interface ConnectClaudeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // Called after Claude is connected and the user continues
  onConnected: () => void;
}

async function readError(response: Response): Promise<string> {
  try {
    const body = await response.json();
    if (typeof body?.message === "string") return body.message;
  } catch {
    // not JSON
  }
  return `${response.status} ${response.statusText}`.trim();
}

export default function ConnectClaudeDialog({
  open,
  onOpenChange,
  onConnected,
}: ConnectClaudeDialogProps) {
  const [step, setStep] = useState<Step>({ kind: "starting" });
  const [code, setCode] = useState("");
  const sessionRef = useRef<string | null>(null);
  // Ignore the answer of a request that belongs to an earlier attempt
  const attemptRef = useRef(0);

  const start = async () => {
    const attempt = ++attemptRef.current;
    setCode("");
    setStep({ kind: "starting" });
    try {
      const response = await fetch("/api/explore/claude-login", {
        method: "POST",
        credentials: "include",
      });
      if (attempt !== attemptRef.current) return;
      if (!response.ok) {
        setStep({ kind: "error", message: await readError(response) });
        return;
      }
      const { sessionId, url } = (await response.json()) as { sessionId: string; url: string };
      if (attempt !== attemptRef.current) return;
      sessionRef.current = sessionId;
      setStep({ kind: "awaiting_code", sessionId, url });
    } catch (error: any) {
      if (attempt !== attemptRef.current) return;
      setStep({ kind: "error", message: error?.message || "Could not reach the server" });
    }
  };

  const cancel = () => {
    attemptRef.current++;
    const sessionId = sessionRef.current;
    sessionRef.current = null;
    if (sessionId) {
      void fetch(`/api/explore/claude-login/${sessionId}`, {
        method: "DELETE",
        credentials: "include",
      }).catch(() => {});
    }
  };

  useEffect(() => {
    if (open) void start();
    else cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const submit = async () => {
    if (step.kind !== "awaiting_code" || !code.trim()) return;
    const { sessionId, url } = step;
    const attempt = attemptRef.current;
    setStep({ kind: "verifying", sessionId, url });
    try {
      const response = await fetch(`/api/explore/claude-login/${sessionId}/code`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim() }),
      });
      if (attempt !== attemptRef.current) return;
      // Either way this login attempt is over on the server
      sessionRef.current = null;
      if (!response.ok) {
        setStep({ kind: "error", message: await readError(response) });
        return;
      }
      setStep({ kind: "connected" });
    } catch (error: any) {
      if (attempt !== attemptRef.current) return;
      setStep({ kind: "error", message: error?.message || "Could not reach the server" });
    }
  };

  const busy = step.kind === "starting" || step.kind === "verifying";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg" data-testid="dialog-connect-claude">
        <DialogHeader>
          <DialogTitle>Connect Claude</DialogTitle>
          <DialogDescription>
            Activity exploration runs on Claude Code on this server, which isn't signed in yet.
            Connect your Claude account (Pro or Max subscription) once and exploration will use it.
          </DialogDescription>
        </DialogHeader>

        {step.kind === "starting" && (
          <div className="flex items-center text-sm text-gray-600 py-4">
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            Preparing a sign-in link…
          </div>
        )}

        {(step.kind === "awaiting_code" || step.kind === "verifying") && (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <div className="space-y-2">
              <p className="text-sm font-medium text-gray-700">1. Sign in to Claude</p>
              <Button variant="outline" asChild className="w-full justify-center">
                <a
                  href={step.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="link-claude-authorize"
                >
                  <ExternalLink className="h-4 w-4 mr-2" />
                  Open the Claude sign-in page
                </a>
              </Button>
              <p className="text-xs text-gray-500">
                Authorize access there; Claude then shows an authentication code.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="claude-auth-code" className="text-sm font-medium text-gray-700">
                2. Paste the code here
              </Label>
              <Input
                id="claude-auth-code"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                placeholder="Authentication code"
                autoComplete="off"
                spellCheck={false}
                disabled={step.kind === "verifying"}
                data-testid="input-claude-auth-code"
              />
            </div>

            {step.kind === "verifying" && (
              <div className="flex items-center text-sm text-gray-600">
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Signing in and testing Claude… this takes a few seconds.
              </div>
            )}

            <DialogFooter className="gap-2 sm:gap-0">
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!code.trim() || step.kind === "verifying"}
                data-testid="button-submit-claude-code"
              >
                {step.kind === "verifying" && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Connect
              </Button>
            </DialogFooter>
          </form>
        )}

        {step.kind === "connected" && (
          <>
            <div className="flex items-start gap-3 rounded-lg border border-green-200 bg-green-50 p-4">
              <CheckCircle2 className="h-5 w-5 text-green-600 shrink-0 mt-0.5" />
              <div className="text-sm text-green-800">
                <p className="font-medium">Claude is connected</p>
                <p>The login was tested and saved on the server — exploration is ready.</p>
              </div>
            </div>
            <DialogFooter>
              <Button onClick={onConnected} data-testid="button-claude-connected-continue">
                Explore activities
              </Button>
            </DialogFooter>
          </>
        )}

        {step.kind === "error" && (
          <>
            <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4">
              <TriangleAlert className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
              <p className="text-sm text-red-800" data-testid="text-claude-login-error">
                {step.message}
              </p>
            </div>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button variant="ghost" onClick={() => onOpenChange(false)}>
                Close
              </Button>
              <Button onClick={() => void start()} disabled={busy}>
                <RefreshCw className="h-4 w-4 mr-2" />
                Try again
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

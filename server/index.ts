import "./env"; // load .env first so secrets are set before anything reads them
import express, { type Request, Response, NextFunction } from "express";
import { registerRoutes } from "./routes";
import { getExplorerStatus } from "./activity-explorer";
import { setupVite, serveStatic, log } from "./vite";

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse) {
        logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
      }

      if (logLine.length > 80) {
        logLine = logLine.slice(0, 79) + "…";
      }

      log(logLine);
    }
  });

  next();
});

(async () => {
  const server = await registerRoutes(app);

  // Unknown API routes must 404 as JSON — never fall through to the
  // Vite catch-all, which would return index.html with a misleading 200
  app.use("/api", (_req: Request, res: Response) => {
    res.status(404).json({ message: "API endpoint not found" });
  });

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";

    res.status(status).json({ message });
    throw err;
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (app.get("env") === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  // Serve the API and the client on HOST:PORT. HOST defaults to 0.0.0.0 so the
  // app is reachable inside a container or sprite; set HOST=127.0.0.1 to keep
  // it local to the machine.
  const port = Number(process.env.PORT) || 5000;
  const host = process.env.HOST || "0.0.0.0";
  server.listen({ port, host }, () => {
    log(`serving on http://${host}:${port}`);
  });

  // Say up front which research provider the activity explorer will use, so
  // a missing login / API key shows in the server log and not only in the UI
  getExplorerStatus()
    .then((status) =>
      log(
        `activity exploration via ${status.provider}: ${status.configured ? "ready" : "NOT CONFIGURED"} — ${status.detail}`,
        "explore",
      ),
    )
    .catch((error) => console.error("Could not determine the activity exploration status:", error));
})();

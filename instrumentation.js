import * as Sentry from "@sentry/nextjs";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");

    // PostHog Logs: emit a startup line (no waiting on delivery) and flush at shutdown only.
    const { postHogLog, shutdownPostHogLogs } = await import("./lib/posthog-logs");
    postHogLog("INFO", "beltus web server started", {
      runtime: "nodejs",
      environment: process.env.NODE_ENV,
    });
    process.once("SIGTERM", () => {
      shutdownPostHogLogs(3000).finally(() => {
        // Only exit ourselves if nothing else is handling SIGTERM.
        if (process.listenerCount("SIGTERM") === 0) process.exit(0);
      });
    });
  }

  if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config");
  }
}

export const onRequestError = Sentry.captureRequestError;

/**
 * Vercel Functions entry point.
 *
 * The same Express app that powers `pnpm start` handles every API route here.
 * vercel.json rewrites `/api/:path*` to `/api?__orbit_path=:path*`; the helper
 * below restores the original path (and preserves the query string) before
 * Express sees the request. If a future Vercel runtime already preserves the
 * path, the helper is a no-op.
 */
import type { IncomingMessage } from "node:http";
import type { Express } from "express";
import { getConfig } from "../src/core/config.js";
import { OrbitStore } from "../src/core/store.js";
import { createApp } from "../src/server/app.js";

let bootPromise: Promise<Express> | undefined;

async function boot(): Promise<Express> {
  const config = getConfig();
  const store = await OrbitStore.open(config);
  return createApp(config, store);
}

function restoreOriginalPath(req: IncomingMessage): void {
  const raw = req.url || "/api";
  const url = new URL(raw, "http://orbit.internal");
  const captured = url.searchParams.get("__orbit_path");
  if (captured === null) return;
  url.searchParams.delete("__orbit_path");
  const path = `/api/${captured.replace(/^\/+/, "")}`;
  req.url = `${path}${url.search}`;
}

export default async function handler(req: IncomingMessage, res: import("node:http").ServerResponse): Promise<void> {
  try {
    restoreOriginalPath(req);
    if (!bootPromise) bootPromise = boot();
    const app = await bootPromise;
    app(req as any, res as any);
  } catch (error) {
    // Let the next invocation try a clean boot instead of caching a rejected promise.
    bootPromise = undefined;
    console.error("[orbit] function bootstrap failed", error);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader("content-type", "application/json; charset=utf-8");
      res.end(
        JSON.stringify({
          error: "Orbit failed to start.",
          detail: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }
}

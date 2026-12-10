/**
 * Standalone Cron Worker for ERAM Tracker.
 *
 * Run continuously (recommended via PM2 `eram-cron`):
 *   npm run cron:worker
 *
 * Or execute a single job once and exit (useful for testing):
 *   npm run cron:run -- minute
 */
import fs from "node:fs";
import path from "node:path";
import { db } from "../src/lib/db";
import { logCron, runCron, startCronScheduler, stopCronScheduler } from "../src/server/cron";

function loadEnvIfPresent() {
  const envPath = path.join(process.cwd(), ".env");
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envPath);
  }
}

loadEnvIfPresent();

if (!process.env.DATABASE_URL) {
  logCron("error", "worker.missing_env", { error: "DATABASE_URL is not set" });
  process.exit(1);
}

const VALID_JOBS = ["minute", "morning", "evening", "monthly", "all"] as const;
type CronJob = (typeof VALID_JOBS)[number];

const runArgIndex = process.argv.indexOf("--run");
if (runArgIndex !== -1) {
  const requested = (process.argv[runArgIndex + 1] ?? "minute") as CronJob;
  const targetJob: CronJob = VALID_JOBS.includes(requested) ? requested : "minute";

  logCron("info", "worker.oneshot_start", { job: targetJob, pid: process.pid });
  runCron(targetJob)
    .then(async (res) => {
      logCron("info", "worker.oneshot_done", { job: targetJob, ok: res.ok, skipped: Boolean((res as any).skipped) });
      await db.$disconnect();
      process.exit(res.ok || (res as any).skipped ? 0 : 1);
    })
    .catch(async (err) => {
      logCron("error", "worker.oneshot_error", { job: targetJob, error: err?.message || String(err) });
      await db.$disconnect();
      process.exit(1);
    });
} else {
  logCron("info", "worker.started", { pid: process.pid, node: process.version });
  startCronScheduler();

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logCron("info", "worker.shutting_down", { signal });
    stopCronScheduler();
    try {
      await db.$disconnect();
    } finally {
      process.exit(0);
    }
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

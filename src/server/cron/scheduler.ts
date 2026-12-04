import cron from "node-cron";
import { runCron } from "./engine";

const globalForCron = globalThis as typeof globalThis & {
  __eramCronInitialized?: boolean;
};

type ScheduledJob = "minute" | "morning" | "evening" | "monthly";

function scheduleJob(name: string, expression: string, job: ScheduledJob) {
  return cron.schedule(
    expression,
    async () => {
      try {
        await runCron(job);
      } catch (err) {
        console.error(`[CRON] ${name} job error:`, err);
      }
    },
    { name, noOverlap: true }
  );
}

/**
 * Starts the internal node-cron scheduler once per process.
 */
export function startCronScheduler() {
  if (globalForCron.__eramCronInitialized) return;
  globalForCron.__eramCronInitialized = true;

  console.log("[CRON] node-cron scheduler initialized.");

  // Run initial scan on startup (after 5 seconds delay so server finishes booting)
  setTimeout(async () => {
    try {
      console.log("[CRON] Running initial startup check...");
      await runCron("minute");
    } catch (e) {
      console.error("[CRON] Startup check error:", e);
    }
  }, 5000);

  scheduleJob("minute", "* * * * *", "minute");
  scheduleJob("morning", "30 8 * * *", "morning");
  scheduleJob("evening", "0 17 * * *", "evening");
  scheduleJob("monthly", "30 8 1 * *", "monthly");
}

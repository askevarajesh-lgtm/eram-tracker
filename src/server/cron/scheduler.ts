import { runCron } from "./engine";

const globalForCron = globalThis as typeof globalThis & {
  __eramCronInitialized?: boolean;
};

let isRunning = false;
let lastMorningDate = "";
let lastEveningDate = "";
let lastMonthlyKey = "";

/**
 * Starts the internal in-process cron timer.
 * Runs minute checks every 60s, and daily/monthly checks at scheduled hours.
 */
export function startCronScheduler() {
  if (globalForCron.__eramCronInitialized) return;
  globalForCron.__eramCronInitialized = true;

  console.log("[CRON] In-process cron scheduler initialized.");

  // Run initial scan on startup (after 5 seconds delay so server finishes booting)
  setTimeout(async () => {
    try {
      console.log("[CRON] Running initial startup check...");
      await runCron("minute");
    } catch (e) {
      console.error("[CRON] Startup check error:", e);
    }
  }, 5000);

  // Setup periodic 60-second ticker
  setInterval(async () => {
    if (isRunning) return;
    isRunning = true;

    try {
      const now = new Date();
      const curDate = now.toISOString().slice(0, 10);
      const curMonth = curDate.slice(0, 7);
      const hours = now.getHours();
      const minutes = now.getMinutes();
      const isAfterMorningCutoff = hours > 8 || (hours === 8 && minutes >= 30);

      // 1. Every minute check
      await runCron("minute");

      // 2. Morning daily run (at 08:30 AM or first time after 08:30)
      if (isAfterMorningCutoff && lastMorningDate !== curDate) {
        lastMorningDate = curDate;
        console.log(`[CRON] Triggering morning daily job for ${curDate}`);
        await runCron("morning");
      }

      // 3. Monthly rollout/milestone run (1st of month at/after 08:30)
      if (now.getDate() === 1 && isAfterMorningCutoff && lastMonthlyKey !== curMonth) {
        lastMonthlyKey = curMonth;
        console.log(`[CRON] Triggering monthly job for ${curMonth}`);
        await runCron("monthly");
      }

      // 4. Evening standup check (at 17:00 or first time after 17:00)
      if (hours >= 17 && lastEveningDate !== curDate) {
        lastEveningDate = curDate;
        console.log(`[CRON] Triggering evening standup job for ${curDate}`);
        await runCron("evening");
      }
    } catch (err) {
      console.error("[CRON] Scheduler tick error:", err);
    } finally {
      isRunning = false;
    }
  }, 60 * 1000);
}

export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.ENABLE_IN_APP_CRON === "true"
  ) {
    const { startCronScheduler } = await import("@/server/cron");
    startCronScheduler();
  }
}

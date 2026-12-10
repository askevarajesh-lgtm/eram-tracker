/**
 * PM2 configuration for running Next.js web server and Cron worker independently
 * with separate log streams.
 *
 * Usage:
 *   pm2 start ecosystem.config.cjs
 *   pm2 logs eram-cron          # Monitor only cron logs
 *   pm2 logs eram-web           # Monitor only web logs
 *
 * Recommended log rotation:
 *   pm2 install pm2-logrotate
 */
module.exports = {
  apps: [
    {
      name: "eram-web",
      script: "node_modules/next/dist/bin/next",
      args: "start -p 3000",
      cwd: __dirname,
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_memory_restart: "1G",
      time: true,
      out_file: "./logs/web-out.log",
      error_file: "./logs/web-error.log",
      merge_logs: true,
      env: {
        NODE_ENV: "production",
        ENABLE_IN_APP_CRON: "false",
        TZ: "Asia/Kolkata",
      },
    },
    {
      name: "eram-cron",
      script: "node_modules/tsx/dist/cli.mjs",
      args: "--conditions=react-server src/server/cron.ts",
      cwd: __dirname,
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_memory_restart: "512M",
      kill_timeout: 10000,
      time: true,
      out_file: "./logs/cron-out.log",
      error_file: "./logs/cron-error.log",
      merge_logs: true,
      env: {
        NODE_ENV: "production",
        TZ: "Asia/Kolkata",
      },
    },
  ],
};
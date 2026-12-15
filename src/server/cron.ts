import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cron, { type ScheduledTask } from "node-cron";
import { db } from "@/lib/db";
import { dayStr, toDay, today, fmtDay } from "@/lib/dates";
import { addDays } from "@/lib/work";
import { getNotifySettings } from "@/lib/settings";
import {
  createNotification,
  createNotificationForRoles,
  createNotificationForDeveloper,
} from "@/server/notifications";
import {
  dispatchEmail,
  dispatchEmailBatch,
  resolveAccountRecipient,
  resolveDeveloperRecipient,
  resolveRoleRecipients,
  uniqueRecipients,
  type EmailRecipient,
} from "@/server/email/dispatcher";

type EmailCounts = { sent: number; skipped: number; failed: number };
const emptyEmailCounts = (): EmailCounts => ({ sent: 0, skipped: 0, failed: 0 });
const addEmailCounts = (target: EmailCounts, add: EmailCounts) => {
  target.sent += add.sent;
  target.skipped += add.skipped;
  target.failed += add.failed;
};

const CRON_TIMEZONE = process.env.CRON_TIMEZONE || process.env.TZ || "Asia/Kolkata";
if (!process.env.TZ) {
  process.env.TZ = CRON_TIMEZONE;
}

const nowHM = () =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: CRON_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date());

// --------------------------------------------------------------------------------
// 1. Process Due Reminders (Manual + Auto)
// --------------------------------------------------------------------------------
export async function processDueReminders() {
  const curDay = today();
  const curHM = nowHM();
  const todayDate = toDay(curDay)!;

  // Reminders that are due now or earlier, not yet marked done, not yet notified
  const due = await db.reminder.findMany({
    where: {
      done: false,
      notified: false,
      OR: [
        { date: { lt: todayDate } },
        { date: todayDate, OR: [{ time: "" }, { time: { lte: curHM } }] },
      ],
    },
    include: {
      developers: {
        select: {
          developerId: true,
          developer: { select: { name: true } },
        },
      },
      createdBy: { select: { id: true, name: true } },
      task: { select: { id: true, title: true, sno: true } },
    },
    take: 100,
  });

  let notifiedCount = 0;
  const emailStats = emptyEmailCounts();

  for (const r of due) {
    const link = r.taskId
      ? `/tasks?view=${r.taskId}`
      : `/reminders?view=${r.id}`;

    const title = `Reminder: ${r.title}`;
    const message = r.note
      ? `${r.note} (Due: ${dayStr(r.date)} ${r.time})`
      : `Scheduled reminder for ${dayStr(r.date)} ${r.time}`;

    const entityType = r.sourceType && r.sourceType !== "manual" ? r.sourceType : "reminder";
    const entityId = r.sourceId || r.id;

    // Target recipients
    if (r.createdById) {
      await createNotification({
        accountId: r.createdById,
        title,
        message,
        type: "reminder",
        link,
        priority: "high",
        entityType,
        entityId,
      });
    }

    if (r.developers.length > 0) {
      for (const dev of r.developers) {
        await createNotificationForDeveloper(dev.developerId, {
          title,
          message,
          type: "reminder",
          link,
          priority: "high",
          entityType,
          entityId,
        });
      }
    } else if (!r.createdById) {
      // Fallback: Notify Admins & Managers
      await createNotificationForRoles(["Admin", "Manager"], {
        title,
        message,
        type: "reminder",
        link,
        priority: "normal",
        entityType,
        entityId,
      });
    }

    // Mark as notified
    await db.reminder.update({
      where: { id: r.id },
      data: {
        notified: true,
        notifiedAt: new Date(),
      },
    });

    const sourceLabel = (r.sourceType || "manual").replace(/^./, (c) => c.toUpperCase());
    const assignedNames =
      r.developers.length > 0
        ? r.developers.map((d) => d.developer.name).join(", ")
        : r.createdBy?.name || "Admins & Managers";

    // Email dispatch (deduped per reminder + due date + recipient)
    const emailRecipients: EmailRecipient[] = [];
    if (r.createdById) {
      const creator = await resolveAccountRecipient(r.createdById);
      if (creator) emailRecipients.push(creator);
    }
    if (r.developers.length > 0) {
      for (const dev of r.developers) {
        const rec = await resolveDeveloperRecipient(dev.developerId);
        if (rec) emailRecipients.push(rec);
      }
    } else if (!r.createdById) {
      emailRecipients.push(...(await resolveRoleRecipients(["Admin", "Manager"])));
    }

    const emailRes = await dispatchEmailBatch(emailRecipients, {
      subject: title,
      title,
      message,
      category: "reminder",
      categoryLabel: `${sourceLabel} Reminder`,
      priority: r.developers.length > 0 || r.createdById ? "high" : "normal",
      link,
      ctaLabel: r.taskId ? "View Task" : "View Reminder",
      entityType,
      entityId,
      meta: [
        { label: "Type", value: `${sourceLabel} Reminder` },
        { label: "Due", value: `${dayStr(r.date)} ${r.time || "all-day"}`.trim() },
        { label: "Assigned", value: assignedNames },
      ],
      dedupKeyFor: (rec) => `reminder:${r.id}:${dayStr(r.date)}:${rec.email}`,
    });
    addEmailCounts(emailStats, emailRes);

    logCron("info", `Reminder — ${r.title}`, {
      Type: `${sourceLabel} Reminder`,
      Due: `${dayStr(r.date)} ${r.time || "all-day"}`.trim(),
      Assigned: assignedNames,
      Note: r.note ? r.note.slice(0, 120) : undefined,
      Emails: emailRes.sent > 0 || emailRes.failed > 0 ? `${emailRes.sent} sent, ${emailRes.failed} failed` : undefined,
    });

    notifiedCount++;
  }

  return { processed: due.length, notified: notifiedCount, emails: emailStats };
}

// --------------------------------------------------------------------------------
// 2. Tasks Due Dates & Overdue Scanner
// --------------------------------------------------------------------------------
export async function checkTaskDeadlines() {
  const curDay = today();
  const todayDate = toDay(curDay)!;
  const in3DaysDate = toDay(addDays(curDay, 3))!;

  // Tasks due today or approaching in 3 days, not completed
  const upcomingTasks = await db.task.findMany({
    where: {
      status: { not: "done" },
      dueDate: { gte: todayDate, lte: in3DaysDate },
    },
    include: {
      assignees: { select: { developerId: true } },
      project: { select: { id: true, name: true } },
    },
    take: 200,
  });

  // Tasks already overdue
  const overdueTasks = await db.task.findMany({
    where: {
      status: { not: "done" },
      dueDate: { lt: todayDate },
    },
    include: {
      assignees: { select: { developerId: true } },
      project: { select: { id: true, name: true } },
    },
    take: 200,
  });

  let createdCount = 0;
  const emailStats = emptyEmailCounts();

  // Process upcoming tasks
  for (const t of upcomingTasks) {
    const dueStr = dayStr(t.dueDate);
    const isDueToday = dueStr === curDay;
    const title = isDueToday
      ? `Task #${t.sno} is due today: ${t.title}`
      : `Task #${t.sno} due on ${fmtDay(dueStr)}: ${t.title}`;

    // Auto-create/upsert Reminder
    const rem = await db.reminder.upsert({
      where: {
        id: (
          await db.reminder.findFirst({
            where: { sourceType: "task", sourceId: t.id, date: t.dueDate! },
            select: { id: true },
          })
        )?.id ?? "new-rem-task-" + t.id,
      },
      update: {
        title,
        taskId: t.id,
        projectId: t.projectId,
        ...(isDueToday ? { notified: true, notifiedAt: new Date() } : {}),
      },
      create: {
        title,
        date: t.dueDate!,
        time: "09:00",
        repeat: "none",
        sourceType: "task",
        sourceId: t.id,
        autoGenerated: true,
        notified: isDueToday,
        notifiedAt: isDueToday ? new Date() : null,
        taskId: t.id,
        projectId: t.projectId,
        developers: {
          create: t.assignees.map((a) => ({ developerId: a.developerId })),
        },
      },
    });

    // Notify assignees if due today
    if (isDueToday) {
      const devRecipients: EmailRecipient[] = [];
      for (const a of t.assignees) {
        await createNotificationForDeveloper(a.developerId, {
          title: `Task #${t.sno} Due Today`,
          message: `${t.title} [${t.project?.name ?? "General"}]`,
          type: "task",
          link: `/tasks?view=${t.id}`,
          priority: "high",
          entityType: "task",
          entityId: t.id,
        });
        const rec = await resolveDeveloperRecipient(a.developerId);
        if (rec) devRecipients.push(rec);
      }

      const emailRes = await dispatchEmailBatch(devRecipients, {
        subject: `Task #${t.sno} Due Today: ${t.title}`,
        title: `Task #${t.sno} Due Today`,
        message: `${t.title} [${t.project?.name ?? "General"}]`,
        category: "task",
        categoryLabel: "Task Due Today",
        priority: "high",
        link: `/tasks?view=${t.id}`,
        ctaLabel: "View Task",
        entityType: "task",
        entityId: t.id,
        meta: [
          { label: "Task", value: `#${t.sno}` },
          { label: "Project", value: t.project?.name ?? "General" },
          { label: "Due Date", value: fmtDay(dueStr) },
        ],
        dedupKeyFor: (rec) => `task-due:${t.id}:${curDay}:${rec.email}`,
      });
      addEmailCounts(emailStats, emailRes);
    }

    createdCount++;
  }

  // Process overdue tasks (notify once a day)
  for (const t of overdueTasks) {
    const devRecipients: EmailRecipient[] = [];
    for (const a of t.assignees) {
      await createNotificationForDeveloper(a.developerId, {
        title: `Overdue Task #${t.sno}`,
        message: `${t.title} is past due date ${fmtDay(t.dueDate)}`,
        type: "task",
        link: `/tasks?view=${t.id}`,
        priority: "urgent",
        entityType: "task",
        entityId: t.id,
      });
      const rec = await resolveDeveloperRecipient(a.developerId);
      if (rec) devRecipients.push(rec);
    }

    const emailRes = await dispatchEmailBatch(devRecipients, {
      subject: `Overdue Task #${t.sno}: ${t.title}`,
      title: `Overdue Task #${t.sno}`,
      message: `${t.title} is past its due date (${fmtDay(t.dueDate)}). Please update its status or expected completion date.`,
      category: "task",
      categoryLabel: "Overdue Task",
      priority: "urgent",
      link: `/tasks?view=${t.id}`,
      ctaLabel: "Update Task",
      entityType: "task",
      entityId: t.id,
      meta: [
        { label: "Task", value: `#${t.sno}` },
        { label: "Project", value: t.project?.name ?? "General" },
        { label: "Due Date", value: fmtDay(t.dueDate) },
      ],
      dedupKeyFor: (rec) => `task-overdue:${t.id}:${curDay}:${rec.email}`,
    });
    addEmailCounts(emailStats, emailRes);
  }

  if (upcomingTasks.length > 0 || overdueTasks.length > 0) {
    logCron("info", "Scheduled Task — Task Deadlines", {
      Type: "Task Deadlines",
      DueSoonOrToday: upcomingTasks.length,
      Overdue: overdueTasks.length,
      RemindersUpserted: createdCount,
      Emails: emailStats.sent > 0 || emailStats.failed > 0 ? `${emailStats.sent} sent, ${emailStats.failed} failed` : undefined,
    });
  }

  return { upcoming: upcomingTasks.length, overdue: overdueTasks.length, created: createdCount, emails: emailStats };
}

// --------------------------------------------------------------------------------
// 3. Meeting Alerts & Calendar Scanner
// --------------------------------------------------------------------------------
export async function checkMeetingAlerts() {
  const curDay = today();
  const curHM = nowHM();
  const todayDate = toDay(curDay)!;

  // Planned meetings for today
  const meetings = await db.meeting.findMany({
    where: {
      date: todayDate,
      status: "Planned",
    },
    include: {
      developers: { select: { developerId: true } },
      createdBy: { select: { id: true, name: true } },
      project: { select: { name: true } },
    },
  });

  const nowMs = Date.now();
  let alertedCount = 0;
  const emailStats = emptyEmailCounts();

  for (const m of meetings) {
    const remindMins = m.remindMinutes || 30;
    const meetingTimeMs = new Date(`${curDay}T${m.startTime || "09:00"}:00`).getTime();
    const diffMins = (meetingTimeMs - nowMs) / 60000;

    // Approaching meeting window (between 0 and remindMinutes)
    if (diffMins > 0 && diffMins <= remindMins) {
      const title = `Meeting in ${Math.round(diffMins)}m: ${m.title}`;
      const message = `${m.startTime} · ${m.mode || "Online"} · ${m.project?.name ?? ""}`;

      if (m.createdById) {
        await createNotification({
          accountId: m.createdById,
          title,
          message,
          type: "meeting",
          link: `/calendar?view=${m.id}`,
          priority: "high",
          entityType: "meeting",
          entityId: m.id,
        });
      }

      const emailRecipients: EmailRecipient[] = [];
      if (m.createdById) {
        const creator = await resolveAccountRecipient(m.createdById);
        if (creator) emailRecipients.push(creator);
      }

      for (const d of m.developers) {
        await createNotificationForDeveloper(d.developerId, {
          title,
          message,
          type: "meeting",
          link: `/calendar?view=${m.id}`,
          priority: "high",
          entityType: "meeting",
          entityId: m.id,
        });
        const rec = await resolveDeveloperRecipient(d.developerId);
        if (rec) emailRecipients.push(rec);
      }

      const emailRes = await dispatchEmailBatch(emailRecipients, {
        subject: title,
        title,
        message: `${m.agenda ? `${m.agenda}\n\n` : ""}${message}`,
        category: "meeting",
        categoryLabel: "Meeting Alert",
        priority: "high",
        link: `/calendar?view=${m.id}`,
        ctaLabel: "Open Calendar",
        entityType: "meeting",
        entityId: m.id,
        meta: [
          { label: "Time", value: m.startTime || "09:00" },
          { label: "Mode", value: m.mode || "Online" },
          { label: "Project", value: m.project?.name ?? "" },
          { label: "Location", value: m.location || "" },
        ],
        dedupKeyFor: (rec) => `meeting:${m.id}:${curDay}:${rec.email}`,
      });
      addEmailCounts(emailStats, emailRes);

      logCron("info", `Scheduled Task — ${m.title}`, {
        Type: "Meeting Alert",
        Time: m.startTime || "09:00",
        Project: m.project?.name ?? undefined,
        Recipients: m.developers.length > 0 ? `${m.developers.length} developer(s)` : m.createdBy?.name || "Creator",
        Emails: emailRes.sent > 0 || emailRes.failed > 0 ? `${emailRes.sent} sent, ${emailRes.failed} failed` : undefined,
      });

      alertedCount++;
    }

    // Upsert auto-reminder for the meeting day
    await db.reminder.upsert({
      where: {
        id: (
          await db.reminder.findFirst({
            where: { sourceType: "meeting", sourceId: m.id },
            select: { id: true },
          })
        )?.id ?? "new-rem-meet-" + m.id,
      },
      update: {
        title: `Meeting: ${m.title}`,
        time: m.startTime || "09:00",
        projectId: m.projectId,
      },
      create: {
        title: `Meeting: ${m.title}`,
        date: m.date,
        time: m.startTime || "09:00",
        repeat: "none",
        sourceType: "meeting",
        sourceId: m.id,
        autoGenerated: true,
        projectId: m.projectId,
        note: `${m.mode || ""} ${m.location || ""} - ${m.agenda || ""}`.trim(),
        developers: {
          create: m.developers.map((d) => ({ developerId: d.developerId })),
        },
      },
    });
  }

  return { totalMeetings: meetings.length, alerted: alertedCount, emails: emailStats };
}

// --------------------------------------------------------------------------------
// 4. Milestones & Monthly Rollouts Scanner
// --------------------------------------------------------------------------------
export async function checkMilestonesAndRollouts() {
  const curDay = today();
  const todayDate = toDay(curDay)!;
  const in14DaysDate = toDay(addDays(curDay, 14))!;
  const in30DaysDate = toDay(addDays(curDay, 30))!;

  // Milestones approaching target or overdue
  const milestones = await db.milestone.findMany({
    where: {
      status: { not: "Done" },
      target: { lte: in14DaysDate },
    },
    include: {
      project: { select: { id: true, name: true } },
    },
  });

  // Rollouts targeted for this month or next 30 days
  const rollouts = await db.rollout.findMany({
    where: {
      targetDate: { gte: todayDate, lte: in30DaysDate },
    },
    include: {
      project: { select: { id: true, name: true } },
      company: { select: { id: true, name: true } },
    },
  });

  let processedCount = 0;
  const emailStats = emptyEmailCounts();
  const managerRecipients = await resolveRoleRecipients(["Admin", "Manager"]);

  for (const m of milestones) {
    if (!m.target) continue;
    const targetStr = dayStr(m.target);
    const isOverdue = targetStr < curDay;
    const title = isOverdue
      ? `Overdue Milestone: ${m.title} [${m.project?.name ?? "General"}]`
      : `Milestone target approaching: ${m.title} (${fmtDay(targetStr)})`;

    // Upsert auto-reminder
    await db.reminder.upsert({
      where: {
        id: (
          await db.reminder.findFirst({
            where: { sourceType: "milestone", sourceId: m.id },
            select: { id: true },
          })
        )?.id ?? "new-rem-ms-" + m.id,
      },
      update: {
        title,
        date: m.target,
        projectId: m.projectId,
      },
      create: {
        title,
        date: m.target,
        time: "09:00",
        repeat: "none",
        sourceType: "milestone",
        sourceId: m.id,
        autoGenerated: true,
        projectId: m.projectId,
        note: `Owner: ${m.owner || "Unassigned"} · Status: ${m.status}`,
      },
    });

    // Notify Admins & Managers
    await createNotificationForRoles(["Admin", "Manager"], {
      title,
      message: `Target: ${fmtDay(targetStr)}. Status: ${m.status}. ${m.note || ""}`,
      type: "milestone",
      link: `/plan?tab=milestones&edit=${m.id}`,
      priority: isOverdue ? "urgent" : "high",
      entityType: "milestone",
      entityId: m.id,
    });

    const msEmailRes = await dispatchEmailBatch(managerRecipients, {
      subject: title,
      title,
      message: `Target: ${fmtDay(targetStr)}. Status: ${m.status}.${m.note ? ` ${m.note}` : ""}`,
      category: "milestone",
      categoryLabel: "Milestone",
      priority: isOverdue ? "urgent" : "high",
      link: `/plan?tab=milestones&edit=${m.id}`,
      ctaLabel: "View Milestone",
      entityType: "milestone",
      entityId: m.id,
      meta: [
        { label: "Project", value: m.project?.name ?? "General" },
        { label: "Target", value: fmtDay(targetStr) },
        { label: "Owner", value: m.owner || "Unassigned" },
      ],
      dedupKeyFor: (rec) => `milestone:${m.id}:${curDay}:${rec.email}`,
    });
    addEmailCounts(emailStats, msEmailRes);

    processedCount++;
  }

  for (const r of rollouts) {
    if (!r.targetDate) continue;
    const targetStr = dayStr(r.targetDate);
    const title = `Project Go-Live Scheduled: ${r.project.name} at ${r.company.name}`;

    await db.reminder.upsert({
      where: {
        id: (
          await db.reminder.findFirst({
            where: { sourceType: "rollout", sourceId: r.id },
            select: { id: true },
          })
        )?.id ?? "new-rem-rollout-" + r.id,
      },
      update: {
        title,
        date: r.targetDate,
        projectId: r.projectId,
      },
      create: {
        title,
        date: r.targetDate,
        time: "09:00",
        repeat: "none",
        sourceType: "rollout",
        sourceId: r.id,
        autoGenerated: true,
        projectId: r.projectId,
        note: `Target Go-Live: ${fmtDay(targetStr)} · Owner: ${r.owner || "Team"}`,
      },
    });

    await createNotificationForRoles(["Admin", "Manager"], {
      title,
      message: `Target go-live on ${fmtDay(targetStr)}. Progress: ${r.progress ?? 0}%.`,
      type: "rollout",
      link: `/overview`,
      priority: "high",
      entityType: "rollout",
      entityId: r.id,
    });

    const roEmailRes = await dispatchEmailBatch(managerRecipients, {
      subject: title,
      title,
      message: `Target go-live on ${fmtDay(targetStr)}. Progress: ${r.progress ?? 0}%.`,
      category: "rollout",
      categoryLabel: "Rollout",
      priority: "high",
      link: `/overview`,
      ctaLabel: "View Overview",
      entityType: "rollout",
      entityId: r.id,
      meta: [
        { label: "Project", value: r.project.name },
        { label: "Company", value: r.company.name },
        { label: "Target", value: fmtDay(targetStr) },
      ],
      dedupKeyFor: (rec) => `rollout:${r.id}:${curDay}:${rec.email}`,
    });
    addEmailCounts(emailStats, roEmailRes);

    processedCount++;
  }

  if (processedCount > 0) {
    logCron("info", "Scheduled Task — Milestones & Rollouts", {
      Type: "Milestones & Rollouts",
      Milestones: milestones.length,
      Rollouts: rollouts.length,
      Processed: processedCount,
      Emails: emailStats.sent > 0 || emailStats.failed > 0 ? `${emailStats.sent} sent, ${emailStats.failed} failed` : undefined,
    });
  }

  return { milestones: milestones.length, rollouts: rollouts.length, processed: processedCount, emails: emailStats };
}

// --------------------------------------------------------------------------------
// 5. Licence Renewals & Expiring Software
// --------------------------------------------------------------------------------
export async function checkLicenceRenewals() {
  const curDay = today();
  const todayDate = toDay(curDay)!;
  const in60DaysDate = toDay(addDays(curDay, 60))!;

  // Licences renewing in next 60 days
  const licences = await db.licence.findMany({
    where: {
      renewal: { gte: todayDate, lte: in60DaysDate },
    },
    include: {
      company: { select: { name: true } },
      project: { select: { name: true } },
    },
  });

  let processedCount = 0;
  const emailStats = emptyEmailCounts();
  const managerRecipients = await resolveRoleRecipients(["Admin", "Manager"]);

  for (const l of licences) {
    if (!l.renewal) continue;
    const renewalStr = dayStr(l.renewal);
    const daysLeft = Math.ceil(
      (new Date(renewalStr).getTime() - new Date(curDay).getTime()) / (1000 * 3600 * 24)
    );

    const title = `Licence Renewal in ${daysLeft}d: ${l.software} (${l.type})`;

    await db.reminder.upsert({
      where: {
        id: (
          await db.reminder.findFirst({
            where: { sourceType: "licence", sourceId: l.id },
            select: { id: true },
          })
        )?.id ?? "new-rem-lic-" + l.id,
      },
      update: {
        title,
        date: l.renewal,
        projectId: l.projectId,
      },
      create: {
        title,
        date: l.renewal,
        time: "09:00",
        repeat: "none",
        sourceType: "licence",
        sourceId: l.id,
        autoGenerated: true,
        projectId: l.projectId,
        note: `Quantity: ${l.quantity} · Vendor: ${l.vendor || "N/A"} · Company: ${l.company?.name || "All"}`,
      },
    });

    // Notify at key thresholds: 60, 30, 15, 7, 1 days
    if ([60, 30, 15, 7, 1, 0].includes(daysLeft)) {
      await createNotificationForRoles(["Admin", "Manager"], {
        title,
        message: `Expires on ${fmtDay(renewalStr)}. Vendor: ${l.vendor || "N/A"}. Cost: ${l.cost ? `${l.currency} ${l.cost}` : "N/A"}.`,
        type: "licence",
        link: `/licences?view=${l.id}`,
        priority: daysLeft <= 15 ? "urgent" : "high",
        entityType: "licence",
        entityId: l.id,
      });

      const licEmailRes = await dispatchEmailBatch(managerRecipients, {
        subject: title,
        title,
        message: `Expires on ${fmtDay(renewalStr)}. Vendor: ${l.vendor || "N/A"}. Cost: ${l.cost ? `${l.currency} ${l.cost}` : "N/A"}.`,
        category: "licence",
        categoryLabel: "Licence Renewal",
        priority: daysLeft <= 15 ? "urgent" : "high",
        link: `/licences?view=${l.id}`,
        ctaLabel: "View Licence",
        entityType: "licence",
        entityId: l.id,
        meta: [
          { label: "Software", value: `${l.software} (${l.type})` },
          { label: "Renewal", value: `${fmtDay(renewalStr)} (${daysLeft}d left)` },
          { label: "Company", value: l.company?.name || "All" },
        ],
        dedupKeyFor: (rec) => `licence:${l.id}:${daysLeft}d:${rec.email}`,
      });
      addEmailCounts(emailStats, licEmailRes);
    }

    processedCount++;
  }

  if (processedCount > 0) {
    logCron("info", "Scheduled Task — Licence Renewals", {
      Type: "Licence Renewals",
      ExpiringLicences: licences.length,
      Processed: processedCount,
      Emails: emailStats.sent > 0 || emailStats.failed > 0 ? `${emailStats.sent} sent, ${emailStats.failed} failed` : undefined,
    });
  }

  return { licences: licences.length, processed: processedCount, emails: emailStats };
}

// --------------------------------------------------------------------------------
// 6. HCM Board Daily Standup Compliance
// --------------------------------------------------------------------------------
export async function checkStandupCompliance() {
  const cfg = await getNotifySettings();
  const curHM = nowHM();
  const curDay = today();
  const todayDate = toDay(curDay)!;
  const dayOfWeek = new Date().getDay();

  // Only run if daily updates are on and today is a configured working day
  if (!cfg.dailyOn || !cfg.days.includes(dayOfWeek)) {
    return { skipped: true, reason: "Non-working day or daily updates disabled" };
  }

  // Check if current time is at or after cutoff
  if (curHM < cfg.dailyTime) {
    return { skipped: true, reason: `Before cutoff time (${cfg.dailyTime})` };
  }

  const [developers, standups] = await Promise.all([
    db.developer.findMany({ select: { id: true, name: true } }),
    db.standup.findMany({ where: { date: todayDate }, select: { developerId: true } }),
  ]);

  const submitted = new Set(standups.map((s) => s.developerId));
  const missing = developers.filter((d) => !submitted.has(d.id));
  const emailStats = emptyEmailCounts();

  for (const dev of missing) {
    const devMessage = `Hi ${dev.name.split(" ")[0]}, please submit today's update on ERAM HCM board.`;
    await createNotificationForDeveloper(dev.id, {
      title: "Daily Update Reminder",
      message: devMessage,
      type: "standup",
      link: `/daily`,
      priority: "high",
      entityType: "standup",
      entityId: `standup-${dev.id}-${curDay}`,
    });

    const rec = await resolveDeveloperRecipient(dev.id);
    if (rec) {
      const res = await dispatchEmail({
        to: rec,
        subject: `Daily Update Reminder – ${fmtDay(curDay)}`,
        title: "Daily Update Reminder",
        message: "Please submit today's daily update on the ERAM HCM board (what you completed, your plan, and any blockers).",
        category: "standup",
        categoryLabel: "Daily Update",
        priority: "high",
        link: `/daily`,
        ctaLabel: "Submit Daily Update",
        entityType: "standup",
        entityId: `standup-${dev.id}-${curDay}`,
        meta: [
          { label: "Date", value: fmtDay(curDay) },
          { label: "Cutoff", value: cfg.dailyTime },
        ],
        dedupKey: `standup:${dev.id}:${curDay}:${rec.email}`,
      });
      emailStats[res.status]++;
    }
  }

  if (missing.length > 0) {
    await createNotificationForRoles(["Admin", "Manager"], {
      title: `${missing.length} Developers Missing Daily Updates`,
      message: missing.map((d) => d.name).join(", "),
      type: "standup",
      link: `/daily`,
      priority: "normal",
      entityType: "standup",
      entityId: `standup-summary-${curDay}`,
    });

    const managerRecipients = await resolveRoleRecipients(["Admin", "Manager"]);
    const sumRes = await dispatchEmailBatch(managerRecipients, {
      subject: `${missing.length} Developers Missing Daily Updates – ${fmtDay(curDay)}`,
      title: `${missing.length} Developers Missing Daily Updates`,
      message: `The following developers have not submitted today's update:\n${missing.map((d) => `• ${d.name}`).join("\n")}`,
      category: "standup",
      categoryLabel: "Daily Standup Summary",
      priority: "normal",
      link: `/daily`,
      ctaLabel: "View Daily Board",
      entityType: "standup",
      entityId: `standup-summary-${curDay}`,
      meta: [
        { label: "Date", value: fmtDay(curDay) },
        { label: "Missing", value: `${missing.length} of ${developers.length}` },
      ],
      dedupKeyFor: (rec) => `standup-summary:${curDay}:${rec.email}`,
    });
    addEmailCounts(emailStats, sumRes);
  }

  logCron("info", "Scheduled Task — Daily Standup Compliance", {
    Type: "Daily Standup",
    TotalDevelopers: developers.length,
    MissingCount: missing.length,
    Missing: missing.length > 0 ? missing.map((d) => d.name).join(", ") : "None",
    Emails: emailStats.sent > 0 || emailStats.failed > 0 ? `${emailStats.sent} sent, ${emailStats.failed} failed` : undefined,
  });

  return { totalDevelopers: developers.length, missing: missing.length, emails: emailStats };
}

// --------------------------------------------------------------------------------
// 7. Urgent Issues SLA & Pending Approvals
// --------------------------------------------------------------------------------
export async function checkUrgentIssuesAndApprovals() {
  const cfg = await getNotifySettings();
  const now = Date.now();

  // Urgent and High issues in open state
  const openIssues = await db.issue.findMany({
    where: {
      status: { notIn: ["resolved", "closed"] },
      priority: { in: ["Urgent", "High"] },
    },
    include: {
      assignees: { select: { developerId: true } },
      project: { select: { name: true } },
    },
  });

  let slaAlerts = 0;
  const emailStats = emptyEmailCounts();
  const managerRecipients = await resolveRoleRecipients(["Admin", "Manager"]);
  const curDay = today();

  for (const iss of openIssues) {
    const slaHours = cfg.sla[iss.priority as keyof typeof cfg.sla] ?? (iss.priority === "Urgent" ? 4 : 24);
    const deadlineMs = iss.createdAt.getTime() + slaHours * 3600 * 1000;
    const remainingHours = (deadlineMs - now) / (3600 * 1000);

    // Alert if breached or within 25% of SLA deadline
    if (remainingHours <= slaHours * 0.25) {
      const isBreached = remainingHours <= 0;
      const title = isBreached
        ? `SLA BREACHED: ${iss.priority} Issue ${iss.id}`
        : `SLA Warning: ${iss.priority} Issue ${iss.id}`;

      const msg = `${isBreached ? "SLA Breached" : `${remainingHours.toFixed(1)}h remaining`} · ${iss.title}${iss.project?.name ? ` [${iss.project.name}]` : ""}`;

      await createNotificationForRoles(["Admin", "Manager"], {
        title,
        message: msg,
        type: "issue",
        link: `/issues?view=${iss.id}`,
        priority: "urgent",
        entityType: "issue",
        entityId: iss.id,
      });

      const issueRecipients: EmailRecipient[] = [...managerRecipients];
      for (const a of iss.assignees) {
        await createNotificationForDeveloper(a.developerId, {
          title,
          message: msg,
          type: "issue",
          link: `/issues?view=${iss.id}`,
          priority: "urgent",
          entityType: "issue",
          entityId: iss.id,
        });
        const rec = await resolveDeveloperRecipient(a.developerId);
        if (rec) issueRecipients.push(rec);
      }

      const slaEmailRes = await dispatchEmailBatch(uniqueRecipients(issueRecipients), {
        subject: title,
        title,
        message: msg,
        category: "issue",
        categoryLabel: isBreached ? "SLA Breached" : "SLA Warning",
        priority: "urgent",
        link: `/issues?view=${iss.id}`,
        ctaLabel: "View Issue",
        entityType: "issue",
        entityId: iss.id,
        meta: [
          { label: "Issue", value: iss.id },
          { label: "Priority", value: iss.priority },
          { label: "Project", value: iss.project?.name ?? "" },
        ],
        dedupKeyFor: (rec) => `issue-sla:${iss.id}:${curDay}:${rec.email}`,
      });
      addEmailCounts(emailStats, slaEmailRes);

      logCron("info", `Scheduled Task — ${iss.title}`, {
        Type: "Urgent SLA",
        Priority: iss.priority,
        Status: isBreached ? "SLA Breached" : "SLA Warning",
        Project: iss.project?.name ?? undefined,
        Emails: slaEmailRes.sent > 0 || slaEmailRes.failed > 0 ? `${slaEmailRes.sent} sent, ${slaEmailRes.failed} failed` : undefined,
      });

      slaAlerts++;
    }
  }

  // Pending approvals
  const [pendingTasks, pendingIssues, pendingCRs] = await Promise.all([
    db.task.count({ where: { approvalState: "pending" } }),
    db.issue.count({ where: { approvalState: "pending", status: { notIn: ["resolved", "closed"] } } }),
    db.changeRequest.count({ where: { status: { in: ["Submitted", "Under review"] } } }),
  ]);

  const totalPending = pendingTasks + pendingIssues + pendingCRs;
  if (totalPending > 0) {
    const appMsg = `${pendingTasks} Tasks, ${pendingIssues} Issues, ${pendingCRs} Change Requests`;
    await createNotificationForRoles(["Admin", "Manager"], {
      title: `${totalPending} Items Waiting for Approval`,
      message: appMsg,
      type: "approval",
      link: `/approvals`,
      priority: "high",
      entityType: "approval",
      entityId: `approvals-${curDay}`,
    });

    const appEmailRes = await dispatchEmailBatch(managerRecipients, {
      subject: `${totalPending} Items Waiting for Approval`,
      title: `${totalPending} Items Waiting for Approval`,
      message: appMsg,
      category: "approval",
      categoryLabel: "Approvals",
      priority: "high",
      link: `/approvals`,
      ctaLabel: "Review Approvals",
      entityType: "approval",
      entityId: `approvals-${curDay}`,
      meta: [
        { label: "Tasks", value: String(pendingTasks) },
        { label: "Issues", value: String(pendingIssues) },
        { label: "Change Reqs", value: String(pendingCRs) },
      ],
      dedupKeyFor: (rec) => `approvals:${curDay}:${rec.email}`,
    });
    addEmailCounts(emailStats, appEmailRes);
  }

  return { slaAlerts, pendingApprovals: totalPending, emails: emailStats };
}

// --------------------------------------------------------------------------------
// Structured Server Logging & Cross-Process DB Lock
// --------------------------------------------------------------------------------
function formatLogLines(data: Record<string, unknown>, indent = "  "): string[] {
  const entries = Object.entries(data).filter(([, v]) => v !== undefined);
  if (entries.length === 0) return [];
  const maxKeyLen = Math.max(...entries.map(([k]) => k.length));
  const lines: string[] = [];

  for (const [key, value] of entries) {
    const label = key.padEnd(maxKeyLen, " ");
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      lines.push(`${indent}${label} :`);
      lines.push(...formatLogLines(value as Record<string, unknown>, indent + "  "));
    } else if (Array.isArray(value)) {
      lines.push(`${indent}${label} : ${value.length > 0 ? value.join(", ") : "(none)"}`);
    } else {
      lines.push(`${indent}${label} : ${String(value)}`);
    }
  }
  return lines;
}

const CRON_LOG_SEPARATOR = "------------------------------------------------------------";

export function logCron(
  level: "info" | "warn" | "error",
  title: string,
  data?: Record<string, unknown>,
  addSeparator = false
) {
  const prefix = level === "info" ? "[CRON]" : `[CRON] [${level.toUpperCase()}]`;
  const header = `[${new Date().toISOString()}] ${prefix} ${title}`;
  const details = data ? formatLogLines(data) : [];
  const parts = details.length > 0 ? [header, ...details] : [header];
  if (addSeparator) parts.push(CRON_LOG_SEPARATOR);
  const message = parts.join("\n");
  if (level === "error") console.error(message);
  else if (level === "warn") console.warn(message);
  else console.log(message);
}

const CRON_LOCK_TTL_MINUTES = 15;
const CRON_LOG_RETENTION_DAYS = 30;
const EMAIL_LOG_RETENTION_DAYS = 60;

async function acquireCronLock(job: string, ownerId: string): Promise<boolean> {
  const lockKey = `cron_lock_${job}`;
  const rows = await db.$queryRaw<Array<{ key: string }>>`
    INSERT INTO "Setting" ("key", "value", "updatedAt")
    VALUES (${lockKey}, jsonb_build_object('locked', true, 'owner', ${ownerId}), NOW())
    ON CONFLICT ("key") DO UPDATE
    SET "value" = EXCLUDED."value", "updatedAt" = NOW()
    WHERE COALESCE(("Setting"."value"->>'locked')::boolean, false) = false
       OR "Setting"."updatedAt" < NOW() - (${CRON_LOCK_TTL_MINUTES} * INTERVAL '1 minute')
    RETURNING "key"
  `;
  return rows.length > 0;
}

async function releaseCronLock(job: string, ownerId: string): Promise<void> {
  const lockKey = `cron_lock_${job}`;
  await db.$executeRaw`
    UPDATE "Setting"
    SET "value" = jsonb_build_object('locked', false, 'owner', ${ownerId}), "updatedAt" = NOW()
    WHERE "key" = ${lockKey} AND "value"->>'owner' = ${ownerId}
  `;
}

async function pruneOldCronLogs(): Promise<number> {
  const cutoff = new Date(Date.now() - CRON_LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const res = await db.cronJobLog.deleteMany({
    where: { startedAt: { lt: cutoff } },
  });
  return res.count;
}

async function pruneOldEmailLogs(): Promise<number> {
  const cutoff = new Date(Date.now() - EMAIL_LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const res = await db.emailLog.deleteMany({
    where: { createdAt: { lt: cutoff } },
  });
  return res.count;
}

// --------------------------------------------------------------------------------
// Master Runner: Run specific or all cron jobs
// --------------------------------------------------------------------------------
export async function runCron(job: "minute" | "morning" | "evening" | "monthly" | "all" = "all") {
  const ownerId = crypto.randomUUID();
  const acquired = await acquireCronLock(job, ownerId);
  if (!acquired) {
    logCron("warn", `Cron Job Skipped — "${job}"`, {
      Reason: "Lock held by another process",
    });
    return { ok: false, job, skipped: true, reason: "Cron job already in progress" };
  }

  const startedAt = new Date();
  const results: Record<string, any> = {};
  let totalProcessed = 0;

  if (job !== "minute") {
    logCron("info", `Cron Job Started — "${job}"`, {
      Job: job,
      OwnerID: ownerId,
    });
  }

  try {
    if (job === "minute" || job === "all") {
      results.reminders = await processDueReminders();
      results.meetings = await checkMeetingAlerts();
      results.urgentSLA = await checkUrgentIssuesAndApprovals();
      totalProcessed +=
        (results.reminders?.processed || 0) +
        (results.meetings?.alerted || 0) +
        (results.urgentSLA?.slaAlerts || 0);
    }

    if (job === "morning" || job === "all") {
      results.tasks = await checkTaskDeadlines();
      results.milestones = await checkMilestonesAndRollouts();
      results.licences = await checkLicenceRenewals();
      results.prunedCronLogs = await pruneOldCronLogs();
      results.prunedEmailLogs = await pruneOldEmailLogs();
      totalProcessed += (results.tasks?.created || 0) + (results.milestones?.processed || 0) + (results.licences?.processed || 0);
    }

    if (job === "evening" || job === "all") {
      results.standups = await checkStandupCompliance();
      totalProcessed += results.standups?.missing || 0;
    }

    if (job === "monthly" || job === "all") {
      results.monthlyRollouts = await checkMilestonesAndRollouts();
    }

    const finishedAt = new Date();
    const durationMs = finishedAt.getTime() - startedAt.getTime();
    const emailTotals = emptyEmailCounts();
    for (const key of ["reminders", "meetings", "urgentSLA", "tasks", "milestones", "licences", "standups", "monthlyRollouts"]) {
      if (results[key]?.emails) addEmailCounts(emailTotals, results[key].emails);
    }
    results.emails = emailTotals;

    const shouldRecordLog = job !== "minute" || totalProcessed > 0 || emailTotals.sent > 0 || emailTotals.failed > 0;

    if (shouldRecordLog) {
      await db.cronJobLog.create({
        data: {
          jobName: job,
          startedAt,
          finishedAt,
          status: "success",
          processed: totalProcessed,
          details: results,
        },
      });

      const breakdown: string[] = [];
      if ((results.reminders?.notified ?? 0) > 0) breakdown.push(`${results.reminders.notified} Reminder(s)`);
      if ((results.meetings?.alerted ?? 0) > 0) breakdown.push(`${results.meetings.alerted} Meeting Alert(s)`);
      if ((results.urgentSLA?.slaAlerts ?? 0) > 0) breakdown.push(`${results.urgentSLA.slaAlerts} SLA Alert(s)`);
      if ((results.tasks?.created ?? 0) > 0) breakdown.push(`${results.tasks.created} Task Deadline(s)`);
      if ((results.milestones?.processed ?? 0) > 0) breakdown.push(`${results.milestones.processed} Milestone/Rollout(s)`);
      if ((results.licences?.processed ?? 0) > 0) breakdown.push(`${results.licences.processed} Licence Renewal(s)`);
      if ((results.standups?.missing ?? 0) > 0) breakdown.push(`${results.standups.missing} Standup Reminder(s)`);
      if (emailTotals.sent > 0 || emailTotals.failed > 0) {
        breakdown.push(`Emails: ${emailTotals.sent} sent / ${emailTotals.failed} failed`);
      }

      logCron(
        "info",
        `Job Completed — ${job}`,
        {
          Status: `success (${durationMs}ms)`,
          Processed: totalProcessed,
          Breakdown: breakdown.length > 0 ? breakdown.join(", ") : "No items",
        },
        true
      );
    }

    return { ok: true, job, totalProcessed, durationMs, results };
  } catch (err: any) {
    const finishedAt = new Date();
    const durationMs = finishedAt.getTime() - startedAt.getTime();
    const errMsg = err?.message || String(err);

    logCron(
      "error",
      `Job Failed — ${job}`,
      {
        Status: `failed (${durationMs}ms)`,
        Processed: totalProcessed,
        Error: errMsg,
      },
      true
    );

    try {
      await db.cronJobLog.create({
        data: {
          jobName: job,
          startedAt,
          finishedAt,
          status: "failed",
          processed: totalProcessed,
          details: results,
          error: errMsg,
        },
      });
    } catch (logErr) {
      logCron("error", `Cron DB Log Write Failed — "${job}"`, { Error: String(logErr) });
    }

    try {
      await createNotificationForRoles(["Admin"], {
        title: `Cron job "${job}" failed`,
        message: errMsg.slice(0, 300),
        type: "reminder",
        link: "/admin-panel?tab=cron",
        priority: "urgent",
        entityType: "cron",
        entityId: `${job}-${startedAt.toISOString().slice(0, 10)}`,
      });
    } catch (notifyErr) {
      logCron("error", `Cron Failure Notification Failed — "${job}"`, { Error: String(notifyErr) });
    }

    return { ok: false, job, durationMs, error: errMsg, results };
  } finally {
    try {
      await releaseCronLock(job, ownerId);
    } catch (unlockErr) {
      logCron("error", `Cron Lock Release Failed — "${job}"`, { OwnerID: ownerId, Error: String(unlockErr) });
    }
  }
}

// --------------------------------------------------------------------------------
// Scheduler (node-cron)
// --------------------------------------------------------------------------------
const globalForCronScheduler = globalThis as typeof globalThis & {
  __eramCronInitialized?: boolean;
  __eramCronTasks?: ScheduledTask[];
  __eramCronStartupTimer?: ReturnType<typeof setTimeout>;
};

type ScheduledJob = "minute" | "morning" | "evening" | "monthly";

function scheduleJob(name: string, expression: string, job: ScheduledJob) {
  return cron.schedule(
    expression,
    async () => {
      try {
        await runCron(job);
      } catch (err: any) {
        logCron("error", `Scheduler Unhandled Error — "${name}"`, { Error: err?.message || String(err) });
      }
    },
    { name, noOverlap: true, timezone: CRON_TIMEZONE }
  );
}

/**
 * Starts the internal node-cron scheduler once per process.
 */
export function startCronScheduler() {
  if (globalForCronScheduler.__eramCronInitialized) return;
  globalForCronScheduler.__eramCronInitialized = true;

  logCron("info", "Cron Scheduler Initialized", {
    Timezone: CRON_TIMEZONE,
    Minute: "* * * * *",
    Morning: "30 8 * * *",
    Evening: "0 17 * * *",
    Monthly: "30 8 1 * *",
  });

  // Run initial scan on startup (after 5 seconds delay so server finishes booting)
  globalForCronScheduler.__eramCronStartupTimer = setTimeout(async () => {
    try {
      logCron("info", "Startup Check Running");
      await runCron("minute");
    } catch (e: any) {
      logCron("error", "Startup Check Failed", { Error: e?.message || String(e) });
    }
  }, 5000);

  globalForCronScheduler.__eramCronTasks = [
    scheduleJob("minute", "* * * * *", "minute"),
    scheduleJob("morning", "30 8 * * *", "morning"),
    scheduleJob("evening", "0 17 * * *", "evening"),
    scheduleJob("monthly", "30 8 1 * *", "monthly"),
  ];
}

/**
 * Stops all scheduled node-cron tasks in this process.
 */
export function stopCronScheduler() {
  if (globalForCronScheduler.__eramCronStartupTimer) {
    clearTimeout(globalForCronScheduler.__eramCronStartupTimer);
    globalForCronScheduler.__eramCronStartupTimer = undefined;
  }
  const tasks = globalForCronScheduler.__eramCronTasks ?? [];
  for (const task of tasks) {
    task.stop();
  }
  globalForCronScheduler.__eramCronTasks = [];
  globalForCronScheduler.__eramCronInitialized = false;
  logCron("info", "Cron Scheduler Stopped");
}

// --------------------------------------------------------------------------------
// Standalone Worker Entrypoint (when executed directly via `tsx src/server/cron.ts`)
// --------------------------------------------------------------------------------
const isDirectExecution =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  const envPath = path.join(process.cwd(), ".env");
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envPath);
  }

  if (!process.env.DATABASE_URL) {
    logCron("error", "Cron Worker Startup Failed", { Error: "DATABASE_URL is not set" });
    process.exit(1);
  }

  const VALID_JOBS = ["minute", "morning", "evening", "monthly", "all"] as const;
  type CronJob = (typeof VALID_JOBS)[number];

  const runArgIndex = process.argv.indexOf("--run");
  if (runArgIndex !== -1) {
    const requested = (process.argv[runArgIndex + 1] ?? "minute") as CronJob;
    const targetJob: CronJob = VALID_JOBS.includes(requested) ? requested : "minute";

    logCron("info", `One-Shot Cron Run Started — "${targetJob}"`, { Job: targetJob, PID: process.pid });
    runCron(targetJob)
      .then(async (res) => {
        logCron("info", `One-Shot Cron Run Finished — "${targetJob}"`, {
          Job: targetJob,
          OK: res.ok,
          Skipped: Boolean((res as any).skipped),
        });
        await db.$disconnect();
        process.exit(res.ok || (res as any).skipped ? 0 : 1);
      })
      .catch(async (err) => {
        logCron("error", `One-Shot Cron Run Failed — "${targetJob}"`, {
          Job: targetJob,
          Error: err?.message || String(err),
        });
        await db.$disconnect();
        process.exit(1);
      });
  } else {
    logCron("info", "Cron Worker Started", { PID: process.pid, Node: process.version });
    startCronScheduler();

    let shuttingDown = false;
    const shutdown = async (signal: string) => {
      if (shuttingDown) return;
      shuttingDown = true;
      logCron("info", "Cron Worker Shutting Down", { Signal: signal });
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
}

// Email dispatcher: recipient resolution, settings gating, DB deduplication (EmailLog),
// HTML rendering, and safe SendPulse delivery with error isolation.

import type { Role } from "@prisma/client";
import { db } from "@/lib/db";
import { getNotifySettings, type NotifySettings } from "@/lib/settings";
import { getSendPulseStatus, sendViaSendPulse } from "./sendpulse";
import { buildEmailUrl, renderNotificationEmail, type EmailPriority } from "./templates";

export type EmailCategory =
  | "reminder"
  | "meeting"
  | "task"
  | "standup"
  | "licence"
  | "milestone"
  | "rollout"
  | "issue"
  | "approval"
  | "manual"
  | "test";

export type EmailRecipient = {
  email: string;
  name: string;
};

export type DispatchEmailInput = {
  to: EmailRecipient;
  subject: string;
  title: string;
  message: string;
  category: EmailCategory;
  categoryLabel?: string;
  priority?: EmailPriority;
  link?: string;
  ctaLabel?: string;
  meta?: { label: string; value: string }[];
  entityType?: string;
  entityId?: string;
  /** Unique key guaranteeing at-most-once delivery (e.g. `reminder:<id>:<date>`). */
  dedupKey?: string;
  /** Bypass NotifySettings master/category toggles (used for Admin test emails & explicit manual sends). */
  bypassSettings?: boolean;
};

export type DispatchResult = {
  status: "sent" | "skipped" | "failed";
  providerId?: string;
  error?: string;
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return EMAIL_REGEX.test(email.trim());
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function isCategoryEnabled(cfg: NotifySettings, category: EmailCategory): boolean {
  switch (category) {
    case "reminder":
      return cfg.emailReminders;
    case "meeting":
      return cfg.emailMeetings;
    case "task":
      return cfg.emailTasks;
    case "standup":
      return cfg.emailStandups;
    case "licence":
    case "milestone":
    case "rollout":
    case "issue":
    case "approval":
      return cfg.emailAlerts;
    case "manual":
    case "test":
      return true;
  }
}

function defaultCategoryLabel(category: EmailCategory): string {
  const labels: Record<EmailCategory, string> = {
    reminder: "Reminder",
    meeting: "Meeting Alert",
    task: "Task Deadline",
    standup: "Daily Update",
    licence: "Licence Renewal",
    milestone: "Milestone",
    rollout: "Rollout",
    issue: "Issue SLA",
    approval: "Approval",
    manual: "Message",
    test: "Test Email",
  };
  return labels[category] ?? "Notification";
}

/**
 * Resolve a developer's email: checks Developer.email first,
 * then linked Account.email (so unlinked/contract developers still receive mail).
 */
export async function resolveDeveloperRecipient(developerId: string): Promise<EmailRecipient | null> {
  const dev = await db.developer.findUnique({
    where: { id: developerId },
    select: {
      name: true,
      email: true,
      account: { select: { email: true, active: true } },
    },
  });
  if (!dev) return null;

  const candidate = isValidEmail(dev.email)
    ? dev.email
    : dev.account?.active && isValidEmail(dev.account.email)
      ? dev.account.email
      : "";

  if (!candidate) return null;
  return { email: normalizeEmail(candidate), name: dev.name };
}

/** Resolve an active login account's email. */
export async function resolveAccountRecipient(accountId: string): Promise<EmailRecipient | null> {
  const acc = await db.account.findUnique({
    where: { id: accountId },
    select: { name: true, email: true, active: true },
  });
  if (!acc || !acc.active || !isValidEmail(acc.email)) return null;
  return { email: normalizeEmail(acc.email), name: acc.name };
}

/** Resolve unique active email recipients for one or more roles. */
export async function resolveRoleRecipients(roles: Role[]): Promise<EmailRecipient[]> {
  const accounts = await db.account.findMany({
    where: { role: { in: roles }, active: true },
    select: { name: true, email: true },
  });

  const seen = new Set<string>();
  const out: EmailRecipient[] = [];
  for (const acc of accounts) {
    if (!isValidEmail(acc.email)) continue;
    const key = normalizeEmail(acc.email);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ email: key, name: acc.name });
  }
  return out;
}

/** Deduplicate a list of recipients by lowercased email address. */
export function uniqueRecipients(list: (EmailRecipient | null | undefined)[]): EmailRecipient[] {
  const seen = new Set<string>();
  const out: EmailRecipient[] = [];
  for (const r of list) {
    if (!r || !isValidEmail(r.email)) continue;
    const email = normalizeEmail(r.email);
    if (seen.has(email)) continue;
    seen.add(email);
    out.push({ email, name: r.name || email });
  }
  return out;
}

async function safeRecordLog(data: {
  dedupKey?: string;
  toEmail: string;
  toName: string;
  subject: string;
  category: EmailCategory;
  entityType?: string;
  entityId?: string;
  status: "sent" | "failed" | "skipped";
  providerId?: string;
  error?: string;
}): Promise<void> {
  try {
    await db.emailLog.create({
      data: {
        dedupKey: data.dedupKey ?? null,
        toEmail: data.toEmail,
        toName: data.toName,
        subject: data.subject.slice(0, 300),
        category: data.category,
        entityType: data.entityType ?? null,
        entityId: data.entityId ?? null,
        status: data.status,
        providerId: data.providerId ?? null,
        error: data.error ? data.error.slice(0, 1000) : null,
      },
    });
  } catch (err: unknown) {
    // Ignore duplicate key races cleanly (P2002)
    const code = (err as { code?: string })?.code;
    if (code !== "P2002") {
      console.error("[EMAIL] Failed to write EmailLog:", err);
    }
  }
}

/**
 * Dispatch a single email safely through SendPulse with deduplication & EmailLog tracking.
 * Never throws unhandled errors into callers or cron jobs.
 */
export async function dispatchEmail(input: DispatchEmailInput): Promise<DispatchResult> {
  const toEmail = normalizeEmail(input.to.email);
  const toName = input.to.name || toEmail;

  if (!isValidEmail(toEmail)) {
    return { status: "skipped", error: "Invalid email address" };
  }

  // 1. Check SendPulse env flag & configuration
  const spStatus = getSendPulseStatus();
  if (!spStatus.envEnabled && !input.bypassSettings) {
    return { status: "skipped", error: "SENDPULSE_ENABLED is not true" };
  }
  if (!spStatus.configured) {
    return { status: "skipped", error: `Missing env vars: ${spStatus.missing.join(", ")}` };
  }

  // 2. Check Admin NotifySettings toggles
  const cfg = await getNotifySettings();
  if (!input.bypassSettings) {
    if (!cfg.emailEnabled) {
      return { status: "skipped", error: "Email delivery disabled in settings" };
    }
    if (!isCategoryEnabled(cfg, input.category)) {
      return { status: "skipped", error: `Category "${input.category}" email disabled` };
    }
  }

  // 3. Deduplication check via EmailLog.dedupKey
  if (input.dedupKey) {
    try {
      const existing = await db.emailLog.findUnique({
        where: { dedupKey: input.dedupKey },
        select: { id: true, status: true },
      });
      if (existing) {
        return { status: "skipped", error: `Already logged (${existing.status})` };
      }
    } catch (err) {
      console.error("[EMAIL] Dedup lookup error:", err);
    }
  }

  // 4. Render branded HTML + plain-text email
  const ctaUrl = buildEmailUrl(cfg.link || process.env.APP_URL || "", input.link);
  const { html, text } = renderNotificationEmail({
    title: input.title,
    message: input.message,
    categoryLabel: input.categoryLabel ?? defaultCategoryLabel(input.category),
    priority: input.priority ?? "normal",
    recipientName: toName,
    ctaUrl,
    ctaLabel: input.ctaLabel,
    meta: input.meta,
  });

  const replyToEmail = isValidEmail(cfg.replyToEmail)
    ? cfg.replyToEmail.trim()
    : isValidEmail(cfg.managerEmail)
      ? cfg.managerEmail.trim()
      : "";

  // 5. Send via SendPulse REST API
  const res = await sendViaSendPulse({
    to: [{ email: toEmail, name: toName }],
    subject: input.subject,
    html,
    text,
    replyTo: replyToEmail
      ? { email: replyToEmail, name: cfg.managerName || spStatus.fromName }
      : undefined,
  });

  if (!res.ok) {
    const status = res.skipped ? "skipped" : "failed";
    await safeRecordLog({
      dedupKey: status === "failed" ? undefined : input.dedupKey,
      toEmail,
      toName,
      subject: input.subject,
      category: input.category,
      entityType: input.entityType,
      entityId: input.entityId,
      status,
      error: res.error,
    });
    return { status, error: res.error };
  }

  await safeRecordLog({
    dedupKey: input.dedupKey,
    toEmail,
    toName,
    subject: input.subject,
    category: input.category,
    entityType: input.entityType,
    entityId: input.entityId,
    status: "sent",
    providerId: res.providerId,
  });

  return { status: "sent", providerId: res.providerId };
}

/**
 * Dispatch the same notification to multiple recipients with error isolation.
 * Returns summary counts suitable for CronJobLog.
 */
export async function dispatchEmailBatch(
  recipients: EmailRecipient[],
  params: Omit<DispatchEmailInput, "to" | "dedupKey"> & {
    dedupKeyFor?: (recipient: EmailRecipient) => string | undefined;
  }
): Promise<{ sent: number; skipped: number; failed: number }> {
  const unique = uniqueRecipients(recipients);
  const counts = { sent: 0, skipped: 0, failed: 0 };

  for (const recipient of unique) {
    const result = await dispatchEmail({
      ...params,
      to: recipient,
      dedupKey: params.dedupKeyFor ? params.dedupKeyFor(recipient) : undefined,
    });
    counts[result.status]++;
  }

  return counts;
}

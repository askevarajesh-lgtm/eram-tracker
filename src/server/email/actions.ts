"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { fail, type ActionResult } from "@/lib/action";
import { audit } from "@/lib/audit";
import { canManage, isAdmin } from "@/lib/permissions";
import { requireViewer } from "@/lib/session";
import { dispatchEmail, isValidEmail } from "./dispatcher";
import { getSendPulseStatus } from "./sendpulse";

export async function sendTestEmail(toEmailRaw: string): Promise<ActionResult<{ providerId?: string }>> {
  const viewer = await requireViewer();
  if (!isAdmin(viewer)) return fail("Only admins can send test emails.");

  const toEmail = toEmailRaw.trim().toLowerCase();
  if (!isValidEmail(toEmail)) return fail("Please enter a valid recipient email address.");

  const status = getSendPulseStatus();
  if (!status.configured) {
    return fail(`SendPulse is missing environment variables: ${status.missing.join(", ")}`);
  }

  const res = await dispatchEmail({
    to: { email: toEmail, name: viewer.name || toEmail },
    subject: "ERAM HCM Tracker — SendPulse Test Email",
    title: "SendPulse Email Delivery Works!",
    message:
      "This is a test email sent from Admin Panel → Notifications to verify your SendPulse REST API credentials and sender configuration.",
    category: "test",
    categoryLabel: "Test Email",
    priority: "normal",
    link: "/admin-panel?tab=notify",
    ctaLabel: "Open Admin Panel",
    meta: [
      { label: "Triggered By", value: viewer.name || viewer.email },
      { label: "From", value: `${status.fromName} <${status.fromEmail}>` },
      { label: "Sent At", value: new Date().toLocaleString("en-GB") },
    ],
    bypassSettings: true,
  });

  if (res.status === "sent") {
    await audit(db, viewer, "note", "email", "", `Test email sent to ${toEmail}`);
    revalidatePath("/admin-panel");
    return { ok: true, data: { providerId: res.providerId } };
  }

  return fail(res.error || "Failed to send test email via SendPulse.");
}

const composedEmailSchema = z.object({
  label: z.string().max(120).optional(),
  recipients: z
    .array(
      z.object({
        email: z.string().email().max(200),
        name: z.string().max(120),
        subject: z.string().min(1).max(300),
        message: z.string().min(1).max(6000),
      })
    )
    .min(1)
    .max(50),
});

export type ComposedEmailInput = z.input<typeof composedEmailSchema>;

export async function sendComposedEmail(
  raw: ComposedEmailInput
): Promise<ActionResult<{ sent: number; failed: number; skipped: number; firstError?: string }>> {
  const viewer = await requireViewer();
  if (!canManage(viewer)) return fail("Only admins and managers can send emails directly.");

  const parsed = composedEmailSchema.safeParse(raw);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message || "Invalid email payload.");

  const status = getSendPulseStatus();
  if (!status.configured) {
    return fail(`SendPulse is not configured (missing: ${status.missing.join(", ")}). Use the mail app button instead.`);
  }

  let sent = 0;
  let failed = 0;
  let skipped = 0;
  let firstError: string | undefined;

  for (const r of parsed.data.recipients) {
    const res = await dispatchEmail({
      to: { email: r.email, name: r.name },
      subject: r.subject,
      title: r.subject,
      message: r.message,
      category: "manual",
      categoryLabel: parsed.data.label || "Message",
      priority: "normal",
      ctaLabel: "Open ERAM HCM Tracker",
      bypassSettings: true,
    });

    if (res.status === "sent") {
      sent++;
    } else if (res.status === "failed") {
      failed++;
      if (!firstError && res.error) firstError = res.error;
    } else {
      skipped++;
      if (!firstError && res.error) firstError = res.error;
    }
  }

  const who =
    parsed.data.recipients.length === 1
      ? parsed.data.recipients[0].name || parsed.data.recipients[0].email
      : `${parsed.data.recipients.length} recipients`;
  await audit(
    db,
    viewer,
    "note",
    "message",
    "",
    `SendPulse email to ${who} (${sent} sent, ${failed} failed): ${parsed.data.label || parsed.data.recipients[0].subject}`
  );
  revalidatePath("/admin-panel");

  if (sent === 0 && failed > 0) {
    return fail(firstError || "Failed to send email via SendPulse.");
  }

  return { ok: true, data: { sent, failed, skipped, firstError } };
}

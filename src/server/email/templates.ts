// HTML + plain-text email renderer for ERAM HCM Tracker notifications.

export type EmailPriority = "urgent" | "high" | "normal";

export type NotificationEmailInput = {
  title: string;
  message: string;
  categoryLabel?: string;
  priority?: EmailPriority;
  recipientName?: string;
  ctaUrl?: string;
  ctaLabel?: string;
  meta?: { label: string; value: string }[];
  footerNote?: string;
};

function escapeHtml(value: string): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function priorityStyle(priority: EmailPriority): { label: string; bg: string; fg: string; border: string } {
  switch (priority) {
    case "urgent":
      return { label: "URGENT", bg: "#FEF2F2", fg: "#B91C1C", border: "#FECACA" };
    case "high":
      return { label: "HIGH", bg: "#FFFBEB", fg: "#B45309", border: "#FDE68A" };
    default:
      return { label: "NORMAL", bg: "#F0FDFA", fg: "#0F766E", border: "#99F6E4" };
  }
}

/** Combine configured tracker base URL with a relative path like /tasks?view=123. */
export function buildEmailUrl(baseUrl: string, relativeOrAbsoluteLink?: string): string {
  const link = (relativeOrAbsoluteLink ?? "").trim();
  if (!link) return (baseUrl ?? "").trim();
  if (/^https?:\/\//i.test(link)) return link;
  const base = (baseUrl ?? "").trim().replace(/\/+$/, "");
  if (!base) return "";
  const path = link.startsWith("/") ? link : `/${link}`;
  return `${base}${path}`;
}

export function renderNotificationEmail(input: NotificationEmailInput): { html: string; text: string } {
  const priority = input.priority ?? "normal";
  const badge = priorityStyle(priority);
  const categoryLabel = (input.categoryLabel ?? "Reminder").trim();
  const safeTitle = escapeHtml(input.title);
  const safeMessage = escapeHtml(input.message).replace(/\r?\n/g, "<br/>");
  const firstName = input.recipientName ? input.recipientName.trim().split(/\s+/)[0] : "";
  const greeting = firstName ? `Hi ${escapeHtml(firstName)},` : "";
  const ctaUrl = input.ctaUrl ? escapeHtml(input.ctaUrl) : "";
  const ctaLabel = escapeHtml(input.ctaLabel ?? "Open in ERAM HCM Tracker");
  const metaRows = (input.meta ?? []).filter((m) => m.value && m.value.trim().length > 0);
  const footerNote = escapeHtml(
    input.footerNote ?? "You received this email from ERAM HCM Business Tools Tracker."
  );

  const metaHtml = metaRows.length
    ? `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:18px 0 0;border:1px solid #E2E8F0;border-radius:8px;border-collapse:separate;background:#F8FAFC;">
        ${metaRows
          .map(
            (m, i) => `<tr>
              <td style="padding:9px 12px;font-size:12px;font-weight:600;color:#64748B;width:120px;${i > 0 ? "border-top:1px solid #E2E8F0;" : ""}">${escapeHtml(m.label)}</td>
              <td style="padding:9px 12px;font-size:13px;color:#0F172A;${i > 0 ? "border-top:1px solid #E2E8F0;" : ""}">${escapeHtml(m.value)}</td>
            </tr>`
          )
          .join("")}
      </table>`
    : "";

  const ctaHtml = ctaUrl
    ? `<div style="margin:24px 0 4px;">
        <a href="${ctaUrl}" target="_blank" rel="noopener noreferrer"
           style="display:inline-block;padding:11px 20px;background:#0F766E;color:#FFFFFF;font-size:14px;font-weight:600;text-decoration:none;border-radius:8px;">
          ${ctaLabel}
        </a>
      </div>`
    : "";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${safeTitle}</title>
</head>
<body style="margin:0;padding:0;background:#F1F5F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#F1F5F9;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:580px;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="background:#0B1F2A;padding:18px 24px;">
              <span style="font-size:15px;font-weight:700;letter-spacing:0.04em;color:#FFFFFF;">ERAM HCM</span>
              <span style="display:inline-block;margin-left:8px;padding:2px 8px;border-radius:999px;background:#14B8A6;color:#0B1F2A;font-size:10px;font-weight:700;letter-spacing:0.06em;vertical-align:middle;">TRACKER</span>
            </td>
          </tr>
          <tr>
            <td style="padding:24px;">
              <div style="margin-bottom:14px;">
                <span style="display:inline-block;padding:3px 9px;border-radius:999px;background:#F1F5F9;color:#334155;font-size:11px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;margin-right:6px;">
                  ${escapeHtml(categoryLabel)}
                </span>
                ${
                  priority !== "normal"
                    ? `<span style="display:inline-block;padding:3px 9px;border-radius:999px;background:${badge.bg};color:${badge.fg};border:1px solid ${badge.border};font-size:11px;font-weight:700;letter-spacing:0.04em;">
                        ${badge.label}
                      </span>`
                    : ""
                }
              </div>
              <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;font-weight:700;color:#0F172A;">${safeTitle}</h1>
              ${greeting ? `<p style="margin:0 0 10px;font-size:14px;line-height:1.6;color:#334155;">${greeting}</p>` : ""}
              <p style="margin:0;font-size:14px;line-height:1.6;color:#334155;">${safeMessage}</p>
              ${metaHtml}
              ${ctaHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:14px 24px;border-top:1px solid #E2E8F0;background:#F8FAFC;font-size:12px;color:#64748B;">
              ${footerNote}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textLines: string[] = [
    `ERAM HCM TRACKER — ${categoryLabel.toUpperCase()}${priority !== "normal" ? ` [${badge.label}]` : ""}`,
    "",
    input.title,
    "",
  ];
  if (firstName) textLines.push(`Hi ${firstName},`, "");
  textLines.push(input.message);
  if (metaRows.length) {
    textLines.push("");
    for (const m of metaRows) textLines.push(`${m.label}: ${m.value}`);
  }
  if (input.ctaUrl) {
    textLines.push("", `${input.ctaLabel ?? "Open in ERAM HCM Tracker"}: ${input.ctaUrl}`);
  }
  textLines.push("", "---", input.footerNote ?? "Sent by ERAM HCM Business Tools Tracker.");

  return { html, text: textLines.join("\n") };
}

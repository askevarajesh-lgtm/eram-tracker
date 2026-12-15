"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Edit2, MailCheck, Save, Send, X } from "lucide-react";
import { saveNotifySettings } from "@/server/work";
import { sendTestEmail } from "@/server/email/actions";
import type { NotifySettings } from "@/lib/settings-defaults";
import { Chip } from "@/components/ui/Chip";
import { toast } from "@/components/ui/Toaster";
import { AntCheckbox, AntInput, AntTable, type ColumnsType } from "@/components/ui/antd";

export type EmailLogDTO = {
  id: string;
  toEmail: string;
  toName: string;
  subject: string;
  category: string;
  status: string;
  error: string | null;
  createdAt: string;
};

export type EmailStatusDTO = {
  envEnabled: boolean;
  configured: boolean;
  ready: boolean;
  fromEmail: string;
  fromName: string;
  missing: string[];
};

type Props = {
  notify: NotifySettings;
  onNotifyUpdated: (next: NotifySettings) => void;
  emailStatus: EmailStatusDTO;
  emailLogs: EmailLogDTO[];
  defaultTestEmail: string;
};

const cardStyle: React.CSSProperties = {
  background: "var(--surface)",
  border: "1px solid var(--line)",
  borderRadius: "var(--rl)",
  boxShadow: "var(--sh)",
  overflow: "hidden",
};

const cardHeaderStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 12,
  padding: "14px 18px",
  borderBottom: "1px solid var(--line)",
  background: "var(--surface)",
  flexWrap: "wrap",
};

const iconBadgeStyle: React.CSSProperties = {
  width: 34,
  height: 34,
  borderRadius: 9,
  background: "var(--accent-soft)",
  color: "var(--accent)",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
};

const detailLabelStyle: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 600,
  textTransform: "uppercase",
  letterSpacing: "0.05em",
  color: "var(--muted)",
  marginBottom: 4,
};

const pillStyle: React.CSSProperties = {
  display: "inline-flex",
  gap: 5,
  alignItems: "center",
  padding: "6px 10px",
  border: "1px solid var(--line2)",
  borderRadius: 8,
  cursor: "pointer",
  color: "var(--fg)",
  fontSize: 13,
};

const CATEGORY_LABELS: [keyof Pick<NotifySettings, "emailReminders" | "emailMeetings" | "emailTasks" | "emailStandups" | "emailAlerts">, string][] = [
  ["emailReminders", "Reminders"],
  ["emailMeetings", "Meetings"],
  ["emailTasks", "Task deadlines"],
  ["emailStandups", "Daily standups"],
  ["emailAlerts", "SLA / Approvals / Licences / Milestones"],
];

function fmtTimestamp(iso: string) {
  try {
    return new Date(iso).toLocaleString("en-GB", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function EmailDeliveryCard({ notify, onNotifyUpdated, emailStatus, emailLogs, defaultTestEmail }: Props) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [testing, startTest] = useTransition();
  const [editing, setEditing] = useState(false);
  const [testEmail, setTestEmail] = useState(defaultTestEmail || notify.managerEmail || "");

  const [draft, setDraft] = useState({
    emailEnabled: notify.emailEnabled,
    emailReminders: notify.emailReminders,
    emailMeetings: notify.emailMeetings,
    emailTasks: notify.emailTasks,
    emailStandups: notify.emailStandups,
    emailAlerts: notify.emailAlerts,
    replyToEmail: notify.replyToEmail,
  });

  const openEdit = () => {
    setDraft({
      emailEnabled: notify.emailEnabled,
      emailReminders: notify.emailReminders,
      emailMeetings: notify.emailMeetings,
      emailTasks: notify.emailTasks,
      emailStandups: notify.emailStandups,
      emailAlerts: notify.emailAlerts,
      replyToEmail: notify.replyToEmail,
    });
    setEditing(true);
  };

  const saveEmailSettings = () => {
    const next: NotifySettings = { ...notify, ...draft };
    start(async () => {
      const r = await saveNotifySettings({
        ...next,
        approvalPriorities: next.approvalPriorities as ("Urgent" | "High" | "Normal")[],
        templates: Object.fromEntries(
          Object.entries(next.templates).map(([k, t]) => [k, { subject: t.subject, body: t.body }])
        ),
      });
      if (r.ok) {
        onNotifyUpdated(next);
        setEditing(false);
        toast("Email delivery settings saved");
      } else {
        toast(r.error);
      }
    });
  };

  const handleSendTest = () => {
    const target = testEmail.trim();
    if (!target) {
      toast("Enter an email address first");
      return;
    }
    startTest(async () => {
      const r = await sendTestEmail(target);
      if (r.ok) {
        toast(`Test email sent to ${target}`);
        router.refresh();
      } else {
        toast(r.error);
        router.refresh();
      }
    });
  };

  const statusChip = emailStatus.ready ? (
    <Chip color="var(--ok)" dot>SendPulse ready</Chip>
  ) : !emailStatus.configured ? (
    <Chip color="var(--bad)" dot>Missing env vars</Chip>
  ) : (
    <Chip color="var(--warn)" dot>Env disabled</Chip>
  );

  const columns: ColumnsType<EmailLogDTO> = [
    {
      title: "Time",
      dataIndex: "createdAt",
      key: "createdAt",
      width: 130,
      render: (v: string) => <span className="muted" style={{ fontSize: 12 }}>{fmtTimestamp(v)}</span>,
    },
    {
      title: "Recipient",
      dataIndex: "toEmail",
      key: "toEmail",
      render: (email: string, row: EmailLogDTO) => (
        <div style={{ display: "flex", flexDirection: "column" }}>
          <span style={{ fontSize: 12.5, fontWeight: 500, color: "var(--fg)" }}>{email}</span>
          {row.toName && row.toName !== email && (
            <span className="muted" style={{ fontSize: 11 }}>{row.toName}</span>
          )}
        </div>
      ),
    },
    {
      title: "Subject",
      dataIndex: "subject",
      key: "subject",
      render: (subject: string) => (
        <span style={{ fontSize: 12.5, color: "var(--fg)" }}>{subject}</span>
      ),
    },
    {
      title: "Type",
      dataIndex: "category",
      key: "category",
      width: 100,
      render: (cat: string) => <Chip color="var(--info)">{cat}</Chip>,
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      width: 100,
      render: (status: string, row: EmailLogDTO) => {
        const color = status === "sent" ? "var(--ok)" : status === "failed" ? "var(--bad)" : "var(--hold)";
        return (
          <span title={row.error || undefined}>
            <Chip color={color} dot>{status}</Chip>
          </span>
        );
      },
    },
  ];

  return (
    <section style={{ ...cardStyle, marginTop: 18 }}>
      <div style={cardHeaderStyle}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          <span style={iconBadgeStyle}>
            <MailCheck size={16} />
          </span>
          <div>
            <h2 style={{ margin: 0, font: "700 15px var(--display)", color: "var(--fg)" }}>
              Email delivery (SendPulse)
            </h2>
            <p className="muted" style={{ margin: "2px 0 0", fontSize: 12 }}>
              Automated reminder & scheduled notification emails via SendPulse REST API
            </p>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {statusChip}
          {!editing ? (
            <button className="btn" type="button" onClick={openEdit} style={{ padding: "6px 11px", fontSize: 12.5 }}>
              <Edit2 size={13} />
              <span>Edit</span>
            </button>
          ) : (
            <div style={{ display: "flex", gap: 6 }}>
              <button
                className="btn"
                type="button"
                disabled={busy}
                onClick={() => setEditing(false)}
                style={{ padding: "6px 11px", fontSize: 12.5 }}
              >
                <X size={13} />
                <span>Cancel</span>
              </button>
              <button
                className="btn primary"
                type="button"
                disabled={busy}
                onClick={saveEmailSettings}
                style={{ padding: "6px 11px", fontSize: 12.5 }}
              >
                <Save size={13} />
                <span>{busy ? "Saving…" : "Save"}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      <div style={{ padding: "16px 18px", display: "flex", flexDirection: "column", gap: 16 }}>
        {!emailStatus.configured && (
          <div
            style={{
              padding: "10px 12px",
              borderRadius: 8,
              border: "1px solid var(--bad)",
              background: "var(--sunk)",
              fontSize: 12.5,
              color: "var(--fg)",
            }}
          >
            Add these environment variables to enable SendPulse:{" "}
            <span className="mono">{emailStatus.missing.join(", ")}</span>
          </div>
        )}

        {emailStatus.configured && !emailStatus.envEnabled && (
          <div
            style={{
              padding: "10px 12px",
              borderRadius: 8,
              border: "1px solid var(--warn)",
              background: "var(--sunk)",
              fontSize: 12.5,
              color: "var(--fg)",
            }}
          >
            Credentials are configured. Set <span className="mono">SENDPULSE_ENABLED=true</span> in{" "}
            <span className="mono">.env</span> (and restart) to allow automated cron emails. Test emails work right away.
          </div>
        )}

        {!editing ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
            <div>
              <div style={detailLabelStyle}>Master switch</div>
              <Chip color={notify.emailEnabled ? "var(--ok)" : "var(--hold)"} dot>
                {notify.emailEnabled ? "Emails enabled" : "Emails paused"}
              </Chip>
            </div>
            <div>
              <div style={detailLabelStyle}>Sender</div>
              <div style={{ fontSize: 13, color: "var(--fg)", fontWeight: 500 }}>
                {emailStatus.fromEmail ? `${emailStatus.fromName} <${emailStatus.fromEmail}>` : "Not configured"}
              </div>
            </div>
            <div>
              <div style={detailLabelStyle}>Reply-To</div>
              <div style={{ fontSize: 13, color: "var(--fg)", fontWeight: 500 }}>
                {notify.replyToEmail || notify.managerEmail || (
                  <span className="muted" style={{ fontStyle: "italic", fontWeight: 400 }}>Not set</span>
                )}
              </div>
            </div>
            <div style={{ gridColumn: "1 / -1" }}>
              <div style={detailLabelStyle}>Enabled categories</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {CATEGORY_LABELS.map(([key, label]) => (
                  <Chip key={key} color={notify[key] ? "var(--ok)" : "var(--hold)"} dot>
                    {label}
                  </Chip>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="form">
            <label className="field full" style={{ flexDirection: "row", gap: 8, alignItems: "center", color: "var(--fg)", fontSize: 14 }}>
              <AntCheckbox
                checked={draft.emailEnabled}
                onChange={(e) => setDraft((d) => ({ ...d, emailEnabled: e.target.checked }))}
              >
                Enable automated email delivery for reminders & scheduled alerts
              </AntCheckbox>
            </label>
            <div className="field full">
              <label>Email categories</label>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {CATEGORY_LABELS.map(([key, label]) => (
                  <label key={key} style={pillStyle}>
                    <AntCheckbox
                      checked={draft[key]}
                      onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.checked }))}
                    >
                      {label}
                    </AntCheckbox>
                  </label>
                ))}
              </div>
            </div>
            <div className="field full">
              <label htmlFor="sp_reply">Reply-To email (optional, defaults to Manager email)</label>
              <AntInput
                id="sp_reply"
                type="email"
                value={draft.replyToEmail}
                placeholder="manager@eramhcm.com"
                onChange={(e) => setDraft((d) => ({ ...d, replyToEmail: e.target.value }))}
              />
            </div>
          </div>
        )}

        {/* Test Email Row */}
        <div
          style={{
            paddingTop: 14,
            borderTop: "1px solid var(--line)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, color: "var(--fg)" }}>Send test email</div>
            <div className="muted" style={{ fontSize: 12 }}>
              Verifies SendPulse credentials and logs the result below.
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <AntInput
              type="email"
              value={testEmail}
              placeholder="you@eramhcm.com"
              onChange={(e) => setTestEmail(e.target.value)}
              style={{ minWidth: 220, fontSize: 13 }}
            />
            <button
              className="btn primary"
              type="button"
              disabled={testing || !emailStatus.configured}
              onClick={handleSendTest}
            >
              <Send size={14} />
              <span>{testing ? "Sending…" : "Send test email"}</span>
            </button>
          </div>
        </div>

        {/* Recent Email Log Table */}
        <div style={{ borderTop: "1px solid var(--line)", paddingTop: 14 }}>
          <div style={{ ...detailLabelStyle, marginBottom: 8 }}>Recent email log (last 20)</div>
          <AntTable
            dataSource={emailLogs}
            columns={columns}
            rowKey="id"
            scroll={{ x: "max-content" }}
            pagination={false}
            emptyTitle="No emails logged yet"
            emptyDescription="Sent, skipped, and failed email deliveries will appear here."
          />
        </div>
      </div>
    </section>
  );
}

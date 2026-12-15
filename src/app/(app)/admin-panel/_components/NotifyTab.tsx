"use client";
import { useMemo, useState, useTransition } from "react";
import {
  Bell,
  Clock,
  Edit2,
  Eye,
  FileText,
  Mail,
  MessageSquare,
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldCheck,
  UserCog,
  Users,
  X,
} from "lucide-react";
import { saveDeveloperContact, saveNotifySettings } from "@/server/work";
import { TEMPLATE_DEFAULTS, WEEKDAYS, type NotifySettings, type TemplateKey } from "@/lib/settings-defaults";
import { Chip } from "@/components/ui/Chip";
import { Panel } from "@/components/ui/Panel";
import { RecordActions } from "@/components/ui/RecordActions";
import { RecordDetailModal } from "@/components/ui/RecordDetailModal";
import { confirmAction } from "@/components/ui/ConfirmCloseModal";
import { toast } from "@/components/ui/Toaster";
import { useCompose } from "@/components/shared/compose/Compose";
import { EmailDeliveryCard, type EmailLogDTO, type EmailStatusDTO } from "./EmailDeliveryCard";
import { AntCheckbox, AntInput, AntTable, AntTextArea, AntTimePicker, type ColumnsType } from "@/components/ui/antd";

type DevContact = { id: string; name: string; email: string; whatsapp: string };

type Props = {
  notify: NotifySettings;
  developers: DevContact[];
  emailStatus?: EmailStatusDTO;
  emailLogs?: EmailLogDTO[];
  defaultTestEmail?: string;
};

const PLACEHOLDERS = ["{name}", "{date}", "{items}", "{overdue}", "{item}", "{project}", "{due}", "{summary}", "{link}"];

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

const cardTitleWrapStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  minWidth: 0,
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

const cardBodyStyle: React.CSSProperties = {
  padding: "16px 18px",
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

const detailLabelStyle: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 600,
  textTransform: "uppercase",
  letterSpacing: "0.05em",
  color: "var(--muted)",
  marginBottom: 4,
};

const detailValueStyle: React.CSSProperties = {
  fontSize: 13.5,
  color: "var(--fg)",
  fontWeight: 500,
  wordBreak: "break-word",
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? "")
    .join("");
}

function formatTime12h(hhmm: string) {
  if (!hhmm || !hhmm.includes(":")) return hhmm || "Not set";
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 || 12;
  return `${String(h12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function NotifyTab({ notify, developers, emailStatus, emailLogs = [], defaultTestEmail = "" }: Props) {
  const compose = useCompose();
  const [f, setF] = useState<NotifySettings>(notify);
  const [devRows, setDevRows] = useState<DevContact[]>(developers);
  const [devQuery, setDevQuery] = useState("");
  const [busy, start] = useTransition();

  // Developer contact View/Edit modals
  const [viewingDev, setViewingDev] = useState<DevContact | null>(null);
  const [editingDev, setEditingDev] = useState<DevContact | null>(null);
  const [devDraft, setDevDraft] = useState<{ email: string; whatsapp: string }>({ email: "", whatsapp: "" });

  // Manager / sender section View/Edit toggle
  const [editingManager, setEditingManager] = useState(false);
  const [managerDraft, setManagerDraft] = useState({
    managerName: notify.managerName,
    managerEmail: notify.managerEmail,
    managerWa: notify.managerWa,
    link: notify.link,
  });

  // Automatic reminders section View/Edit toggle
  const [editingReminders, setEditingReminders] = useState(false);
  const [remindersDraft, setRemindersDraft] = useState({
    dailyOn: notify.dailyOn,
    dailyTime: notify.dailyTime,
    days: notify.days,
    approvalPriorities: notify.approvalPriorities,
    approveDevTasks: notify.approveDevTasks,
    sla: notify.sla,
    overdueOn: notify.overdueOn,
  });

  // Message template View/Edit modals
  const [viewingTpl, setViewingTpl] = useState<TemplateKey | null>(null);
  const [editingTpl, setEditingTpl] = useState<TemplateKey | null>(null);
  const [tplDraft, setTplDraft] = useState<{ subject: string; body: string }>({ subject: "", body: "" });

  const persistNotify = (next: NotifySettings, successMsg = "Notification settings saved", onDone?: () => void) => {
    start(async () => {
      const r = await saveNotifySettings({
        ...next,
        approvalPriorities: next.approvalPriorities as ("Urgent" | "High" | "Normal")[],
        templates: Object.fromEntries(
          Object.entries(next.templates).map(([k, t]) => [k, { subject: t.subject, body: t.body }])
        ),
      });
      if (r.ok) {
        setF(next);
        toast(successMsg);
        onDone?.();
      } else {
        toast(r.error);
      }
    });
  };

  const openEditDev = (d: DevContact) => {
    setDevDraft({ email: d.email, whatsapp: d.whatsapp });
    setEditingDev(d);
  };

  const saveDevModal = () => {
    if (!editingDev) return;
    const nextEmail = devDraft.email.trim();
    const nextWa = devDraft.whatsapp.trim();
    const emailChanged = nextEmail !== editingDev.email;
    const waChanged = nextWa !== editingDev.whatsapp;
    if (!emailChanged && !waChanged) {
      setEditingDev(null);
      return;
    }
    start(async () => {
      if (emailChanged) {
        const r = await saveDeveloperContact(editingDev.id, "email", nextEmail);
        if (!r.ok) {
          toast(r.error);
          return;
        }
      }
      if (waChanged) {
        const r = await saveDeveloperContact(editingDev.id, "whatsapp", nextWa);
        if (!r.ok) {
          toast(r.error);
          return;
        }
      }
      setDevRows(prev =>
        prev.map(row => (row.id === editingDev.id ? { ...row, email: nextEmail, whatsapp: nextWa } : row))
      );
      toast("Contact saved");
      setEditingDev(null);
    });
  };

  const openEditManager = () => {
    setManagerDraft({
      managerName: f.managerName,
      managerEmail: f.managerEmail,
      managerWa: f.managerWa,
      link: f.link,
    });
    setEditingManager(true);
  };

  const saveManager = () => {
    const next: NotifySettings = { ...f, ...managerDraft };
    persistNotify(next, "Manager / sender settings saved", () => setEditingManager(false));
  };

  const openEditReminders = () => {
    setRemindersDraft({
      dailyOn: f.dailyOn,
      dailyTime: f.dailyTime,
      days: [...f.days],
      approvalPriorities: [...f.approvalPriorities],
      approveDevTasks: f.approveDevTasks,
      sla: { ...f.sla },
      overdueOn: f.overdueOn,
    });
    setEditingReminders(true);
  };

  const saveReminders = () => {
    const next: NotifySettings = { ...f, ...remindersDraft };
    persistNotify(next, "Reminder settings saved", () => setEditingReminders(false));
  };

  const openEditTpl = (k: TemplateKey) => {
    setTplDraft({ subject: f.templates[k].subject, body: f.templates[k].body });
    setEditingTpl(k);
  };

  const saveTplModal = () => {
    if (!editingTpl) return;
    const next: NotifySettings = {
      ...f,
      templates: {
        ...f.templates,
        [editingTpl]: {
          ...f.templates[editingTpl],
          subject: tplDraft.subject,
          body: tplDraft.body,
        },
      },
    };
    persistNotify(next, `${f.templates[editingTpl].label} template saved`, () => setEditingTpl(null));
  };

  const restoreDefaultTemplates = async () => {
    const ok = await confirmAction({
      title: "Restore default templates?",
      message: "This will replace all 5 message templates with the system defaults.",
      confirmLabel: "Restore defaults",
      cancelLabel: "Cancel",
    });
    if (!ok) return;
    const defaultTemplates = Object.fromEntries(
      (Object.keys(TEMPLATE_DEFAULTS) as TemplateKey[]).map(k => [k, { ...TEMPLATE_DEFAULTS[k] }])
    ) as NotifySettings["templates"];
    persistNotify({ ...f, templates: defaultTemplates }, "Default templates restored");
  };

  const filteredDevs = useMemo(() => {
    const q = devQuery.trim().toLowerCase();
    if (!q) return devRows;
    return devRows.filter(
      d =>
        d.name.toLowerCase().includes(q) ||
        d.email.toLowerCase().includes(q) ||
        d.whatsapp.toLowerCase().includes(q)
    );
  }, [devRows, devQuery]);

  const devColumns: ColumnsType<DevContact> = [
    {
      title: "Developer",
      dataIndex: "name",
      key: "name",
      render: (name: string) => (
        <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
          <span
            style={{
              width: 28,
              height: 28,
              borderRadius: "50%",
              background: "var(--accent-soft)",
              color: "var(--accent)",
              fontSize: 11,
              fontWeight: 700,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            {initials(name)}
          </span>
          <span style={{ fontWeight: 600, color: "var(--fg)" }}>{name}</span>
        </div>
      ),
    },
    {
      title: "Email",
      dataIndex: "email",
      key: "email",
      render: (email: string) =>
        email ? (
          <span style={{ fontSize: 13, color: "var(--fg)" }}>{email}</span>
        ) : (
          <span className="muted" style={{ fontSize: 12, fontStyle: "italic" }}>Not set</span>
        ),
    },
    {
      title: "WhatsApp",
      dataIndex: "whatsapp",
      key: "whatsapp",
      render: (wa: string) =>
        wa ? (
          <span className="mono" style={{ fontSize: 12.5, color: "var(--fg)" }}>{wa}</span>
        ) : (
          <span className="muted" style={{ fontSize: 12, fontStyle: "italic" }}>Not set</span>
        ),
    },
    {
      title: "Actions",
      key: "actions",
      align: "right",
      width: 110,
      render: (_: unknown, d: DevContact) => (
        <RecordActions
          onView={() => setViewingDev(d)}
          onEdit={() => openEditDev(d)}
          viewTitle={`View ${d.name}`}
          editTitle={`Edit ${d.name} contact`}
        />
      ),
    },
  ];

  const devDirty = Boolean(
    editingDev && (devDraft.email.trim() !== editingDev.email || devDraft.whatsapp.trim() !== editingDev.whatsapp)
  );
  const tplDirty = Boolean(
    editingTpl && (tplDraft.subject !== f.templates[editingTpl].subject || tplDraft.body !== f.templates[editingTpl].body)
  );

  return (
    <>
      {/* Top CRM Context & Quick Actions Bar */}
      <div
        style={{
          ...cardStyle,
          padding: "12px 18px",
          marginBottom: 18,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <Chip color={f.dailyOn ? "var(--ok)" : "var(--hold)"} dot>
            Daily reminders: {f.dailyOn ? `On (${formatTime12h(f.dailyTime)})` : "Off"}
          </Chip>
          <Chip color={f.overdueOn ? "var(--ok)" : "var(--hold)"} dot>
            Overdue alerts: {f.overdueOn ? "On" : "Off"}
          </Chip>
          <Chip color="var(--info)">
            {devRows.length} {devRows.length === 1 ? "developer" : "developers"}
          </Chip>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <button className="btn" type="button" disabled={busy} onClick={restoreDefaultTemplates}>
            <RotateCcw size={14} />
            <span>Restore default templates</span>
          </button>
          <button className="btn primary" type="button" onClick={() => compose({ tpl: "custom" })}>
            <Send size={14} />
            <span>Test: open composer</span>
          </button>
        </div>
      </div>

      <div className="two" style={{ alignItems: "start" }}>
        {/* Left Column: Contacts, Manager/Sender, Automatic Reminders */}
        <div style={{ display: "flex", flexDirection: "column", gap: 18, minWidth: 0 }}>
          {/* 1. Developer Contacts Card */}
          <section style={cardStyle}>
            <div style={cardHeaderStyle}>
              <div style={cardTitleWrapStyle}>
                <span style={iconBadgeStyle}>
                  <Users size={16} />
                </span>
                <div>
                  <h2 style={{ margin: 0, font: "700 15px var(--display)", color: "var(--fg)" }}>
                    Developer contacts
                  </h2>
                  <p className="muted" style={{ margin: "2px 0 0", fontSize: 12 }}>
                    Email and WhatsApp details for automated & manual notifications
                  </p>
                </div>
              </div>
              <div style={{ position: "relative", minWidth: 200 }}>
                <Search
                  size={13}
                  style={{
                    position: "absolute",
                    left: 10,
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: "var(--muted)",
                    pointerEvents: "none",
                    zIndex: 1,
                  }}
                />
                <AntInput
                  value={devQuery}
                  onChange={e => setDevQuery(e.target.value)}
                  placeholder="Search developer…"
                  style={{ paddingLeft: 28, fontSize: 12.5 }}
                />
              </div>
            </div>
            <div style={{ padding: 0, minWidth: 0, maxWidth: "100%" }}>
              <AntTable
                dataSource={filteredDevs}
                columns={devColumns}
                rowKey="id"
                scroll={{ x: "max-content" }}
                pagination={false}
                emptyTitle={devQuery ? "No matching developers" : "No developers yet"}
                emptyDescription={devQuery ? "Try clearing your search filter." : "Developers added to the team will appear here."}
              />
            </div>
          </section>

          {/* 2. Manager / Sender Card */}
          <section style={cardStyle}>
            <div style={cardHeaderStyle}>
              <div style={cardTitleWrapStyle}>
                <span style={iconBadgeStyle}>
                  <UserCog size={16} />
                </span>
                <div>
                  <h2 style={{ margin: 0, font: "700 15px var(--display)", color: "var(--fg)" }}>
                    Manager / sender
                  </h2>
                  <p className="muted" style={{ margin: "2px 0 0", fontSize: 12 }}>
                    Sender identity and tracker URL included in outgoing messages
                  </p>
                </div>
              </div>
              {!editingManager ? (
                <button className="btn" type="button" onClick={openEditManager} style={{ padding: "6px 11px", fontSize: 12.5 }}>
                  <Edit2 size={13} />
                  <span>Edit</span>
                </button>
              ) : (
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    className="btn"
                    type="button"
                    disabled={busy}
                    onClick={() => setEditingManager(false)}
                    style={{ padding: "6px 11px", fontSize: 12.5 }}
                  >
                    <X size={13} />
                    <span>Cancel</span>
                  </button>
                  <button
                    className="btn primary"
                    type="button"
                    disabled={busy}
                    onClick={saveManager}
                    style={{ padding: "6px 11px", fontSize: 12.5 }}
                  >
                    <Save size={13} />
                    <span>{busy ? "Saving…" : "Save"}</span>
                  </button>
                </div>
              )}
            </div>
            <div style={cardBodyStyle}>
              {!editingManager ? (
                <div className="form" style={{ gap: 16 }}>
                  <div>
                    <div style={detailLabelStyle}>Name</div>
                    <div style={detailValueStyle}>
                      {f.managerName || <span className="muted" style={{ fontStyle: "italic", fontWeight: 400 }}>Not set</span>}
                    </div>
                  </div>
                  <div>
                    <div style={detailLabelStyle}>Email</div>
                    <div style={detailValueStyle}>
                      {f.managerEmail || <span className="muted" style={{ fontStyle: "italic", fontWeight: 400 }}>Not set</span>}
                    </div>
                  </div>
                  <div>
                    <div style={detailLabelStyle}>WhatsApp</div>
                    <div style={{ ...detailValueStyle, fontFamily: f.managerWa ? "var(--mono)" : undefined }}>
                      {f.managerWa || <span className="muted" style={{ fontStyle: "italic", fontWeight: 400 }}>Not set</span>}
                    </div>
                  </div>
                  <div>
                    <div style={detailLabelStyle}>Tracker link in messages</div>
                    <div style={detailValueStyle}>
                      {f.link ? (
                        <a
                          href={f.link}
                          target="_blank"
                          rel="noreferrer"
                          style={{ color: "var(--accent)", textDecoration: "none", fontFamily: "var(--mono)", fontSize: 12.5 }}
                        >
                          {f.link}
                        </a>
                      ) : (
                        <span className="muted" style={{ fontStyle: "italic", fontWeight: 400 }}>Not set</span>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="form">
                  <div className="field">
                    <label htmlFor="nc_mn">Name</label>
                    <AntInput
                      id="nc_mn"
                      value={managerDraft.managerName}
                      placeholder="Manager name"
                      onChange={e => setManagerDraft(d => ({ ...d, managerName: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="nc_me">Email</label>
                    <AntInput
                      id="nc_me"
                      type="email"
                      value={managerDraft.managerEmail}
                      placeholder="manager@eramengineering.com"
                      onChange={e => setManagerDraft(d => ({ ...d, managerEmail: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="nc_mw">WhatsApp</label>
                    <AntInput
                      id="nc_mw"
                      value={managerDraft.managerWa}
                      placeholder="+966…"
                      style={{ fontFamily: "var(--mono)" }}
                      onChange={e => setManagerDraft(d => ({ ...d, managerWa: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="nc_link">Tracker link in messages</label>
                    <AntInput
                      id="nc_link"
                      value={managerDraft.link}
                      placeholder="https://…"
                      onChange={e => setManagerDraft(d => ({ ...d, link: e.target.value }))}
                    />
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* 3. Automatic Reminders Card */}
          <section style={cardStyle}>
            <div style={cardHeaderStyle}>
              <div style={cardTitleWrapStyle}>
                <span style={iconBadgeStyle}>
                  <Bell size={16} />
                </span>
                <div>
                  <h2 style={{ margin: 0, font: "700 15px var(--display)", color: "var(--fg)" }}>
                    Automatic reminders
                  </h2>
                  <p className="muted" style={{ margin: "2px 0 0", fontSize: 12 }}>
                    Daily update schedule, approval gates, and issue SLA targets
                  </p>
                </div>
              </div>
              {!editingReminders ? (
                <button className="btn" type="button" onClick={openEditReminders} style={{ padding: "6px 11px", fontSize: 12.5 }}>
                  <Edit2 size={13} />
                  <span>Edit</span>
                </button>
              ) : (
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    className="btn"
                    type="button"
                    disabled={busy}
                    onClick={() => setEditingReminders(false)}
                    style={{ padding: "6px 11px", fontSize: 12.5 }}
                  >
                    <X size={13} />
                    <span>Cancel</span>
                  </button>
                  <button
                    className="btn primary"
                    type="button"
                    disabled={busy}
                    onClick={saveReminders}
                    style={{ padding: "6px 11px", fontSize: 12.5 }}
                  >
                    <Save size={13} />
                    <span>{busy ? "Saving…" : "Save"}</span>
                  </button>
                </div>
              )}
            </div>
            <div style={cardBodyStyle}>
              {!editingReminders ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  <div className="form" style={{ gap: 16 }}>
                    <div>
                      <div style={detailLabelStyle}>Missing daily updates</div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <Chip color={f.dailyOn ? "var(--ok)" : "var(--hold)"} dot>
                          {f.dailyOn ? "Enabled" : "Disabled"}
                        </Chip>
                        <span className="muted" style={{ fontSize: 12.5, display: "inline-flex", alignItems: "center", gap: 4 }}>
                          <Clock size={12} /> Due by <b style={{ color: "var(--fg)" }}>{formatTime12h(f.dailyTime)}</b>
                        </span>
                      </div>
                    </div>
                    <div>
                      <div style={detailLabelStyle}>Overdue item reminders</div>
                      <Chip color={f.overdueOn ? "var(--ok)" : "var(--hold)"} dot>
                        {f.overdueOn ? "Remind developers about overdue items" : "Disabled"}
                      </Chip>
                    </div>
                  </div>

                  <div>
                    <div style={detailLabelStyle}>Working days</div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {WEEKDAYS.map((w, i) => {
                        const active = f.days.includes(i);
                        return (
                          <span
                            key={w}
                            style={{
                              padding: "4px 10px",
                              borderRadius: 7,
                              fontSize: 12,
                              fontWeight: active ? 600 : 500,
                              border: `1px solid ${active ? "var(--accent)" : "var(--line)"}`,
                              background: active ? "var(--accent-soft)" : "var(--sunk)",
                              color: active ? "var(--accent)" : "var(--muted)",
                            }}
                          >
                            {w}
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div style={detailLabelStyle}>Approval needed before work starts</div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {f.approvalPriorities.map(pr => (
                        <Chip key={pr} color="var(--info)">
                          <ShieldCheck size={12} /> {pr} issues
                        </Chip>
                      ))}
                      {f.approveDevTasks && (
                        <Chip color="var(--accent)">
                          <ShieldCheck size={12} /> Tasks created by developers
                        </Chip>
                      )}
                      {f.approvalPriorities.length === 0 && !f.approveDevTasks && (
                        <span className="muted" style={{ fontSize: 12.5, fontStyle: "italic" }}>
                          No approval required
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <div style={detailLabelStyle}>Issue response targets (SLA)</div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10 }}>
                      {(
                        [
                          ["Urgent", "var(--bad)"],
                          ["High", "var(--warn)"],
                          ["Normal", "var(--info)"],
                        ] as const
                      ).map(([k, color]) => (
                        <div
                          key={k}
                          style={{
                            padding: "10px 12px",
                            borderRadius: 9,
                            border: "1px solid var(--line)",
                            background: "var(--sunk)",
                          }}
                        >
                          <div style={{ fontSize: 11.5, color: "var(--muted)", fontWeight: 600 }}>{k}</div>
                          <div style={{ fontSize: 16, fontWeight: 700, fontFamily: "var(--mono)", color, marginTop: 2 }}>
                            {f.sla[k]} <span style={{ fontSize: 11.5, fontWeight: 500, color: "var(--muted)" }}>hrs</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="form">
                  <label className="field" style={{ flexDirection: "row", gap: 8, alignItems: "center", color: "var(--fg)", fontSize: 14 }}>
                    <AntCheckbox
                      checked={remindersDraft.dailyOn}
                      onChange={e => setRemindersDraft(d => ({ ...d, dailyOn: e.target.checked }))}
                    >
                      Remind about missing daily updates
                    </AntCheckbox>
                  </label>
                  <div className="field">
                    <label htmlFor="nc_dt">Daily update due by</label>
                    <AntTimePicker
                      id="nc_dt"
                      value={remindersDraft.dailyTime}
                      onChange={e => setRemindersDraft(d => ({ ...d, dailyTime: e.target.value }))}
                    />
                  </div>
                  <div className="field full">
                    <label>Working days</label>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {WEEKDAYS.map((w, i) => (
                        <label key={w} style={pillStyle}>
                          <AntCheckbox
                            checked={remindersDraft.days.includes(i)}
                            onChange={e =>
                              setRemindersDraft(d => ({
                                ...d,
                                days: e.target.checked ? [...d.days, i].sort() : d.days.filter(x => x !== i),
                              }))
                            }
                          >
                            {w}
                          </AntCheckbox>
                        </label>
                      ))}
                    </div>
                  </div>
                  <div className="field full">
                    <label>Approval needed before work starts</label>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {["Urgent", "High", "Normal"].map(pr => (
                        <label key={pr} style={pillStyle}>
                          <AntCheckbox
                            checked={remindersDraft.approvalPriorities.includes(pr)}
                            onChange={e =>
                              setRemindersDraft(d => ({
                                ...d,
                                approvalPriorities: e.target.checked
                                  ? [...d.approvalPriorities, pr]
                                  : d.approvalPriorities.filter(x => x !== pr),
                              }))
                            }
                          >
                            {pr} issues
                          </AntCheckbox>
                        </label>
                      ))}
                      <label style={pillStyle}>
                        <AntCheckbox
                          checked={remindersDraft.approveDevTasks}
                          onChange={e => setRemindersDraft(d => ({ ...d, approveDevTasks: e.target.checked }))}
                        >
                          Tasks created by developers
                        </AntCheckbox>
                      </label>
                    </div>
                  </div>
                  <div className="field full">
                    <label>Issue response targets (hours)</label>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8 }}>
                      {(["Urgent", "High", "Normal"] as const).map(k => (
                        <label key={k} style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                          {k}
                          <AntInput
                            type="number"
                            min={1}
                            value={remindersDraft.sla[k]}
                            onChange={e =>
                              setRemindersDraft(d => ({
                                ...d,
                                sla: { ...d.sla, [k]: Number(e.target.value) || 1 },
                              }))
                            }
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                  <label className="field full" style={{ flexDirection: "row", gap: 8, alignItems: "center", color: "var(--fg)", fontSize: 14 }}>
                    <AntCheckbox
                      checked={remindersDraft.overdueOn}
                      onChange={e => setRemindersDraft(d => ({ ...d, overdueOn: e.target.checked }))}
                    >
                      Remind developers about overdue items
                    </AntCheckbox>
                  </label>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Right Column: Message Templates */}
        <section style={cardStyle}>
          <div style={cardHeaderStyle}>
            <div style={cardTitleWrapStyle}>
              <span style={iconBadgeStyle}>
                <FileText size={16} />
              </span>
              <div>
                <h2 style={{ margin: 0, font: "700 15px var(--display)", color: "var(--fg)" }}>
                  Message templates
                </h2>
                <p className="muted" style={{ margin: "2px 0 0", fontSize: 12 }}>
                  Email subjects and message bodies for automated & composer sends
                </p>
              </div>
            </div>
          </div>
          <div style={cardBodyStyle}>
            <div
              style={{
                padding: "10px 12px",
                borderRadius: 9,
                background: "var(--sunk)",
                border: "1px solid var(--line)",
                marginBottom: 14,
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 600, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 6 }}>
                Available placeholders
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                {PLACEHOLDERS.map(ph => (
                  <code
                    key={ph}
                    style={{
                      fontFamily: "var(--mono)",
                      fontSize: 11.5,
                      padding: "2px 6px",
                      borderRadius: 5,
                      background: "var(--surface)",
                      border: "1px solid var(--line2)",
                      color: "var(--accent)",
                    }}
                  >
                    {ph}
                  </code>
                ))}
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {(Object.keys(f.templates) as TemplateKey[]).map(k => {
                const t = f.templates[k];
                return (
                  <div
                    key={k}
                    style={{
                      border: "1px solid var(--line)",
                      borderRadius: 10,
                      padding: "12px 14px",
                      background: "var(--surface)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                        <MessageSquare size={14} style={{ color: "var(--accent)", flexShrink: 0 }} />
                        <span style={{ font: "700 13.5px var(--display)", color: "var(--fg)" }}>{t.label}</span>
                      </div>
                      <RecordActions
                        onView={() => setViewingTpl(k)}
                        onEdit={() => openEditTpl(k)}
                        viewTitle={`Preview ${t.label}`}
                        editTitle={`Edit ${t.label}`}
                        showLabels
                      />
                    </div>
                    <div style={{ fontSize: 12.5, color: "var(--fg)" }}>
                      <span className="muted" style={{ fontWeight: 600 }}>Subject: </span>
                      <span>{t.subject || <em className="muted">No subject</em>}</span>
                    </div>
                    <div
                      className="muted"
                      style={{
                        fontSize: 12,
                        lineHeight: 1.45,
                        display: "-webkit-box",
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: "vertical",
                        overflow: "hidden",
                        whiteSpace: "pre-line",
                      }}
                    >
                      {t.body}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* View Developer Contact Modal */}
      {viewingDev && (
        <RecordDetailModal
          title={viewingDev.name}
          subtitle="Developer notification contact"
          onClose={() => setViewingDev(null)}
          onEdit={() => {
            const target = viewingDev;
            setViewingDev(null);
            openEditDev(target);
          }}
          editTitle="Edit contact"
          sections={[
            {
              title: "Contact information",
              items: [
                { label: "Developer", value: viewingDev.name },
                { label: "Email", value: viewingDev.email || <span className="muted">Not set</span> },
                {
                  label: "WhatsApp (with country code)",
                  value: viewingDev.whatsapp ? (
                    <span className="mono">{viewingDev.whatsapp}</span>
                  ) : (
                    <span className="muted">Not set</span>
                  ),
                  full: true,
                },
              ],
            },
          ]}
        />
      )}

      {/* Edit Developer Contact Modal */}
      {editingDev && (
        <Panel
          title={`Edit contact: ${editingDev.name}`}
          subtitle="Update email and WhatsApp number for notifications"
          dirty={devDirty}
          onClose={() => setEditingDev(null)}
          footer={({ requestClose }) => (
            <>
              <button className="btn" type="button" onClick={requestClose}>
                Cancel
              </button>
              <button className="btn primary" type="button" disabled={busy} onClick={saveDevModal}>
                {busy ? "Saving…" : "Save contact"}
              </button>
            </>
          )}
        >
          <div className="form">
            <div className="field full">
              <label htmlFor="edit_dev_email">Email</label>
              <AntInput
                id="edit_dev_email"
                type="email"
                value={devDraft.email}
                placeholder="name@eramengineering.com"
                onChange={e => setDevDraft(d => ({ ...d, email: e.target.value }))}
              />
            </div>
            <div className="field full">
              <label htmlFor="edit_dev_wa">WhatsApp (with country code)</label>
              <AntInput
                id="edit_dev_wa"
                value={devDraft.whatsapp}
                placeholder="+966 5x xxx xxxx"
                style={{ fontFamily: "var(--mono)" }}
                onChange={e => setDevDraft(d => ({ ...d, whatsapp: e.target.value }))}
              />
            </div>
          </div>
        </Panel>
      )}

      {/* View Message Template Modal */}
      {viewingTpl && (
        <RecordDetailModal
          title={f.templates[viewingTpl].label}
          subtitle="Message template preview"
          wide
          onClose={() => setViewingTpl(null)}
          onEdit={() => {
            const target = viewingTpl;
            setViewingTpl(null);
            openEditTpl(target);
          }}
          editTitle="Edit template"
          sections={[
            {
              title: "Email & message content",
              items: [
                {
                  label: (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                      <Mail size={12} /> Email subject
                    </span>
                  ),
                  value: f.templates[viewingTpl].subject || <span className="muted">No subject</span>,
                  full: true,
                },
                {
                  label: (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                      <Eye size={12} /> Message body
                    </span>
                  ),
                  value: (
                    <pre
                      style={{
                        margin: 0,
                        fontFamily: "var(--body)",
                        fontSize: 13,
                        lineHeight: 1.55,
                        whiteSpace: "pre-wrap",
                        background: "var(--sunk)",
                        border: "1px solid var(--line)",
                        borderRadius: 8,
                        padding: "12px 14px",
                      }}
                    >
                      {f.templates[viewingTpl].body}
                    </pre>
                  ),
                  full: true,
                },
              ],
            },
          ]}
        />
      )}

      {/* Edit Message Template Modal */}
      {editingTpl && (
        <Panel
          title={`Edit template: ${f.templates[editingTpl].label}`}
          subtitle="Customise the email subject and message body"
          wide
          dirty={tplDirty}
          onClose={() => setEditingTpl(null)}
          footer={({ requestClose }) => (
            <>
              <button className="btn" type="button" onClick={requestClose}>
                Cancel
              </button>
              <button className="btn primary" type="button" disabled={busy} onClick={saveTplModal}>
                {busy ? "Saving…" : "Save template"}
              </button>
            </>
          )}
        >
          <div className="form">
            <div className="field full">
              <label htmlFor="edit_tpl_subject">Email subject</label>
              <AntInput
                id="edit_tpl_subject"
                value={tplDraft.subject}
                onChange={e => setTplDraft(d => ({ ...d, subject: e.target.value }))}
              />
            </div>
            <div className="field full">
              <label htmlFor="edit_tpl_body">Message</label>
              <AntTextArea
                id="edit_tpl_body"
                rows={8}
                style={{ font: "13px var(--body)" }}
                value={tplDraft.body}
                onChange={e => setTplDraft(d => ({ ...d, body: e.target.value }))}
              />
            </div>
            <div className="field full">
              <label>Click a placeholder to append it to the message</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {PLACEHOLDERS.map(ph => (
                  <button
                    key={ph}
                    type="button"
                    className="btn"
                    style={{ padding: "4px 8px", fontSize: 12, fontFamily: "var(--mono)" }}
                    onClick={() => setTplDraft(d => ({ ...d, body: d.body + ph }))}
                  >
                    {ph}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </Panel>
      )}

      {emailStatus && (
        <EmailDeliveryCard
          notify={f}
          onNotifyUpdated={setF}
          emailStatus={emailStatus}
          emailLogs={emailLogs}
          defaultTestEmail={defaultTestEmail}
        />
      )}
    </>
  );
}

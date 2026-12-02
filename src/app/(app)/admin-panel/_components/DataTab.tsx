"use client";
import { useMemo, useState, useTransition } from "react";
import {
  BookOpen,
  Building2,
  CalendarDays,
  Code2,
  Database,
  Download,
  FileSpreadsheet,
  FolderKanban,
  Grid,
  HardDriveDownload,
  KeyRound,
  ListChecks,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
} from "lucide-react";
import { deleteTasksWhere } from "@/server/work";
import { Chip } from "@/components/ui/Chip";
import { Panel } from "@/components/ui/Panel";
import { toast } from "@/components/ui/Toaster";
import { AntInput, AntTable, type ColumnsType } from "@/components/ui/antd";
import "./data-tab.css";

export type DataTabData = {
  counts: [string, number][];
  sources: [string, number][];
  projects: { id: string; name: string; n: number }[];
};

const COUNT_META: Record<string, { icon: React.ReactNode; color: string }> = {
  "Development items": { icon: <ListChecks size={17} />, color: "var(--accent)" },
  Developers: { icon: <Code2 size={17} />, color: "var(--info)" },
  "Users & access records": { icon: <UserCheck size={17} />, color: "var(--ats)" },
  "Licence lines": { icon: <ShieldCheck size={17} />, color: "var(--lms)" },
  Companies: { icon: <Building2 size={17} />, color: "var(--sap)" },
  "Rollout cells": { icon: <Grid size={17} />, color: "var(--crm)" },
  Projects: { icon: <FolderKanban size={17} />, color: "var(--accent)" },
  "Day notes": { icon: <CalendarDays size={17} />, color: "var(--warn)" },
  "User manuals": { icon: <BookOpen size={17} />, color: "var(--ok)" },
  "Sign-in accounts": { icon: <KeyRound size={17} />, color: "var(--info)" },
};

const cardStyle: React.CSSProperties = {
  background: "var(--surface)",
  border: "1px solid var(--line)",
  borderRadius: "var(--rl)",
  boxShadow: "var(--sh)",
  overflow: "hidden",
  display: "flex",
  flexDirection: "column",
};

const cardHeaderStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 10,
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

export function DataTab({ data }: { data: DataTabData }) {
  const [confirm, setConfirm] = useState<{
    by: "source" | "project";
    value: string;
    label: string;
    n: number;
  } | null>(null);
  const [sourceQuery, setSourceQuery] = useState("");
  const [projectQuery, setProjectQuery] = useState("");

  const filteredSources = useMemo(() => {
    const q = sourceQuery.trim().toLowerCase();
    if (!q) return data.sources;
    return data.sources.filter(([f]) => f.toLowerCase().includes(q));
  }, [data.sources, sourceQuery]);

  const filteredProjects = useMemo(() => {
    const q = projectQuery.trim().toLowerCase();
    if (!q) return data.projects;
    return data.projects.filter(p => p.name.toLowerCase().includes(q));
  }, [data.projects, projectQuery]);

  const sourceColumns: ColumnsType<[string, number]> = [
    {
      title: "File",
      dataIndex: 0,
      key: "file",
      render: (file: string) => (
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <FileSpreadsheet size={15} style={{ color: "var(--accent)", flexShrink: 0 }} />
          <span style={{ fontWeight: 500, wordBreak: "break-word" }}>{file}</span>
        </div>
      ),
    },
    {
      title: "Items",
      dataIndex: 1,
      key: "items",
      className: "num",
      align: "right",
      width: 90,
      render: (n: number) => <span className="mono" style={{ fontWeight: 600 }}>{n}</span>,
    },
    {
      title: "Actions",
      key: "action",
      align: "right",
      width: 170,
      render: (_, [f, n]) => (
        <button
          className="btn danger"
          type="button"
          style={{ padding: "5px 10px", fontSize: 12 }}
          onClick={() => setConfirm({ by: "source", value: f, label: `items imported from ${f}`, n })}
        >
          <Trash2 size={13} />
          <span>Delete these items…</span>
        </button>
      ),
    },
  ];

  const projectColumns: ColumnsType<DataTabData["projects"][0]> = [
    {
      title: "Project",
      dataIndex: "name",
      key: "name",
      render: (name: string) => <span style={{ fontWeight: 600 }}>{name}</span>,
    },
    {
      title: "Items",
      dataIndex: "n",
      key: "items",
      className: "num",
      align: "right",
      width: 90,
      render: (n: number) => (
        <Chip color={n > 0 ? "var(--info)" : "var(--hold)"}>
          <span className="mono">{n}</span>
        </Chip>
      ),
    },
    {
      title: "Actions",
      key: "action",
      align: "right",
      width: 165,
      render: (_, p) =>
        p.n > 0 ? (
          <button
            className="btn danger"
            type="button"
            style={{ padding: "5px 10px", fontSize: 12 }}
            onClick={() => setConfirm({ by: "project", value: p.id, label: `all ${p.name} items`, n: p.n })}
          >
            <Trash2 size={13} />
            <span>Delete all items…</span>
          </button>
        ) : (
          <span className="muted" style={{ fontSize: 12 }}>No items</span>
        ),
    },
  ];

  return (
    <>
      {/* New KPI Cards Grid (5 columns x 2 rows on desktop) */}
      <div className="data-kpi-grid">
        {data.counts.map(([label, n]) => {
          const meta = COUNT_META[label] ?? { icon: <Database size={17} />, color: "var(--accent)" };
          return (
            <div
              key={label}
              className="data-kpi-card"
              style={{
                ["--kpi-c" as string]: meta.color,
                ["--kpi-bg" as string]: `color-mix(in srgb, ${meta.color} 14%, transparent)`,
              }}
            >
              <div className="data-kpi-top">
                <span className="data-kpi-label">{label}</span>
                <span className="data-kpi-icon">{meta.icon}</span>
              </div>
              <div className="data-kpi-val">{n}</div>
              <div className="data-kpi-sub">
                <span>Database records</span>
                <span className="data-kpi-pill">{n > 0 ? "Active" : "Empty"}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Backup Card */}
      <section style={{ ...cardStyle, marginBottom: 18 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 14,
            padding: "16px 18px",
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
            <span style={iconBadgeStyle}>
              <HardDriveDownload size={17} />
            </span>
            <div>
              <h2 style={{ margin: 0, font: "700 15px var(--display)", color: "var(--fg)" }}>
                Full database backup
              </h2>
              <p className="muted" style={{ margin: "2px 0 0", fontSize: 13 }}>
                Download everything in the tracker as one Excel workbook. The database itself is backed up by your database host (Neon keeps point-in-time history).
              </p>
            </div>
          </div>
          <a className="btn primary" href="/api/export" download style={{ textDecoration: "none", flexShrink: 0 }}>
            <Download size={14} />
            <span>Excel workbook</span>
          </a>
        </div>
      </section>

      {/* Tables Grid */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(430px, 1fr))",
          gap: 18,
          alignItems: "start",
        }}
      >
        {/* Imported files */}
        <section style={cardStyle}>
          <div style={cardHeaderStyle}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={iconBadgeStyle}>
                <FileSpreadsheet size={16} />
              </span>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <h2 style={{ margin: 0, font: "700 15px var(--display)", color: "var(--fg)" }}>
                    Imported files
                  </h2>
                  <Chip color="var(--accent)">{data.sources.length}</Chip>
                </div>
                <p className="muted" style={{ margin: "2px 0 0", fontSize: 12 }}>
                  Bulk-uploaded spreadsheets and their imported item counts
                </p>
              </div>
            </div>
            <div style={{ position: "relative", minWidth: 180 }}>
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
                value={sourceQuery}
                onChange={e => setSourceQuery(e.target.value)}
                placeholder="Search file…"
                style={{ paddingLeft: 28, fontSize: 12.5 }}
              />
            </div>
          </div>
          <AntTable<[string, number]>
            dataSource={filteredSources}
            columns={sourceColumns}
            rowKey={([f]) => f}
            scroll={{ x: "max-content" }}
            pagination={{
              defaultPageSize: 5,
              showSizeChanger: true,
              pageSizeOptions: ["5", "10", "20", "50"],
            }}
            emptyTitle="No imported items"
            emptyDescription="Files uploaded from Excel or CSV will appear here."
          />
        </section>

        {/* Clear a project's items */}
        <section style={cardStyle}>
          <div style={cardHeaderStyle}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={iconBadgeStyle}>
                <FolderKanban size={16} />
              </span>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <h2 style={{ margin: 0, font: "700 15px var(--display)", color: "var(--fg)" }}>
                    Clear a project&apos;s items
                  </h2>
                  <Chip color="var(--info)">{data.projects.length}</Chip>
                </div>
                <p className="muted" style={{ margin: "2px 0 0", fontSize: 12 }}>
                  Remove all tracked items belonging to a specific project
                </p>
              </div>
            </div>
            <div style={{ position: "relative", minWidth: 180 }}>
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
                value={projectQuery}
                onChange={e => setProjectQuery(e.target.value)}
                placeholder="Search project…"
                style={{ paddingLeft: 28, fontSize: 12.5 }}
              />
            </div>
          </div>
          <AntTable<DataTabData["projects"][0]>
            dataSource={filteredProjects}
            columns={projectColumns}
            rowKey="id"
            scroll={{ x: "max-content" }}
            pagination={{
              defaultPageSize: 5,
              showSizeChanger: true,
              pageSizeOptions: ["5", "10", "20", "50"],
            }}
            emptyTitle="No projects"
            emptyDescription="No project item counts recorded."
          />
        </section>
      </div>

      {confirm && <ConfirmDelete {...confirm} onClose={() => setConfirm(null)} />}
    </>
  );
}

function ConfirmDelete({
  by,
  value,
  label,
  n,
  onClose,
}: {
  by: "source" | "project";
  value: string;
  label: string;
  n: number;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  return (
    <Panel
      title={`Delete ${label}`}
      onClose={onClose}
      footer={
        <>
          <span />
          <div>
            <button className="btn" type="button" onClick={onClose}>
              Cancel
            </button>
            <button
              className="btn danger"
              type="button"
              disabled={busy || typed.trim() !== "DELETE"}
              onClick={() =>
                start(async () => {
                  const r = await deleteTasksWhere(by, value, typed.trim());
                  if (!r.ok) {
                    setError(r.error);
                    return;
                  }
                  toast(`Deleted ${r.data!.count} items`);
                  onClose();
                })
              }
            >
              Delete {n}
            </button>
          </div>
        </>
      }
    >
      <p>
        This permanently deletes <b>{n}</b> item{n === 1 ? "" : "s"}. Download the Excel workbook first if you may need them.
      </p>
      <div className="field">
        <label htmlFor="cb_in">Type DELETE to confirm</label>
        <AntInput id="cb_in" autoComplete="off" value={typed} onChange={e => setTyped(e.target.value)} />
      </div>
      {error && (
        <p role="alert" style={{ color: "var(--bad)", margin: 0 }}>
          {error}
        </p>
      )}
    </Panel>
  );
}

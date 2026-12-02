"use client";
import { useMemo, useState } from "react";
import { Activity, Download, PlusCircle, RefreshCw, Trash2 } from "lucide-react";
import { Chip } from "@/components/ui/Chip";
import { RecordActions } from "@/components/ui/RecordActions";
import { RecordDetailModal } from "@/components/ui/RecordDetailModal";
import { UrlFilters } from "@/components/ui/UrlFilters";
import { AntTable, type ColumnsType } from "@/components/ui/antd";
import "../../admin/_components/admin-dashboard.css";

export type LogEntry = {
  at: string;
  who: string;
  action: string;
  entity: string;
  label: string;
};

const ACTION: Record<string, [string, string]> = {
  create: ["Created", "var(--ok)"],
  update: ["Updated", "var(--info)"],
  delete: ["Deleted", "var(--bad)"],
  note: ["Note", "var(--accent)"],
};

export function LogTab({ log, areas }: { log: LogEntry[]; areas: string[] }) {
  const [viewing, setViewing] = useState<LogEntry | null>(null);

  const stats = useMemo(() => {
    const todayPrefix = new Date().toISOString().slice(0, 10);
    let created = 0;
    let updated = 0;
    let deleted = 0;
    let notes = 0;
    let today = 0;
    let settingsOrNotify = 0;
    const actors = new Set<string>();

    for (const r of log) {
      if (r.action === "create") created++;
      else if (r.action === "update") updated++;
      else if (r.action === "delete") deleted++;
      else if (r.action === "note") notes++;

      if (r.at.slice(0, 10) === todayPrefix) today++;
      if (r.entity === "settings" || r.label.toLowerCase().includes("notification")) {
        settingsOrNotify++;
      }
      if (r.who && r.who !== "—") actors.add(r.who);
    }

    return {
      total: log.length,
      created,
      updated,
      deleted,
      notes,
      today,
      settingsOrNotify,
      actors: actors.size,
    };
  }, [log]);

  const download = async () => {
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        log.map(r => ({
          When: r.at,
          Who: r.who,
          Action: r.action,
          Area: r.entity,
          What: r.label,
        }))
      ),
      "Activity"
    );
    XLSX.writeFile(wb, `Dev360_Activity_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const logColumns: ColumnsType<LogEntry> = [
    {
      title: "When",
      dataIndex: "at",
      key: "at",
      className: "mono",
      width: 170,
      render: (at: string) =>
        new Date(at).toLocaleString(undefined, {
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        }),
    },
    {
      title: "Who",
      dataIndex: "who",
      key: "who",
      width: 160,
    },
    {
      title: "Action",
      dataIndex: "action",
      key: "action",
      width: 110,
      render: (action: string) => (
        <Chip color={ACTION[action]?.[1] ?? "var(--info)"}>
          {ACTION[action]?.[0] ?? action}
        </Chip>
      ),
    },
    {
      title: "Area",
      dataIndex: "entity",
      key: "entity",
      className: "muted",
      width: 120,
    },
    {
      title: "What",
      dataIndex: "label",
      key: "label",
    },
    {
      title: "Actions",
      key: "actions",
      align: "right",
      width: 85,
      render: (_: unknown, r: LogEntry) => (
        <RecordActions
          onView={() => setViewing(r)}
          viewTitle="View activity details"
        />
      ),
    },
  ];

  return (
    <>
      {/* New KPI Cards */}
      <div className="adm-kpi-grid" style={{ marginBottom: 18 }}>
        <div
          className="adm-kpi-card"
          style={{ ["--kpi-c" as string]: "var(--accent)", ["--kpi-bg" as string]: "var(--accent-soft)" }}
        >
          <div className="adm-kpi-top">
            <span className="adm-kpi-label">Total activity</span>
            <span className="adm-kpi-icon">
              <Activity size={17} />
            </span>
          </div>
          <div className="adm-kpi-mid">
            <span className="adm-kpi-val">{stats.total}</span>
          </div>
          <div className="adm-kpi-sub">
            <span>Recorded audit events</span>
            <span className="adm-kpi-pill">{stats.actors} users</span>
          </div>
        </div>

        <div
          className="adm-kpi-card"
          style={{
            ["--kpi-c" as string]: "var(--ok)",
            ["--kpi-bg" as string]: "color-mix(in srgb, var(--ok) 14%, transparent)",
          }}
        >
          <div className="adm-kpi-top">
            <span className="adm-kpi-label">Created</span>
            <span className="adm-kpi-icon">
              <PlusCircle size={17} />
            </span>
          </div>
          <div className="adm-kpi-mid">
            <span className="adm-kpi-val">{stats.created}</span>
          </div>
          <div className="adm-kpi-sub">
            <span>New records added</span>
            <span className="adm-kpi-pill">{stats.today} today</span>
          </div>
        </div>

        <div
          className="adm-kpi-card"
          style={{
            ["--kpi-c" as string]: "var(--info)",
            ["--kpi-bg" as string]: "color-mix(in srgb, var(--info) 14%, transparent)",
          }}
        >
          <div className="adm-kpi-top">
            <span className="adm-kpi-label">Updated</span>
            <span className="adm-kpi-icon">
              <RefreshCw size={17} />
            </span>
          </div>
          <div className="adm-kpi-mid">
            <span className="adm-kpi-val">{stats.updated}</span>
          </div>
          <div className="adm-kpi-sub">
            <span>Settings & record edits</span>
            <span className="adm-kpi-pill">{stats.settingsOrNotify} notify / settings</span>
          </div>
        </div>

        <div
          className={`adm-kpi-card${stats.deleted > 0 ? " is-bad" : ""}`}
          style={{
            ["--kpi-c" as string]: stats.deleted > 0 ? "var(--bad)" : "var(--warn)",
            ["--kpi-bg" as string]: `color-mix(in srgb, ${stats.deleted > 0 ? "var(--bad)" : "var(--warn)"} 14%, transparent)`,
          }}
        >
          <div className="adm-kpi-top">
            <span className="adm-kpi-label">Deleted</span>
            <span className="adm-kpi-icon">
              <Trash2 size={17} />
            </span>
          </div>
          <div className="adm-kpi-mid">
            <span className="adm-kpi-val">{stats.deleted}</span>
          </div>
          <div className="adm-kpi-sub">
            <span>Removals & system notes</span>
            <span className="adm-kpi-pill">{stats.notes} notes</span>
          </div>
        </div>
      </div>

      <UrlFilters
        search={{ placeholder: "Search activity…" }}
        selects={[{ key: "area", all: "All areas", options: areas.map(a => [a, a]) }]}
      >
        <button className="btn" type="button" onClick={download} disabled={!log.length}>
          <Download size={14} style={{ display: "inline-block", verticalAlign: "-2px", marginRight: 6 }} />
          Download log
        </button>
      </UrlFilters>

      <AntTable<LogEntry>
        dataSource={log}
        columns={logColumns}
        rowKey={(r, i) => r.at + r.who + i}
        scroll={{ x: "max-content" }}
        pagination={{ defaultPageSize: 10, showSizeChanger: true, pageSizeOptions: ["10", "20", "50", "100"] }}
        emptyTitle="No activity yet"
        emptyDescription="Every create, change and delete made in the tracker is recorded here."
      />

      {viewing && (
        <RecordDetailModal
          title={`${ACTION[viewing.action]?.[0] ?? viewing.action} — ${viewing.entity}`}
          subtitle="Audit activity details"
          badges={
            <Chip color={ACTION[viewing.action]?.[1] ?? "var(--info)"}>
              {ACTION[viewing.action]?.[0] ?? viewing.action}
            </Chip>
          }
          onClose={() => setViewing(null)}
          sections={[
            {
              title: "Activity details",
              items: [
                {
                  label: "When",
                  value: (
                    <span className="mono">
                      {new Date(viewing.at).toLocaleString(undefined, {
                        dateStyle: "medium",
                        timeStyle: "medium",
                      })}
                    </span>
                  ),
                },
                { label: "Who", value: viewing.who || "—" },
                {
                  label: "Action",
                  value: (
                    <Chip color={ACTION[viewing.action]?.[1] ?? "var(--info)"}>
                      {ACTION[viewing.action]?.[0] ?? viewing.action}
                    </Chip>
                  ),
                },
                { label: "Area", value: viewing.entity || "—" },
                {
                  label: "What",
                  value: (
                    <div
                      style={{
                        padding: "10px 12px",
                        borderRadius: 8,
                        background: "var(--sunk)",
                        border: "1px solid var(--line)",
                        fontSize: 13.5,
                        lineHeight: 1.5,
                        whiteSpace: "pre-wrap",
                      }}
                    >
                      {viewing.label || "—"}
                    </div>
                  ),
                  full: true,
                },
              ],
            },
          ]}
        />
      )}
    </>
  );
}

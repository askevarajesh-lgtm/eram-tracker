"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import dayjs from "dayjs";
import { Input } from "antd";
import { SearchOutlined } from "@ant-design/icons";
import {
  CalendarCheck2,
  CheckCircle2,
  Download,
  Layers,
  PackageCheck,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { projectColor } from "@/lib/constants";
import { fmtDay } from "@/lib/dates";
import { Empty, ValueChip } from "@/components/ui/bits";
import { AntSelect, AntTable, type ColumnsType } from "@/components/ui/antd";
import "./delivered.css";

export type DeliveredTask = {
  id: string;
  sno: number | null;
  projectId: string | null;
  subModule: string;
  title: string;
  version: string | null;
  type: string;
  branch: string;
  endUsers: string;
  acceptStatus: string;
  completedDate: string | null;
  assignees: { developerName: string }[];
};

export type DeliveredProject = {
  id: string | null;
  name: string;
  full: string;
};

type Props = {
  groups: DeliveredProject[];
  tasks: DeliveredTask[];
};

const TYPE_COLORS = [
  "var(--accent)",
  "var(--info)",
  "var(--lms)",
  "var(--ok)",
  "var(--warn)",
  "var(--crm)",
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (!parts[0]) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export function DeliveredView({ groups, tasks }: Props) {
  const [query, setQuery] = useState("");
  const [projectFilter, setProjectFilter] = useState("");
  const [acceptFilter, setAcceptFilter] = useState("");

  const stats = useMemo(() => {
    const total = tasks.length;
    const accepted = tasks.filter((t) => t.acceptStatus === "Accepted").length;
    const pending = tasks.filter((t) => t.acceptStatus === "Pending").length;
    const open = Math.max(0, total - accepted - pending);
    const acceptedPct = total ? Math.round((accepted / total) * 100) : 0;

    const cut30 = dayjs().subtract(30, "day").format("YYYY-MM-DD");
    const cut7 = dayjs().subtract(7, "day").format("YYYY-MM-DD");
    const recent30 = tasks.filter((t) => t.completedDate && t.completedDate >= cut30).length;
    const recent7 = tasks.filter((t) => t.completedDate && t.completedDate >= cut7).length;

    const activeProjectIds = new Set(tasks.map((t) => t.projectId ?? "none"));
    const moduleSet = new Set(tasks.map((t) => t.subModule).filter(Boolean));
    const versioned = tasks.filter((t) => !!t.version).length;

    const typeCounts = new Map<string, number>();
    const moduleCounts = new Map<string, number>();
    const devCounts = new Map<string, number>();

    for (const t of tasks) {
      const tp = t.type?.trim() || "Other";
      typeCounts.set(tp, (typeCounts.get(tp) ?? 0) + 1);

      const mod = t.subModule?.trim() || "General";
      moduleCounts.set(mod, (moduleCounts.get(mod) ?? 0) + 1);

      for (const a of t.assignees) {
        const name = a.developerName.trim();
        if (name) devCounts.set(name, (devCounts.get(name) ?? 0) + 1);
      }
    }

    const byType = [...typeCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([label, count], i) => ({
        label,
        count,
        pct: total ? Math.round((count / total) * 100) : 0,
        color: TYPE_COLORS[i % TYPE_COLORS.length],
      }));

    const byModule = [...moduleCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([label, count]) => ({
        label,
        count,
        pct: total ? Math.round((count / total) * 100) : 0,
      }));

    const byDev = [...devCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({
        name,
        initials: getInitials(name),
        count,
      }));

    return {
      total,
      accepted,
      pending,
      open,
      acceptedPct,
      recent30,
      recent7,
      projectCount: activeProjectIds.size,
      moduleCount: moduleSet.size,
      versioned,
      byType,
      byModule,
      byDev,
      topType: byType[0] ?? null,
    };
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks.filter((t) => {
      if (projectFilter && (t.projectId ?? "none") !== projectFilter) return false;
      if (acceptFilter && t.acceptStatus !== acceptFilter) return false;
      if (!q) return true;
      const devs = t.assignees.map((a) => a.developerName).join(" ").toLowerCase();
      return (
        t.title.toLowerCase().includes(q) ||
        t.subModule.toLowerCase().includes(q) ||
        t.type.toLowerCase().includes(q) ||
        t.branch.toLowerCase().includes(q) ||
        t.endUsers.toLowerCase().includes(q) ||
        devs.includes(q) ||
        String(t.sno ?? "").includes(q)
      );
    });
  }, [tasks, query, projectFilter, acceptFilter]);

  const projectOptions = useMemo<[string, string][]>(
    () =>
      groups
        .filter((g) => tasks.some((t) => t.projectId === g.id))
        .map((g) => [g.id ?? "none", g.full || g.name]),
    [groups, tasks]
  );

  const hasFilters = !!(query || projectFilter || acceptFilter);

  const deliveredColumns: ColumnsType<DeliveredTask> = [
    {
      title: "S.No",
      dataIndex: "sno",
      key: "sno",
      align: "left",
      width: 78,
      render: (sno: number | null) => <span className="del-sno">{sno ?? "—"}</span>,
    },
    {
      title: "Module",
      dataIndex: "subModule",
      key: "subModule",
      render: (mod: string) => (mod ? <span className="del-mod-tag">{mod}</span> : <span className="muted">—</span>),
    },
    {
      title: "Item",
      dataIndex: "title",
      key: "title",
      render: (title: string, t) => (
        <div>
          <Link href={`/tasks?view=${t.id}`} style={{ color: "var(--fg)", fontWeight: 600 }}>
            {title}
          </Link>
          {t.version && <span className="del-ver-tag">{t.version}</span>}
        </div>
      ),
    },
    {
      title: "Type",
      dataIndex: "type",
      key: "type",
      render: (type: string) => (type ? <span className="del-type-tag">{type}</span> : <span className="muted">—</span>),
    },
    {
      title: "Developed by",
      key: "developedBy",
      render: (_, t) => {
        const names = t.assignees.map((a) => a.developerName).filter(Boolean);
        if (!names.length) return <span className="muted">—</span>;
        return (
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span className="del-avatar" style={{ width: 22, height: 22, fontSize: 9.5 }}>
              {getInitials(names[0])}
            </span>
            <span>{names.join(", ")}</span>
          </div>
        );
      },
    },
    {
      title: "Branch",
      dataIndex: "branch",
      key: "branch",
      render: (b: string) => b || <span className="muted">—</span>,
    },
    {
      title: "Business users",
      dataIndex: "endUsers",
      key: "endUsers",
      className: "muted",
      render: (u: string) => u || "—",
    },
    {
      title: "Acceptance",
      dataIndex: "acceptStatus",
      key: "acceptStatus",
      render: (v: string) => <ValueChip v={v} />,
    },
    {
      title: "Completed",
      dataIndex: "completedDate",
      key: "completedDate",
      className: "mono",
      render: (d: string | null) => fmtDay(d) || <span className="muted">—</span>,
    },
  ];

  return (
    <div className="del-wrap">
      {/* Executive KPI Hero Strip */}
      <section className="del-kpi-grid" aria-label="Delivered software summary">
        <div className="del-kpi" style={{ "--kpi-c": "var(--accent)" } as React.CSSProperties}>
          <div className="del-kpi-head">
            <span className="del-kpi-label">Total delivered</span>
            <span className="del-kpi-ico">
              <PackageCheck size={17} />
            </span>
          </div>
          <div className="del-kpi-body">
            <span className="del-kpi-val">{stats.total}</span>
            <span className="del-kpi-pill" style={{ "--pill-c": "var(--info)" } as React.CSSProperties}>
              {stats.moduleCount} module{stats.moduleCount === 1 ? "" : "s"}
            </span>
          </div>
          <div className="del-kpi-foot">
            <span>Across {stats.projectCount} project{stats.projectCount === 1 ? "" : "s"}</span>
            <span>{stats.versioned} versioned</span>
          </div>
        </div>

        <div className="del-kpi" style={{ "--kpi-c": "var(--ok)" } as React.CSSProperties}>
          <div className="del-kpi-head">
            <span className="del-kpi-label">User acceptance</span>
            <span className="del-kpi-ico">
              <ShieldCheck size={17} />
            </span>
          </div>
          <div className="del-kpi-body">
            <span className="del-kpi-val">{stats.acceptedPct}%</span>
            <span
              className="del-kpi-pill"
              style={
                {
                  "--pill-c": stats.pending > 0 ? "var(--warn)" : "var(--ok)",
                } as React.CSSProperties
              }
            >
              {stats.pending > 0 ? `${stats.pending} pending` : "All signed off"}
            </span>
          </div>
          <div className="del-kpi-bar">
            <i style={{ width: `${stats.acceptedPct}%` }} />
          </div>
          <div className="del-kpi-foot">
            <span>{stats.accepted} of {stats.total} accepted</span>
          </div>
        </div>

        <div className="del-kpi" style={{ "--kpi-c": "var(--info)" } as React.CSSProperties}>
          <div className="del-kpi-head">
            <span className="del-kpi-label">Delivered last 30d</span>
            <span className="del-kpi-ico">
              <CalendarCheck2 size={17} />
            </span>
          </div>
          <div className="del-kpi-body">
            <span className="del-kpi-val">{stats.recent30}</span>
            <span className="del-kpi-pill" style={{ "--pill-c": "var(--accent)" } as React.CSSProperties}>
              {stats.recent7} this week
            </span>
          </div>
          <div className="del-kpi-foot">
            <span>Recent release cadence</span>
          </div>
        </div>

        <div className="del-kpi" style={{ "--kpi-c": "var(--lms)" } as React.CSSProperties}>
          <div className="del-kpi-head">
            <span className="del-kpi-label">Primary delivery type</span>
            <span className="del-kpi-ico">
              <Sparkles size={17} />
            </span>
          </div>
          <div className="del-kpi-body">
            <span className="del-kpi-val" style={{ fontSize: 22 }}>
              {stats.topType ? stats.topType.label : "—"}
            </span>
            {stats.topType && (
              <span className="del-kpi-pill" style={{ "--pill-c": "var(--lms)" } as React.CSSProperties}>
                {stats.topType.pct}%
              </span>
            )}
          </div>
          <div className="del-kpi-foot">
            <span>
              {stats.topType ? `${stats.topType.count} items in this category` : "No items yet"}
            </span>
          </div>
        </div>
      </section>

      {/* Visual Breakdowns */}
      {tasks.length > 0 && (
        <div className="del-grid-2">
          <div className="del-card">
            <div className="del-card-head">
              <div>
                <h3 className="del-card-title">
                  <CheckCircle2 size={16} style={{ color: "var(--ok)" }} />
                  Acceptance &amp; deliverable mix
                </h3>
                <p className="del-card-sub">Sign-off coverage and breakdown by item type</p>
              </div>
            </div>

            <div className="del-seg-bar" title="Acceptance breakdown">
              {stats.accepted > 0 && (
                <div style={{ width: `${(stats.accepted / stats.total) * 100}%`, background: "var(--ok)" }} />
              )}
              {stats.pending > 0 && (
                <div style={{ width: `${(stats.pending / stats.total) * 100}%`, background: "var(--warn)" }} />
              )}
              {stats.open > 0 && (
                <div style={{ width: `${(stats.open / stats.total) * 100}%`, background: "var(--hold)" }} />
              )}
            </div>
            <div className="del-seg-legend">
              <span className="del-seg-item">
                <span className="del-dot" style={{ background: "var(--ok)" }} />
                Accepted ({stats.accepted})
              </span>
              {stats.pending > 0 && (
                <span className="del-seg-item">
                  <span className="del-dot" style={{ background: "var(--warn)" }} />
                  Pending ({stats.pending})
                </span>
              )}
              {stats.open > 0 && (
                <span className="del-seg-item">
                  <span className="del-dot" style={{ background: "var(--hold)" }} />
                  Open ({stats.open})
                </span>
              )}
            </div>

            <div className="del-bars">
              {stats.byType.map((item) => (
                <div key={item.label} className="del-bar-row">
                  <span className="del-bar-label" title={item.label}>
                    {item.label}
                  </span>
                  <div className="del-bar-track">
                    <div
                      className="del-bar-fill"
                      style={{ width: `${item.pct}%`, background: item.color }}
                    />
                  </div>
                  <span className="del-bar-val">{item.count}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="del-card">
            <div className="del-card-head">
              <div>
                <h3 className="del-card-title">
                  <Layers size={16} style={{ color: "var(--info)" }} />
                  Top modules &amp; contributors
                </h3>
                <p className="del-card-sub">Most delivered functional areas and developer output</p>
              </div>
            </div>

            <div className="del-bars">
              {stats.byModule.map((mod) => (
                <div key={mod.label} className="del-bar-row">
                  <span className="del-bar-label" title={mod.label}>
                    {mod.label}
                  </span>
                  <div className="del-bar-track">
                    <div
                      className="del-bar-fill"
                      style={{ width: `${mod.pct}%`, background: "var(--info)" }}
                    />
                  </div>
                  <span className="del-bar-val">{mod.count}</span>
                </div>
              ))}
            </div>

            {stats.byDev.length > 0 && (
              <div>
                <div
                  style={{
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: "var(--muted)",
                    marginBottom: 6,
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <Users size={13} />
                  Delivered by developer
                </div>
                <div className="del-dev-grid">
                  {stats.byDev.map((d) => (
                    <div key={d.name} className="del-dev-pill">
                      <div className="del-dev-left">
                        <span className="del-avatar">{d.initials}</span>
                        <span className="del-dev-name" title={d.name}>
                          {d.name}
                        </span>
                      </div>
                      <span className="del-dev-count">{d.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Search, Filter & Export Toolbar */}
      <div className="del-toolbar">
        <div className="del-toolbar-left">
          <Input
            prefix={<SearchOutlined style={{ color: "var(--muted)" }} />}
            placeholder="Search item, module, developer, branch..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            allowClear
            aria-label="Search delivered items"
            style={{ flex: "1 1 220px", maxWidth: 320 }}
          />
          {projectOptions.length > 1 && (
            <AntSelect
              aria-label="Filter by project"
              value={projectFilter}
              empty="All projects"
              options={projectOptions}
              onChange={(e) => setProjectFilter(e.target.value)}
              style={{ width: "auto", minWidth: 160 }}
            />
          )}
          <AntSelect
            aria-label="Filter by acceptance"
            value={acceptFilter}
            empty="All acceptance"
            options={[
              ["Accepted", "Accepted"],
              ["Pending", "Pending"],
              ["Open", "Open"],
            ]}
            onChange={(e) => setAcceptFilter(e.target.value)}
            style={{ width: "auto", minWidth: 145 }}
          />
          {hasFilters && (
            <button
              className="btn"
              type="button"
              onClick={() => {
                setQuery("");
                setProjectFilter("");
                setAcceptFilter("");
              }}
            >
              Clear
            </button>
          )}
        </div>
        <div className="del-toolbar-right">
          <span className="muted mono" style={{ fontSize: 12 }}>
            {filteredTasks.length} of {tasks.length} items
          </span>
          <a className="btn primary" href="/api/export" download>
            <Download size={14} style={{ display: "inline-block", verticalAlign: "-2px", marginRight: 6 }} />
            Download Excel
          </a>
        </div>
      </div>

      {/* Empty state */}
      {!tasks.length ? (
        <Empty title="Nothing delivered yet">
          Tasks moved to Completed are listed here as the delivered software register.
        </Empty>
      ) : !filteredTasks.length ? (
        <Empty title="No matching deliverables">
          Try clearing your search or changing the project/acceptance filter.
        </Empty>
      ) : (
        groups.map((g) => {
          const G = filteredTasks.filter((t) => t.projectId === g.id);
          if (!G.length) return null;
          const gAccepted = G.filter((t) => t.acceptStatus === "Accepted").length;
          const gPct = Math.round((gAccepted / G.length) * 100);
          return (
            <section key={g.id ?? "none"} className="del-project-card">
              <div className="del-project-head">
                <div className="del-project-title">
                  <span className="mtag" style={{ ["--mc" as string]: projectColor(g.name) }}>
                    {g.name}
                  </span>
                  <h3>{g.full || g.name}</h3>
                </div>
                <div className="del-project-meta">
                  <span className="del-meta-pill">{G.length} delivered</span>
                  <span
                    className="del-meta-pill"
                    style={{
                      color: gPct === 100 ? "var(--ok)" : "var(--muted)",
                    }}
                  >
                    {gPct}% accepted
                  </span>
                </div>
              </div>
              <AntTable<DeliveredTask>
                dataSource={G}
                columns={deliveredColumns}
                rowKey="id"
                pagination={{
                  defaultPageSize: 10,
                  showSizeChanger: true,
                  pageSizeOptions: ["10", "20", "50", "100"],
                }}
                emptyText="No delivered tasks"
              />
            </section>
          );
        })
      )}
    </div>
  );
}

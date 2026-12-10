"use client";
import Link from "next/link";
import {
  Download,
  Rocket,
  RefreshCw,
  Layers,
  Clock,
  PlayCircle,
  PauseCircle,
  Sparkles,
  CheckCircle2,
  CalendarCheck,
  AlertTriangle,
  Flame,
  LayoutDashboard,
  Building2,
  Search,
  Plus,
} from "lucide-react";
import type { TaskStatus } from "@prisma/client";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import { saveDailyNote, saveRollout } from "@/server/daily";
import { PRIORITY_COLOR, STATUS_MAP, projectColor } from "@/lib/constants";
import { fmtDay, today } from "@/lib/dates";
import { addDays } from "@/lib/work";
import { AItem, Empty, StatusChip } from "@/components/ui/bits";
import { Chip } from "@/components/ui/Chip";
import { Panel } from "@/components/ui/Panel";
import { RecordDetailModal } from "@/components/ui/RecordDetailModal";
import { toast } from "@/components/ui/Toaster";
import { useUrlUpdate } from "@/components/ui/useUrl";
import { AntDatePicker, AntTimePicker, AntSelect, AntInput, AntTextArea, AntTable, type ColumnsType } from "@/components/ui/antd";
import "./daily-dashboard.css";

function DailyKpiCard({
  label,
  value,
  sub,
  icon,
  color = "var(--accent)",
  bg = "var(--accent-soft)",
  bad = false,
}: {
  label: string;
  value: number;
  sub: string;
  icon: ReactNode;
  color?: string;
  bg?: string;
  bad?: boolean;
}) {
  const style = {
    ["--kpi-c" as string]: bad ? "var(--bad)" : color,
    ["--kpi-bg" as string]: bad ? "rgba(211,47,47,0.12)" : bg,
  };
  return (
    <div className={`dly-kpi-card${bad ? " is-bad" : ""}`} style={style}>
      <div className="dly-kpi-top">
        <span className="dly-kpi-label">{label}</span>
        <span className="dly-kpi-icon">{icon}</span>
      </div>
      <div className="dly-kpi-val">{value}</div>
      <div className="dly-kpi-sub">{sub}</div>
    </div>
  );
}

type Row = { id: string; ref: string; subModule: string; title: string; notes: string; owner: string; status: TaskStatus; priority: string; progress: number; due: string; doneOn: string; created: string };
type Rollout = { companyId: string; projectId: string; status: string; progress: number | null; startDate: string; targetDate: string; actualDate: string; owner: string; branches: string; notes: string; log: { d: string; from: string; to: string }[] };
export type DailyData = {
  D: string; isToday: boolean; P: string; C: string;
  projects: { id: string; name: string }[];
  companies: { id: string; name: string; country: string; code: string; branches: string[] }[];
  holdingName: string;
  rollouts: Rollout[];
  kpis: Record<"live" | "implementing" | "rolloutToday" | "open" | "notStarted" | "inProgress" | "hold" | "newToday" | "doneToday" | "dueToday" | "overdue", number>;
  trend: { d: string; open: number; done: number; created: number }[];
  note: { done: string; blockers: string; next: string; updatedAt: string };
  moved: { id: string; title: string; from: string | null; to: string; owner: string; subModule: string }[];
  rolloutMoves: { companyId: string; projectId: string; from: string; to: string; notes: string }[];
  lists: { due: Row[]; done: Row[]; created: Row[]; open: Row[] };
  total: number;
};

export const ROLLOUT_STATUSES = [
  { key: "none", label: "Add Planned", color: "var(--muted)" }, { key: "planned", label: "Planned", color: "var(--warn)" }, { key: "progress", label: "Implementing", color: "var(--info)" },
  { key: "uat", label: "UAT", color: "var(--lms)" }, { key: "live", label: "Live", color: "var(--ok)" }, { key: "hold", label: "On hold", color: "var(--bad)" },
];
const RO = Object.fromEntries(ROLLOUT_STATUSES.map(r => [r.key, r]));

export function DailyView({ data, canEdit, canManage }: { data: DailyData; canEdit: boolean; canManage: boolean }) {
  const { update } = useUrlUpdate();
  const [tab, setTab] = useState<"board" | "rollouts">("board");
  const [roSearch, setRoSearch] = useState("");
  const [movedLimit, setMovedLimit] = useState(30);
  const [roStatus, setRoStatus] = useState("");
  const [roCountry, setRoCountry] = useState("");
  const [cell, setCell] = useState<{ companyId: string; projectId: string } | null>(null);
  const [viewCell, setViewCell] = useState<{ companyId: string; projectId: string } | null>(null);
  const { D, isToday, kpis } = data;
  const pname = (data.P === "_all" ? "All projects" : data.projects.find(p => p.id === data.P)?.name ?? "") + (data.C ? ` · ${data.companies.find(c => c.id === data.C)?.name}` : "");
  const projName = (id: string) => data.projects.find(p => p.id === id)?.name ?? "";
  const compName = (id: string) => data.companies.find(c => c.id === id)?.name ?? "";
  const go = (d: string) => update({ d: d >= today() ? null : d });

  const countries = useMemo(
    () => [...new Set(data.companies.map(c => c.country).filter(Boolean))],
    [data.companies]
  );

  const filteredCompanies = useMemo(() => {
    const q = roSearch.trim().toLowerCase();
    return data.companies.filter(c => {
      if (roCountry && c.country !== roCountry) return false;
      if (q && !c.name.toLowerCase().includes(q) && !c.country.toLowerCase().includes(q) && !c.code.toLowerCase().includes(q)) {
        return false;
      }
      if (roStatus) {
        if (roStatus === "none") {
          // company has at least one system not planned
          const hasAnyNone = data.projects.some(p => {
            const r = data.rollouts.find(x => x.companyId === c.id && x.projectId === p.id);
            return !r || r.status === "none";
          });
          if (!hasAnyNone) return false;
        } else {
          const hasStatus = data.rollouts.some(r => r.companyId === c.id && r.status === roStatus);
          if (!hasStatus) return false;
        }
      }
      return true;
    });
  }, [data.companies, data.projects, data.rollouts, roCountry, roSearch, roStatus]);

  return (
    <>
      <div className="filters dly-filters">
        <div className="dly-filter-pair">
          <label className="muted" htmlFor="dd_proj" style={{ fontSize: 12 }}>Project</label>
          <AntSelect
            id="dd_proj"
            value={data.P}
            onChange={e => update({ p: e.target.value === "_all" ? null : e.target.value })}
            options={[["_all", "All projects"], ...data.projects.map(p => [p.id, p.name] as [string, string])]}
            style={{ width: "auto", minWidth: 160 }}
          />
        </div>
        <div className="dly-filter-pair">
          <label className="muted" htmlFor="dd_comp" style={{ fontSize: 12 }}>Company</label>
          <AntSelect
            id="dd_comp"
            value={data.C}
            onChange={e => update({ c: e.target.value })}
            options={[["", `${data.holdingName || "All"} group`], ...data.companies.map(c => [c.id, `${c.name}${c.country ? ` · ${c.country}` : ""}`] as [string, string])]}
            style={{ width: "auto", minWidth: 180 }}
          />
        </div>
        <div className="dly-date-group">
          <button className="btn" type="button" aria-label="Previous day" onClick={() => go(addDays(D, -1))}>‹</button>
          <AntDatePicker aria-label="Day" value={D} max={today()} onChange={e => e.target.value && go(e.target.value)} style={{ width: 140 }} />
          <button className="btn" type="button" aria-label="Next day" disabled={isToday} onClick={() => go(addDays(D, 1))}>›</button>
          {!isToday && <button className="btn" type="button" onClick={() => go(today())}>Today</button>}
        </div>
        <span className="dly-filters-spacer" style={{ flex: 1 }} />
        <div className="dly-filter-actions">
          <a className="btn" href={`/api/reports/day?d=${D}&p=${data.P}`} download>
            <Download size={14} style={{ display: "inline-block", verticalAlign: "-2px", marginRight: 6 }} />
            Download day report
          </a>
          {canEdit && <Link className="btn primary" href={`/tasks?new=1${data.P !== "_all" ? "&project=" + data.P : ""}`}>+ New item</Link>}
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        <span className="seg dly-seg" role="tablist" aria-label="Eram HCM board views">
          <button
            type="button"
            role="tab"
            aria-pressed={tab === "board"}
            onClick={() => setTab("board")}
          >
            <LayoutDashboard size={15} />
            <span>Daily board</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-pressed={tab === "rollouts"}
            onClick={() => setTab("rollouts")}
          >
            <Building2 size={15} />
            <span>Software implementation</span>
            <span
              className="mono"
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: "1px 6px",
                borderRadius: 99,
                background: tab === "rollouts" ? "rgba(255,255,255,0.2)" : "var(--sunk)",
              }}
            >
              {data.companies.length}
            </span>
          </button>
        </span>
      </div>

      {tab === "board" && (
        <>
          <p className="eyebrow">{pname} · development &amp; implementation items · {new Date(D + "T00:00:00Z").toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}{isToday ? " · today" : ""}</p>
          <div className="dly-kpi-grid">
            <DailyKpiCard label="Company systems live" value={kpis.live} sub="Active deployments" icon={<Rocket size={16} />} color="var(--ok)" bg="rgba(21,146,74,0.12)" />
            <DailyKpiCard label="Implementing / UAT" value={kpis.implementing} sub="In rollout pipeline" icon={<Layers size={16} />} color="var(--info)" bg="rgba(37,99,235,0.12)" />
            <DailyKpiCard label="Rollout changes today" value={kpis.rolloutToday} sub="Status updates" icon={<RefreshCw size={16} />} />
            <DailyKpiCard label={isToday ? "Open items now" : "Open at day end"} value={kpis.open} sub="Active backlog" icon={<Flame size={16} />} />
            <DailyKpiCard label="Not started" value={kpis.notStarted} sub="Queued items" icon={<Clock size={16} />} color="var(--muted)" bg="var(--sunk)" />
            <DailyKpiCard label="In progress / testing" value={kpis.inProgress} sub="Being worked on" icon={<PlayCircle size={16} />} color="var(--info)" bg="rgba(37,99,235,0.12)" />
            <DailyKpiCard label="On hold / blocked" value={kpis.hold} sub={kpis.hold > 0 ? "Needs unblocking" : "No blockers"} icon={<PauseCircle size={16} />} bad={kpis.hold > 0} color="var(--warn)" bg="rgba(199,116,8,0.12)" />
            <DailyKpiCard label="New today" value={kpis.newToday} sub="Created on this day" icon={<Sparkles size={16} />} color="var(--info)" bg="rgba(37,99,235,0.12)" />
            <DailyKpiCard label="Completed today" value={kpis.doneToday} sub="Finished items" icon={<CheckCircle2 size={16} />} color="var(--ok)" bg="rgba(21,146,74,0.12)" />
            <DailyKpiCard label="Due today" value={kpis.dueToday} sub={kpis.dueToday > 0 ? "Target date today" : "None due today"} icon={<CalendarCheck size={16} />} bad={kpis.dueToday > 0} color="var(--warn)" bg="rgba(199,116,8,0.12)" />
            <DailyKpiCard label="Overdue" value={kpis.overdue} sub={kpis.overdue > 0 ? "Past due date" : "On schedule"} icon={<AlertTriangle size={16} />} bad={kpis.overdue > 0} color="var(--bad)" bg="rgba(211,47,47,0.12)" />
          </div>

          {data.total > 0 && <Trend trend={data.trend} kpis={kpis} />}

          <div className="two">
            <div>
              <h2 className="sec">Status update for the day</h2>
              <DayNote key={data.P + D} projectId={data.P} date={D} note={data.note} canEdit={canEdit} />
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 10 }}>
                <h2 className="sec" style={{ margin: 0 }}>
                  Moved today{" "}
                  {(data.moved.length + data.rolloutMoves.length) > 0 && (
                    <span className="muted" style={{ fontWeight: 500, fontSize: 13 }}>
                      ({data.moved.length + data.rolloutMoves.length})
                    </span>
                  )}
                </h2>
                {data.moved.length > movedLimit && (
                  <span className="muted" style={{ fontSize: 12 }}>
                    Showing {movedLimit} of {data.moved.length}
                  </span>
                )}
              </div>
              {!data.moved.length && !data.rolloutMoves.length ? <Empty title="No status changes recorded">{isToday ? "Changes made today in this tracker appear here as they happen." : "Nothing was changed on this day."}</Empty> : (
                <div style={{ maxHeight: 380, overflowY: "auto", paddingRight: 4 }}>
                  <div className="alist">
                    {data.rolloutMoves.map((r, i) => (
                      <AItem key={"r" + i} color={RO[r.to]?.color ?? "var(--muted)"} title={`${projName(r.projectId)} at ${compName(r.companyId)}`} sub={<>{RO[r.from]?.label ?? "—"} → {RO[r.to]?.label ?? r.to}{r.notes && ` · ${r.notes.slice(0, 80)}`}</>} />
                    ))}
                    {data.moved.slice(0, movedLimit).map((m, i) => (
                      <AItem key={"m" + i} color={STATUS_MAP[m.to as TaskStatus]?.color ?? "var(--muted)"} href={`/tasks?view=${m.id}`} title={m.title}
                        sub={<>{m.from ? `${STATUS_MAP[m.from as TaskStatus]?.label ?? m.from} → ` : "Created as "}{STATUS_MAP[m.to as TaskStatus]?.label ?? m.to} · {m.owner || "Unassigned"}</>}
                        right={m.subModule ? <span className="muted" style={{ fontSize: 12 }}>{m.subModule}</span> : undefined} />
                    ))}
                  </div>
                  {data.moved.length > movedLimit && (
                    <div style={{ display: "flex", justifyContent: "center", gap: 8, marginTop: 10, paddingBottom: 4 }}>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => setMovedLimit(l => l + 50)}
                      >
                        Show more ({data.moved.length - movedLimit} remaining)
                      </button>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => setMovedLimit(data.moved.length)}
                      >
                        Show all
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {data.total === 0 ? (
            <div style={{ marginTop: 18 }}><Empty title={`No items for ${pname} yet`}>Development and implementation items appear here once added or uploaded. Every status change is recorded by day, so this board can show what moved today.</Empty></div>
          ) : (
            <>
              <ItemTable title="Due today & overdue" rows={data.lists.due} D={D} />
              <ItemTable title="Completed today" rows={data.lists.done} D={D} extra="Completed" />
              <ItemTable title="New today" rows={data.lists.created} D={D} extra="Created" />
              <ItemTable title={isToday ? "All open items" : "Open at day end"} rows={data.lists.open} D={D} />
            </>
          )}
        </>
      )}

      {tab === "rollouts" && (
        <>
          <p className="eyebrow">{data.holdingName || "Group"} · software implementation by company</p>
          {!data.companies.length ? <Empty title="No group companies">Add the companies under the holding in the Admin dashboard first.</Empty> : (() => {
            const rolloutColumns: ColumnsType<DailyData["companies"][number]> = [
              {
                title: "Country",
                dataIndex: "country",
                key: "country",
                width: 120,
                fixed: "left",
                render: (country: string, c, ix) => (ix === 0 || filteredCompanies[ix - 1].country !== c.country) ? <b style={{ whiteSpace: "nowrap" }}>{country || "—"}</b> : null,
              },
              {
                title: "Company",
                dataIndex: "name",
                key: "name",
                width: 210,
                fixed: "left",
                render: (name: string, c) => (
                  <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={name}>
                    <span style={{ fontWeight: 600 }}>{name}</span>
                    {c.code && <> <span className="mono muted" style={{ fontSize: 11 }}>{c.code}</span></>}
                  </div>
                ),
              },
              ...data.projects.map(p => ({
                title: <span className="mtag" style={{ ["--mc" as string]: projectColor(p.name) }}>{p.name}</span>,
                key: p.id,
                width: 145,
                align: "center" as const,
                render: (_: any, c: DailyData["companies"][number]) => {
                  const r = data.rollouts.find(x => x.companyId === c.id && x.projectId === p.id);
                  const statusKey = r?.status ?? "none";
                  const isPlanned = statusKey !== "none";
                  const s = RO[statusKey] ?? RO.none;
                  const dt = statusKey === "live" ? r?.actualDate || r?.targetDate : r?.targetDate;
                  return (
                    <div
                      style={{ cursor: isPlanned || canManage ? "pointer" : undefined, whiteSpace: "nowrap" }}
                      title={
                        isPlanned
                          ? `View ${p.name} plan for ${c.name}`
                          : canManage
                            ? `Add ${p.name} plan for ${c.name}`
                            : undefined
                      }
                      onClick={
                        isPlanned
                          ? () => setViewCell({ companyId: c.id, projectId: p.id })
                          : canManage
                            ? () => setCell({ companyId: c.id, projectId: p.id })
                            : undefined
                      }
                    >
                      {!isPlanned ? (
                        <span className={`dly-add-plan-pill${canManage ? " is-interactive" : ""}`}>
                          {canManage && <Plus size={11} strokeWidth={2.4} />}
                          {s.label}
                        </span>
                      ) : (
                        <Chip color={s.color} dot>{s.label}</Chip>
                      )}
                      {dt && <div className="mono muted" style={{ fontSize: 11, marginTop: 2 }}>{statusKey === "live" ? "since " : "target "}{fmtDay(dt)}</div>}
                      {r && statusKey !== "live" && statusKey !== "none" && r.progress != null && (
                        <div className="prog" style={{ margin: "4px auto 0", width: 70, ["--mc" as string]: projectColor(p.name) }}>
                          <i style={{ width: r.progress + "%" }} />
                        </div>
                      )}
                    </div>
                  );
                },
              })),
            ];

            return (
              <>
                <div className="dly-rollout-toolbar">
                  <div className="dly-rollout-filters">
                    <AntInput
                      value={roSearch}
                      onChange={e => setRoSearch(e.target.value)}
                      placeholder="Search company, code, country…"
                      prefix={<Search size={14} className="muted" />}
                      allowClear
                      className="dly-ro-search"
                      style={{ width: 230 }}
                    />
                    {countries.length > 0 && (
                      <AntSelect
                        value={roCountry}
                        onChange={e => setRoCountry(e.target.value)}
                        aria-label="Filter by country"
                        options={[["", "All countries"], ...countries.map(c => [c, c] as [string, string])]}
                        style={{ width: "auto", minWidth: 140 }}
                      />
                    )}
                    <AntSelect
                      value={roStatus}
                      onChange={e => setRoStatus(e.target.value)}
                      aria-label="Filter by rollout status"
                      options={[["", "All statuses"], ...ROLLOUT_STATUSES.map(s => [s.key, s.label] as [string, string])]}
                      style={{ width: "auto", minWidth: 150 }}
                    />
                    {(roSearch || roCountry || roStatus) && (
                      <button
                        type="button"
                        className="btn"
                        onClick={() => { setRoSearch(""); setRoCountry(""); setRoStatus(""); }}
                      >
                        Reset
                      </button>
                    )}
                  </div>
                  <span className="muted" style={{ fontSize: 12 }}>
                    Showing {filteredCompanies.length} of {data.companies.length} companies · {data.projects.length} systems
                  </span>
                </div>

                <div className="dly-table-card">
                  <AntTable
                    dataSource={filteredCompanies}
                    columns={rolloutColumns}
                    rowKey="id"
                    scroll={{ x: "max-content" }}
                    pagination={{ pageSize: 10 }}
                    summary={() => data.holdingName ? (
                      <AntTable.Summary.Row style={{ background: "var(--sunk)" }}>
                        <AntTable.Summary.Cell index={0} colSpan={2}>
                          <b>{data.holdingName}</b> <span className="muted" style={{ fontSize: 12, fontWeight: "normal" }}>holding · {data.companies.length} companies · {countries.length} countries</span>
                        </AntTable.Summary.Cell>
                        {data.projects.map((p, idx) => (
                          <AntTable.Summary.Cell key={p.id} index={2 + idx} align="center">
                            <span className="mono"><b>{data.companies.filter(c => data.rollouts.some(r => r.companyId === c.id && r.projectId === p.id && r.status === "live")).length}</b><span className="muted" style={{ fontWeight: "normal" }}>/{data.companies.length} live</span></span>
                          </AntTable.Summary.Cell>
                        ))}
                      </AntTable.Summary.Row>
                    ) : null}
                    emptyText="No companies match the filters"
                  />
                </div>
                <div className="legend" style={{ marginTop: 8 }}>{ROLLOUT_STATUSES.map(s => <span key={s.key}><i className="dot" style={{ background: s.color }} />{s.label}</span>)}<span>Click a planned cell to view details{canManage ? ", or Add Planned to set a plan." : "."}</span></div>
              </>
            );
          })()}
        </>
      )}
      {viewCell && (
        <RolloutDetailModal
          {...viewCell}
          data={data}
          canManage={canManage}
          onClose={() => setViewCell(null)}
          onEdit={() => {
            const target = viewCell;
            setViewCell(null);
            setCell(target);
          }}
        />
      )}
      {cell && <RolloutPanel {...cell} data={data} onClose={() => setCell(null)} />}
    </>
  );
}

function Trend({ trend, kpis }: { trend: DailyData["trend"]; kpis: DailyData["kpis"] }) {
  const [hover, setHover] = useState<number | null>(null);
  const mx = Math.max(1, ...trend.map(r => r.open)), mc = Math.max(1, ...trend.map(r => Math.max(r.done, r.created)));
  const W = 700, H = 150, bw = W / 14;
  const last = trend[13];
  const linePts = trend.map((r, x) => `${x * bw + bw / 2},${H - (r.open / mx) * H * 0.92}`).join(" ");
  const areaPts = `${linePts} ${13 * bw + bw / 2},${H} ${bw / 2},${H}`;

  const totalStatus = Math.max(1, kpis.notStarted + kpis.inProgress + kpis.hold + kpis.doneToday);
  const activePct = Math.round(((kpis.inProgress + kpis.doneToday) / totalStatus) * 100);
  const r = 50;
  const c = 2 * Math.PI * r;
  const dash = (activePct / 100) * c;

  return (
    <div className="dly-charts-grid">
      <div className="dly-card">
        <div className="dly-card-head">
          <div>
            <h3 className="dly-card-title">Last 14 days</h3>
            <p className="dly-card-sub">Open items trend vs. daily new &amp; completed</p>
          </div>
          <div className="dly-legend">
            <span className="dly-legend-item"><span className="dly-legend-dot" style={{ background: "var(--accent)" }} />Open</span>
            <span className="dly-legend-item"><span className="dly-legend-dot" style={{ background: "var(--info)" }} />New</span>
            <span className="dly-legend-item"><span className="dly-legend-dot" style={{ background: "var(--ok)" }} />Completed</span>
          </div>
        </div>
        <div style={{ position: "relative" }}>
          <svg viewBox={`0 0 ${W} ${H + 34}`} style={{ width: "100%", display: "block" }} role="img" aria-label="Open items, new and completed per day for the last 14 days">
            <defs>
              <linearGradient id="dlyOpenGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.22" />
                <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.01" />
              </linearGradient>
            </defs>
            {[0, 0.5, 1].map(t => <line key={t} x1={0} x2={W} y1={H - t * H} y2={H - t * H} stroke="var(--line)" strokeDasharray="3 3" />)}
            <polygon points={areaPts} fill="url(#dlyOpenGrad)" />
            {trend.map((r, x) => {
              const cx = x * bw, ch = (r.done / mc) * H * 0.52, nh = (r.created / mc) * H * 0.52;
              return (
                <g key={r.d} onMouseEnter={() => setHover(x)} onMouseLeave={() => setHover(null)} style={{ cursor: "pointer" }}>
                  <rect x={cx} y={0} width={bw} height={H + 24} fill="transparent" />
                  <rect x={cx + bw * 0.2} y={H - nh} width={bw * 0.28} height={nh} rx={2} fill="var(--info)" opacity={hover === x ? 0.95 : 0.72} />
                  <rect x={cx + bw * 0.52} y={H - ch} width={bw * 0.28} height={ch} rx={2} fill="var(--ok)" opacity={hover === x ? 1 : 0.85} />
                  <text x={cx + bw / 2} y={H + 18} textAnchor="middle" fontSize={10.5} fontWeight={hover === x ? 700 : 500} fill={hover === x ? "var(--fg)" : "var(--muted)"} fontFamily="var(--mono)">{r.d.slice(8)}</text>
                </g>
              );
            })}
            <polyline fill="none" stroke="var(--accent)" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" points={linePts} />
            {trend.map((r, x) => (
              <circle key={r.d} cx={x * bw + bw / 2} cy={H - (r.open / mx) * H * 0.92} r={hover === x || x === 13 ? 4.5 : 3} fill="var(--surface)" stroke="var(--accent)" strokeWidth={2.2} />
            ))}
            <text x={13 * bw + bw / 2} y={H - (last.open / mx) * H * 0.92 - 9} textAnchor="end" fontSize={11} fontWeight={700} fill="var(--accent)" fontFamily="var(--mono)">{last.open} open</text>
          </svg>
          {hover !== null && trend[hover] && (
            <div style={{ position: "absolute", top: 4, left: 8, background: "var(--surface)", border: "1px solid var(--line2)", borderRadius: 8, padding: "6px 10px", fontSize: 11.5, boxShadow: "var(--sh)", pointerEvents: "none" }}>
              <div style={{ fontWeight: 700, marginBottom: 2 }}>{fmtDay(trend[hover].d)}</div>
              <div style={{ color: "var(--accent)" }}>Open: <b>{trend[hover].open}</b></div>
              <div style={{ color: "var(--info)" }}>New: <b>{trend[hover].created}</b></div>
              <div style={{ color: "var(--ok)" }}>Completed: <b>{trend[hover].done}</b></div>
            </div>
          )}
        </div>
      </div>

      <div className="dly-card">
        <div className="dly-card-head">
          <div>
            <h3 className="dly-card-title">Workload breakdown</h3>
            <p className="dly-card-sub">Current item status distribution</p>
          </div>
        </div>
        <div className="dly-donut-wrap">
          <svg width="128" height="128" viewBox="0 0 128 128" style={{ flexShrink: 0 }}>
            <circle cx="64" cy="64" r={r} fill="none" stroke="var(--sunk)" strokeWidth="14" />
            <circle cx="64" cy="64" r={r} fill="none" stroke="var(--accent)" strokeWidth="14" strokeDasharray={`${dash} ${c}`} strokeLinecap="round" transform="rotate(-90 64 64)" />
            <text x="64" y="61" textAnchor="middle" fontSize="20" fontWeight="700" fill="var(--fg)">{kpis.open}</text>
            <text x="64" y="78" textAnchor="middle" fontSize="10.5" fill="var(--muted)">open items</text>
          </svg>
          <div className="dly-donut-stats">
            <div className="dly-stat-row">
              <span className="dly-legend-item"><span className="dly-legend-dot" style={{ background: "var(--info)" }} />In progress / QA</span>
              <strong>{kpis.inProgress}</strong>
            </div>
            <div className="dly-stat-row">
              <span className="dly-legend-item"><span className="dly-legend-dot" style={{ background: "var(--muted)" }} />Not started</span>
              <strong>{kpis.notStarted}</strong>
            </div>
            <div className="dly-stat-row">
              <span className="dly-legend-item"><span className="dly-legend-dot" style={{ background: "var(--warn)" }} />On hold / blocked</span>
              <strong style={{ color: kpis.hold > 0 ? "var(--warn)" : undefined }}>{kpis.hold}</strong>
            </div>
            <div className="dly-stat-row">
              <span className="dly-legend-item"><span className="dly-legend-dot" style={{ background: "var(--ok)" }} />Completed today</span>
              <strong style={{ color: "var(--ok)" }}>{kpis.doneToday}</strong>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function DayNote({ projectId, date, note, canEdit }: { projectId: string; date: string; note: DailyData["note"]; canEdit: boolean }) {
  const [f, setF] = useState({ done: note.done, blockers: note.blockers, next: note.next });
  const [busy, start] = useTransition();
  const dirty = f.done !== note.done || f.blockers !== note.blockers || f.next !== note.next;
  return (
    <div className="tablewrap" style={{ padding: 14, display: "grid", gap: 10 }}>
      <div className="field"><label htmlFor="dn_done">Done today / summary</label><AntTextArea id="dn_done" rows={2} placeholder="What moved forward today" value={f.done} disabled={!canEdit} onChange={e => setF({ ...f, done: e.target.value })} /></div>
      <div className="field"><label htmlFor="dn_block">Blockers and decisions needed</label><AntTextArea id="dn_block" rows={2} placeholder="Waiting on…" value={f.blockers} disabled={!canEdit} onChange={e => setF({ ...f, blockers: e.target.value })} /></div>
      <div className="field"><label htmlFor="dn_next">Plan for next working day</label><AntTextArea id="dn_next" rows={2} value={f.next} disabled={!canEdit} onChange={e => setF({ ...f, next: e.target.value })} /></div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
        <span className="muted" style={{ fontSize: 12 }}>{note.updatedAt ? `Saved ${new Date(note.updatedAt).toLocaleString()}` : "Not saved yet for this day"}{dirty && " · unsaved changes"}</span>
        {canEdit && <button className="btn primary" type="button" disabled={busy || !dirty} onClick={() => start(async () => { const r = await saveDailyNote(projectId, date, f); if (r.ok) toast.success("Status update saved"); else toast.error(r.error); })}>Save update</button>}
      </div>
    </div>
  );
}

function ItemTable({ title, rows, D, extra }: { title: string; rows: Row[]; D: string; extra?: "Completed" | "Created" }) {
  const columns: ColumnsType<Row> = [
    {
      title: "Ref",
      dataIndex: "ref",
      key: "ref",
      width: 80,
      render: (ref: string) => <span className="mono muted">{ref}</span>,
    },
    {
      title: "Module",
      dataIndex: "subModule",
      key: "subModule",
      render: (sub: string) => sub || "—",
    },
    {
      title: "Details",
      dataIndex: "title",
      key: "title",
      render: (t: string, r: Row) => (
        <>
          <Link href={`/tasks?view=${r.id}`} style={{ color: "inherit", fontWeight: 500 }}>{t}</Link>
          {r.notes && <div className="muted" style={{ fontSize: 12 }}>{r.notes.slice(0, 140)}</div>}
        </>
      ),
    },
    {
      title: "Owner",
      dataIndex: "owner",
      key: "owner",
      render: (owner: string) => owner || "—",
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      width: 120,
      render: (status: TaskStatus) => <StatusChip status={status} />,
    },
    {
      title: "Priority",
      dataIndex: "priority",
      key: "priority",
      render: (priority: string) => priority ? (
        <Chip color={PRIORITY_COLOR[priority as keyof typeof PRIORITY_COLOR] ?? "var(--muted)"}>{priority}</Chip>
      ) : "—",
    },
    {
      title: "Progress",
      dataIndex: "progress",
      key: "progress",
      align: "right",
      render: (prog: number) => <span className="mono">{prog}%</span>,
    },
    {
      title: "Due",
      dataIndex: "due",
      key: "due",
      render: (due: string, r: Row) => (
        <span className="mono" style={due && due < D && r.status !== "done" ? { color: "var(--bad)" } : undefined}>
          {fmtDay(due)}
        </span>
      ),
    },
    ...(extra ? [{
      title: extra,
      key: "extra",
      render: (_: any, r: Row) => (
        <span className="mono">{fmtDay(extra === "Completed" ? r.doneOn : r.created)}</span>
      ),
    }] : []),
  ];

  return (
    <>
      <h2 className="sec">{title} <span className="mono muted" style={{ fontSize: 14 }}>{rows.length}</span></h2>
      <div className="dly-table-card">
        <AntTable
          dataSource={rows}
          columns={columns}
          rowKey="id"
          pagination={{ defaultPageSize: 10, showSizeChanger: true, pageSizeOptions: ["10", "20", "50", "100"] }}
          emptyText={`No ${title.toLowerCase()} items`}
        />
      </div>
    </>
  );
}

function RolloutDetailModal({
  companyId,
  projectId,
  data,
  canManage,
  onClose,
  onEdit,
}: {
  companyId: string;
  projectId: string;
  data: DailyData;
  canManage: boolean;
  onClose: () => void;
  onEdit: () => void;
}) {
  const r = data.rollouts.find(x => x.companyId === companyId && x.projectId === projectId);
  const c = data.companies.find(x => x.id === companyId);
  const p = data.projects.find(x => x.id === projectId);
  if (!c || !p) return null;

  const statusKey = r?.status ?? "none";
  const s = RO[statusKey] ?? RO.none;
  const pct = r?.progress ?? (statusKey === "live" ? 100 : 0);
  const branches = r?.branches || c.branches.join(", ");

  return (
    <RecordDetailModal
      title={`${p.name} · ${c.name}`}
      subtitle={[c.country, c.code, data.holdingName && `${data.holdingName} group`].filter(Boolean).join(" · ")}
      badges={
        <>
          <Chip color={s.color} dot>{s.label}</Chip>
          {r?.progress != null && <Chip color={projectColor(p.name)}>{pct}% complete</Chip>}
        </>
      }
      onClose={onClose}
      canEdit={canManage}
      onEdit={onEdit}
      editTitle="Edit rollout plan"
      sections={[
        {
          title: "Implementation details",
          items: [
            { label: "Status", value: <Chip color={s.color} dot>{s.label}</Chip> },
            {
              label: "Progress",
              value: (
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span className="mono" style={{ fontWeight: 600 }}>{r?.progress != null ? `${r.progress}%` : "—"}</span>
                  {r?.progress != null && (
                    <div className="prog" style={{ width: 90, ["--mc" as string]: projectColor(p.name) }}>
                      <i style={{ width: `${r.progress}%` }} />
                    </div>
                  )}
                </div>
              ),
            },
            { label: "Owner", value: r?.owner || <span className="muted">—</span> },
            { label: "Branches covered", value: branches || <span className="muted">—</span>, full: true },
          ],
        },
        {
          title: "Timeline",
          items: [
            { label: "Start date", value: r?.startDate ? <span className="mono">{fmtDay(r.startDate)}</span> : <span className="muted">—</span> },
            { label: "Target go-live", value: r?.targetDate ? <span className="mono">{fmtDay(r.targetDate)}</span> : <span className="muted">—</span> },
            { label: "Actual go-live", value: r?.actualDate ? <span className="mono">{fmtDay(r.actualDate)}</span> : <span className="muted">—</span> },
          ],
        },
        ...(r?.notes
          ? [
              {
                title: "Notes & blockers",
                items: [{ label: "Current status / blockers", value: <div style={{ whiteSpace: "pre-wrap" }}>{r.notes}</div>, full: true }],
              },
            ]
          : []),
      ]}
    >
      {r && r.log.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--muted)", marginBottom: 8 }}>
            Status history
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
            {[...r.log].reverse().map((l, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 10px", borderRadius: 8, background: "var(--sunk)" }}>
                <span className="mono muted" style={{ fontSize: 12 }}>{fmtDay(l.d)}</span>
                <span>{RO[l.from]?.label ?? "—"} → <b style={{ fontWeight: 600 }}>{RO[l.to]?.label ?? l.to}</b></span>
              </div>
            ))}
          </div>
        </div>
      )}
    </RecordDetailModal>
  );
}

function RolloutPanel({ companyId, projectId, data, onClose }: { companyId: string; projectId: string; data: DailyData; onClose: () => void }) {
  const r = data.rollouts.find(x => x.companyId === companyId && x.projectId === projectId);
  const c = data.companies.find(x => x.id === companyId)!, p = data.projects.find(x => x.id === projectId)!;
  const initial = { status: r?.status ?? "none", progress: r?.progress != null ? String(r.progress) : "", startDate: r?.startDate ?? "", targetDate: r?.targetDate ?? "", actualDate: r?.actualDate ?? "", owner: r?.owner ?? "", branches: r?.branches || c.branches.join(", "), notes: r?.notes ?? "" };
  const [f, setF] = useState(initial);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const dirty = JSON.stringify(f) !== JSON.stringify(initial);
  const set = (k: keyof typeof f, v: string) => setF(x => ({ ...x, [k]: v }));
  const field = (k: keyof typeof f, label: string, type = "text", full = false) => (
    <div className={"field" + (full ? " full" : "")}>
      <label htmlFor={"ro_" + k}>{label}</label>
      {type === "date" ? (
        <AntDatePicker id={"ro_" + k} value={f[k]} onChange={e => set(k, e.target.value)} />
      ) : type === "time" ? (
        <AntTimePicker id={"ro_" + k} value={f[k]} onChange={e => set(k, e.target.value)} />
      ) : (
        <AntInput id={"ro_" + k} type={type} value={f[k]} onChange={e => set(k, e.target.value)} />
      )}
    </div>
  );
  return (
    <Panel title={`${p.name} · ${c.name}`} subtitle={[c.country, data.holdingName && `${data.holdingName} group`].filter(Boolean).join(" · ")} dirty={dirty} onClose={onClose}
      footer={({ requestClose }) => (
        <>
          <span />
          <div>
            <button className="btn" type="button" onClick={requestClose}>Cancel</button>
            <button className="btn primary" type="button" disabled={busy} onClick={() => start(async () => { setError(""); const res = await saveRollout({ ...f, companyId, projectId, status: f.status as "none" }); if (!res.ok) { setError(res.error); toast.error(res.error); return; } toast.success("Saved"); onClose(); })}>Save</button>
          </div>
        </>
      )}>
      <form className="form" onSubmit={e => e.preventDefault()}>
        <div className="field">
          <label htmlFor="ro_st">Implementation status</label>
          <AntSelect
            id="ro_st"
            value={f.status}
            onChange={e => { const v = e.target.value; setF(x => ({ ...x, status: v, ...(v === "live" ? { progress: "100", actualDate: x.actualDate || today() } : {}) })); }}
            options={ROLLOUT_STATUSES.map(s => [s.key, s.label])}
          />
        </div>
        {field("progress", "Progress %", "number")}
        {field("startDate", "Start date", "date")}{field("targetDate", "Target go-live", "date")}{field("actualDate", "Actual go-live", "date")}
        {field("owner", "Owner")}{field("branches", "Branches covered", "text", true)}
        <div className="field full"><label htmlFor="ro_nt">Current status / blockers</label><AntTextArea id="ro_nt" value={f.notes} onChange={e => set("notes", e.target.value)} /></div>
        {r && r.log.length > 0 && (
          <div className="field full"><label>History</label>
            <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
              {[...r.log].reverse().map((l, i) => <div key={i}><span className="mono muted">{fmtDay(l.d)}</span> · {RO[l.from]?.label ?? "—"} → <b style={{ fontWeight: 600 }}>{RO[l.to]?.label ?? l.to}</b></div>)}
            </div>
          </div>
        )}
        {error && <p className="field full" role="alert" style={{ color: "var(--bad)", margin: 0 }}>{error}</p>}
      </form>
    </Panel>
  );
}

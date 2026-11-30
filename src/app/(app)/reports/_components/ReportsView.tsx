"use client";

import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Flag,
  FolderKanban,
  Layers,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Users,
} from "lucide-react";
import { UrlFilters } from "@/components/ui/UrlFilters";
import { Chip } from "@/components/ui/Chip";
import {
  DonutChart,
  InteractiveAreaChart,
  InteractiveBarChart,
  ProgressRing,
  type DonutSlice,
} from "./ReportsCharts";
import "./reports.css";

export type StageItem = {
  label: string;
  count: number;
  pct: number;
  color: string;
};

export type DeveloperStat = {
  id: string;
  name: string;
  firstName: string;
  initials: string;
  completed: number;
  moves: number;
  issuesResolved: number;
};

export type MilestoneItem = {
  id: string;
  title: string;
  projectName: string;
  targetLabel: string;
  doneLabel: string | null;
  status: string;
  color: string;
};

export type ProjectHealthItem = {
  id: string;
  name: string;
  code: string;
  total: number;
  done: number;
  open: number;
  openIssues: number;
  pct: number;
};

export type ReportsViewProps = {
  todayStr: string;
  projects: [string, string][];
  selectedProjectName: string | null;
  kpis: {
    totalItems: number;
    doneItems: number;
    donePct: number;
    liveItems: number;
    acceptedItems: number;
    openNow: number;
    openDelta: number;
    activeItems: number;
    issuesTotal: number;
    issuesResolved: number;
    issuesOpen: number;
    issuesLate: number;
    slaPct: number | null;
    avgResolveHours: number | null;
    milestonesTotal: number;
    milestonesDone: number;
    milestonesMissed: number;
  };
  stages: StageItem[];
  statusSlices: DonutSlice[];
  weekLabels: string[];
  weeklyCompleted: number[];
  weeklyNew: number[];
  undatedDoneCount: number;
  openTrend: number[];
  weeklyIssuesRaised: number[];
  weeklyIssuesResolved: number[];
  issuePriorities: { label: string; count: number; color: string }[];
  developers: DeveloperStat[];
  milestones: MilestoneItem[];
  projectHealth: ProjectHealthItem[];
};

export function ReportsView({
  todayStr,
  projects,
  selectedProjectName,
  kpis,
  stages,
  statusSlices,
  weekLabels,
  weeklyCompleted,
  weeklyNew,
  undatedDoneCount,
  openTrend,
  weeklyIssuesRaised,
  weeklyIssuesResolved,
  issuePriorities,
  developers,
  milestones,
  projectHealth,
}: ReportsViewProps) {
  const totalCompleted12w = weeklyCompleted.reduce((a, b) => a + b, 0);
  const totalNew12w = weeklyNew.reduce((a, b) => a + b, 0);
  const totalRaised12w = weeklyIssuesRaised.reduce((a, b) => a + b, 0);
  const totalIssResolved12w = weeklyIssuesResolved.reduce((a, b) => a + b, 0);
  const peakOpen = openTrend.length ? Math.max(...openTrend) : 0;
  const totalPrio = issuePriorities.reduce((a, p) => a + p.count, 0);

  const msPct = kpis.milestonesTotal
    ? Math.round((kpis.milestonesDone / kpis.milestonesTotal) * 100)
    : 0;

  return (
    <div className="rep-wrap">
      {/* Filter & Export Toolbar */}
      <div className="rep-toolbar">
        <div className="rep-toolbar-left">
          <UrlFilters
            selects={[
              {
                key: "p",
                all: "All projects",
                options: projects,
              },
            ]}
          />
          {selectedProjectName && (
            <span className="rep-badge">
              <span className="rep-badge-dot" style={{ background: "var(--accent)" }} />
              Filtered: {selectedProjectName}
            </span>
          )}
        </div>
        <div className="rep-toolbar-right">
          <a className="btn" href={`/api/reports/week?d=${todayStr}`} download>
            <Download size={14} style={{ display: "inline-block", verticalAlign: "-2px", marginRight: 6 }} />
            Week report
          </a>
          <a className="btn primary" href="/api/reports/mgmt" download>
            <Download size={14} style={{ display: "inline-block", verticalAlign: "-2px", marginRight: 6 }} />
            Management summary
          </a>
        </div>
      </div>

      {/* Executive KPI Hero Strip */}
      <section className="rep-kpi-grid" aria-label="Key performance indicators">
        {/* 1. Delivery Progress */}
        <div className="rep-kpi" style={{ "--kpi-c": "var(--accent)" } as React.CSSProperties}>
          <div className="rep-kpi-head">
            <span className="rep-kpi-label">Delivery completion</span>
            <span className="rep-kpi-ico">
              <CheckCircle2 size={17} />
            </span>
          </div>
          <div className="rep-kpi-body">
            <span className="rep-kpi-val">{kpis.donePct}%</span>
            <span className="rep-kpi-pill" style={{ "--pill-c": "var(--ok)" } as React.CSSProperties}>
              {kpis.liveItems} live
            </span>
          </div>
          <div className="rep-kpi-bar">
            <i style={{ width: `${kpis.donePct}%` }} />
          </div>
          <div className="rep-kpi-foot">
            <span>{kpis.doneItems} of {kpis.totalItems} developed</span>
            <span>{kpis.acceptedItems} accepted</span>
          </div>
        </div>

        {/* 2. Open Backlog */}
        <div className="rep-kpi" style={{ "--kpi-c": "var(--info)" } as React.CSSProperties}>
          <div className="rep-kpi-head">
            <span className="rep-kpi-label">Open backlog</span>
            <span className="rep-kpi-ico">
              <Layers size={17} />
            </span>
          </div>
          <div className="rep-kpi-body">
            <span className="rep-kpi-val">{kpis.openNow}</span>
            <span
              className="rep-kpi-pill"
              style={
                {
                  "--pill-c": kpis.openDelta > 0 ? "var(--warn)" : kpis.openDelta < 0 ? "var(--ok)" : "var(--muted)",
                } as React.CSSProperties
              }
            >
              {kpis.openDelta > 0 ? <TrendingUp size={12} /> : kpis.openDelta < 0 ? <TrendingDown size={12} /> : null}
              {kpis.openDelta > 0 ? `+${kpis.openDelta}` : kpis.openDelta} vs last wk
            </span>
          </div>
          <div className="rep-kpi-foot">
            <span>{kpis.activeItems} active (Dev / QA / UAT)</span>
          </div>
        </div>

        {/* 3. Issue SLA */}
        <div
          className="rep-kpi"
          style={{ "--kpi-c": kpis.issuesLate > 0 ? "var(--bad)" : "var(--ok)" } as React.CSSProperties}
        >
          <div className="rep-kpi-head">
            <span className="rep-kpi-label">Issue SLA compliance</span>
            <span className="rep-kpi-ico">
              <ShieldCheck size={17} />
            </span>
          </div>
          <div className="rep-kpi-body">
            <span className="rep-kpi-val">{kpis.slaPct !== null ? `${kpis.slaPct}%` : "—"}</span>
            <span
              className="rep-kpi-pill"
              style={{ "--pill-c": kpis.issuesLate > 0 ? "var(--bad)" : "var(--info)" } as React.CSSProperties}
            >
              {kpis.issuesLate > 0 ? `${kpis.issuesLate} past target` : `${kpis.issuesOpen} open now`}
            </span>
          </div>
          <div className="rep-kpi-foot">
            <span>{kpis.issuesResolved} of {kpis.issuesTotal} resolved</span>
            <span>{kpis.avgResolveHours !== null ? `Avg ${kpis.avgResolveHours.toFixed(1)}h` : "—"}</span>
          </div>
        </div>

        {/* 4. Milestones */}
        <div
          className="rep-kpi"
          style={{ "--kpi-c": kpis.milestonesMissed > 0 ? "var(--warn)" : "var(--lms)" } as React.CSSProperties}
        >
          <div className="rep-kpi-head">
            <span className="rep-kpi-label">Milestones health</span>
            <span className="rep-kpi-ico">
              <Flag size={17} />
            </span>
          </div>
          <div className="rep-kpi-body">
            <span className="rep-kpi-val">
              {kpis.milestonesDone}/{kpis.milestonesTotal}
            </span>
            <span
              className="rep-kpi-pill"
              style={
                {
                  "--pill-c": kpis.milestonesMissed > 0 ? "var(--bad)" : "var(--ok)",
                } as React.CSSProperties
              }
            >
              {kpis.milestonesMissed > 0 ? `${kpis.milestonesMissed} missed` : "On schedule"}
            </span>
          </div>
          <div className="rep-kpi-bar">
            <i style={{ width: `${msPct}%` }} />
          </div>
          <div className="rep-kpi-foot">
            <span>{msPct}% milestones completed</span>
          </div>
        </div>
      </section>

      {/* Row 1: Delivery Pipeline + Current Status Donut */}
      <div className="rep-grid-pipeline">
        <div className="rep-card">
          <div className="rep-card-head">
            <div>
              <h3 className="rep-card-title">
                <Activity size={16} style={{ color: "var(--accent)" }} />
                Delivery stages: from developed to live
              </h3>
              <p className="rep-card-sub">End-to-end progression across development, UAT sign-off, and release</p>
            </div>
            <span className="rep-badge">
              <span className="rep-badge-dot" style={{ background: "var(--ok)" }} />
              {kpis.totalItems} total items
            </span>
          </div>

          <div className="rep-stages">
            {stages.map((st, idx) => (
              <div key={st.label} className="rep-stage-row">
                <span className="rep-stage-name">
                  <span className="rep-stage-dot" style={{ background: st.color }} />
                  {st.label}
                </span>
                <div className="rep-stage-track">
                  <div
                    className="rep-stage-fill"
                    style={{
                      width: `${st.pct}%`,
                      background: st.color,
                    }}
                  >
                    {st.pct >= 18 ? `${st.pct}%` : ""}
                  </div>
                </div>
                <div className="rep-stage-stat">
                  <strong>{st.count}</strong>
                  {idx > 0 && <span>{st.pct}%</span>}
                </div>
              </div>
            ))}
          </div>

          <p className="muted" style={{ fontSize: 12, margin: 0 }}>
            &quot;Live&quot; means the item is in a released version or marked Live. Record sign-off in UAT &amp; sign-off and releases in Plan &amp; control to move items along.
          </p>
        </div>

        <div className="rep-card">
          <div className="rep-card-head">
            <div>
              <h3 className="rep-card-title">Work status breakdown</h3>
              <p className="rep-card-sub">Current distribution across workflow states</p>
            </div>
          </div>
          <div className="rep-donut-layout">
            <DonutChart slices={statusSlices} centerValue={kpis.totalItems} centerLabel="Total items" />
            <div className="rep-donut-list">
              {statusSlices.map((s) => (
                <div key={s.label} className="rep-donut-row">
                  <span className="rep-donut-row-l">
                    <span className="rep-legend-dot" style={{ background: s.color }} />
                    {s.label}
                  </span>
                  <span className="rep-donut-row-r">
                    {s.value}{" "}
                    <span className="muted" style={{ fontWeight: 400 }}>
                      ({kpis.totalItems ? Math.round((s.value / kpis.totalItems) * 100) : 0}%)
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Completed per week + Open items over time */}
      <div className="rep-grid-2">
        <div className="rep-card">
          <div className="rep-card-head">
            <div>
              <h3 className="rep-card-title">Completed vs new per week</h3>
              <p className="rep-card-sub">12-week delivery throughput &amp; incoming scope</p>
            </div>
            <div className="rep-card-badges">
              {undatedDoneCount > 0 && (
                <Chip color="var(--warn)">{undatedDoneCount} done without date</Chip>
              )}
              <span className="rep-badge">
                <span className="rep-badge-dot" style={{ background: "var(--ok)" }} />
                {totalCompleted12w} done
              </span>
              <span className="rep-badge">
                <span className="rep-badge-dot" style={{ background: "var(--info)" }} />
                {totalNew12w} new
              </span>
            </div>
          </div>
          <InteractiveBarChart
            labels={weekLabels}
            series={[
              { name: "Completed", color: "var(--ok)", values: weeklyCompleted },
              { name: "New", color: "var(--info)", values: weeklyNew },
            ]}
          />
        </div>

        <div className="rep-card">
          <div className="rep-card-head">
            <div>
              <h3 className="rep-card-title">Open items over time</h3>
              <p className="rep-card-sub">End-of-week open backlog trajectory (12 weeks)</p>
            </div>
            <div className="rep-card-badges">
              <span className="rep-badge">Peak: {peakOpen}</span>
              <span className="rep-badge">
                <span className="rep-badge-dot" style={{ background: "var(--accent)" }} />
                Now: {kpis.openNow}
              </span>
            </div>
          </div>
          <InteractiveAreaChart
            labels={weekLabels}
            values={openTrend}
            seriesLabel="Open items"
            color="var(--accent)"
          />
        </div>
      </div>

      {/* Row 3: Urgent issues per week + Issue response performance */}
      <div className="rep-grid-2">
        <div className="rep-card">
          <div className="rep-card-head">
            <div>
              <h3 className="rep-card-title">
                <AlertTriangle size={16} style={{ color: "var(--bad)" }} />
                Urgent issues per week
              </h3>
              <p className="rep-card-sub">Weekly issue intake vs resolution pace</p>
            </div>
            <div className="rep-card-badges">
              <span className="rep-badge">
                <span className="rep-badge-dot" style={{ background: "var(--bad)" }} />
                {totalRaised12w} raised
              </span>
              <span className="rep-badge">
                <span className="rep-badge-dot" style={{ background: "var(--ok)" }} />
                {totalIssResolved12w} resolved
              </span>
            </div>
          </div>
          <InteractiveBarChart
            labels={weekLabels}
            series={[
              { name: "Raised", color: "var(--bad)", values: weeklyIssuesRaised },
              { name: "Resolved", color: "var(--ok)", values: weeklyIssuesResolved },
            ]}
          />
        </div>

        <div className="rep-card">
          <div className="rep-card-head">
            <div>
              <h3 className="rep-card-title">
                <Clock size={16} style={{ color: "var(--info)" }} />
                Issue response performance
              </h3>
              <p className="rep-card-sub">SLA adherence, resolution speed, and open exposure</p>
            </div>
          </div>

          <div className="rep-sla-top">
            <ProgressRing
              percent={kpis.slaPct ?? 0}
              color={kpis.slaPct !== null && kpis.slaPct < 70 ? "var(--warn)" : "var(--ok)"}
              label="SLA compliance"
            />
            <div style={{ flex: 1, minWidth: 160 }}>
              <div style={{ fontWeight: 700, fontSize: 14, color: "var(--fg)" }}>
                {kpis.slaPct !== null ? `${kpis.slaPct}% resolved within SLA target` : "No resolved issues yet"}
              </div>
              <div className="muted" style={{ fontSize: 12, marginTop: 3 }}>
                Average time to resolve:{" "}
                <strong style={{ color: "var(--fg)", fontFamily: "var(--mono)" }}>
                  {kpis.avgResolveHours !== null ? `${kpis.avgResolveHours.toFixed(1)}h` : "—"}
                </strong>
              </div>
              {totalPrio > 0 && (
                <div style={{ marginTop: 10 }}>
                  <div className="rep-prio-bar" title="Issues by priority">
                    {issuePriorities
                      .filter((p) => p.count > 0)
                      .map((p) => (
                        <div
                          key={p.label}
                          style={{
                            width: `${(p.count / totalPrio) * 100}%`,
                            background: p.color,
                          }}
                          title={`${p.label}: ${p.count}`}
                        />
                      ))}
                  </div>
                  <div className="rep-legend" style={{ marginTop: 6, gap: 10, fontSize: 11 }}>
                    {issuePriorities
                      .filter((p) => p.count > 0)
                      .map((p) => (
                        <span key={p.label} className="rep-legend-item">
                          <span className="rep-legend-dot" style={{ background: p.color }} />
                          {p.label} ({p.count})
                        </span>
                      ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="rep-sla-grid">
            <div className="rep-metric-tile">
              <span className="rep-metric-n">{kpis.issuesTotal}</span>
              <span className="rep-metric-l">Raised</span>
            </div>
            <div className="rep-metric-tile is-ok">
              <span className="rep-metric-n">{kpis.issuesResolved}</span>
              <span className="rep-metric-l">Resolved</span>
            </div>
            <div className="rep-metric-tile">
              <span className="rep-metric-n">{kpis.issuesOpen}</span>
              <span className="rep-metric-l">Open now</span>
            </div>
            <div className="rep-metric-tile">
              <span className="rep-metric-n">{kpis.slaPct !== null ? `${kpis.slaPct}%` : "—"}</span>
              <span className="rep-metric-l">Within target</span>
            </div>
            <div className="rep-metric-tile">
              <span className="rep-metric-n">{kpis.avgResolveHours !== null ? `${kpis.avgResolveHours.toFixed(1)}h` : "—"}</span>
              <span className="rep-metric-l">Avg resolve</span>
            </div>
            <div className={`rep-metric-tile${kpis.issuesLate > 0 ? " is-bad" : ""}`}>
              <span className="rep-metric-n">{kpis.issuesLate}</span>
              <span className="rep-metric-l">Open past target</span>
            </div>
          </div>
        </div>
      </div>

      {/* Row 4: Developer output + Milestones */}
      <div className="rep-grid-2">
        <div className="rep-card">
          <div className="rep-card-head">
            <div>
              <h3 className="rep-card-title">
                <Users size={16} style={{ color: "var(--info)" }} />
                Developer output · last 4 weeks
              </h3>
              <p className="rep-card-sub">Completed items, status transitions, and resolved issues</p>
            </div>
          </div>
          <InteractiveBarChart
            labels={developers.map((d) => d.firstName)}
            series={[
              { name: "Completed", color: "var(--ok)", values: developers.map((d) => d.completed) },
              { name: "Status changes", color: "var(--info)", values: developers.map((d) => d.moves) },
              { name: "Issues resolved", color: "var(--bad)", values: developers.map((d) => d.issuesResolved) },
            ]}
          />
          {developers.length > 0 && (
            <div className="rep-dev-list">
              {developers.map((d) => (
                <div key={d.id} className="rep-dev-chip">
                  <span className="rep-dev-avatar">{d.initials}</span>
                  <div className="rep-dev-info">
                    <div className="rep-dev-name">{d.name}</div>
                    <div className="rep-dev-nums">
                      <span style={{ color: "var(--ok)" }}>{d.completed} done</span>
                      <span style={{ color: "var(--info)" }}>{d.moves} moves</span>
                      {d.issuesResolved > 0 && (
                        <span style={{ color: "var(--bad)" }}>{d.issuesResolved} iss</span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rep-card">
          <div className="rep-card-head">
            <div>
              <h3 className="rep-card-title">
                <Flag size={16} style={{ color: "var(--lms)" }} />
                Milestones
              </h3>
              <p className="rep-card-sub">Upcoming &amp; recent delivery target dates</p>
            </div>
            <Link className="btn" href="/plan?tab=milestones">
              Manage
            </Link>
          </div>
          {!milestones.length ? (
            <p className="muted" style={{ margin: 0 }}>
              No milestones yet. Add target dates per project in Plan &amp; control.
            </p>
          ) : (
            <div className="rep-ms-list">
              {milestones.map((m) => (
                <Link
                  key={m.id}
                  href={`/plan?tab=milestones&edit=${m.id}`}
                  className="rep-ms-item"
                  style={{ "--ms-c": m.color } as React.CSSProperties}
                >
                  <div>
                    <div className="rep-ms-title">{m.title}</div>
                    <div className="rep-ms-sub">
                      {m.projectName ? `${m.projectName} · ` : ""}target {m.targetLabel}
                      {m.doneLabel ? ` · done ${m.doneLabel}` : ""}
                    </div>
                  </div>
                  <Chip color={m.color}>{m.status}</Chip>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Row 5: Project Health Breakdown (when viewing All projects) */}
      {projectHealth.length > 1 && (
        <div className="rep-card">
          <div className="rep-card-head">
            <div>
              <h3 className="rep-card-title">
                <FolderKanban size={16} style={{ color: "var(--accent)" }} />
                Project delivery health
              </h3>
              <p className="rep-card-sub">Completion progress, open backlog, and urgent issues by project</p>
            </div>
          </div>
          <div className="rep-proj-list">
            {projectHealth.map((proj) => (
              <div key={proj.id} className="rep-proj-row">
                <div className="rep-proj-name">
                  <span className="rep-proj-code">{proj.code}</span>
                  <span>{proj.name}</span>
                </div>
                <div className="rep-stage-track" style={{ height: 18 }}>
                  <div
                    className="rep-stage-fill"
                    style={{
                      width: `${proj.pct}%`,
                      background: proj.pct >= 80 ? "var(--ok)" : proj.pct >= 40 ? "var(--accent)" : "var(--info)",
                      fontSize: 10,
                    }}
                  >
                    {proj.pct >= 16 ? `${proj.pct}%` : ""}
                  </div>
                </div>
                <div className="rep-proj-stats">
                  <span>
                    <strong style={{ color: "var(--fg)" }}>{proj.done}</strong>/{proj.total} done
                  </span>
                  <span>{proj.open} open</span>
                  {proj.openIssues > 0 && (
                    <span style={{ color: "var(--bad)", fontWeight: 700 }}>
                      {proj.openIssues} issues
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <p className="muted" style={{ fontSize: 12, margin: 0 }}>
        New items per week exclude rows loaded from Excel.
      </p>
    </div>
  );
}

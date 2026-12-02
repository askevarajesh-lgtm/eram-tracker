"use client";

import Link from "next/link";
import type { TaskStatus } from "@prisma/client";
import { useMemo, useState, useTransition } from "react";
import { Input } from "antd";
import { SearchOutlined } from "@ant-design/icons";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { bulkFix, type BulkFixField } from "@/server/work";
import { PRIORITIES } from "@/lib/constants";
import { Empty, StatusChip } from "@/components/ui/bits";
import { Panel } from "@/components/ui/Panel";
import { toast } from "@/components/ui/Toaster";
import { AntSelect, AntDatePicker, AntInput, AntTable, type ColumnsType } from "@/components/ui/antd";
import "./health.css";

type TaskItem = { id: string; ref: string; subModule: string; title: string; status: TaskStatus; devs: string };
type OtherItem = { id: string; title: string; href: string; hint: string };
export type Check = { key: string; label: string; kind: "task" | "other"; field: BulkFixField | null; items: (TaskItem | OtherItem)[] };

type FilterTab = "all" | "failing" | "passing" | "bulk";

const CHECK_CATEGORY: Record<string, string> = {
  nodue: "Planning & Estimates",
  noprio: "Planning & Estimates",
  noest: "Planning & Estimates",
  noprog: "Workflow & Dates",
  contra: "Workflow & Dates",
  nodate: "Workflow & Dates",
  nolead: "Ownership & Modules",
  noowner: "Ownership & Modules",
  nomod: "Ownership & Modules",
  dup: "Ownership & Modules",
  devc: "Setup & Governance",
  lic: "Setup & Governance",
  proj: "Setup & Governance",
};

const taskColumns: ColumnsType<TaskItem> = [
  {
    title: "Ref",
    dataIndex: "ref",
    key: "ref",
    width: 96,
    render: (ref: string) => <span className="mono muted">{ref}</span>,
  },
  {
    title: "Module",
    dataIndex: "subModule",
    key: "subModule",
    render: (subModule: string) => subModule || <span className="muted">—</span>,
  },
  {
    title: "Title",
    dataIndex: "title",
    key: "title",
    render: (title: string, t: TaskItem) => (
      <Link href={`/tasks?view=${t.id}`} style={{ color: "var(--fg)", fontWeight: 600 }}>
        {title}
      </Link>
    ),
  },
  {
    title: "Status",
    dataIndex: "status",
    key: "status",
    width: 130,
    render: (status: TaskStatus) => <StatusChip status={status} />,
  },
  {
    title: "Developers",
    dataIndex: "devs",
    key: "devs",
    render: (devs: string) => devs || <span className="muted">—</span>,
  },
];

export function HealthView({
  checks,
  developers,
  modules,
  canManage,
}: {
  checks: Check[];
  developers: { id: string; name: string }[];
  modules: string[];
  canManage: boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [fixing, setFixing] = useState<Check | null>(null);
  const [tab, setTab] = useState<FilterTab>("all");
  const [query, setQuery] = useState("");

  const stats = useMemo(() => {
    const totalGaps = checks.reduce((a, c) => a + c.items.length, 0);
    const passing = checks.filter((c) => !c.items.length);
    const failing = checks.filter((c) => c.items.length > 0);
    const passPct = checks.length ? Math.round((passing.length / checks.length) * 100) : 100;
    const bulkChecks = failing.filter((c) => !!c.field);
    const bulkGaps = bulkChecks.reduce((a, c) => a + c.items.length, 0);

    return {
      totalGaps,
      passingCount: passing.length,
      failingCount: failing.length,
      passPct,
      bulkChecksCount: bulkChecks.length,
      bulkGaps,
    };
  }, [checks]);

  const filteredChecks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return checks.filter((c) => {
      if (tab === "failing" && !c.items.length) return false;
      if (tab === "passing" && c.items.length > 0) return false;
      if (tab === "bulk" && (!c.field || !c.items.length)) return false;
      if (q && !c.label.toLowerCase().includes(q) && !(CHECK_CATEGORY[c.key] ?? "").toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [checks, tab, query]);

  return (
    <div className="hlth-wrap">
      {/* Executive KPI Hero Strip */}
      <section className="hlth-kpi-grid" aria-label="Data health overview">
        <div
          className="hlth-kpi"
          style={{ "--kpi-c": stats.passPct >= 80 ? "var(--ok)" : stats.passPct >= 50 ? "var(--warn)" : "var(--bad)" } as React.CSSProperties}
        >
          <div className="hlth-kpi-head">
            <span className="hlth-kpi-label">Data health score</span>
            <span className="hlth-kpi-ico">
              <Activity size={17} />
            </span>
          </div>
          <div className="hlth-kpi-body">
            <span className="hlth-kpi-val">{stats.passPct}%</span>
            <span
              className="hlth-kpi-pill"
              style={
                {
                  "--pill-c": stats.passPct >= 80 ? "var(--ok)" : stats.passPct >= 50 ? "var(--warn)" : "var(--bad)",
                } as React.CSSProperties
              }
            >
              {stats.passPct >= 80 ? "Healthy" : stats.passPct >= 50 ? "Needs attention" : "Action required"}
            </span>
          </div>
          <div className="hlth-kpi-bar">
            <i style={{ width: `${stats.passPct}%` }} />
          </div>
          <div className="hlth-kpi-foot">
            <span>{stats.passingCount} of {checks.length} rules passing</span>
          </div>
        </div>

        <div
          className="hlth-kpi"
          style={{ "--kpi-c": stats.totalGaps > 0 ? "var(--bad)" : "var(--ok)" } as React.CSSProperties}
        >
          <div className="hlth-kpi-head">
            <span className="hlth-kpi-label">Things to fix</span>
            <span className="hlth-kpi-ico">
              <AlertTriangle size={17} />
            </span>
          </div>
          <div className="hlth-kpi-body">
            <span className="hlth-kpi-val" style={{ color: stats.totalGaps > 0 ? "var(--bad)" : "var(--ok)" }}>
              {stats.totalGaps}
            </span>
            <span
              className="hlth-kpi-pill"
              style={{ "--pill-c": stats.failingCount > 0 ? "var(--warn)" : "var(--ok)" } as React.CSSProperties}
            >
              {stats.failingCount} failing rule{stats.failingCount === 1 ? "" : "s"}
            </span>
          </div>
          <div className="hlth-kpi-foot">
            <span>Gaps affecting status report accuracy</span>
          </div>
        </div>

        <div className="hlth-kpi" style={{ "--kpi-c": "var(--accent)" } as React.CSSProperties}>
          <div className="hlth-kpi-head">
            <span className="hlth-kpi-label">Bulk-fixable gaps</span>
            <span className="hlth-kpi-ico">
              <Wrench size={17} />
            </span>
          </div>
          <div className="hlth-kpi-body">
            <span className="hlth-kpi-val">{stats.bulkGaps}</span>
            <span className="hlth-kpi-pill" style={{ "--pill-c": "var(--accent)" } as React.CSSProperties}>
              {stats.bulkChecksCount} rule{stats.bulkChecksCount === 1 ? "" : "s"}
            </span>
          </div>
          <div className="hlth-kpi-foot">
            <span>Resolvable with one-click bulk update</span>
          </div>
        </div>

        <div className="hlth-kpi" style={{ "--kpi-c": "var(--info)" } as React.CSSProperties}>
          <div className="hlth-kpi-head">
            <span className="hlth-kpi-label">Checks passing</span>
            <span className="hlth-kpi-ico">
              <ShieldCheck size={17} />
            </span>
          </div>
          <div className="hlth-kpi-body">
            <span className="hlth-kpi-val">
              {stats.passingCount}/{checks.length}
            </span>
            <span className="hlth-kpi-pill" style={{ "--pill-c": "var(--ok)" } as React.CSSProperties}>
              {stats.passingCount} clean
            </span>
          </div>
          <div className="hlth-kpi-foot">
            <span>Automated integrity rules</span>
          </div>
        </div>
      </section>

      {/* Filter & Search Toolbar */}
      <div className="hlth-toolbar">
        <div className="hlth-tabs" role="tablist" aria-label="Filter health checks">
          <button
            type="button"
            className={`hlth-tab${tab === "all" ? " is-active" : ""}`}
            onClick={() => setTab("all")}
          >
            All checks ({checks.length})
          </button>
          <button
            type="button"
            className={`hlth-tab${tab === "failing" ? " is-active" : ""}`}
            onClick={() => setTab("failing")}
          >
            Needs attention ({stats.failingCount})
          </button>
          <button
            type="button"
            className={`hlth-tab${tab === "passing" ? " is-active" : ""}`}
            onClick={() => setTab("passing")}
          >
            Passing ({stats.passingCount})
          </button>
          <button
            type="button"
            className={`hlth-tab${tab === "bulk" ? " is-active" : ""}`}
            onClick={() => setTab("bulk")}
          >
            Bulk-fixable ({stats.bulkChecksCount})
          </button>
        </div>

        <Input
          className="hlth-search"
          prefix={<SearchOutlined style={{ color: "var(--muted)" }} />}
          placeholder="Filter rules..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          allowClear
          aria-label="Filter health rules"
          style={{ width: 240 }}
        />
      </div>

      {/* Health Checks List */}
      {!filteredChecks.length ? (
        <Empty title="No matching checks">Try clearing your filter or search query.</Empty>
      ) : (
        <div className="hlth-checks">
          {filteredChecks.map((c) => {
            const hasGaps = c.items.length > 0;
            const isOpen = open === c.key;
            const accent = hasGaps ? (c.items.length >= 5 ? "var(--bad)" : "var(--warn)") : "var(--ok)";
            return (
              <div
                key={c.key}
                className="hlth-check-card"
                style={{ "--chk-c": accent } as React.CSSProperties}
              >
                <div className="hlth-check-head">
                  <div className="hlth-check-left">
                    <span className="hlth-check-ico">
                      {hasGaps ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
                    </span>
                    <div>
                      <div className="hlth-check-title">
                        <span>{c.label}</span>
                        <span className="hlth-check-cat">{CHECK_CATEGORY[c.key] ?? "General"}</span>
                      </div>
                      <div className="hlth-check-sub">
                        {hasGaps ? `${c.items.length} item${c.items.length === 1 ? "" : "s"} to fix` : "All good · no gaps detected"}
                      </div>
                    </div>
                  </div>

                  {hasGaps && (
                    <div className="hlth-check-actions">
                      <button
                        className="btn"
                        type="button"
                        onClick={() => setOpen(isOpen ? null : c.key)}
                      >
                        {isOpen ? (
                          <>
                            Hide <ChevronUp size={14} style={{ display: "inline-block", verticalAlign: "-2px", marginLeft: 3 }} />
                          </>
                        ) : (
                          <>
                            Show ({c.items.length}){" "}
                            <ChevronDown size={14} style={{ display: "inline-block", verticalAlign: "-2px", marginLeft: 3 }} />
                          </>
                        )}
                      </button>
                      {c.field && canManage && (
                        <button className="btn primary" type="button" onClick={() => setFixing(c)}>
                          <Wrench size={13} style={{ display: "inline-block", verticalAlign: "-2px", marginRight: 5 }} />
                          Fix in bulk
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {isOpen && hasGaps && (
                  <div className="hlth-check-body">
                    {c.kind === "other" ? (
                      <div className="hlth-other-list">
                        {(c.items as OtherItem[]).map((o) => (
                          <div key={o.id} className="hlth-other-row">
                            <Link href={o.href} style={{ fontWeight: 600, color: "var(--fg)" }}>
                              {o.title}
                            </Link>
                            <Link href={o.href} className="muted" style={{ fontSize: 12, display: "inline-flex", alignItems: "center", gap: 4 }}>
                              {o.hint}
                              <ExternalLink size={12} />
                            </Link>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="tablewrap">
                        <AntTable
                          dataSource={c.items as TaskItem[]}
                          columns={taskColumns}
                          rowKey="id"
                          scroll={{ x: "max-content" }}
                          pagination={
                            (c.items as TaskItem[]).length > 10
                              ? { defaultPageSize: 10, showSizeChanger: true, pageSizeOptions: ["10", "20", "50", "100"] }
                              : false
                          }
                          emptyText="No items to fix"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {fixing && (
        <FixPanel check={fixing} developers={developers} modules={modules} onClose={() => setFixing(null)} />
      )}
    </div>
  );
}

function FixPanel({
  check,
  developers,
  modules,
  onClose,
}: {
  check: Check;
  developers: { id: string; name: string }[];
  modules: string[];
  onClose: () => void;
}) {
  const field = check.field!;
  const defaults: Record<BulkFixField, string> = {
    due: "",
    priority: "Medium",
    progress: "",
    lead: "_first",
    assignee: developers[0]?.id ?? "",
    status: "pending",
    subModule: "",
    size: "M",
    completed: "_today",
  };
  const [v, setV] = useState(defaults[field]);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const sel = (opts: [string, string][]) => (
    <AntSelect id="bf_v" value={v} onChange={(e) => setV(e.target.value)} options={opts} />
  );
  const control = {
    due: <AntDatePicker id="bf_v" value={v} onChange={(e) => setV(e.target.value)} />,
    priority: sel(PRIORITIES.map((p) => [p, p])),
    progress: (
      <AntInput
        id="bf_v"
        type="number"
        min={0}
        max={100}
        placeholder="0-100"
        value={v}
        onChange={(e) => setV(e.target.value)}
      />
    ),
    lead: sel([
      ["_first", "First assigned developer"],
      ...developers.map((d) => [d.id, `${d.name} (where assigned)`] as [string, string]),
    ]),
    assignee: sel(developers.map((d) => [d.id, d.name])),
    status: sel([
      ["progress", "In progress"],
      ["pending", "Keep open (mark requirement Pending)"],
    ]),
    subModule: (
      <AntSelect
        id="bf_v"
        value={v}
        onChange={(e) => setV(e.target.value)}
        empty="—"
        allowCreate
        options={modules.map((m) => [m, m])}
      />
    ),
    size: sel([
      ["S", "S · about 4 h"],
      ["M", "M · about 2 days"],
      ["L", "L · about 1 week"],
      ["XL", "XL · 2 weeks+"],
    ]),
    completed: sel([
      ["_today", "Today's date"],
      ["_import", "Date the item was created / loaded"],
    ]),
  }[field];

  return (
    <Panel
      title={`Fix: ${check.label}`}
      subtitle={`${check.items.length} items. Applies to all of them; you can still change single items afterwards.`}
      dirty={!!v}
      onClose={onClose}
      footer={({ requestClose }) => (
        <>
          <span />
          <div>
            <button className="btn" type="button" onClick={requestClose}>
              Cancel
            </button>
            <button
              className="btn primary"
              type="button"
              disabled={busy}
              onClick={() =>
                start(async () => {
                  setError("");
                  const r = await bulkFix(
                    field,
                    check.items.map((i) => i.id),
                    v
                  );
                  if (!r.ok) {
                    setError(r.error);
                    return;
                  }
                  toast(`Updated ${r.data!.count} items`);
                  onClose();
                })
              }
            >
              Apply to {check.items.length}
            </button>
          </div>
        </>
      )}
    >
      <div className="field">
        <label htmlFor="bf_v">Set to</label>
        {control}
      </div>
      {error && (
        <p role="alert" style={{ color: "var(--bad)", margin: 0 }}>
          {error}
        </p>
      )}
    </Panel>
  );
}

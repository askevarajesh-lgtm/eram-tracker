"use client";

import React from "react";
import { ClockAlert, Zap, Layers, ShieldCheck, CheckCheck, CheckCircle2 } from "lucide-react";
import type { ApprovalTab } from "./types";

export type ApprovalKpiProps = {
  pendingTotal: number;
  issuesCount: number;
  tasksCount: number;
  changesCount: number;
  historyCount: number;
  approvedCount: number;
  rejectedCount: number;
  activeTab: ApprovalTab;
  onTabChange: (tab: ApprovalTab) => void;
};

type KpiCardConfig = {
  key: string;
  badge: string;
  dotColor: string;
  toneVar: string;
  isActive: boolean;
  onActivate: () => void;
  title: string;
  icon: React.ReactNode;
  value: number;
  valueColor: string;
  label: string;
  subtitle: string;
  footerLeft: React.ReactNode;
  footerRight: string;
};

function KpiCard({ card }: { card: KpiCardConfig }) {
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      card.onActivate();
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={card.onActivate}
      onKeyDown={handleKeyDown}
      title={card.title}
      style={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "10px 14px",
        borderRadius: 12,
        background: `linear-gradient(145deg, color-mix(in srgb, ${card.toneVar} 8%, var(--surface)) 0%, var(--surface) 75%)`,
        border: card.isActive
          ? `1.5px solid ${card.toneVar}`
          : `1px solid color-mix(in srgb, ${card.toneVar} 24%, var(--line))`,
        boxShadow: card.isActive
          ? `0 0 0 2px color-mix(in srgb, ${card.toneVar} 25%, transparent), 0 6px 18px color-mix(in srgb, ${card.toneVar} 12%, transparent)`
          : "0 2px 6px rgba(15, 26, 42, 0.04)",
        cursor: "pointer",
        overflow: "hidden",
        transition: "transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease",
      }}
    >
      {/* Top gradient accent bar */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 2.5,
          background: `linear-gradient(90deg, ${card.toneVar} 0%, color-mix(in srgb, ${card.toneVar} 30%, transparent) 100%)`,
        }}
      />

      {/* Top Row: Pill Tag + Icon Squircle */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 5,
            padding: "2px 8px",
            borderRadius: 99,
            background: `color-mix(in srgb, ${card.toneVar} 14%, var(--surface))`,
            color: card.toneVar,
            fontSize: 9.5,
            fontWeight: 800,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
          }}
        >
          <span
            style={{
              width: 5,
              height: 5,
              borderRadius: "50%",
              background: card.dotColor,
            }}
          />
          {card.badge}
        </span>

        <div
          style={{
            width: 28,
            height: 28,
            borderRadius: 8,
            background: `linear-gradient(135deg, color-mix(in srgb, ${card.toneVar} 22%, transparent) 0%, color-mix(in srgb, ${card.toneVar} 8%, transparent) 100%)`,
            border: `1px solid color-mix(in srgb, ${card.toneVar} 28%, transparent)`,
            color: card.toneVar,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {card.icon}
        </div>
      </div>

      {/* Metric Row */}
      <div style={{ minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 7 }}>
          <span
            className="mono"
            style={{
              font: "800 24px/1 var(--display)",
              color: card.valueColor,
              letterSpacing: "-0.02em",
            }}
          >
            {card.value}
          </span>
          <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--fg)" }}>
            {card.label}
          </span>
        </div>
        <div
          style={{
            fontSize: 11,
            color: "var(--muted)",
            marginTop: 2,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {card.subtitle}
        </div>
      </div>

      {/* Micro Status Bar */}
      <div
        style={{
          marginTop: 8,
          paddingTop: 7,
          borderTop: `1px solid color-mix(in srgb, ${card.toneVar} 15%, var(--line))`,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontSize: 11,
        }}
      >
        {card.footerLeft}
        <span className="muted" style={{ fontSize: 10.5 }}>
          {card.footerRight}
        </span>
      </div>
    </div>
  );
}

export function ApprovalKpiCards({
  pendingTotal,
  issuesCount,
  tasksCount,
  changesCount,
  historyCount,
  approvedCount,
  rejectedCount,
  activeTab,
  onTabChange,
}: ApprovalKpiProps) {
  const isAllActive = activeTab === "all";
  const isIssuesActive = activeTab === "issues";
  const isDevActive = activeTab === "tasks" || activeTab === "changes";
  const isHistoryActive = activeTab === "history";

  const devTotal = tasksCount + changesCount;
  const approvalRate = historyCount > 0 ? Math.round((approvedCount / historyCount) * 100) : 100;

  const cards: KpiCardConfig[] = [
    {
      key: "queue",
      badge: "Queue Status",
      dotColor: pendingTotal > 0 ? "var(--warn)" : "var(--accent)",
      toneVar: "var(--accent)",
      isActive: isAllActive,
      onActivate: () => onTabChange("all"),
      title: "View all pending approval items",
      icon: <ClockAlert size={14} strokeWidth={2.2} />,
      value: pendingTotal,
      valueColor: pendingTotal > 0 ? "var(--fg)" : "var(--muted)",
      label: "Pending Sign-Off",
      subtitle: "Urgent requests awaiting admin / PM review",
      footerLeft: (
        <span
          style={{
            fontWeight: 600,
            color: pendingTotal > 0 ? "var(--warn)" : "var(--ok)",
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
          }}
        >
          {pendingTotal > 0 ? (
            <>
              <span style={{ width: 5, height: 5, borderRadius: "50%", background: "var(--warn)" }} />
              Action required
            </>
          ) : (
            <>
              <CheckCheck size={12} style={{ color: "var(--ok)" }} />
              All caught up
            </>
          )}
        </span>
      ),
      footerRight: `${pendingTotal} in queue`,
    },
    {
      key: "triage",
      badge: "Urgent Triage",
      dotColor: issuesCount > 0 ? "var(--bad)" : "var(--ok)",
      toneVar: "var(--bad)",
      isActive: isIssuesActive,
      onActivate: () => onTabChange("issues"),
      title: "Filter by Urgent Issues",
      icon: <Zap size={14} strokeWidth={2.2} />,
      value: issuesCount,
      valueColor: issuesCount > 0 ? "var(--bad)" : "var(--fg)",
      label: "Support Escalations",
      subtitle: "Critical client & developer urgent tickets",
      footerLeft: (
        <span
          style={{
            fontWeight: 600,
            color: issuesCount > 0 ? "var(--bad)" : "var(--ok)",
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
          }}
        >
          {issuesCount > 0 ? (
            <>
              <span style={{ width: 5, height: 5, borderRadius: "50%", background: "var(--bad)" }} />
              {issuesCount} priority blockers
            </>
          ) : (
            <>
              <CheckCircle2 size={12} style={{ color: "var(--ok)" }} />
              Zero blockers
            </>
          )}
        </span>
      ),
      footerRight: "SLA on track",
    },
    {
      key: "pipeline",
      badge: "Dev Pipeline",
      dotColor: devTotal > 0 ? "var(--warn)" : "var(--ok)",
      toneVar: "var(--warn)",
      isActive: isDevActive,
      onActivate: () => onTabChange(tasksCount > 0 ? "tasks" : changesCount > 0 ? "changes" : "tasks"),
      title: "Filter by Tasks and Change Requests",
      icon: <Layers size={14} strokeWidth={2.2} />,
      value: devTotal,
      valueColor: "var(--fg)",
      label: "Tasks & Changes",
      subtitle: "Feature enhancements and change orders",
      footerLeft: (
        <span style={{ fontWeight: 600, color: "var(--fg)" }}>
          {tasksCount} tasks · {changesCount} CRs
        </span>
      ),
      footerRight: devTotal > 0 ? "Pending sign-off" : "Pipeline clear",
    },
    {
      key: "audit",
      badge: "Decision Audit",
      dotColor: "var(--ok)",
      toneVar: "var(--ok)",
      isActive: isHistoryActive,
      onActivate: () => onTabChange("history"),
      title: "View decisions history audit log",
      icon: <ShieldCheck size={14} strokeWidth={2.2} />,
      value: historyCount,
      valueColor: "var(--fg)",
      label: "Decisions Recorded",
      subtitle: `${approvedCount} approved · ${rejectedCount} rejected`,
      footerLeft: (
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <div
            style={{
              width: 40,
              height: 4,
              borderRadius: 99,
              background: "var(--line)",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                width: `${approvalRate}%`,
                height: "100%",
                background: "var(--ok)",
                borderRadius: 99,
              }}
            />
          </div>
          <span style={{ fontWeight: 700, color: "var(--ok)", fontSize: 11 }}>
            {approvalRate}% Approved
          </span>
        </div>
      ),
      footerRight: "Full history",
    },
  ];

  return (
    <section
      aria-label="Approvals Command Metrics"
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
        gap: 12,
        marginBottom: 14,
      }}
    >
      {cards.map((card) => (
        <KpiCard key={card.key} card={card} />
      ))}
    </section>
  );
}

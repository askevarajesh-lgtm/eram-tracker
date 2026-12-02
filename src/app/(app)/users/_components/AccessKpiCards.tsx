import Link from "next/link";
import { Users, UserCheck } from "lucide-react";
import type { LicencePool } from "@/server/queries";
import type { ProjectCard } from "./types";
import "./access-kpi.css";

type Props = {
  projects: ProjectCard[];
  pools: LicencePool[];
  totalPeople: number;
  activeAppId?: string;
};

export function AccessKpiCards({ projects, pools, totalPeople, activeAppId }: Props) {
  return (
    <section aria-label="System access KPIs" className="access-kpi-grid">
      {projects.map(p => {
        const isActive = activeAppId === p.id;
        const linkedPools = pools.filter(pool => pool.projectId === p.id);
        const seatsTotal = linkedPools.reduce((sum, pool) => sum + pool.quantity, 0);
        const seatsAssigned = linkedPools.reduce((sum, pool) => sum + pool.assigned, 0);

        const hasUsers = p.count > 0;
        const sharePct = totalPeople > 0 ? Math.round((p.count / totalPeople) * 100) : 0;
        const seatPct = seatsTotal > 0 ? Math.min(100, Math.round((seatsAssigned / seatsTotal) * 100)) : 0;
        const barPct = seatsTotal > 0 ? seatPct : sharePct;
        const overCapacity = seatsTotal > 0 && seatsAssigned > seatsTotal;

        const badgeLabel = isActive ? "Filtered" : hasUsers ? "Active" : "No users";

        return (
          <Link
            key={p.id}
            href={isActive ? "/users" : `/users?app=${p.id}`}
            title={isActive ? `Clear ${p.name} filter` : `Filter people with access to ${p.name}`}
            className={`access-kpi-card${isActive ? " is-active" : ""}`}
            style={{ ["--mc" as string]: p.color }}
          >
            <div className="access-kpi-bar" />

            {/* Top row: status pill + icon squircle */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "2px 7px",
                  borderRadius: 99,
                  background: isActive
                    ? `color-mix(in srgb, ${p.color} 18%, var(--surface))`
                    : hasUsers
                      ? `color-mix(in srgb, ${p.color} 12%, var(--surface))`
                      : "var(--sunk)",
                  color: isActive || hasUsers ? p.color : "var(--muted)",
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
                    background: isActive || hasUsers ? p.color : "var(--muted)",
                  }}
                />
                {badgeLabel}
              </span>

              <div
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 7,
                  background: `linear-gradient(135deg, color-mix(in srgb, ${p.color} 20%, transparent) 0%, color-mix(in srgb, ${p.color} 7%, transparent) 100%)`,
                  border: `1px solid color-mix(in srgb, ${p.color} 26%, transparent)`,
                  color: p.color,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                {hasUsers ? <UserCheck size={13} strokeWidth={2.2} /> : <Users size={13} strokeWidth={2.1} />}
              </div>
            </div>

            {/* System name + KPI count */}
            <div style={{ minWidth: 0 }}>
              <div
                title={p.name}
                style={{
                  fontSize: 13,
                  fontWeight: 700,
                  color: "var(--fg)",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  marginBottom: 4,
                }}
              >
                {p.name}
              </div>

              <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
                <span
                  className="mono"
                  style={{
                    font: "800 24px/1 var(--display)",
                    color: hasUsers ? p.color : "var(--muted)",
                    letterSpacing: "-0.02em",
                  }}
                >
                  {p.count}
                </span>
                <span style={{ fontSize: 11.5, color: "var(--muted)", fontWeight: 500 }}>
                  {p.count === 1 ? "person" : "people"} with access
                </span>
              </div>
            </div>

            {/* Micro progress bar + footer */}
            <div style={{ display: "flex", flexDirection: "column", gap: 5, marginTop: 2 }}>
              <div
                style={{
                  height: 3,
                  borderRadius: 99,
                  background: "var(--sunk)",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    width: `${barPct}%`,
                    height: "100%",
                    borderRadius: 99,
                    background: overCapacity ? "var(--bad)" : p.color,
                    transition: "width 0.3s ease",
                  }}
                />
              </div>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  fontSize: 10.5,
                  color: "var(--muted)",
                }}
              >
                <span
                  style={{
                    fontWeight: 600,
                    color: overCapacity ? "var(--bad)" : seatsTotal > 0 ? "var(--fg)" : "var(--muted)",
                  }}
                >
                  {seatsTotal > 0
                    ? `${seatsAssigned}/${seatsTotal} seats`
                    : totalPeople > 0
                      ? `${sharePct}% of register`
                      : "No seats"}
                </span>
                <span style={{ fontWeight: 600, color: isActive ? p.color : "var(--muted)" }}>
                  {isActive ? "Clear ×" : "Filter →"}
                </span>
              </div>
            </div>
          </Link>
        );
      })}
    </section>
  );
}

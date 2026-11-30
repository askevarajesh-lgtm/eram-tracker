import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireViewer } from "@/lib/session";
import { getNotifySettings } from "@/lib/settings";
import { dayStr, fmtDay, today } from "@/lib/dates";
import { addDays, weekStart } from "@/lib/work";
import { OPEN_STATUSES } from "@/lib/issues";
import { ACTIVE_STATUSES, PRIORITIES, PRIORITY_COLOR, TASK_STATUSES } from "@/lib/constants";
import { MILESTONE_COLOR, milestoneStatus } from "@/lib/plan";
import { historyTasks, openAtEnd } from "@/server/history";
import { ReportsView } from "./_components/ReportsView";

export const metadata: Metadata = { title: "Reports" };

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  await requireViewer();
  const sp = await searchParams;
  const P = sp.p ?? "";
  const D = today();

  const [projects, L, developers, issues, releases, milestones, cfg] = await Promise.all([
    db.project.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, code: true },
    }),
    historyTasks(P ? { projectId: P } : {}),
    db.developer.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.issue.findMany({ where: P ? { projectId: P } : {}, include: { assignees: true } }),
    db.release.findMany({ where: { status: "Released" }, include: { tasks: { select: { id: true } } } }),
    db.milestone.findMany({
      where: P ? { projectId: P } : {},
      orderBy: { target: "asc" },
      include: { project: { select: { name: true } } },
    }),
    getNotifySettings(),
  ]);

  const weeks = Array.from({ length: 12 }, (_, k) => weekStart(addDays(D, -7 * (11 - k))));
  const weekLabels = weeks.map((w) =>
    new Date(w + "T00:00:00Z").toLocaleDateString(undefined, {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    })
  );
  const inWeek = (x: string, w: string) => !!x && x >= w && x < addDays(w, 7);

  const liveSet = new Set(releases.flatMap((r) => r.tasks.map((t) => t.id)));
  const done = L.filter((t) => t.status === "done");
  const undatedDoneCount = done.filter((t) => !t.doneOn).length;
  const testedCount = L.filter((t) => t.testStatus === "Completed" || t.acceptStatus === "Accepted").length;
  const acceptedCount = L.filter((t) => t.acceptStatus === "Accepted").length;
  const liveCount = L.filter((t) => t.reqStatus === "Live" || liveSet.has(t.id)).length;

  const totalItems = L.length;
  const pctOfTotal = (n: number) => (totalItems ? Math.round((n / totalItems) * 100) : 0);

  const stages = [
    { label: "All items", count: totalItems, pct: totalItems ? 100 : 0, color: "var(--muted)" },
    { label: "Developed", count: done.length, pct: pctOfTotal(done.length), color: "var(--info)" },
    { label: "Tested by business users", count: testedCount, pct: pctOfTotal(testedCount), color: "var(--lms)" },
    { label: "Accepted", count: acceptedCount, pct: pctOfTotal(acceptedCount), color: "var(--accent)" },
    { label: "Live", count: liveCount, pct: pctOfTotal(liveCount), color: "var(--ok)" },
  ];

  const statusSlices = TASK_STATUSES.map((s) => ({
    label: s.label,
    value: L.filter((t) => t.status === s.key).length,
    color: s.color,
  }));

  const weeklyCompleted = weeks.map((w) => L.filter((t) => inWeek(t.doneOn, w)).length);
  const weeklyNew = weeks.map((w) => L.filter((t) => !t.source && inWeek(t.created, w)).length);
  const openTrend = weeks.map((w) => L.filter((t) => openAtEnd(t, addDays(w, 6))).length);

  const openNow = openTrend[openTrend.length - 1] ?? 0;
  const openPrev = openTrend[openTrend.length - 2] ?? openNow;
  const openDelta = openNow - openPrev;
  const activeItems = L.filter((t) => ACTIVE_STATUSES.includes(t.status)).length;

  const slaDue = (x: (typeof issues)[number]) =>
    x.createdAt.getTime() + (cfg.sla[x.priority as keyof typeof cfg.sla] ?? 72) * 3600e3;
  const res = issues.filter((x) => x.resolvedAt);
  const inSla = res.filter((x) => x.resolvedAt!.getTime() <= slaDue(x)).length;
  const avgH = res.length
    ? res.reduce((a, x) => a + (x.resolvedAt!.getTime() - x.createdAt.getTime()) / 36e5, 0) / res.length
    : null;
  const openIss = issues.filter((x) => (OPEN_STATUSES as string[]).includes(x.status));
  const late = openIss.filter((x) => slaDue(x) < Date.now()).length;

  const weeklyIssuesRaised = weeks.map((w) =>
    issues.filter((x) => inWeek(x.createdAt.toISOString().slice(0, 10), w)).length
  );
  const weeklyIssuesResolved = weeks.map((w) =>
    issues.filter((x) => inWeek(x.resolvedAt?.toISOString().slice(0, 10) ?? "", w)).length
  );

  const issuePriorities = PRIORITIES.map((p) => ({
    label: p,
    count: issues.filter((x) => x.priority === p).length,
    color: PRIORITY_COLOR[p],
  }));

  const d28 = addDays(D, -28);
  const devStats = developers.map((v) => ({
    id: v.id,
    name: v.name,
    firstName: v.name.split(" ")[0] ?? v.name,
    initials: getInitials(v.name),
    completed: L.filter((t) => t.devIds.includes(v.id) && t.doneOn >= d28).length,
    moves: L.filter((t) => t.devIds.includes(v.id)).reduce(
      (a, t) => a + t.moves.filter((m) => m.d >= d28).length,
      0
    ),
    issuesResolved: issues.filter(
      (x) =>
        x.assignees.some((a) => a.developerId === v.id) &&
        (x.resolvedAt?.toISOString().slice(0, 10) ?? "") >= d28
    ).length,
  }));

  const milestoneItems = milestones.slice(0, 10).map((m) => {
    const st = milestoneStatus({ status: m.status, target: dayStr(m.target) });
    return {
      id: m.id,
      title: m.title,
      projectName: m.project?.name ?? "",
      targetLabel: fmtDay(m.target),
      doneLabel: m.doneOn ? fmtDay(m.doneOn) : null,
      status: st,
      color: MILESTONE_COLOR[st] ?? "var(--hold)",
    };
  });

  const milestonesDone = milestones.filter((m) => m.status === "Done").length;
  const milestonesMissed = milestones.filter(
    (m) => milestoneStatus({ status: m.status, target: dayStr(m.target) }) === "Missed"
  ).length;

  const projectHealth = P
    ? []
    : projects
        .map((proj) => {
          const pTasks = L.filter((t) => t.projectId === proj.id);
          const pDone = pTasks.filter((t) => t.status === "done").length;
          const pOpenIssues = openIss.filter((x) => x.projectId === proj.id).length;
          return {
            id: proj.id,
            name: proj.name,
            code: proj.code,
            total: pTasks.length,
            done: pDone,
            open: pTasks.length - pDone,
            openIssues: pOpenIssues,
            pct: pTasks.length ? Math.round((pDone / pTasks.length) * 100) : 0,
          };
        })
        .filter((p) => p.total > 0 || p.openIssues > 0);

  const selectedProjectName = P ? projects.find((p) => p.id === P)?.name ?? null : null;

  return (
    <ReportsView
      todayStr={D}
      projects={projects.map((p) => [p.id, p.name])}
      selectedProjectName={selectedProjectName}
      kpis={{
        totalItems,
        doneItems: done.length,
        donePct: pctOfTotal(done.length),
        liveItems: liveCount,
        acceptedItems: acceptedCount,
        openNow,
        openDelta,
        activeItems,
        issuesTotal: issues.length,
        issuesResolved: res.length,
        issuesOpen: openIss.length,
        issuesLate: late,
        slaPct: res.length ? Math.round((inSla / res.length) * 100) : null,
        avgResolveHours: avgH,
        milestonesTotal: milestones.length,
        milestonesDone,
        milestonesMissed,
      }}
      stages={stages}
      statusSlices={statusSlices}
      weekLabels={weekLabels}
      weeklyCompleted={weeklyCompleted}
      weeklyNew={weeklyNew}
      undatedDoneCount={undatedDoneCount}
      openTrend={openTrend}
      weeklyIssuesRaised={weeklyIssuesRaised}
      weeklyIssuesResolved={weeklyIssuesResolved}
      issuePriorities={issuePriorities}
      developers={devStats}
      milestones={milestoneItems}
      projectHealth={projectHealth}
    />
  );
}

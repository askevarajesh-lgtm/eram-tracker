"use server";
import { revalidatePath } from "next/cache";
import { Prisma, Priority, TaskStatus } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireViewer } from "@/lib/session";
import { canManage, canWriteTask } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { fail, type ActionResult } from "@/lib/action";
import { lockSno, nextSno, resequenceProjectTasks, resequenceAllProjects } from "@/lib/sno";
import { toDay, today } from "@/lib/dates";

const optDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .or(z.literal(""))
  .default("");
const taskInput = z.object({
  id: z.string().optional(),
  sno: z
    .union([z.string(), z.number()])
    .optional()
    .transform((v, ctx) => {
      if (v === undefined || v === "") return undefined;
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1) {
        ctx.addIssue({
          code: "custom",
          message: "S.No must be a whole number from 1.",
        });
        return z.NEVER;
      }
      return n;
    }),
  title: z.string().trim().min(1, "Enter the task details."),
  projectId: z.string().default(""),
  subModule: z.string().trim().default(""),
  type: z.string().trim().default(""),
  reqStatus: z.string().trim().default("Open"),
  status: z.nativeEnum(TaskStatus),
  priority: z.nativeEnum(Priority).or(z.literal("")).default(""),
  assigneeIds: z.array(z.string()).default([]),
  companyId: z.string().default(""),
  branch: z.string().trim().default(""),
  endUsers: z.string().trim().default(""),
  testStatus: z.string().trim().default(""),
  acceptStatus: z.string().trim().default(""),
  progress: z.coerce.number().int().min(0).max(100).nullable().default(null),
  startDate: optDate,
  dueDate: optDate,
  completedDate: optDate,
  estHours: z.coerce.number().min(0).nullable().default(null),
  size: z.string().default(""),
  version: z.string().trim().default(""),
  lead: z.string().default(""),
  description: z.string().default(""),
  notes: z.string().default(""),
});
export type TaskInput = z.input<typeof taskInput>;

export async function saveTask(
  raw: TaskInput,
): Promise<ActionResult<{ id: string; sno: number }>> {
  const viewer = await requireViewer();
  const parsed = taskInput.safeParse(raw);
  if (!parsed.success) return fail(parsed.error.issues[0].message);
  const f = parsed.data;

  const existing = f.id
    ? await db.task.findUnique({
        where: { id: f.id },
        include: { assignees: true },
      })
    : null;
  if (f.id && !existing)
    return fail("This task no longer exists. It may have been deleted.");
  if (
    !canWriteTask(
      viewer,
      f.assigneeIds,
      existing?.assignees.map((a) => a.developerId),
    )
  )
    return fail(`Your role (${viewer.role}) can't change this task.`);

  const defaultProj = !f.projectId ? await db.project.findFirst({ orderBy: { sortOrder: "asc" } }) : null;
  const projectId = f.projectId || defaultProj?.id || null;
  const assigneeIds = [...new Set(f.assigneeIds)];
  const becameDone = f.status === "done" && existing?.status !== "done";
  const data = {
    title: f.title,
    projectId,
    subModule: f.subModule,
    type: f.type,
    reqStatus: f.reqStatus,
    status: f.status,
    priority: f.priority || null,
    companyId: f.companyId || null,
    branch: f.branch,
    endUsers: f.endUsers,
    testStatus: f.testStatus,
    acceptStatus: f.acceptStatus,
    progress: f.status === "done" ? 100 : f.progress,
    startDate: toDay(f.startDate),
    dueDate: toDay(f.dueDate),
    completedDate:
      toDay(f.completedDate) ?? (becameDone ? toDay(today()) : null),
    estHours: f.estHours,
    size: f.size,
    version: f.version,
    lead: f.lead,
    description: f.description,
    notes: f.notes,
  };

  try {
    const saved = await db.$transaction(async (tx) => {
      await lockSno(tx);
      // keep the S.No unless it was typed in, or the task moved to another project
      const movedProject = existing && existing.projectId !== projectId;
      const sno =
        f.sno ??
        (existing && !movedProject
          ? existing.sno
          : await nextSno(tx, projectId, existing?.id));
      const assignees = {
        create: assigneeIds.map((developerId, position) => ({
          developerId,
          position,
        })),
      };

      const task = existing
        ? await tx.task.update({
            where: { id: existing.id },
            data: { ...data, sno, assignees: { deleteMany: {}, ...assignees } },
          })
        : await tx.task.create({
            data: {
              ...data,
              sno,
              assignees,
              approvalState: viewer.role === "Developer" ? "pending" : null,
            },
          });

      if (!existing || existing.status !== f.status) {
        await tx.taskEvent.create({
          data: {
            taskId: task.id,
            kind: "status",
            fromStatus: existing?.status ?? null,
            toStatus: f.status,
          },
        });
      }
      await audit(
        tx,
        viewer,
        existing ? "update" : "create",
        "task",
        task.id,
        task.title,
      );
      if (movedProject && existing.projectId) {
        await resequenceProjectTasks(tx, existing.projectId);
      }
      await resequenceProjectTasks(tx, projectId);
      const refreshed = await tx.task.findUnique({
        where: { id: task.id },
        select: { id: true, sno: true },
      });

      return refreshed ?? task;
    });
    revalidatePath("/", "layout");
    return { ok: true, data: { id: saved.id, sno: saved.sno } };
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2003")
      return fail(
        "A selected project, company or developer no longer exists. Reload and try again.",
      );
    throw e;
  }
}

export async function updateTaskStatus(
  id: string,
  status: TaskStatus,
): Promise<ActionResult<{ id: string; status: TaskStatus; sno: number }>> {
  const viewer = await requireViewer();
  const existing = await db.task.findUnique({
    where: { id },
    include: { assignees: true },
  });
  if (!existing)
    return fail("This task no longer exists. It may have been deleted.");
  if (
    !canWriteTask(
      viewer,
      existing.assignees.map((a) => a.developerId),
      existing.assignees.map((a) => a.developerId),
    )
  ) {
    return fail(`Your role (${viewer.role}) can't change this task.`);
  }

  if (existing.status === status) {
    return { ok: true, data: { id, status, sno: existing.sno } };
  }

  const becameDone = status === "done" && existing.status !== "done";
  const wasDone = existing.status === "done" && status !== "done";

  try {
    await db.$transaction(async (tx) => {
      await tx.task.update({
        where: { id },
        data: {
          status,
          progress:
            status === "done"
              ? 100
              : wasDone
              ? existing.progress === 100
                ? 90
                : existing.progress
              : existing.progress,
          completedDate: becameDone
            ? toDay(today())
            : wasDone
            ? null
            : existing.completedDate,
        },
      });

      await tx.taskEvent.create({
        data: {
          taskId: id,
          kind: "status",
          fromStatus: existing.status,
          toStatus: status,
        },
      });

      await audit(
        tx,
        viewer,
        "update",
        "task",
        id,
        `Moved task #${existing.sno} to ${status}`,
      );
    });

    revalidatePath("/", "layout");
    return { ok: true, data: { id, status, sno: existing.sno } };
  } catch (e) {
    return fail(
      "Failed to update task status: " +
        (e instanceof Error ? e.message : String(e)),
    );
  }
}

export async function deleteTask(id: string): Promise<ActionResult> {
  const viewer = await requireViewer();
  const t = await db.task.findUnique({
    where: { id },
    include: { assignees: true },
  });
  if (!t) return { ok: true };
  if (!canManage(viewer))
    return fail("Only admins and project managers can delete tasks.");
  await db.$transaction(async (tx) => {
    await lockSno(tx);
    await tx.task.delete({ where: { id } });
    await resequenceProjectTasks(tx, t.projectId);
    await tx.auditEntry.create({
      data: {
        accountId: viewer.id,
        action: "delete",
        entity: "task",
        entityId: id,
        label: `${t.title} (S.No #${t.sno})`,
      },
    });
  });
  revalidatePath("/", "layout");
  return { ok: true };
}

const bulkDeleteInput = z.array(z.string().min(1)).min(1, "Select at least one task.").max(5000);

export async function deleteTasks(ids: string[]): Promise<ActionResult<{ deleted: number }>> {
  const viewer = await requireViewer();
  if (!canManage(viewer))
    return fail("Only admins and project managers can delete tasks.");
  const parsed = bulkDeleteInput.safeParse(ids);
  if (!parsed.success) return fail(parsed.error.issues[0].message);

  const uniqueIds = [...new Set(parsed.data)];
  const deleted = await db.$transaction(
    async (tx) => {
      await lockSno(tx);
      const targets = await tx.task.findMany({
        where: { id: { in: uniqueIds } },
        select: { id: true, projectId: true },
      });
      if (!targets.length) return 0;

      const res = await tx.task.deleteMany({
        where: { id: { in: targets.map((t) => t.id) } },
      });

      const projectIds = [...new Set(targets.map((t) => t.projectId).filter((p): p is string => Boolean(p)))];
      for (const pid of projectIds) {
        await resequenceProjectTasks(tx, pid);
      }

      await tx.auditEntry.create({
        data: {
          accountId: viewer.id,
          action: "delete",
          entity: "task",
          entityId: "",
          label: `Bulk deleted ${res.count} task${res.count === 1 ? "" : "s"}`,
        },
      });
      return res.count;
    },
    { timeout: 60_000 },
  );

  revalidatePath("/", "layout");
  return { ok: true, data: { deleted } };
}

/** Renumber tasks 1..N per project (one project, or all), keeping their current order. */
export async function renumberTasks(
  projectId?: string | null,
): Promise<ActionResult<{ changed: number; total: number }>> {
  const viewer = await requireViewer();
  if (!canManage(viewer))
    return fail("Only admins and project managers can renumber tasks.");
  const result = await db.$transaction(
    async (tx) => {
      await lockSno(tx);
      const defaultProj = await tx.project.findFirst({ orderBy: { sortOrder: "asc" } });
      if (defaultProj) {
        await tx.task.updateMany({
          where: { projectId: null },
          data: { projectId: defaultProj.id },
        });
      }
      let changed = 0;
      if (projectId !== undefined) {
        changed = await resequenceProjectTasks(tx, projectId);
      } else {
        changed = await resequenceAllProjects(tx);
      }
      const total = await tx.task.count(projectId ? { where: { projectId } } : undefined);
      await audit(
        tx,
        viewer,
        "note",
        "task",
        "",
        `Renumbered task S.No: ${changed} changed`,
      );
      return { changed, total };
    },
    { timeout: 60_000 },
  );
  revalidatePath("/", "layout");
  return { ok: true, data: result };
}

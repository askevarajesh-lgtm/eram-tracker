import "server-only";
// Builds the Excel workbook (same sheets and column order as the old app, which follow the SAP
// "Over All Status Report"), or the blank upload template.
import * as XLSX from "xlsx";
import ExcelJS from "exceljs";
import { db } from "@/lib/db";
import { dayStr } from "@/lib/dates";
import { ACCEPT_STATUSES, REQ_STATUSES, TASK_TYPES, TEST_STATUSES } from "@/lib/constants";
import { AUDIENCES, type Audience } from "@/lib/licensing";
import { licencePools, listTasks, type TaskFilters } from "./queries";

const DEV_LABEL: Record<string, string> = { pending: "Open", progress: "In-Progress", qa: "Testing", uat: "UAT", done: "Completed", hold: "On Hold" };
const WEIGHT: Record<string, number> = { pending: 0, progress: 50, qa: 75, uat: 90, hold: 25, done: 100 };
const REPORT = ["S.No", "Module", "Details", "Req.Type", "Requirement Status", "Developer Name", "Development Status", "Company", "Branch", "EndUsers", "EndUser Testing Status", "EndUser Acceptance Status"];
const EXTRA = ["Project", "Ref", "Priority", "Progress %", "Start Date", "Due Date", "Completed Date", "Est Hours", "Version", "Description", "Notes"];
const TASK_HEADER = [...REPORT, ...EXTRA];

type Row = Record<string, string | number>;

function sheet(rows: Row[], header: string[]) {
  const ws = XLSX.utils.json_to_sheet(rows, { header });
  ws["!cols"] = header.map(c => ({ wch: ["Details", "Description", "Notes"].includes(c) ? 48 : c === "S.No" ? 6 : Math.max(10, Math.min(26, c.length + 2)) }));
  if (rows.length) ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length, c: header.length - 1 } }) };
  return ws;
}

const progressOf = (t: { status: string; progress: number | null }) => (t.status === "done" ? 100 : t.progress ?? WEIGHT[t.status] ?? 0);

export async function buildWorkbook(template: boolean): Promise<Buffer> {
  const [projects, tasks, developers, companies, records, pools, manuals] = await Promise.all([
    db.project.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    template ? [] : db.task.findMany({
      orderBy: [{ project: { sortOrder: "asc" } }, { sno: "asc" }],
      include: { project: true, company: true, assignees: { orderBy: { position: "asc" }, include: { developer: true } } },
    }),
    db.developer.findMany({ orderBy: { name: "asc" }, include: { tasks: { include: { task: { select: { status: true, dueDate: true } } } } } }),
    db.company.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    template ? [] : db.accessRecord.findMany({ orderBy: { name: "asc" }, include: { company: true, appAccess: true, licences: { include: { licence: true } } } }),
    licencePools(),
    template ? [] : db.manual.findMany({ orderBy: { title: "asc" }, include: { project: true } }),
  ]);
  const wb = XLSX.utils.book_new();
  const today = new Date(new Date().toISOString().slice(0, 10));

  // ---- status report and views of it
  const taskRow = (t: (typeof tasks)[number]): Row => ({
    "S.No": t.sno, Module: t.subModule, Details: t.title, "Req.Type": t.type, "Requirement Status": t.reqStatus,
    "Developer Name": t.assignees.map(a => a.developer.name).join(" & "), "Development Status": DEV_LABEL[t.status] ?? "",
    Company: t.company ? t.company.code || t.company.name : "", Branch: t.branch, EndUsers: t.endUsers, "EndUser Testing Status": t.testStatus,
    "EndUser Acceptance Status": t.acceptStatus, Project: t.project?.name ?? "", Ref: `${t.project?.code ?? "GEN"}-${String(t.sno).padStart(3, "0")}`,
    Priority: t.priority ?? "", "Progress %": progressOf(t), "Start Date": dayStr(t.startDate), "Due Date": dayStr(t.dueDate),
    "Completed Date": dayStr(t.completedDate), "Est Hours": t.estHours != null ? Number(t.estHours) : "", Version: t.version, Description: t.description, Notes: t.notes,
  });
  const example: Row[] = [{
    "S.No": 1, Module: "Finance", Details: "PettyCash Payment Report (example row: replace or delete)", "Req.Type": "Report", "Requirement Status": "Completed",
    "Developer Name": "(developer name)", "Development Status": "In-Progress", Company: companies[0]?.code || "ECL", Branch: "MPD, SMP", EndUsers: "Finance Team",
    "EndUser Testing Status": "Open", "EndUser Acceptance Status": "Open", Project: projects[0]?.name ?? "SAP B1",
  }];
  XLSX.utils.book_append_sheet(wb, sheet(template ? example : tasks.map(taskRow), TASK_HEADER), "Status Report");

  if (!template) {
    const summary: Row[] = [];
    const sumRow = (p: string, m: string, G: typeof tasks): Row => ({
      Project: p, Module: m, Total: G.length, Screens: G.filter(i => i.type === "Screen").length, Reports: G.filter(i => i.type === "Report").length,
      Process: G.filter(i => i.type === "Process").length, "Dev Completed": G.filter(i => i.status === "done").length,
      "Dev In-Progress": G.filter(i => ["progress", "qa", "uat"].includes(i.status)).length, "Dev Open": G.filter(i => i.status === "pending" || i.status === "hold").length,
      "EU Testing Completed": G.filter(i => i.testStatus === "Completed").length, "EU Accepted": G.filter(i => i.acceptStatus === "Accepted").length,
      "Progress %": G.length ? Math.round(G.reduce((a, i) => a + progressOf(i), 0) / G.length) : 0,
    });
    for (const p of projects) {
      const L = tasks.filter(t => t.projectId === p.id);
      if (!L.length) continue;
      for (const m of [...new Set(L.map(t => t.subModule))].sort()) summary.push(sumRow(p.name, m || "(no module)", L.filter(t => t.subModule === m)));
      summary.push(sumRow(p.name, "TOTAL", L));
    }
    XLSX.utils.book_append_sheet(wb, sheet(summary, ["Project", "Module", "Total", "Screens", "Reports", "Process", "Dev Completed", "Dev In-Progress", "Dev Open", "EU Testing Completed", "EU Accepted", "Progress %"]), "Module Summary");
    XLSX.utils.book_append_sheet(wb, sheet(tasks.filter(t => t.status !== "done" || t.acceptStatus !== "Accepted").map(taskRow), TASK_HEADER), "Open & Pending");
    XLSX.utils.book_append_sheet(wb, sheet(tasks.filter(t => t.status === "done").map(taskRow), TASK_HEADER), "Delivered Software");
    XLSX.utils.book_append_sheet(wb, sheet(manuals.map(m => ({
      Manual: m.title, Project: m.project?.name ?? "", Module: m.subModule, Level: m.level, Version: m.version, Status: m.status, Language: m.language,
      Owner: m.owner, Updated: dayStr(m.updatedOn), Link: m.link, Files: (Array.isArray(m.files) ? m.files : []).map(f => (f as { name?: string })?.name ?? "").join(", "), Notes: m.notes,
    })), ["Manual", "Project", "Module", "Level", "Version", "Status", "Language", "Owner", "Updated", "Link", "Files", "Notes"]), "User Manuals");
  }

  // ---- developers
  const devRows: Row[] = template
    ? [{ Name: "(developer name)", Role: "SAP B1 Developer", Email: "", Skills: "" }]
    : developers.map(d => {
        const L = d.tasks.map(t => t.task);
        return {
          Name: d.name, Role: d.title, Email: d.email, Skills: d.skills, Total: L.length,
          Ongoing: L.filter(t => ["progress", "qa", "uat", "hold"].includes(t.status)).length, Open: L.filter(t => t.status === "pending").length,
          Completed: L.filter(t => t.status === "done").length, Overdue: L.filter(t => t.status !== "done" && t.dueDate && t.dueDate < today).length,
        };
      });
  XLSX.utils.book_append_sheet(wb, sheet(devRows, ["Name", "Role", "Email", "Skills", ...(template ? [] : ["Total", "Ongoing", "Open", "Completed", "Overdue"])]), "Developers");

  // ---- Users & access register
  const software = [...new Set(pools.map(p => p.software))];
  const poolById = new Map(pools.map(p => [p.id, p]));
  const uHeader = ["Name", "Email", "User Type", "Company", "Branch", "Department", "Designation", "Status", ...projects.map(p => p.name), ...software.map(sw => sw + " Licence")];
  const uRows: Row[] = template
    ? [{
        Name: "(user name)", Email: "", "User Type": "Business user", Company: companies[0]?.name ?? "", Branch: "", Department: "Finance", Designation: "", Status: "Active",
        ...Object.fromEntries(projects.map((p, i) => [p.name, i === 0 ? "Yes" : ""])),
        ...Object.fromEntries(software.map(sw => [sw + " Licence", pools.find(p => p.software === sw)?.type ?? ""])),
      }]
    : records.map(r => ({
        Name: r.name, Email: r.email, "User Type": r.userType, Company: r.company?.name ?? "", Branch: r.branch, Department: r.dept, Designation: r.designation, Status: r.status,
        ...Object.fromEntries(projects.map(p => { const a = r.appAccess.find(x => x.projectId === p.id); return [p.name, a ? a.role || "Yes" : ""]; })),
        ...Object.fromEntries(software.map(sw => [sw + " Licence", r.licences.find(l => l.licence.software === sw)?.licence.type ?? ""])),
      }));
  XLSX.utils.book_append_sheet(wb, sheet(uRows, uHeader), "Application Users");

  // ---- companies
  const maxB = Math.max(4, ...companies.map(c => c.branches.length));
  const cHeader = ["Country", "Company", "Code", ...Array.from({ length: maxB }, (_, i) => "Branch-" + (i + 1))];
  const cRows: Row[] = template
    ? [{ Country: "KSA", Company: "(company name)", Code: "", "Branch-1": "MPD" }]
    : companies.map(c => ({ Country: c.country, Company: c.name, Code: c.code, ...Object.fromEntries(c.branches.map((b, i) => ["Branch-" + (i + 1), b])) }));
  XLSX.utils.book_append_sheet(wb, sheet(cRows, cHeader), "Companies");

  // ---- licences
  const lHeader = ["Software", "Licence Type", "For", "Company", "Purchased", "Assigned", "Available", "Model", "Renewal Date", "Vendor", "Annual Cost", "Currency", "Contract Ref", "Notes"];
  const lRows: Row[] = template
    ? [{ Software: "SAP B1", "Licence Type": "Professional", Company: "", Purchased: 10, Model: "Perpetual", Currency: "SAR" }]
    : pools.map(p => ({
        Software: p.software, "Licence Type": p.type, For: AUDIENCES[p.audience as Audience] ?? "", Company: p.companyName, Purchased: p.quantity, Assigned: p.assigned,
        Available: p.quantity - p.assigned, Model: p.model, "Renewal Date": p.renewal, Vendor: p.vendor, "Annual Cost": p.cost === "" ? "" : Number(p.cost),
        Currency: p.currency, "Contract Ref": p.contract, Notes: p.notes,
      }));
  XLSX.utils.book_append_sheet(wb, sheet(lRows, lHeader), "Licences");

  if (!template) {
    const asg: Row[] = records.flatMap(r => r.licences.map(l => ({
      User: r.name, Email: r.email, Company: r.company?.name ?? "", Branch: r.branch, Status: r.status, Software: l.licence.software,
      "Licence Type": poolById.get(l.licenceId)?.type ?? l.licence.type, "Assigned On": dayStr(l.assignedOn),
    })));
    XLSX.utils.book_append_sheet(wb, sheet(asg, ["User", "Email", "Company", "Branch", "Status", "Software", "Licence Type", "Assigned On"]), "Licence Assignments");
  } else {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
      ["Allowed values"],
      ["Development Status", "Open", "In-Progress", "Testing", "UAT", "Completed", "On Hold"],
      ["Requirement Status", ...REQ_STATUSES],
      ["EndUser Testing Status", ...TEST_STATUSES],
      ["EndUser Acceptance Status", ...ACCEPT_STATUSES],
      ["Req.Type", ...TASK_TYPES],
      ["Project", ...projects.map(p => p.name)],
      [],
      ["Several developers: write them as 'Riyaz & Arun'. Dates as YYYY-MM-DD or Excel dates."],
      ["Re-uploading the same report updates rows by Project + S.No instead of adding copies."],
      ["Application Users sheet (a register of business users, not tracker logins): Yes or a role name under each system gives access; blank removes it. '<Software> Licence' columns take a licence type such as Professional."],
      ["Companies sheet: Country, Company, Code, Branch-1, Branch-2…  Licences sheet: Software, Licence Type, Company (blank = group-wide), Purchased, Renewal Date…"],
    ]), "Help");
  }
  return XLSX.write(wb, { bookType: "xlsx", type: "buffer" }) as Buffer;
}

const TASK_UPLOAD_HEADER = [
  "S.No",
  "Module",
  "Details",
  "Req.Type",
  "Developer Name",
  "Development Status",
  "Requirement Status",
  "Branch",
  "EndUsers",
  "EndUser Testing Status",
  "EndUser Acceptance Status",
];

const PROGRESS_STATUS_LABEL: Record<string, "Completed" | "Ongoing" | "Planned"> = {
  done: "Completed",
  progress: "Ongoing",
  qa: "Ongoing",
  uat: "Ongoing",
  pending: "Planned",
  hold: "Planned",
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFD9D9D9" } },
  left: { style: "thin", color: { argb: "FFD9D9D9" } },
  bottom: { style: "thin", color: { argb: "FFD9D9D9" } },
  right: { style: "thin", color: { argb: "FFD9D9D9" } },
};

const HEADER_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFA6A6A6" } },
  left: { style: "thin", color: { argb: "FFA6A6A6" } },
  bottom: { style: "thin", color: { argb: "FFA6A6A6" } },
  right: { style: "thin", color: { argb: "FFA6A6A6" } },
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function formatTrackerDate(d: Date) {
  return `${String(d.getDate()).padStart(2, "0")}-${MONTHS[d.getMonth()]}-${d.getFullYear()}`;
}

function uniqueSheetName(raw: string, used: Set<string>): string {
  const clean = (raw || "Tasks").replace(/[\\/?*[\]:]/g, " ").replace(/\s+/g, " ").trim() || "Tasks";
  let name = clean.slice(0, 31);
  let i = 2;
  while (used.has(name.toLowerCase())) {
    const suffix = ` (${i++})`;
    name = clean.slice(0, 31 - suffix.length) + suffix;
  }
  used.add(name.toLowerCase());
  return name;
}

/** Live export in the client's Progress Tracker layout (ExcelJS styled sheets). */
async function buildStyledTasksWorkbook(
  tasks: Awaited<ReturnType<typeof listTasks>>,
  projects: { id: string; name: string }[],
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "ERAM Tracker";
  wb.created = new Date();

  const updatedLabel = formatTrackerDate(new Date());
  const usedNames = new Set<string>();

  // Group tasks by project in project sortOrder, then any unassigned tasks
  const groups: { name: string; items: typeof tasks }[] = [];
  for (const p of projects) {
    const items = tasks.filter((t) => t.projectId === p.id);
    if (items.length) groups.push({ name: p.name, items });
  }
  const unassigned = tasks.filter((t) => !t.projectId);
  if (unassigned.length) groups.push({ name: "Unassigned", items: unassigned });
  if (!groups.length) groups.push({ name: "Tasks", items: [] });

  const colWidths = [7, 16, 58, 12, 18, 18, 18, 16, 16, 20, 22];

  for (const group of groups) {
    const ws = wb.addWorksheet(uniqueSheetName(group.name, usedNames), {
      views: [{ state: "frozen", ySplit: 6 }],
    });
    ws.columns = colWidths.map((width) => ({ width }));

    const completedCount = group.items.filter((t) => t.status === "done").length;
    const ongoingCount = group.items.filter((t) => ["progress", "qa", "uat"].includes(t.status)).length;
    const plannedCount = group.items.filter((t) => t.status === "pending" || t.status === "hold").length;
    const totalCount = group.items.length;

    // Row 1: Title banner
    ws.mergeCells("A1:K1");
    const r1 = ws.getRow(1);
    r1.height = 24;
    const titleCell = ws.getCell("A1");
    titleCell.value = `${group.name} – Progress Tracker (updated ${updatedLabel})`;
    titleCell.font = { name: "Calibri", size: 12, bold: true, color: { argb: "FF1F3864" } };
    titleCell.alignment = { vertical: "middle", horizontal: "left" };

    // Row 2: Spacer
    ws.getRow(2).height = 8;

    // Row 3: ISSUE STATUS SUMMARY bar
    ws.getRow(3).height = 22;
    const summaryHeaders: { range: string; text: string; fill: string; color: string; align: "left" | "center" }[] = [
      { range: "A3:C3", text: "ISSUE STATUS SUMMARY", fill: "FF1F3864", color: "FFFFFFFF", align: "left" },
      { range: "D3:E3", text: "Completed", fill: "FFC6EFCE", color: "FF006100", align: "center" },
      { range: "F3:G3", text: "Ongoing", fill: "FFFFE699", color: "FF9C6500", align: "center" },
      { range: "H3:I3", text: "Planned", fill: "FFD9E1F2", color: "FF1F4E78", align: "center" },
      { range: "J3:K3", text: "Total", fill: "FF1F3864", color: "FFFFFFFF", align: "center" },
    ];
    for (const h of summaryHeaders) {
      ws.mergeCells(h.range);
      const cell = ws.getCell(h.range.split(":")[0]);
      cell.value = h.text;
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: h.fill } };
      cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: h.color } };
      cell.alignment = { vertical: "middle", horizontal: h.align, indent: h.align === "left" ? 1 : 0 };
      cell.border = HEADER_BORDER;
    }

    // Row 4: Count row
    ws.getRow(4).height = 26;
    ws.mergeCells("A4:C4");
    const countLabel = ws.getCell("A4");
    countLabel.value = "Count";
    countLabel.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF595959" } };
    countLabel.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    countLabel.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    countLabel.border = HEADER_BORDER;

    const countCells: { range: string; value: number; color: string }[] = [
      { range: "D4:E4", value: completedCount, color: "FF006100" },
      { range: "F4:G4", value: ongoingCount, color: "FF9C6500" },
      { range: "H4:I4", value: plannedCount, color: "FF1F4E78" },
      { range: "J4:K4", value: totalCount, color: "FF1F3864" },
    ];
    for (const c of countCells) {
      ws.mergeCells(c.range);
      const cell = ws.getCell(c.range.split(":")[0]);
      cell.value = c.value;
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFFFF" } };
      cell.font = { name: "Calibri", size: 13, bold: true, color: { argb: c.color } };
      cell.alignment = { vertical: "middle", horizontal: "center" };
      cell.border = THIN_BORDER;
    }

    // Row 5: Spacer
    ws.getRow(5).height = 10;

    // Row 6: Table Header Row
    const headerRow = ws.getRow(6);
    headerRow.height = 28;
    TASK_UPLOAD_HEADER.forEach((title, idx) => {
      const cell = headerRow.getCell(idx + 1);
      cell.value = title;
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFC6EFCE" } };
      cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF004D00" } };
      cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
      cell.border = HEADER_BORDER;
    });

    // Rows 7+: Task Rows
    group.items.forEach((t, i) => {
      const row = ws.getRow(7 + i);
      const vals: (string | number)[] = [
        t.sno,
        t.subModule,
        t.title,
        t.type,
        t.assignees.map((a) => a.developer.name).join(" & "),
        PROGRESS_STATUS_LABEL[t.status] ?? "Planned",
        t.reqStatus,
        t.branch,
        t.endUsers,
        t.testStatus,
        t.acceptStatus,
      ];
      const bg = i % 2 === 1 ? "FFF7F9FC" : "FFFFFFFF";
      row.height = Math.max(22, Math.ceil(Math.max(1, t.title.length) / 52) * 15 + 6);
      vals.forEach((val, colIdx) => {
        const cell = row.getCell(colIdx + 1);
        cell.value = val;
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bg } };
        cell.font = { name: "Calibri", size: 10, color: { argb: "FF1F2937" } };
        cell.alignment = {
          vertical: "middle",
          horizontal: colIdx === 2 ? "left" : "center",
          wrapText: true,
        };
        cell.border = THIN_BORDER;
      });
    });

    ws.autoFilter = {
      from: { row: 6, column: 1 },
      to: { row: Math.max(6, 6 + group.items.length), column: TASK_UPLOAD_HEADER.length },
    };
  }

  // Dashboard sheet with live summary tables
  if (tasks.length > 0) {
    const dash = wb.addWorksheet(uniqueSheetName("Dashboard", usedNames));
    dash.columns = [{ width: 28 }, { width: 14 }, { width: 4 }, { width: 28 }, { width: 14 }];
    dash.getRow(1).height = 24;
    const dt = dash.getCell("A1");
    dt.value = `Progress Tracker — Dashboard (updated ${updatedLabel})`;
    dt.font = { name: "Calibri", size: 12, bold: true, color: { argb: "FF1F3864" } };

    const writeBreakdown = (startRow: number, startCol: number, heading: string, counts: [string, number][]) => {
      const hr = dash.getRow(startRow);
      hr.height = 22;
      for (const [offset, label] of [[0, heading], [1, "Count"]] as const) {
        const c = hr.getCell(startCol + offset);
        c.value = label;
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F3864" } };
        c.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
        c.alignment = { vertical: "middle", horizontal: offset === 0 ? "left" : "center", indent: offset === 0 ? 1 : 0 };
        c.border = HEADER_BORDER;
      }
      counts.forEach(([k, v], idx) => {
        const r = dash.getRow(startRow + 1 + idx);
        r.height = 20;
        const c1 = r.getCell(startCol);
        const c2 = r.getCell(startCol + 1);
        c1.value = k;
        c2.value = v;
        c1.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
        c2.alignment = { vertical: "middle", horizontal: "center" };
        c1.border = THIN_BORDER;
        c2.border = THIN_BORDER;
      });
      return startRow + counts.length + 2;
    };

    const tally = (fn: (t: (typeof tasks)[number]) => string): [string, number][] => {
      const m = new Map<string, number>();
      for (const t of tasks) {
        const k = fn(t) || "(Blank)";
        m.set(k, (m.get(k) ?? 0) + 1);
      }
      return [...m.entries()].sort((a, b) => b[1] - a[1]);
    };

    let leftRow = 3;
    leftRow = writeBreakdown(leftRow, 1, "Development Status", [
      ["Completed", tasks.filter((t) => t.status === "done").length],
      ["Ongoing", tasks.filter((t) => ["progress", "qa", "uat"].includes(t.status)).length],
      ["Planned", tasks.filter((t) => t.status === "pending" || t.status === "hold").length],
      ["Total", tasks.length],
    ]);
    writeBreakdown(leftRow, 1, "Module", tally((t) => t.subModule));

    let rightRow = 3;
    rightRow = writeBreakdown(rightRow, 4, "Req.Type", tally((t) => t.type));
    writeBreakdown(rightRow, 4, "EndUser Testing Status", tally((t) => t.testStatus));
  }

  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Task-specific Excel export and upload template. */
export async function buildTasksWorkbook(
  filters: TaskFilters,
  template = false,
): Promise<{ buffer: Buffer; fileName: string }> {
  const projects = await db.project.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });

  if (template) {
    const wb = XLSX.utils.book_new();
    const templateHeader = [
      "S.No",
      "Project",
      "Module",
      "Details",
      "Req.Type",
      "Developer Name",
      "Development Status",
      "Requirement Status",
      "Branch",
      "EndUsers",
      "EndUser Testing Status",
      "EndUser Acceptance Status",
    ];
    const example: Row[] = [
      {
        "S.No": 1,
        Project: projects[0]?.name ?? "ERAM TRACKER",
        Module: "Finance",
        Details: "PettyCash Payment Report (example row: replace or delete)",
        "Req.Type": "Report",
        "Developer Name": "Riyaz & Arun",
        "Development Status": "In-Progress",
        "Requirement Status": "Completed",
        Branch: "MPD, SMP",
        EndUsers: "Finance Team",
        "EndUser Testing Status": "Open",
        "EndUser Acceptance Status": "Open",
      },
    ];

    XLSX.utils.book_append_sheet(wb, sheet(example, templateHeader), "Tasks");

    const helpRows: (string | number)[][] = [
      ["Tasks Upload Guide & Allowed Values"],
      [],
      ["Column", "Allowed Values / Instructions"],
      ["S.No", "Whole number (e.g. 1, 2, 3). If matching an existing task in the Project, it updates it. If blank, auto-numbered."],
      ["Project", "Optional. Project name or code (e.g. ERAM TRACKER). If blank, uses the Project selected in the upload dialog."],
      ["Module", "Functional module (e.g. Finance, HR, Sales, Purchase, Operation, Invoice, General, Common)"],
      ["Details", "Required. The description or title of the task."],
      ["Req.Type", ...TASK_TYPES],
      ["Developer Name", "Developer name or multiple developers separated by & or comma (e.g. 'Riyaz & Arun')"],
      ["Development Status", "Open, In-Progress, Testing, UAT, Completed, On Hold"],
      ["Requirement Status", ...REQ_STATUSES],
      ["Branch", "Division or branch names (e.g. MPD, SMP, TSS, Qatar, Trading, Floor, All 6 Division)"],
      ["EndUsers", "Business user team or name (e.g. Finance Team, HR Team, Sales Team)"],
      ["EndUser Testing Status", ...TEST_STATUSES],
      ["EndUser Acceptance Status", ...ACCEPT_STATUSES],
    ];

    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(helpRows), "Allowed Values");

    const buf = XLSX.write(wb, { bookType: "xlsx", type: "buffer" }) as Buffer;
    return { buffer: buf, fileName: "Tasks_Upload_Template.xlsx" };
  }

  // Live export based on current filters
  const tasks = await listTasks(filters);
  const buf = await buildStyledTasksWorkbook(tasks, projects);

  let selectedProjectName = "";
  if (filters.project && filters.project !== "_none") {
    const found = projects.find(p => p.id === filters.project);
    if (found) selectedProjectName = `_${found.name.replace(/[^A-Za-z0-9_-]/g, "_")}`;
  }

  const dateStr = new Date().toISOString().slice(0, 10);
  const fileName = `Tasks${selectedProjectName}_${dateStr}.xlsx`;
  return { buffer: buf, fileName };
}

/** Developer-specific Excel export and upload template. */
export async function buildDevelopersWorkbook(
  template = false,
): Promise<{ buffer: Buffer; fileName: string }> {
  const wb = XLSX.utils.book_new();
  const dateStr = new Date().toISOString().slice(0, 10);

  if (template) {
    const devHeader = ["Name", "Role", "Email", "WhatsApp", "Skills"];
    const example: Row[] = [
      {
        Name: "(developer name)",
        Role: "SAP B1 Developer",
        Email: "developer@example.com",
        WhatsApp: "+97455501234",
        Skills: "SAP B1 SDK, SQL, Crystal Reports",
      },
    ];
    XLSX.utils.book_append_sheet(wb, sheet(example, devHeader), "Developers");

    const helpRows: (string | number)[][] = [
      ["Developers Upload Guide & Column Reference"],
      [],
      ["Column", "Instructions"],
      ["Name", "Required. Full name of the developer. Matched case-insensitively on re-upload."],
      ["Role", "Optional. Job title or role (e.g. SAP B1 Developer, Full Stack Developer)."],
      ["Email", "Optional. Valid email address. Also used to match existing developers on re-upload."],
      ["WhatsApp", "Optional. WhatsApp / phone number with country code (e.g. +97455501234)."],
      ["Skills", "Optional. Comma-separated list of technical skills or modules."],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(helpRows), "Allowed Values");

    const buf = XLSX.write(wb, { bookType: "xlsx", type: "buffer" }) as Buffer;
    return { buffer: buf, fileName: "Developers_Upload_Template.xlsx" };
  }

  const developers = await db.developer.findMany({
    orderBy: { name: "asc" },
    include: {
      account: { select: { email: true } },
      tasks: { include: { task: { select: { status: true, dueDate: true } } } },
    },
  });

  const today = new Date(dateStr);
  const devHeader = [
    "Name",
    "Role",
    "Email",
    "WhatsApp",
    "Skills",
    "Sign-in Account",
    "Open Tasks",
    "Completed",
    "Overdue",
    "Total Tasks",
  ];
  const devRows: Row[] = developers.map(d => {
    const list = d.tasks.map(t => t.task);
    const open = list.filter(t => t.status !== "done").length;
    const completed = list.filter(t => t.status === "done").length;
    const overdue = list.filter(t => t.status !== "done" && t.dueDate && t.dueDate < today).length;
    return {
      Name: d.name,
      Role: d.title,
      Email: d.email,
      WhatsApp: d.whatsapp,
      Skills: d.skills,
      "Sign-in Account": d.account?.email ?? "",
      "Open Tasks": open,
      Completed: completed,
      Overdue: overdue,
      "Total Tasks": list.length,
    };
  });

  XLSX.utils.book_append_sheet(wb, sheet(devRows, devHeader), "Developers");
  const buf = XLSX.write(wb, { bookType: "xlsx", type: "buffer" }) as Buffer;
  return { buffer: buf, fileName: `Developers_${dateStr}.xlsx` };
}

/** Project-specific Excel export and upload template. */
export async function buildProjectsWorkbook(
  template = false,
): Promise<{ buffer: Buffer; fileName: string }> {
  const wb = XLSX.utils.book_new();
  const dateStr = new Date().toISOString().slice(0, 10);

  if (template) {
    const projHeader = ["Name", "Code", "Full Name", "Phase", "Target", "Lead"];
    const example: Row[] = [
      {
        Name: "(project name)",
        Code: "PRJ",
        "Full Name": "Example Project Full Name",
        Phase: "Build",
        Target: "Q2 2026",
        Lead: "Tech Lead Name",
      },
    ];
    XLSX.utils.book_append_sheet(wb, sheet(example, projHeader), "Projects");

    const helpRows: (string | number)[][] = [
      ["Projects Upload Guide & Column Reference"],
      [],
      ["Column", "Instructions"],
      ["Name", "Required. Project or system name (e.g. SAP B1, ERAM HCM). Matched case-insensitively on re-upload."],
      ["Code", "Optional. Short code up to 8 characters (e.g. SAP, HCM). Auto-generated from Name if omitted. Also used to match existing projects."],
      ["Full Name", "Optional. Full descriptive name or scope."],
      ["Phase", "Optional. Current project phase (e.g. Build, UAT, Live)."],
      ["Target", "Optional. Target delivery date or milestone (e.g. Q2 2026, 3 Months)."],
      ["Lead", "Optional. Project or technical lead name."],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(helpRows), "Allowed Values");

    const buf = XLSX.write(wb, { bookType: "xlsx", type: "buffer" }) as Buffer;
    return { buffer: buf, fileName: "Projects_Upload_Template.xlsx" };
  }

  const [projects, counts] = await Promise.all([
    db.project.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    db.task.groupBy({ by: ["projectId", "status"], _count: true }),
  ]);

  const projHeader = [
    "Name",
    "Code",
    "Full Name",
    "Phase",
    "Target",
    "Lead",
    "Total Tasks",
    "Delivered Tasks",
    "Completion %",
  ];
  const projRows: Row[] = projects.map(p => {
    const c = counts.filter(x => x.projectId === p.id);
    const total = c.reduce((a, x) => a + x._count, 0);
    const done = c.find(x => x.status === "done")?._count ?? 0;
    const pct = total ? Math.round((done / total) * 100) : 0;
    return {
      Name: p.name,
      Code: p.code,
      "Full Name": p.fullName,
      Phase: p.phase,
      Target: p.target,
      Lead: p.lead,
      "Total Tasks": total,
      "Delivered Tasks": done,
      "Completion %": pct,
    };
  });

  XLSX.utils.book_append_sheet(wb, sheet(projRows, projHeader), "Projects");
  const buf = XLSX.write(wb, { bookType: "xlsx", type: "buffer" }) as Buffer;
  return { buffer: buf, fileName: `Projects_${dateStr}.xlsx` };
}

/** Clients / Companies-specific Excel export and upload template. */
export async function buildCompaniesWorkbook(
  template = false,
): Promise<{ buffer: Buffer; fileName: string }> {
  const wb = XLSX.utils.book_new();
  const dateStr = new Date().toISOString().slice(0, 10);

  if (template) {
    const compHeader = ["Country", "Company", "Code", "SAP DB", "Branch-1", "Branch-2", "Branch-3", "Branch-4", "Notes"];
    const example: Row[] = [
      {
        Country: "KSA",
        Company: "(company name)",
        Code: "ECL",
        "SAP DB": "SBO_ECL_PROD",
        "Branch-1": "MPD",
        "Branch-2": "SMP",
        "Branch-3": "",
        "Branch-4": "",
        Notes: "Subsidiary company",
      },
    ];
    XLSX.utils.book_append_sheet(wb, sheet(example, compHeader), "Companies");

    const helpRows: (string | number)[][] = [
      ["Companies / Clients Upload Guide & Column Reference"],
      [],
      ["Column", "Instructions"],
      ["Company", "Required. Company or client name. Matched case-insensitively with Country (or Code) on re-upload."],
      ["Country", "Optional. Country or operating region (e.g. KSA, UAE, India)."],
      ["Code", "Optional. Short code up to 8 characters (e.g. ECL, EAM)."],
      ["SAP DB", "Optional. SAP B1 company database name."],
      ["Branch-1, Branch-2…", "Optional. Put each branch in Branch-1, Branch-2, etc. (or use a single comma-separated 'Branches' column)."],
      ["Notes", "Optional. General remarks or notes."],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(helpRows), "Allowed Values");

    const buf = XLSX.write(wb, { bookType: "xlsx", type: "buffer" }) as Buffer;
    return { buffer: buf, fileName: "Companies_Upload_Template.xlsx" };
  }

  const [companies, records, openTasks] = await Promise.all([
    db.company.findMany({ orderBy: [{ country: "asc" }, { sortOrder: "asc" }, { name: "asc" }] }),
    db.accessRecord.findMany({ select: { companyId: true, licences: { select: { licenceId: true } } } }),
    db.task.groupBy({ by: ["companyId"], where: { status: { not: "done" } }, _count: true }),
  ]);

  const maxB = Math.max(4, ...companies.map(c => c.branches.length));
  const branchCols = Array.from({ length: maxB }, (_, i) => `Branch-${i + 1}`);
  const compHeader = [
    "Country",
    "Company",
    "Code",
    "Holding Company",
    "SAP DB",
    ...branchCols,
    "People",
    "Licences Held",
    "Open Dev Items",
    "Notes",
  ];

  const compRows: Row[] = companies.map(c => {
    const compRecs = records.filter(r => r.companyId === c.id);
    const licencesHeld = compRecs.reduce((a, r) => a + r.licences.length, 0);
    const openDev = openTasks.find(g => g.companyId === c.id)?._count ?? 0;
    return {
      Country: c.country,
      Company: c.name,
      Code: c.code,
      "Holding Company": c.holding ? "Yes" : "No",
      "SAP DB": c.sapDb,
      ...Object.fromEntries(branchCols.map((col, i) => [col, c.branches[i] ?? ""])),
      People: compRecs.length,
      "Licences Held": licencesHeld,
      "Open Dev Items": openDev,
      Notes: c.notes,
    };
  });

  XLSX.utils.book_append_sheet(wb, sheet(compRows, compHeader), "Companies");
  const buf = XLSX.write(wb, { bookType: "xlsx", type: "buffer" }) as Buffer;
  return { buffer: buf, fileName: `Companies_${dateStr}.xlsx` };
}

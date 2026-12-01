"use client";
import { useRouter } from "next/navigation";
import { Download } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import type { ImportProject, ProjectImportPreview } from "@/lib/excel/types";
import { previewProjectImport, runProjectImport } from "@/server/import";
import { Chip } from "@/components/ui/Chip";
import { Panel } from "@/components/ui/Panel";
import { toast } from "@/components/ui/Toaster";
import { AntTable, type ColumnsType } from "@/components/ui/antd";

type Props = {
  onClose: () => void;
};

type ParsedProjects = {
  file: string;
  sheet: string;
  projects: ImportProject[];
  unmapped: string[];
};

const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

export function ProjectImportModal({ onClose }: Props) {
  const router = useRouter();
  const [parsed, setParsed] = useState<ParsedProjects | null>(null);
  const [preview, setPreview] = useState<ProjectImportPreview | null>(null);
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);
  const [busy, start] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!parsed) return;
    setPreview(null);
    start(async () => {
      const r = await previewProjectImport({
        file: parsed.file,
        sheet: parsed.sheet,
        projects: parsed.projects,
      });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setError("");
      setPreview(r.data!);
    });
  }, [parsed]);

  const read = async (file: File) => {
    setError("");
    setParsed(null);
    setPreview(null);
    try {
      const [XLSX, { parseProjectsWorkbook }] = await Promise.all([
        import("xlsx"),
        import("@/lib/excel/parse"),
      ]);
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
      const p = parseProjectsWorkbook(wb, XLSX.utils, file.name);

      if (!p.projects.length) {
        setError(
          `Couldn't find any project rows in “${p.sheet || file.name}”. Please ensure the column holding the project name is named “Name” and upload again.`,
        );
        return;
      }
      setParsed(p);
    } catch (e) {
      setError(
        `Couldn't read this file: ${e instanceof Error ? e.message : String(e)}. Save it as .xlsx, .xls, or .csv and try again.`,
      );
    }
  };

  const doImport = () =>
    start(async () => {
      if (!parsed) return;
      const r = await runProjectImport({
        file: parsed.file,
        sheet: parsed.sheet,
        projects: parsed.projects,
      });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      const d = r.data!;
      toast(`Imported: ${d.create} new and ${d.update} updated project${d.create + d.update === 1 ? "" : "s"}`);
      onClose();
      router.refresh();
    });

  const unchanged = preview ? preview.total - preview.create - preview.update : 0;
  const nothing = preview && !preview.create && !preview.update;
  const changedRows =
    preview && parsed
      ? preview.changes.map(c => ({ ...c, p: parsed.projects[c.index] })).filter(c => c.p)
      : [];

  return (
    <Panel
      wide
      title="Upload projects"
      dirty={!!parsed}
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
              disabled={!preview || busy || !!nothing}
              onClick={doImport}
            >
              {busy && preview ? "Importing…" : "Import projects"}
            </button>
          </div>
        </>
      )}
    >
      <p className="muted" style={{ margin: 0 }}>
        Bring in projects or systems from Excel (.xlsx, .xls) or CSV. Columns are matched by name.
        Nothing is saved until you review the preview and press <b>Import projects</b>.
      </p>

      <ol className="steps">
        <li>
          <b>Recognised columns</b>: <code>Name</code> (required), <code>Code</code> (up to 8 chars, auto-generated if blank), <code>Full Name</code>, <code>Phase</code>, <code>Target</code>, <code>Lead</code>.
        </li>
        <li>
          <b>Matching &amp; update logic</b>: Re-uploading matches existing projects by <code>Name</code> or <code>Code</code> and updates their metadata without affecting linked tasks.
        </li>
      </ol>

      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <a className="btn" href="/api/export?module=projects&template=1" download>
          <Download size={14} style={{ display: "inline-block", verticalAlign: "-2px", marginRight: 6 }} />
          Download blank template
        </a>
      </div>

      <label
        className={"drop" + (over ? " over" : "")}
        htmlFor="proj_file_input"
        onDragEnter={e => { e.preventDefault(); setOver(true); }}
        onDragOver={e => { e.preventDefault(); setOver(true); }}
        onDragLeave={e => { e.preventDefault(); setOver(false); }}
        onDrop={e => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) read(f); }}
      >
        <b>{parsed ? parsed.file : "Choose an Excel or CSV file"}</b>
        {parsed ? " · click to choose another" : " or drag & drop it here"}
        <br />
        <span style={{ fontSize: 12 }}>.xlsx · .xls · .csv</span>
      </label>
      <input
        id="proj_file_input"
        ref={fileInput}
        type="file"
        hidden
        accept=".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
        onChange={e => { const f = e.target.files?.[0]; if (f) read(f); e.target.value = ""; }}
      />

      {error && <p className="err" role="alert" style={{ margin: 0 }}>{error}</p>}
      {parsed && !preview && !error && <p className="muted" style={{ margin: 0 }}>Analyzing project changes…</p>}

      {parsed && preview && (
        <>
          <div className="banner" style={{ display: "block" }}>
            <b>{parsed.file}</b>{parsed.sheet && <> · sheet “{parsed.sheet}”</>}:{" "}
            {preview.total > 0 && (
              <>
                <b>{plural(preview.total, "project")} found</b> (
                <span style={{ color: "var(--ok)", fontWeight: 600 }}>{preview.create} new</span>,{" "}
                <span style={{ color: "var(--info)", fontWeight: 600 }}>{preview.update} updated</span>
                {unchanged ? `, ${unchanged} unchanged` : ""})
              </>
            )}
            {nothing && <> · <b>all projects already up-to-date</b>, nothing to change.</>}
          </div>

          {parsed.unmapped.length > 0 && (
            <p className="muted" style={{ fontSize: 12, margin: 0 }}>
              Columns not mapped to projects: {parsed.unmapped.join(", ")}
            </p>
          )}

          {changedRows.length > 0 && (() => {
            const previewColumns: ColumnsType<(typeof changedRows)[number]> = [
              {
                title: "Action",
                dataIndex: "kind",
                key: "kind",
                width: 90,
                render: (kind: "create" | "update") => (
                  <Chip color={kind === "create" ? "var(--ok)" : "var(--info)"}>
                    {kind === "create" ? "+ New" : "Update"}
                  </Chip>
                ),
              },
              {
                title: "Project",
                key: "name",
                render: (_: unknown, c) => (
                  <div>
                    <b>{c.p.name}</b>
                    {c.p.fullName && <div className="muted" style={{ fontSize: 12 }}>{c.p.fullName}</div>}
                  </div>
                ),
              },
              {
                title: "Code",
                key: "code",
                className: "mono",
                render: (_: unknown, c) => c.p.code || <span className="muted">Auto</span>,
              },
              {
                title: "Phase",
                key: "phase",
                render: (_: unknown, c) => c.p.phase || <span className="muted">—</span>,
              },
              {
                title: "Target",
                key: "target",
                render: (_: unknown, c) => c.p.target || <span className="muted">—</span>,
              },
              {
                title: "Lead",
                key: "lead",
                render: (_: unknown, c) => c.p.lead || <span className="muted">—</span>,
              },
            ];

            return (
              <div style={{ marginTop: 8 }}>
                <p className="eyebrow" style={{ margin: "0 0 6px" }}>Preview of changes ({changedRows.length} projects)</p>
                <AntTable
                  dataSource={changedRows}
                  columns={previewColumns}
                  rowKey={c => `${c.index}-${c.p.name}`}
                  pagination={{ pageSize: 8, size: "small" }}
                  size="small"
                />
              </div>
            );
          })()}
        </>
      )}
    </Panel>
  );
}

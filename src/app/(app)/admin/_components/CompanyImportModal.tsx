"use client";
import { useRouter } from "next/navigation";
import { Download } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import type { CompanyImportPreview, ImportCompany } from "@/lib/excel/types";
import { previewCompanyImport, runCompanyImport } from "@/server/import";
import { Chip } from "@/components/ui/Chip";
import { Panel } from "@/components/ui/Panel";
import { toast } from "@/components/ui/Toaster";
import { AntTable, type ColumnsType } from "@/components/ui/antd";

type Props = {
  onClose: () => void;
};

type ParsedCompanies = {
  file: string;
  sheet: string;
  companies: ImportCompany[];
  unmapped: string[];
};

const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

export function CompanyImportModal({ onClose }: Props) {
  const router = useRouter();
  const [parsed, setParsed] = useState<ParsedCompanies | null>(null);
  const [preview, setPreview] = useState<CompanyImportPreview | null>(null);
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);
  const [busy, start] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!parsed) return;
    setPreview(null);
    start(async () => {
      const r = await previewCompanyImport({
        file: parsed.file,
        sheet: parsed.sheet,
        companies: parsed.companies,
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
      const [XLSX, { parseCompaniesWorkbook }] = await Promise.all([
        import("xlsx"),
        import("@/lib/excel/parse"),
      ]);
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
      const p = parseCompaniesWorkbook(wb, XLSX.utils, file.name);

      if (!p.companies.length) {
        setError(
          `Couldn't find any company rows in “${p.sheet || file.name}”. Please ensure the column holding the company name is named “Company” or “Name” and upload again.`,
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
      const r = await runCompanyImport({
        file: parsed.file,
        sheet: parsed.sheet,
        companies: parsed.companies,
      });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      const d = r.data!;
      toast(
        `Imported: ${d.create} new and ${d.update} updated ${
          d.create + d.update === 1 ? "company" : "companies"
        }`,
      );
      onClose();
      router.refresh();
    });

  const unchanged = preview ? preview.total - preview.create - preview.update : 0;
  const nothing = preview && !preview.create && !preview.update;
  const changedRows =
    preview && parsed
      ? preview.changes.map(c => ({ ...c, c: parsed.companies[c.index] })).filter(x => x.c)
      : [];

  return (
    <Panel
      wide
      title="Upload companies"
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
              {busy && preview ? "Importing…" : "Import companies"}
            </button>
          </div>
        </>
      )}
    >
      <p className="muted" style={{ margin: 0 }}>
        Bring in group companies and branches from Excel (.xlsx, .xls) or CSV. Columns are matched by name.
        Nothing is saved until you review the preview and press <b>Import companies</b>.
      </p>

      <ol className="steps">
        <li>
          <b>Recognised columns</b>: <code>Company</code> (or <code>Name</code>, required), <code>Country</code>, <code>Code</code> (up to 8 chars), <code>SAP DB</code>, <code>Branch-1</code>, <code>Branch-2</code>… (or comma-separated <code>Branches</code>), <code>Notes</code>.
        </li>
        <li>
          <b>Matching &amp; update logic</b>: Re-uploading matches existing companies by <code>Company + Country</code> or <code>Code</code> and updates their branches and metadata without touching linked tasks, users, or licences.
        </li>
      </ol>

      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <a className="btn" href="/api/export?module=companies&template=1" download>
          <Download size={14} style={{ display: "inline-block", verticalAlign: "-2px", marginRight: 6 }} />
          Download blank template
        </a>
      </div>

      <label
        className={"drop" + (over ? " over" : "")}
        htmlFor="comp_file_input"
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
        id="comp_file_input"
        ref={fileInput}
        type="file"
        hidden
        accept=".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
        onChange={e => { const f = e.target.files?.[0]; if (f) read(f); e.target.value = ""; }}
      />

      {error && <p className="err" role="alert" style={{ margin: 0 }}>{error}</p>}
      {parsed && !preview && !error && <p className="muted" style={{ margin: 0 }}>Analyzing company changes…</p>}

      {parsed && preview && (
        <>
          <div className="banner" style={{ display: "block" }}>
            <b>{parsed.file}</b>{parsed.sheet && <> · sheet “{parsed.sheet}”</>}:{" "}
            {preview.total > 0 && (
              <>
                <b>{plural(preview.total, "company", "companies")} found</b> (
                <span style={{ color: "var(--ok)", fontWeight: 600 }}>{preview.create} new</span>,{" "}
                <span style={{ color: "var(--info)", fontWeight: 600 }}>{preview.update} updated</span>
                {unchanged ? `, ${unchanged} unchanged` : ""})
              </>
            )}
            {nothing && <> · <b>all companies already up-to-date</b>, nothing to change.</>}
          </div>

          {parsed.unmapped.length > 0 && (
            <p className="muted" style={{ fontSize: 12, margin: 0 }}>
              Columns not mapped to companies: {parsed.unmapped.join(", ")}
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
                title: "Country",
                key: "country",
                render: (_: unknown, x) => x.c.country || <span className="muted">—</span>,
              },
              {
                title: "Company",
                key: "name",
                render: (_: unknown, x) => (
                  <div>
                    <b>{x.c.name}</b>
                    {x.c.code && <span className="mono muted" style={{ fontSize: 11 }}> {x.c.code}</span>}
                  </div>
                ),
              },
              {
                title: "Branches",
                key: "branches",
                render: (_: unknown, x) => x.c.branches.length ? x.c.branches.join(", ") : <span className="muted">—</span>,
              },
            ];

            return (
              <div style={{ marginTop: 8 }}>
                <p className="eyebrow" style={{ margin: "0 0 6px" }}>Preview of changes ({changedRows.length} companies)</p>
                <AntTable
                  dataSource={changedRows}
                  columns={previewColumns}
                  rowKey={x => `${x.index}-${x.c.name}`}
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

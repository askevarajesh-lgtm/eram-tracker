"use client";
import Link from "next/link";
import { useState } from "react";
import { Upload, Download } from "lucide-react";
import { AntTable, type ColumnsType } from "@/components/ui/antd";
import { EntityEditor, type FieldDef } from "@/components/ui/EntityEditor";
import { RecordActions } from "@/components/ui/RecordActions";
import { toast } from "@/components/ui/Toaster";
import { deleteDeveloper, saveDeveloper } from "@/server/developers";
import { DeveloperDetailModal } from "./DeveloperDetailModal";
import { DeveloperImportModal } from "./DeveloperImportModal";

type Row = { id: string; name: string; title: string; email: string; whatsapp: string; skills: string; account: string; open: number; done: number };
type Form = { name: string; title: string; email: string; whatsapp: string; skills: string };

const FIELDS: FieldDef<Form>[] = [
  { key: "name", label: "Name", required: true },
  { key: "title", label: "Role", placeholder: "SAP B1 Developer" },
  { key: "email", label: "Email", type: "email" },
  { key: "whatsapp", label: "WhatsApp", placeholder: "+974…" },
  { key: "skills", label: "Skills", type: "textarea", placeholder: "SAP B1 SDK, SQL, Crystal Reports…" },
];

export function DevelopersView({ rows, canManage }: { rows: Row[]; canManage: boolean }) {
  const [open, setOpen] = useState<Row | "new" | null>(null);
  const [viewing, setViewing] = useState<Row | null>(null);
  const [importing, setImporting] = useState(false);
  const cur = open && open !== "new" ? open : null;

  return (
    <>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        {canManage && (
          <button
            className="btn"
            type="button"
            title="Upload developers from Excel or CSV"
            onClick={() => setImporting(true)}
            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <Upload size={14} />
            <span>Upload</span>
          </button>
        )}
        <a
          className="btn"
          href="/api/export?module=developers"
          download
          title="Download developers as Excel"
          style={{ display: "inline-flex", alignItems: "center", gap: 6, textDecoration: "none" }}
        >
          <Download size={14} />
          <span>Download Excel</span>
        </a>
        {canManage && <button className="btn primary" type="button" onClick={() => setOpen("new")}>+ Add developer</button>}
      </div>
      {(() => {
        const columns: ColumnsType<Row> = [
          {
            title: "Name",
            dataIndex: "name",
            key: "name",
            render: (name: string, r: Row) => (
              <div>
                <b>{name}</b>
                {r.skills && <div className="muted" style={{ fontSize: 12 }}>{r.skills}</div>}
              </div>
            ),
          },
          {
            title: "Role",
            dataIndex: "title",
            key: "title",
          },
          {
            title: "Contact",
            key: "contact",
            className: "muted",
            render: (_: unknown, r: Row) => [r.email, r.whatsapp].filter(Boolean).join(" · ") || "—",
          },
          {
            title: "Sign-in account",
            dataIndex: "account",
            key: "account",
            className: "muted",
            render: (account?: string) => account || "—",
          },
          {
            title: "Open tasks",
            dataIndex: "open",
            key: "open",
            className: "num",
            align: "right",
            render: (open: number, r: Row) => (
              <Link href={`/tasks?dev=${r.id}`} onClick={e => e.stopPropagation()}>{open}</Link>
            ),
          },
          {
            title: "Completed",
            dataIndex: "done",
            key: "done",
            className: "num",
            align: "right",
          },
          {
            title: "Actions",
            key: "actions",
            align: "right",
            width: 110,
            render: (_: unknown, r: Row) => {
              const totalTasks = r.open + r.done;
              return (
                <RecordActions
                  onView={() => setViewing(r)}
                  onEdit={canManage ? () => setOpen(r) : undefined}
                  onDelete={
                    canManage
                      ? async () => {
                          const res = await deleteDeveloper(r.id);
                          if (!res.ok) toast(res.error ?? "Failed to remove developer");
                          else toast(`Developer ${r.name} removed`);
                        }
                      : undefined
                  }
                  deleteConfirmTitle={`Remove developer ${r.name}?`}
                  deleteConfirmMessage={
                    totalTasks > 0
                      ? `${r.name} is currently assigned to ${totalTasks} task(s). Reassign or remove their tasks first.`
                      : `Are you sure you want to remove ${r.name}? This action cannot be undone.`
                  }
                  canEdit={canManage}
                  canDelete={canManage}
                />
              );
            },
          },
        ];

        return (
          <AntTable<Row>
            dataSource={rows}
            columns={columns}
            rowKey="id"
            onRowClick={r => setViewing(r)}
            emptyTitle="No developers yet"
            emptyDescription="Add the people who build and maintain the software."
            emptyAction={canManage ? <button className="btn primary" type="button" onClick={() => setOpen("new")}>+ Add developer</button> : undefined}
          />
        );
      })()}
      {viewing && (
        <DeveloperDetailModal
          developer={viewing}
          canManage={canManage}
          onEdit={() => {
            const d = viewing;
            setViewing(null);
            setOpen(d);
          }}
          onClose={() => setViewing(null)}
        />
      )}
      {open && (
        <EntityEditor<Form>
          key={cur?.id ?? "new"}
          title={cur ? "Edit developer" : "New developer"}
          isNew={!cur}
          fields={FIELDS}
          initial={{ name: cur?.name ?? "", title: cur?.title ?? "", email: cur?.email ?? "", whatsapp: cur?.whatsapp ?? "", skills: cur?.skills ?? "" }}
          onSave={v => saveDeveloper({ ...v, id: cur?.id })}
          onDelete={cur ? () => deleteDeveloper(cur.id) : undefined}
          deleteLabel={cur ? `Remove ${cur.name}?` : undefined}
          onClose={() => setOpen(null)}
        />
      )}
      {importing && <DeveloperImportModal onClose={() => setImporting(false)} />}
    </>
  );
}

"use client";
import { useMemo, useState, useTransition } from "react";
import {
  Boxes,
  Building2,
  FileSpreadsheet,
  Layers,
  ListFilter,
  Plus,
  RotateCcw,
  Search,
  Shield,
  Users,
  X,
} from "lucide-react";
import { saveLists } from "@/server/work";
import { LIST_DEFAULTS, LIST_LABELS, type Lists } from "@/lib/settings-defaults";
import { Chip } from "@/components/ui/Chip";
import { Panel } from "@/components/ui/Panel";
import { RecordActions } from "@/components/ui/RecordActions";
import { RecordDetailModal } from "@/components/ui/RecordDetailModal";
import { confirmAction } from "@/components/ui/ConfirmCloseModal";
import { toast } from "@/components/ui/Toaster";
import { AntInput, AntTextArea } from "@/components/ui/antd";

type ListKey = keyof Lists;

const LIST_META: Record<ListKey, { subtitle: string; icon: React.ReactNode }> = {
  reqTypes: { subtitle: "Request & issue categories", icon: <Layers size={16} /> },
  funcModules: { subtitle: "Application functional areas", icon: <Boxes size={16} /> },
  branches: { subtitle: "Company branches & divisions", icon: <Building2 size={16} /> },
  endUsers: { subtitle: "Business-user teams", icon: <Users size={16} /> },
  licTypes: { subtitle: "Software licence categories", icon: <Shield size={16} /> },
};

const cardStyle: React.CSSProperties = {
  background: "var(--surface)",
  border: "1px solid var(--line)",
  borderRadius: "var(--rl)",
  boxShadow: "var(--sh)",
  overflow: "hidden",
  display: "flex",
  flexDirection: "column",
};

const cardHeaderStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 10,
  padding: "14px 16px",
  borderBottom: "1px solid var(--line)",
  background: "var(--surface)",
};

const iconBadgeStyle: React.CSSProperties = {
  width: 34,
  height: 34,
  borderRadius: 9,
  background: "var(--accent-soft)",
  color: "var(--accent)",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
};

function normalizeItems(items: string[]): string[] {
  return [...new Set(items.map(s => s.trim()).filter(Boolean))].slice(0, 300);
}

export function ListsTab({ lists }: { lists: Lists }) {
  const [data, setData] = useState<Lists>(lists);
  const [query, setQuery] = useState("");
  const [busy, start] = useTransition();

  const [viewingKey, setViewingKey] = useState<ListKey | null>(null);
  const [editingKey, setEditingKey] = useState<ListKey | null>(null);
  const [draftItems, setDraftItems] = useState<string[]>([]);
  const [newItem, setNewItem] = useState("");
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkText, setBulkText] = useState("");

  const keys = Object.keys(LIST_DEFAULTS) as ListKey[];
  const totalValues = useMemo(
    () => keys.reduce((sum, k) => sum + (data[k]?.length ?? 0), 0),
    [data, keys]
  );

  const openEdit = (k: ListKey) => {
    const items = [...(data[k] ?? [])];
    setDraftItems(items);
    setBulkText(items.join("\n"));
    setNewItem("");
    setBulkMode(false);
    setEditingKey(k);
  };

  const toggleBulkMode = () => {
    if (bulkMode) {
      setDraftItems(normalizeItems(bulkText.split("\n")));
      setBulkMode(false);
    } else {
      setBulkText(draftItems.join("\n"));
      setBulkMode(true);
    }
  };

  const addDraftItem = () => {
    const trimmed = newItem.trim();
    if (!trimmed) return;
    if (draftItems.some(x => x.toLowerCase() === trimmed.toLowerCase())) {
      toast("Value already exists in this list");
      return;
    }
    setDraftItems(prev => [...prev, trimmed]);
    setNewItem("");
  };

  const removeDraftItem = (idx: number) => {
    setDraftItems(prev => prev.filter((_, i) => i !== idx));
  };

  const persistLists = (next: Lists, msg = "Lists saved", onDone?: () => void) => {
    start(async () => {
      const r = await saveLists(next);
      if (r.ok) {
        setData(next);
        toast(msg);
        onDone?.();
      } else {
        toast(r.error);
      }
    });
  };

  const saveEditModal = () => {
    if (!editingKey) return;
    const finalItems = bulkMode
      ? normalizeItems(bulkText.split("\n"))
      : normalizeItems(draftItems);
    const next: Lists = { ...data, [editingKey]: finalItems };
    persistLists(next, `${LIST_LABELS[editingKey]} saved`, () => setEditingKey(null));
  };

  const restoreAllDefaults = async () => {
    const ok = await confirmAction({
      title: "Restore all default lists?",
      message: "This will reset all 5 dropdown lists back to their default values.",
      confirmLabel: "Restore defaults",
      cancelLabel: "Cancel",
    });
    if (!ok) return;
    const defaults = Object.fromEntries(
      keys.map(k => [k, [...LIST_DEFAULTS[k]]])
    ) as Lists;
    persistLists(defaults, "Default lists restored");
  };

  const currentDraftNormalized = editingKey
    ? bulkMode
      ? normalizeItems(bulkText.split("\n"))
      : normalizeItems(draftItems)
    : [];

  const isEditDirty = Boolean(
    editingKey &&
      JSON.stringify(currentDraftNormalized) !== JSON.stringify(normalizeItems(data[editingKey] ?? []))
  );

  const q = query.trim().toLowerCase();

  return (
    <>
      {/* Top Summary & Actions Bar */}
      <div
        style={{
          background: "var(--surface)",
          border: "1px solid var(--line)",
          borderRadius: "var(--rl)",
          boxShadow: "var(--sh)",
          padding: "12px 18px",
          marginBottom: 18,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span className="muted" style={{ fontSize: 13 }}>
            Dropdown values & suggestions used across the tracker
          </span>
          <Chip color="var(--accent)">
            <ListFilter size={12} /> {keys.length} lists
          </Chip>
          <Chip color="var(--info)">{totalValues} total values</Chip>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <div style={{ position: "relative", minWidth: 210 }}>
            <Search
              size={13}
              style={{
                position: "absolute",
                left: 10,
                top: "50%",
                transform: "translateY(-50%)",
                color: "var(--muted)",
                pointerEvents: "none",
                zIndex: 1,
              }}
            />
            <AntInput
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Filter list values…"
              style={{ paddingLeft: 28, fontSize: 12.5 }}
            />
          </div>
          <button className="btn" type="button" disabled={busy} onClick={restoreAllDefaults}>
            <RotateCcw size={14} />
            <span>Restore defaults</span>
          </button>
        </div>
      </div>

      {/* Cards Grid */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(310px, 1fr))",
          gap: 18,
        }}
      >
        {keys.map(k => {
          const allItems = data[k] ?? [];
          const visibleItems = q
            ? allItems.filter(item => item.toLowerCase().includes(q))
            : allItems;
          const previewLimit = 10;
          const shown = visibleItems.slice(0, previewLimit);
          const remaining = visibleItems.length - shown.length;

          return (
            <section key={k} style={cardStyle}>
              <div style={cardHeaderStyle}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                  <span style={iconBadgeStyle}>{LIST_META[k].icon}</span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <h2 style={{ margin: 0, font: "700 14.5px var(--display)", color: "var(--fg)" }}>
                        {LIST_LABELS[k]}
                      </h2>
                      <span
                        className="mono"
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          padding: "1px 7px",
                          borderRadius: 99,
                          background: "var(--sunk)",
                          border: "1px solid var(--line)",
                          color: "var(--muted)",
                        }}
                      >
                        {allItems.length}
                      </span>
                    </div>
                    <p className="muted" style={{ margin: "2px 0 0", fontSize: 12 }}>
                      {LIST_META[k].subtitle}
                    </p>
                  </div>
                </div>
                <RecordActions
                  onView={() => setViewingKey(k)}
                  onEdit={() => openEdit(k)}
                  viewTitle={`View ${LIST_LABELS[k]}`}
                  editTitle={`Edit ${LIST_LABELS[k]}`}
                />
              </div>

              <div style={{ padding: "14px 16px", flex: 1 }}>
                {shown.length > 0 ? (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {shown.map(item => (
                      <span
                        key={item}
                        style={{
                          fontSize: 12.5,
                          padding: "4px 10px",
                          borderRadius: 7,
                          background: "var(--sunk)",
                          border: "1px solid var(--line)",
                          color: "var(--fg)",
                          fontWeight: 500,
                        }}
                      >
                        {item}
                      </span>
                    ))}
                    {remaining > 0 && (
                      <button
                        type="button"
                        onClick={() => setViewingKey(k)}
                        style={{
                          fontSize: 12,
                          padding: "4px 10px",
                          borderRadius: 7,
                          background: "var(--accent-soft)",
                          border: "1px solid transparent",
                          color: "var(--accent)",
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        +{remaining} more
                      </button>
                    )}
                  </div>
                ) : (
                  <span className="muted" style={{ fontSize: 12.5, fontStyle: "italic" }}>
                    {q ? "No matching values" : "No values configured"}
                  </span>
                )}
              </div>
            </section>
          );
        })}
      </div>

      {/* View List Modal */}
      {viewingKey && (
        <RecordDetailModal
          title={LIST_LABELS[viewingKey]}
          subtitle={LIST_META[viewingKey].subtitle}
          badges={<Chip color="var(--accent)">{(data[viewingKey] ?? []).length} values</Chip>}
          onClose={() => setViewingKey(null)}
          onEdit={() => {
            const target = viewingKey;
            setViewingKey(null);
            openEdit(target);
          }}
          editTitle="Edit list"
        >
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {(data[viewingKey] ?? []).length > 0 ? (
              (data[viewingKey] ?? []).map((item, idx) => (
                <span
                  key={item}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 13,
                    padding: "6px 11px",
                    borderRadius: 8,
                    background: "var(--sunk)",
                    border: "1px solid var(--line)",
                    color: "var(--fg)",
                    fontWeight: 500,
                  }}
                >
                  <span className="mono muted" style={{ fontSize: 11 }}>
                    {idx + 1}.
                  </span>
                  {item}
                </span>
              ))
            ) : (
              <span className="muted" style={{ fontSize: 13, fontStyle: "italic" }}>
                No values configured for this list.
              </span>
            )}
          </div>
        </RecordDetailModal>
      )}

      {/* Edit List Modal */}
      {editingKey && (
        <Panel
          title={`Edit ${LIST_LABELS[editingKey]}`}
          subtitle={LIST_META[editingKey].subtitle}
          wide
          dirty={isEditDirty}
          onClose={() => setEditingKey(null)}
          footer={({ requestClose }) => (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", gap: 8, flexWrap: "wrap" }}>
              <button
                className="btn"
                type="button"
                onClick={() => {
                  const defaults = [...LIST_DEFAULTS[editingKey]];
                  setDraftItems(defaults);
                  setBulkText(defaults.join("\n"));
                }}
              >
                <RotateCcw size={13} />
                <span>Reset to default</span>
              </button>
              <div style={{ display: "flex", gap: 8 }}>
                <button className="btn" type="button" onClick={requestClose}>
                  Cancel
                </button>
                <button className="btn primary" type="button" disabled={busy} onClick={saveEditModal}>
                  {busy ? "Saving…" : "Save list"}
                </button>
              </div>
            </div>
          )}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
            <span className="muted" style={{ fontSize: 12.5 }}>
              {currentDraftNormalized.length} {currentDraftNormalized.length === 1 ? "value" : "values"}
            </span>
            <button className="btn" type="button" onClick={toggleBulkMode} style={{ padding: "5px 10px", fontSize: 12 }}>
              <FileSpreadsheet size={13} />
              <span>{bulkMode ? "Switch to tag editor" : "Bulk edit (one per line)"}</span>
            </button>
          </div>

          {!bulkMode ? (
            <>
              <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
                <AntInput
                  value={newItem}
                  onChange={e => setNewItem(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addDraftItem();
                    }
                  }}
                  placeholder={`Add new ${LIST_LABELS[editingKey].toLowerCase()} value…`}
                />
                <button className="btn primary" type="button" onClick={addDraftItem} style={{ flexShrink: 0 }}>
                  <Plus size={14} />
                  <span>Add</span>
                </button>
              </div>

              <div
                style={{
                  minHeight: 160,
                  maxHeight: 320,
                  overflowY: "auto",
                  padding: 12,
                  borderRadius: 10,
                  border: "1px solid var(--line)",
                  background: "var(--sunk)",
                  display: "flex",
                  flexWrap: "wrap",
                  alignContent: "flex-start",
                  gap: 8,
                }}
              >
                {draftItems.length > 0 ? (
                  draftItems.map((item, idx) => (
                    <span
                      key={`${item}-${idx}`}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "5px 10px",
                        borderRadius: 8,
                        background: "var(--surface)",
                        border: "1px solid var(--line2)",
                        fontSize: 13,
                        color: "var(--fg)",
                        fontWeight: 500,
                      }}
                    >
                      <span>{item}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${item}`}
                        onClick={() => removeDraftItem(idx)}
                        style={{
                          border: "none",
                          background: "transparent",
                          padding: 0,
                          display: "inline-flex",
                          alignItems: "center",
                          color: "var(--muted)",
                          cursor: "pointer",
                        }}
                      >
                        <X size={13} />
                      </button>
                    </span>
                  ))
                ) : (
                  <span className="muted" style={{ fontSize: 13, fontStyle: "italic" }}>
                    No values yet. Add one above or switch to bulk edit.
                  </span>
                )}
              </div>
            </>
          ) : (
            <div className="field">
              <label htmlFor={`ls_${editingKey}`}>One value per line</label>
              <AntTextArea
                id={`ls_${editingKey}`}
                rows={12}
                style={{ font: "13px var(--mono)" }}
                value={bulkText}
                onChange={e => setBulkText(e.target.value)}
              />
            </div>
          )}
        </Panel>
      )}
    </>
  );
}

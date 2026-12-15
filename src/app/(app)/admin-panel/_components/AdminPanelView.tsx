"use client";
import Link from "next/link";
import { Bell, ListFilter, ScrollText, Database } from "lucide-react";
import { type Lists, type NotifySettings } from "@/lib/settings-defaults";
import { SegLinks } from "@/components/ui/bits";
import { NotifyTab } from "./NotifyTab";
import type { EmailLogDTO, EmailStatusDTO } from "./EmailDeliveryCard";
import { ListsTab } from "./ListsTab";
import { LogTab } from "./LogTab";
import { DataTab } from "./DataTab";

type Props = {
  tab: "notify" | "cron" | "lists" | "log" | "data";
  notify: NotifySettings; lists: Lists; developers: { id: string; name: string; email: string; whatsapp: string }[];
  log: { at: string; who: string; action: string; entity: string; label: string }[]; areas: string[];
  data: { counts: [string, number][]; sources: [string, number][]; projects: { id: string; name: string; n: number }[] } | null;
  cronLogs?: { id: string; jobName: string; status: string; processed: number; startedAt: string; finishedAt: string; details: any; error: string | null }[];
  emailStatus?: EmailStatusDTO;
  emailLogs?: EmailLogDTO[];
  defaultTestEmail?: string;
};

export function AdminPanelView(p: Props) {
  return (
    <>
      <div className="filters apnl-filters">
        <SegLinks
          base="/admin-panel"
          param="tab"
          current={p.tab}
          items={[
            [
              "notify",
              <>
                <Bell size={15} />
                <span>Notifications</span>
              </>,
            ],
            [
              "lists",
              <>
                <ListFilter size={15} />
                <span>Lists</span>
              </>,
            ],
            [
              "log",
              <>
                <ScrollText size={15} />
                <span>Activity log</span>
              </>,
            ],
            [
              "data",
              <>
                <Database size={15} />
                <span>Data</span>
              </>,
            ],
          ]}
        />
        <span className="apnl-filters-spacer" style={{ flex: 1 }} />
        <span className="muted" style={{ fontSize: 13 }}>Sign-in accounts are managed under <Link href="/accounts">Setup → Sign-in accounts</Link>.</span>
      </div>
      {p.tab === "notify" && (
        <NotifyTab
          notify={p.notify}
          developers={p.developers}
          emailStatus={p.emailStatus}
          emailLogs={p.emailLogs}
          defaultTestEmail={p.defaultTestEmail}
        />
      )}
      {p.tab === "lists" && <ListsTab lists={p.lists} />}
      {p.tab === "log" && <LogTab log={p.log} areas={p.areas} />}
      {p.tab === "data" && p.data && <DataTab data={p.data} />}
    </>
  );
}

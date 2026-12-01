"use client";
import React from "react";
import Link from "next/link";
import { Chip } from "@/components/ui/Chip";
import { RecordDetailModal } from "@/components/ui/RecordDetailModal";
import { deleteDeveloper } from "@/server/developers";
import { toast } from "@/components/ui/Toaster";

export type DeveloperRow = {
  id: string;
  name: string;
  title: string;
  email: string;
  whatsapp: string;
  skills: string;
  account: string;
  open: number;
  done: number;
};

type Props = {
  developer: DeveloperRow;
  canManage: boolean;
  onEdit: () => void;
  onClose: () => void;
};

export function DeveloperDetailModal({ developer, canManage, onEdit, onClose }: Props) {
  const totalTasks = developer.open + developer.done;

  const handleDelete = async () => {
    const r = await deleteDeveloper(developer.id);
    if (!r.ok) {
      toast(r.error ?? "Failed to remove developer");
      return;
    }
    toast(`Developer ${developer.name} removed`);
  };

  return (
    <RecordDetailModal
      title={developer.name}
      subtitle={developer.title || "Developer"}
      badges={
        <>
          {developer.title && <Chip color="var(--accent)">{developer.title}</Chip>}
          <Chip color={developer.account ? "var(--ok)" : "var(--muted)"}>
            {developer.account ? "Sign-in account linked" : "No sign-in account"}
          </Chip>
        </>
      }
      onClose={onClose}
      onEdit={canManage ? onEdit : undefined}
      onDelete={canManage ? handleDelete : undefined}
      canEdit={canManage}
      canDelete={canManage}
      deleteConfirmTitle={`Remove developer ${developer.name}?`}
      deleteConfirmMessage={
        totalTasks > 0
          ? `${developer.name} is currently assigned to ${totalTasks} task(s). Reassign or remove their tasks first.`
          : `Are you sure you want to remove ${developer.name}? This action cannot be undone.`
      }
      extraFooter={
        <Link className="btn" href={`/tasks?dev=${developer.id}`} onClick={onClose}>
          View tasks ({totalTasks})
        </Link>
      }
      sections={[
        {
          title: "Developer Profile",
          items: [
            { label: "Name", value: developer.name },
            { label: "Role / Title", value: developer.title || "—" },
            { label: "Email", value: developer.email || "—" },
            { label: "WhatsApp", value: developer.whatsapp || "—" },
            { label: "Linked Sign-in Account", value: developer.account || "None (contract / task-only)" },
            { label: "Skills", value: developer.skills || "—", full: true },
          ],
        },
        {
          title: "Workload & Tasks",
          items: [
            {
              label: "Open Tasks",
              value: (
                <Link href={`/tasks?dev=${developer.id}`} style={{ fontWeight: 600 }}>
                  {developer.open} open
                </Link>
              ),
            },
            { label: "Completed Tasks", value: `${developer.done} completed` },
          ],
        },
      ]}
    />
  );
}

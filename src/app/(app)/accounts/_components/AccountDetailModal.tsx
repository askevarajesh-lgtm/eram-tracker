"use client";
import React from "react";
import { Chip } from "@/components/ui/Chip";
import { RecordDetailModal } from "@/components/ui/RecordDetailModal";
import { deleteAccount } from "@/server/accounts";
import { toast } from "@/components/ui/Toaster";

export type AccountRow = {
  id: string;
  name: string;
  email: string;
  role: string;
  active: boolean;
  isOwner: boolean;
  developerId: string;
  developerName: string;
  createdAt: string;
};

const ROLE_LABEL: Record<string, string> = {
  Admin: "Admin",
  Viewer: "Viewer (read-only)",
  Manager: "Manager",
  Developer: "Developer",
};

type Props = {
  account: AccountRow;
  meId: string;
  onEdit: () => void;
  onClose: () => void;
};

export function AccountDetailModal({ account, meId, onEdit, onClose }: Props) {
  const canDelete = !account.isOwner && account.id !== meId;

  const handleDelete = async () => {
    const r = await deleteAccount(account.id);
    if (!r.ok) {
      toast(r.error ?? "Failed to delete account");
      return;
    }
    toast(`Account ${account.name} deleted`);
  };

  return (
    <RecordDetailModal
      title={`${account.name}${account.id === meId ? " (you)" : ""}`}
      subtitle={account.email}
      badges={
        <>
          {account.isOwner && <Chip color="var(--accent)">Owner</Chip>}
          <Chip color={account.active ? "var(--ok)" : "var(--hold)"}>
            {account.active ? "Active" : "Suspended"}
          </Chip>
          <Chip color="var(--info)">{ROLE_LABEL[account.role] ?? account.role}</Chip>
        </>
      }
      onClose={onClose}
      onEdit={onEdit}
      onDelete={canDelete ? handleDelete : undefined}
      canEdit={true}
      canDelete={canDelete}
      deleteConfirmTitle={`Delete account ${account.name}?`}
      deleteConfirmMessage={`Are you sure you want to delete the sign-in account for ${account.name} (${account.email})? This action cannot be undone.`}
      sections={[
        {
          title: "Account Information",
          items: [
            { label: "Name", value: account.name },
            { label: "Email", value: account.email },
            { label: "Role", value: ROLE_LABEL[account.role] ?? account.role },
            { label: "Status", value: account.active ? "Active" : "Suspended" },
            { label: "Linked Developer Record", value: account.developerName || "Not linked" },
            {
              label: "Added On",
              value: new Date(account.createdAt).toLocaleDateString("en-GB", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              }),
            },
          ],
        },
      ]}
    />
  );
}

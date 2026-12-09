"use client";

import AdminMobileResponsiveShell from "@/components/admin/AdminMobileResponsiveShell";
import {
  AdminShellProvider,
  type AdminShellInitialContext,
} from "@/components/admin/AdminShellContext";

export default function AdminShell({
  children,
  renderMapSlot,
  shellContext,
}: {
  children: React.ReactNode;
  renderMapSlot?: React.ReactNode;
  shellContext?: AdminShellInitialContext;
}) {
  const content = (
    <AdminMobileResponsiveShell renderMapSlot={renderMapSlot}>
      {children}
    </AdminMobileResponsiveShell>
  );

  if (!shellContext) return content;

  return (
    <AdminShellProvider value={shellContext}>{content}</AdminShellProvider>
  );
}

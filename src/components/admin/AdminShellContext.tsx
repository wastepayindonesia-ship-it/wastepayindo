"use client";

import { createContext, useContext } from "react";
import type { TenantConfig } from "@/lib/tenant/types";

export type AdminShellUser = {
  id: number;
  email: string;
  nama: string;
  role: string;
};

export type AdminShellInitialContext = {
  initialUser: AdminShellUser | null;
  isCore: boolean;
  tenant: TenantConfig | null;
  brandName: string;
  brandTagline: string;
  brandLogo: string;
};

const AdminShellContext = createContext<AdminShellInitialContext | null>(null);

export function AdminShellProvider({
  value,
  children,
}: {
  value: AdminShellInitialContext;
  children: React.ReactNode;
}) {
  return (
    <AdminShellContext.Provider value={value}>
      {children}
    </AdminShellContext.Provider>
  );
}

export function useAdminShellContext(): AdminShellInitialContext | null {
  return useContext(AdminShellContext);
}

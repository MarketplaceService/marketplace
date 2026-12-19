"use client";

import {
  DashboardNavItem,
  DashboardShell,
} from "@/components/layout/dashboard-shell";
import { useAdminProviders } from "@/hooks/use-provider";
import { useAdminRefunds } from "@/hooks/use-refunds";
import {
  ClipboardCheck,
  Flag,
  TrendingUp,
  Undo2,
  UserCheck,
  Users,
} from "lucide-react";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { data: adminData } = useAdminProviders();
  const pendingCount = adminData?.stats?.pending ?? 0;
  const { data: refundData } = useAdminRefunds({ status: "requested", page: 1, limit: 1 });
  const openRefunds = refundData?.counts?.requested ?? 0;

  const navItems: DashboardNavItem[] = [
    {
      label: "Tổng quan",
      icon: TrendingUp,
      disabled: true,
    },
    {
      label: "Duyệt nhà cung cấp",
      href: "/admin/providers",
      icon: UserCheck,
      badge: pendingCount > 0 ? pendingCount : undefined,
    },
    {
      label: "Yêu cầu hoàn tiền",
      href: "/admin/refunds",
      icon: Undo2,
      badge: openRefunds > 0 ? openRefunds : undefined,
    },
    {
      label: "Quyết toán thợ",
      href: "/admin/settlements",
      icon: ClipboardCheck,
    },
    {
      label: "Báo cáo vi phạm",
      icon: Flag,
      disabled: true,
    },
    {
      label: "Tài khoản",
      href: "/admin/account",
      icon: Users,
    },
  ];

  return (
    <DashboardShell
      portalLabel="Quản trị"
      portalHomeHref="/admin"
      logoBadge="Admin"
      navItems={navItems}
      accountHref="/admin/account"
    >
      {children}
    </DashboardShell>
  );
}
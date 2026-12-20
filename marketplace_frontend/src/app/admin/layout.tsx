"use client";

import {
  DashboardNavItem,
  DashboardShell,
} from "@/components/layout/dashboard-shell";
import { useAdminProviders } from "@/hooks/use-provider";
import { useAdminReports } from "@/hooks/use-reports";
import {
  Flag,
  Scale,
  TrendingUp,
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
  const { data: reportData } = useAdminReports({ status: "ALL", page: 1, limit: 1 });
  const openReports = reportData?.counts?.open ?? 0;
  const activeDisputes =
    (reportData?.bookingDisputeCounts?.open ?? 0) +
    (reportData?.bookingDisputeCounts?.reviewing ?? 0);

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
      label: "Xử lý tranh chấp",
      href: "/admin/disputes",
      icon: Scale,
      badge: activeDisputes > 0 ? activeDisputes : undefined,
    },
    {
      label: "Báo cáo vi phạm",
      href: "/admin/reports",
      icon: Flag,
      badge: openReports > 0 ? openReports : undefined,
      badgeVariant: "destructive",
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
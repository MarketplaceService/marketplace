"use client";

import {
  DashboardNavItem,
  DashboardShell,
} from "@/components/layout/dashboard-shell";
import { useAdminPendingTasks } from "@/hooks/use-admin-dashboard";
import { useAdminProviders } from "@/hooks/use-provider";
import { useAdminReports } from "@/hooks/use-reports";
import {
  ClipboardCheck,
  Flag,
  FileSearch,
  Percent,
  Scale,
  TrendingUp,
  Undo2,
  UserCheck,
  Users,
  Wallet,
} from "lucide-react";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { data: pendingTasks } = useAdminPendingTasks();
  const { data: adminData } = useAdminProviders();
  const pendingCount =
    pendingTasks?.pendingProviders ?? adminData?.stats?.pending ?? 0;
  const { data: reportData } = useAdminReports({
    status: "ALL",
    page: 1,
    limit: 1,
  });
  const openReports =
    pendingTasks?.openProviderReports ?? reportData?.counts?.open ?? 0;
  const activeDisputes =
    pendingTasks?.openBookingDisputes ??
    (reportData?.bookingDisputeCounts?.open ?? 0) +
      (reportData?.bookingDisputeCounts?.reviewing ?? 0);
  const eligibleSettlements = pendingTasks?.eligibleSettlements ?? 0;

  const openCases = pendingTasks?.openCases ?? 0;
  const pendingRefunds = pendingTasks?.pendingRefunds ?? 0;

  const navItems: DashboardNavItem[] = [
    {
      label: "Tổng quan",
      href: "/admin",
      icon: TrendingUp,
      exact: true,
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
      badgeVariant: "destructive",
    },
    {
      label: "Xác minh đơn",
      href: "/admin/cases",
      icon: FileSearch,
      badge: openCases > 0 ? openCases : undefined,
      badgeVariant: "destructive",
    },
    {
      label: "Hoàn tiền",
      href: "/admin/refunds",
      icon: Undo2,
      badge: pendingRefunds > 0 ? pendingRefunds : undefined,
    },
    {
      label: "Báo cáo vi phạm",
      href: "/admin/reports",
      icon: Flag,
      badge: openReports > 0 ? openReports : undefined,
      badgeVariant: "destructive",
    },
    {
      label: "Quyết toán thợ",
      href: "/admin/settlements",
      icon: ClipboardCheck,
      badge: eligibleSettlements > 0 ? eligibleSettlements : undefined,
    },
    {
      label: "Đối soát ví Thợ",
      href: "/admin/wallets",
      icon: Wallet,
    },
    {
      label: "Chính sách hoa hồng",
      href: "/admin/commission",
      icon: Percent,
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

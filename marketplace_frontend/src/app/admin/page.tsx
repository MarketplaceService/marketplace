import { AdminDashboardView } from "@/components/admin/admin-dashboard-view";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Tổng quan vận hành | Quản trị Servigo",
  description:
    "Theo dõi doanh thu giao dịch, hoa hồng nền tảng, đơn đặt lịch, đối tác và tranh chấp toàn sàn",
};

export default function AdminDashboardPage() {
  return <AdminDashboardView />;
}

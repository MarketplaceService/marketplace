import type { Metadata } from "next";
import { AdminSettlementView } from "@/components/admin/admin-settlement-view";

export const metadata: Metadata = {
  title: "Quyết toán cho thợ | Quản trị Servigo",
  description: "Ghi nhận quyết toán cho thợ",
};

export default function AdminSettlementsPage() {
  return <AdminSettlementView />;
}

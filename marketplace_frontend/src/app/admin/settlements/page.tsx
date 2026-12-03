import type { Metadata } from "next";
import { AdminSettlementView } from "@/components/admin/admin-settlement-view";

export const metadata: Metadata = {
  title: "Quyết toán cho thợ | Quản trị Servigo",
  description: "Ghi nhận quyết toán cho thợ (mô phỏng, không chuyển khoản)",
};

export default function AdminSettlementsPage() {
  return <AdminSettlementView />;
}

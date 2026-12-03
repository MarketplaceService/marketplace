import type { Metadata } from "next";
import { AdminRefundListView } from "@/components/admin/admin-refund-list-view";

export const metadata: Metadata = {
  title: "Yêu cầu hoàn tiền | Quản trị Servigo",
  description: "Xét duyệt yêu cầu hoàn tiền của khách (quy trình mô phỏng, không chuyển tiền)",
};

export default function AdminRefundsPage() {
  return <AdminRefundListView />;
}

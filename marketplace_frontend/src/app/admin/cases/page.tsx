import type { Metadata } from "next";
import { AdminCasesView } from "@/components/admin/admin-cases-view";

export const metadata: Metadata = {
  title: "Xác minh đơn | Quản trị Servigo",
  description: "Hồ sơ đơn cần xác minh trước khi hệ thống xử lý tiếp",
};

export default function AdminCasesPage() {
  return <AdminCasesView />;
}

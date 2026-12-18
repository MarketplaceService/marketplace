import { AdminCommissionView } from "@/components/admin/admin-commission-view";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Chính sách hoa hồng | Quản trị Servigo",
  description:
    "Cấu hình tỷ lệ hoa hồng nền tảng, lịch sử phiên bản và thông báo tới nhà cung cấp",
};

export default function AdminCommissionPage() {
  return <AdminCommissionView />;
}

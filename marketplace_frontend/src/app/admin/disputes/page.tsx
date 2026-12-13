import { AdminDisputesAuditView } from "@/components/admin/admin-disputes-audit-view";

export const metadata = {
  title: "Xử lý tranh chấp & Khiếu nại",
};

export default async function AdminDisputesPage({
  searchParams,
}: {
  searchParams: Promise<{ reportId?: string }>;
}) {
  const { reportId } = await searchParams;
  return <AdminDisputesAuditView initialReportId={reportId} />;
}

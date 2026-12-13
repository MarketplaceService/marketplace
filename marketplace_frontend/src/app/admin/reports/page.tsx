import { AdminViolationReportsView } from "@/components/admin/admin-violation-reports-view";

export const metadata = {
  title: "Báo cáo vi phạm",
};

export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ reportId?: string }>;
}) {
  const { reportId } = await searchParams;
  return <AdminViolationReportsView initialReportId={reportId} />;
}

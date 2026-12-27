import { StatusLabel } from "@/components/ui/status-label";

export function VerificationStatus({ status }: { status: string }) {
  switch (status) {
    case "APPROVED":
      return <StatusLabel tone="success">Đã duyệt</StatusLabel>;
    case "REJECTED":
      return <StatusLabel tone="error">Đã từ chối</StatusLabel>;
    case "PENDING":
      return <StatusLabel tone="attention">Chờ duyệt</StatusLabel>;
    default:
      return <StatusLabel>Chưa xác minh</StatusLabel>;
  }
}

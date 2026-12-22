import { StatusLabel, type StatusTone } from "@/components/ui/status-label";
import type { BookingStatus } from "@/types/booking.types";

type StatusMeta = { label: string; tone: StatusTone };

const STATUS_META: Record<BookingStatus, StatusMeta> = {
  PENDING: { label: "Chờ xác nhận", tone: "attention" },
  CONFIRMED: { label: "Đã xác nhận", tone: "success" },
  IN_PROGRESS: { label: "Đang thực hiện", tone: "neutral" },
  COMPLETED: { label: "Hoàn thành", tone: "success" },
  REJECTED: { label: "Thợ từ chối", tone: "neutral" },
  CANCELLED: { label: "Đã hủy", tone: "neutral" },
};

const PAYMENT_STATUS_META: Record<string, StatusMeta> = {
  pending: { label: "Chờ thanh toán", tone: "attention" },
  processing: { label: "Đang xử lý", tone: "neutral" },
  completed: { label: "Đã thanh toán", tone: "success" },
  failed: { label: "Thanh toán lỗi", tone: "error" },
  cancelled: { label: "Đã hủy thanh toán", tone: "neutral" },
  expired: { label: "Hết hạn thanh toán", tone: "attention" },
  refunded: { label: "Đã hoàn tiền", tone: "success" },
};

export function BookingStatusBadge({
  status,
  className,
}: {
  status: BookingStatus;
  className?: string;
}) {
  const meta = STATUS_META[status];
  return (
    <StatusLabel tone={meta.tone} className={className}>
      {meta.label}
    </StatusLabel>
  );
}

export function PaymentStatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  const meta = PAYMENT_STATUS_META[status.toLowerCase()];
  return (
    <StatusLabel tone={meta?.tone} className={className}>
      {meta?.label ?? status}
    </StatusLabel>
  );
}

export function getBookingStatusLabel(status: BookingStatus): string {
  return STATUS_META[status]?.label ?? status;
}

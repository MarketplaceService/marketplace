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
  cashUnconfirmed = false,
  className,
}: {
  status: string;
  /** Khoản trả trực tiếp chưa được thợ xác nhận: không hiện là khách đã trả hay còn nợ */
  cashUnconfirmed?: boolean;
  className?: string;
}) {
  const normalized = status.toLowerCase();
  // Đã trả đủ online, chỉ còn vật tư thu mặt chưa xác nhận: đây là hai khoản khác nhau
  if (cashUnconfirmed && normalized === "completed") {
    return (
      <>
        <PaymentStatusBadge status={status} className={className} />
        <StatusLabel tone={PAYMENT_STATUS_META.pending.tone} className={className}>
          Phụ phí tiền mặt chưa được xác nhận
        </StatusLabel>
      </>
    );
  }
  const meta = cashUnconfirmed
    ? { ...PAYMENT_STATUS_META.pending, label: "Tiền mặt chưa được xác nhận" }
    : PAYMENT_STATUS_META[normalized];
  return (
    <StatusLabel tone={meta?.tone} className={className}>
      {meta?.label ?? status}
    </StatusLabel>
  );
}

export function getBookingStatusLabel(status: BookingStatus): string {
  return STATUS_META[status]?.label ?? status;
}

import type {
  BookingPaymentSummary,
  BookingStatus,
  PaymentMethod,
  PaymentMode,
  PaymentStatus,
} from "@/types/booking.types";

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cod: "Tiền mặt khi nghiệm thu",
  payos: "Chuyển khoản VietQR (PayOS)",
  bank_transfer: "Chuyển khoản ngân hàng",
  vnpay: "VNPAY",
  momo: "MoMo",
  zalopay: "ZaloPay",
};

/** Nhãn phương thức; giao dịch online ở chế độ DEMO ghi rõ là mô phỏng */
export function getPaymentMethodLabel(
  method: string | null | undefined,
  mode?: PaymentMode | null,
): string {
  if (!method) return "Chưa chọn";
  if (method === "payos" && mode === "DEMO") return "Thanh toán online (mô phỏng)";
  return PAYMENT_METHOD_LABELS[method as PaymentMethod] ?? method;
}

/** Công việc đã xong nhưng thợ chưa xác nhận thu khoản trả trực tiếp */
export function isCashUnconfirmed(booking: {
  status: BookingStatus;
  hasInspectionReport?: boolean;
  directCash?: { status: string };
  latestPayment?: Pick<BookingPaymentSummary, "paymentMethod" | "status"> | null;
}): boolean {
  if (booking.directCash) {
    return (
      booking.directCash.status === "UNCONFIRMED" &&
      (booking.status === "COMPLETED" ||
        (booking.status === "IN_PROGRESS" && booking.hasInspectionReport === true))
    );
  }
  return (
    booking.status === "COMPLETED" &&
    booking.latestPayment?.paymentMethod === "cod" &&
    booking.latestPayment.status === "pending"
  );
}

/** Còn chờ tiền về: polling tiếp */
export function isPaymentPending(status: PaymentStatus | undefined): boolean {
  return status === "pending" || status === "processing";
}

/** Khoản đã thu được tính là tiền của đơn (khoản cần admin xử lý không tính) */
export function isCountedPaid(
  payment: Pick<BookingPaymentSummary, "status" | "manualReviewRequired"> | null,
): boolean {
  return Boolean(payment && payment.status === "completed" && !payment.manualReviewRequired);
}

/** Đã mở phiên thanh toán ở cổng (link PayOS hoặc phiên DEMO); dòng chỉ ghi ý định lúc đặt đơn thì chưa */
export function hasCheckout(payment: Pick<BookingPaymentSummary, "expiresAt">): boolean {
  return payment.expiresAt !== null;
}

/** Link PayOS hoặc phiên DEMO đã quá hạn dù database chưa kịp ghi expired */
export function isPaymentLinkExpired(
  payment: Pick<BookingPaymentSummary, "expiresAt">,
  now = Date.now(),
): boolean {
  return Boolean(payment.expiresAt && new Date(payment.expiresAt).getTime() <= now);
}

// Chỉ thu tiền sau khi thợ xác nhận và trước khi đơn kết thúc
const PAYABLE_BOOKING_STATUSES: BookingStatus[] = ["CONFIRMED", "IN_PROGRESS"];

export function isBookingPayable(bookingStatus: BookingStatus): boolean {
  return PAYABLE_BOOKING_STATUSES.includes(bookingStatus);
}

/** Khách được tạo lần thanh toán mới (thanh toán, thanh toán lại hoặc đổi phương thức) */
export function canRetryPayment(
  payment: BookingPaymentSummary | null,
  bookingStatus: BookingStatus,
): boolean {
  if (!isBookingPayable(bookingStatus)) return false;
  if (!payment) return true;
  if (isCountedPaid(payment) || payment.status === "refunded") return false;
  return payment.status !== "processing";
}

/** Đơn trả trước phải trả xong thì thợ mới bắt đầu làm; tiền mặt trả sau khi nghiệm thu */
export function isPaymentReadyForStart(payment: BookingPaymentSummary | null): boolean {
  if (!payment) return true;
  if (isCountedPaid(payment)) return true;
  return payment.paymentMethod === "cod" && payment.status === "pending";
}

/** Đơn đã sẵn sàng nghiệm thu về mặt thanh toán: tiền mặt trả lúc nghiệm thu, online phải trả xong */
export function isPaymentReadyForAcceptance(payment: BookingPaymentSummary | null): boolean {
  return isPaymentReadyForStart(payment);
}

/** Chỉ chuyển trang khi link thuộc PayOS, tránh mở một địa chỉ lạ nếu dữ liệu bị sửa */
export function redirectToPayos(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    const trusted =
      parsed.protocol === "https:" &&
      (parsed.hostname === "payos.vn" || parsed.hostname.endsWith(".payos.vn"));
    if (!trusted) return false;
    window.location.assign(parsed.toString());
    return true;
  } catch {
    return false;
  }
}

/** Trang quản trị mở chi tiết đơn, để nút quay lại đưa Admin về đúng nơi */
const ADMIN_ORIGINS = {
  cases: { href: "/admin/cases", label: "Quay lại Xác minh đơn" },
  refunds: { href: "/admin/refunds", label: "Quay lại Hoàn tiền" },
  settlements: { href: "/admin/settlements", label: "Quay lại Quyết toán" },
} as const;

export type AdminBookingOrigin = keyof typeof ADMIN_ORIGINS;

export function adminBookingHref(bookingId: string, from: AdminBookingOrigin): string {
  return `/bookings/${bookingId}?from=${from}`;
}

/** `from` lấy từ URL nên chỉ nhận các giá trị đã biết; còn lại về trang tổng quan quản trị */
export function adminBackLink(from: string | undefined): { href: string; label: string } {
  return from && Object.hasOwn(ADMIN_ORIGINS, from)
    ? ADMIN_ORIGINS[from as AdminBookingOrigin]
    : { href: "/admin", label: "Quay lại trang quản trị" };
}

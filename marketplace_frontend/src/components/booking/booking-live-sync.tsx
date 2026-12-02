"use client";

import { useCurrentUser } from "@/hooks/use-auth";
import { BOOKING_SYNC_ROLES, useBookingLiveSync } from "@/hooks/use-booking-live-sync";

/**
 * Gắn vào layout (server component) của các trang đơn phía khách để trang tự làm mới
 * khi thợ thao tác. Chỉ chạy cho khách và thợ đã đăng nhập, không vẽ gì.
 */
export function BookingLiveSync() {
  const { data: currentUser } = useCurrentUser();
  const role = currentUser?.role;
  useBookingLiveSync(Boolean(role && BOOKING_SYNC_ROLES.has(role)));
  return null;
}

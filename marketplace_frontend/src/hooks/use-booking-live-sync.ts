import { useRealtimeConnectionStatus } from "@/lib/realtime/realtime-socket";
import { bookingServices } from "@/services/booking.services";
import type { BookingRevision } from "@/types/booking.types";
import { type QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";

// Chỉ dùng làm cơ chế dự phòng khi kết nối Socket.IO `/realtime` bị gián đoạn
const FALLBACK_SYNC_INTERVAL_MS = 10_000;
// Lỗi (mất mạng, server tắt) thì giãn ra, tránh dồn request
const SYNC_INTERVAL_ON_ERROR_MS = 15_000;

// Không nằm dưới ["bookings"] để lệnh invalidate dữ liệu đơn không kéo theo query này
export const BOOKING_SYNC_KEY = ["booking-sync"] as const;

/** Chỉ khách và thợ có đơn; admin gọi endpoint sẽ bị 403 */
export const BOOKING_SYNC_ROLES: ReadonlySet<string> = new Set(["customer", "provider"]);

/** Các query hiển thị dữ liệu đơn của khách hoặc thợ: chi tiết, danh sách, thanh toán, hoàn tiền, quyết toán, ví */
function isBookingDataQuery(queryKey: readonly unknown[]): boolean {
  const [root, scope] = queryKey;
  if (root === "bookings") return scope !== "preview";
  if (root === "payments") return scope !== "methods";
  if (root === "provider") {
    return scope === "bookings" || scope === "wallet" || scope === "settlement";
  }
  return false;
}

/** Chỉ các query đang hiển thị mới tải lại ngay, query khác được đánh dấu cũ */
export function invalidateBookingData(queryClient: QueryClient) {
  return queryClient.invalidateQueries({
    predicate: (query) => isBookingDataQuery(query.queryKey),
    refetchType: "active",
  });
}

/**
 * Cơ chế dự phòng cho trang đơn của khách và thợ khi kết nối `/realtime` tạm ngắt.
 * Khi socket `/realtime` đang hoạt động bình thường, không hỏi lặp `GET /bookings/my/revision`.
 */
export function useBookingLiveSync(enabled = true) {
  const queryClient = useQueryClient();
  const isRealtimeConnected = useRealtimeConnectionStatus();
  const shouldFallbackPoll = enabled && !isRealtimeConnected;

  useQuery({
    queryKey: BOOKING_SYNC_KEY,
    queryFn: async () => {
      const previous = queryClient.getQueryData<BookingRevision>(BOOKING_SYNC_KEY);
      const next = await bookingServices.getMyBookingsRevision();
      if (previous && previous.revision !== next.revision) {
        void invalidateBookingData(queryClient);
      }
      return next;
    },
    enabled: shouldFallbackPoll,
    // Luôn coi là cũ để khi mất socket thì kiểm tra ngay
    staleTime: 0,
    retry: false,
    refetchInterval: (query) => {
      if (!shouldFallbackPoll) return false;
      return query.state.status === "error"
        ? SYNC_INTERVAL_ON_ERROR_MS
        : FALLBACK_SYNC_INTERVAL_MS;
    },
  });
}

import { bookingServices } from "@/services/booking.services";
import type { BookingRevision } from "@/types/booking.types";
import { type QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";

// Khoảng hỏi lại khi tab đang mở. Endpoint chỉ đếm và cộng updated_at nên rất nhẹ
const SYNC_INTERVAL_MS = 3_000;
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
  });
}

/**
 * Giữ trang đơn của khách và của thợ khớp với server mà không cần tải lại trang.
 * Cứ 3 giây (chỉ khi tab đang hiển thị) hỏi dấu vân tay các đơn của người dùng. Chuỗi đổi
 * (bên kia xác nhận, bắt đầu làm, gửi ảnh nghiệm thu, hủy, tiền về, admin xử lý hoàn tiền...)
 * thì làm mới mọi query dữ liệu đơn đang mở. Lần hỏi đầu chỉ ghi mốc, không làm mới gì.
 */
export function useBookingLiveSync(enabled = true) {
  const queryClient = useQueryClient();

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
    enabled,
    // Luôn coi là cũ để quay lại tab là hỏi ngay (mặc định toàn app là 60 giây)
    staleTime: 0,
    retry: false,
    refetchInterval: (query) =>
      query.state.status === "error" ? SYNC_INTERVAL_ON_ERROR_MS : SYNC_INTERVAL_MS,
  });
}

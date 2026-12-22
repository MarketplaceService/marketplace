import { mutationErrorToast } from "@/lib/api/api-error";
import { isPaymentPending, redirectToPayos } from "@/lib/payment";
import { useRealtimeConnectionStatus } from "@/lib/realtime/realtime-socket";
import { paymentServices } from "@/services/payment.services";
import type {
  PaymentMethod,
  PaymentStatusResponse,
} from "@/types/booking.types";
import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { BOOKING_KEYS } from "./use-bookings";

const FALLBACK_POLL_INTERVAL_MS = 5_000;
// Quá thời gian này thì ngừng polling dự phòng, khách bấm "Kiểm tra lại" để hỏi tiếp
const MAX_POLL_DURATION_MS = 10 * 60_000;

export const PAYMENT_KEYS = {
  all: ["payments"] as const,
  methods: ["payments", "methods"] as const,
  detail: (id: string) => ["payments", "detail", id] as const,
};

/**
 * Khi trạng thái đổi: báo khách lúc tiền vừa về, và làm mới chi tiết, danh sách đơn
 * để thẻ thanh toán và nút nghiệm thu đổi theo.
 */
function handleTransition(
  queryClient: QueryClient,
  previous: PaymentStatusResponse | undefined,
  next: PaymentStatusResponse,
) {
  if (previous?.payment.status === next.payment.status) return;
  if (
    previous &&
    isPaymentPending(previous.payment.status) &&
    next.payment.status === "completed"
  ) {
    toast.success("Đã nhận được thanh toán. Cảm ơn bạn!");
  }
  void queryClient.invalidateQueries({ queryKey: BOOKING_KEYS.all });
}

function applyPaymentResponse(
  queryClient: QueryClient,
  response: PaymentStatusResponse,
) {
  const key = PAYMENT_KEYS.detail(response.payment.id);
  const previous = queryClient.getQueryData<PaymentStatusResponse>(key);
  queryClient.setQueryData(key, response);
  handleTransition(queryClient, previous, response);
}

export function usePaymentMethods(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: PAYMENT_KEYS.methods,
    queryFn: paymentServices.getMethods,
    staleTime: 5 * 60_000,
    enabled: options.enabled ?? true,
  });
}

/**
 * Trạng thái giao dịch. Khi socket `/realtime` đang kết nối, cập nhật đến thẳng từ server
 * mà không cần hỏi lặp DB mỗi 3 giây. Khi mất kết nối socket và `poll: true`, tự bật lại
 * polling dự phòng 5 giây khi còn chờ tiền về.
 */
export function usePaymentStatus(
  id: string | null | undefined,
  options: { poll?: boolean } = {},
) {
  const queryClient = useQueryClient();
  const isRealtimeConnected = useRealtimeConnectionStatus();
  const [startedAt] = useState(() => Date.now());
  const poll = options.poll ?? false;

  return useQuery({
    queryKey: PAYMENT_KEYS.detail(id ?? ""),
    queryFn: async () => {
      const key = PAYMENT_KEYS.detail(id as string);
      const previous = queryClient.getQueryData<PaymentStatusResponse>(key);
      const next = await paymentServices.getPayment(id as string);
      if (previous) handleTransition(queryClient, previous, next);
      return next;
    },
    enabled: Boolean(id),
    refetchInterval: (query) => {
      if (
        !poll ||
        isRealtimeConnected ||
        Date.now() - startedAt > MAX_POLL_DURATION_MS
      ) {
        return false;
      }
      return isPaymentPending(query.state.data?.payment.status)
        ? FALLBACK_POLL_INTERVAL_MS
        : false;
    },
  });
}

/** Hỏi PayOS trạng thái thật. silent: không báo lỗi (dùng khi tự đồng bộ lúc mở trang) */
export function useSyncPayment(options: { silent?: boolean } = {}) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => paymentServices.syncPayment(id),
    onSuccess: (response) => applyPaymentResponse(queryClient, response),
    onError: options.silent
      ? undefined
      : mutationErrorToast("Không kiểm tra được trạng thái thanh toán"),
  });
}

/**
 * Thanh toán (sau khi thợ xác nhận), thanh toán lại hoặc đổi phương thức.
 * redirect: true thì chuyển sang trang PayOS ngay khi có link, false thì để trang đơn hiện mã QR.
 * Ở chế độ DEMO không có link: trang đơn hiện khung mô phỏng.
 */
export function useRetryPayment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: {
      bookingId: string;
      method: PaymentMethod;
      redirect?: boolean;
      preferenceOnly?: boolean;
    }) => paymentServices.createBookingPayment(input.bookingId, input.method),
    onSuccess: (response, input) => {
      queryClient.setQueryData(PAYMENT_KEYS.detail(response.payment.id), response);
      void queryClient.invalidateQueries({ queryKey: BOOKING_KEYS.all });
      const { payment } = response;

      if (input.preferenceOnly) {
        toast.success("Đã chọn PayOS. Bạn sẽ thanh toán khi Thợ nhận đơn.");
        return;
      }
      if (payment.paymentMethod !== "payos") {
        toast.success("Đã chuyển sang thanh toán tiền mặt khi nghiệm thu");
        return;
      }
      if (payment.status === "failed") {
        toast.error(
          payment.paymentDetails?.failureReason ??
            "Chưa mở được phiên thanh toán, vui lòng thử lại sau",
        );
        return;
      }
      if (payment.mode === "DEMO") {
        toast.success("Đã mở phiên thanh toán mô phỏng (không dùng tiền thật)");
        return;
      }
      if (!payment.paymentLinkUrl) {
        toast.warning("PayOS chưa phản hồi. Bấm kiểm tra lại sau ít phút");
        return;
      }
      if (input.redirect && redirectToPayos(payment.paymentLinkUrl)) {
        toast.success("Đang chuyển tới trang thanh toán PayOS...");
        return;
      }
      toast.success("Đã tạo link thanh toán PayOS");
    },
    onError: mutationErrorToast("Không mở được phiên thanh toán"),
  });
}

/** Chỉ ở chế độ DEMO: ghi kết quả mô phỏng thành công hoặc thất bại, không có tiền thật */
export function useSimulateDemoPayment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: { paymentId: string; outcome: "success" | "failure" }) =>
      paymentServices.simulateDemoPayment(input.paymentId, input.outcome),
    onSuccess: (response, input) => {
      const key = PAYMENT_KEYS.detail(response.payment.id);
      queryClient.setQueryData(key, response);
      void queryClient.invalidateQueries({ queryKey: BOOKING_KEYS.all });
      if (input.outcome === "success") {
        toast.success("Mô phỏng thanh toán thành công (không có tiền thật)");
      } else {
        toast.info("Đã ghi nhận mô phỏng thanh toán thất bại");
      }
    },
    onError: mutationErrorToast("Không ghi được kết quả mô phỏng"),
  });
}

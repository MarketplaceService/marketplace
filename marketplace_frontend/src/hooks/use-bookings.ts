import { mutationErrorToast } from "@/lib/api/api-error";
import { bookingServices } from "@/services/booking.services";
import type {
  BookingDetail,
  BookingPreviewPayload,
  BookingStatus,
  CreateBookingPayload,
  CreateReviewPayload,
  CustomerBookingTab,
  UpdateReviewPayload,
} from "@/types/booking.types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

export const checkoutDraftKey = (userId: string) => ["checkout-draft", userId] as const;

export const BOOKING_KEYS = {
  all: ["bookings"] as const,
  my: (params?: {
    tab?: CustomerBookingTab;
    status?: BookingStatus;
    page?: number;
    limit?: number;
  }) => ["bookings", "my", params] as const,
  detail: (id: string) => ["bookings", "detail", id] as const,
  preview: (payload: BookingPreviewPayload | null) =>
    ["bookings", "preview", payload] as const,
};

export function useBookingPreview(payload: BookingPreviewPayload | null) {
  return useQuery({
    queryKey: BOOKING_KEYS.preview(payload),
    queryFn: () => bookingServices.previewBooking(payload!),
    enabled: Boolean(
      payload?.serviceId && payload?.addressId && payload?.scheduledStartAt,
    ),
    staleTime: 0,
    retry: false,
  });
}

export function useUploadInitialBookingImages() {
  return useMutation({
    mutationFn: (files: File[]) => bookingServices.uploadInitialImages(files),
    onError: mutationErrorToast("Không thể tải ảnh hiện trạng lên"),
  });
}

export function useCreateBooking() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateBookingPayload) =>
      bookingServices.createBooking(payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: BOOKING_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ["provider", "bookings"] });
      void queryClient.invalidateQueries({ queryKey: ["providers"] });
      queryClient.setQueryData(BOOKING_KEYS.detail(created.id), created);

      if (created.latestPayment?.paymentMethod === "payos") {
        toast.success(
          "Đặt lịch thành công! Bạn sẽ thanh toán online sau khi thợ xác nhận đơn.",
        );
        return;
      }
      toast.success("Đặt lịch thành công! Đơn hàng đang chờ thợ xác nhận.");
    },
    onError: mutationErrorToast("Không thể tạo đơn đặt lịch"),
  });
}

export function useMyBookings(params?: {
  tab?: CustomerBookingTab;
  status?: BookingStatus;
  page?: number;
  limit?: number;
}) {
  return useQuery({
    queryKey: BOOKING_KEYS.my(params),
    queryFn: () => bookingServices.getMyBookings(params),
  });
}

export function useBookingDetail(id: string) {
  return useQuery({
    queryKey: BOOKING_KEYS.detail(id),
    queryFn: () => bookingServices.getBookingDetail(id),
    enabled: Boolean(id),
  });
}

export function useCompleteBooking() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      id,
      ...payload
    }: {
      id: string;
      /** Tổng tiền khách đang thấy; đơn vừa đổi giá thì server từ chối */
      expectedTotal: number;
      acknowledgeMissingPhotos?: boolean;
    }) => bookingServices.completeBooking(id, payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(BOOKING_KEYS.detail(updated.id), updated);
      void queryClient.invalidateQueries({ queryKey: BOOKING_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ["provider"] });
      void queryClient.invalidateQueries({ queryKey: ["providers"] });
      toast.success("Đã xác nhận nghiệm thu & hoàn tất đơn hàng!");
    },
    onError: mutationErrorToast("Không thể hoàn tất đơn hàng"),
  });
}

function useBookingUpdate<T>(
  mutationFn: (input: T) => Promise<BookingDetail>,
  success: string,
  failure: string,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: (updated) => {
      queryClient.setQueryData(BOOKING_KEYS.detail(updated.id), updated);
      toast.success(success);
    },
    onError: mutationErrorToast(failure),
    // Lỗi thường do đơn vừa qua hạn: tải lại để thấy kết quả mới
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: BOOKING_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ["provider"] });
    },
  });
}

export function useReportWork() {
  return useBookingUpdate(
    ({ id, working }: { id: string; working: boolean }) =>
      bookingServices.reportWork(id, working),
    "Đã ghi nhận phản hồi của bạn",
    "Không ghi nhận được phản hồi",
  );
}

export function useConfirmCash() {
  return useBookingUpdate(
    ({ id, amount }: { id: string; amount: number }) => bookingServices.confirmCash(id, amount),
    "Đã xác nhận thu đủ tiền",
    "Không xác nhận được khoản thu",
  );
}

export function useCancelBooking() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      bookingServices.cancelBooking(id, reason),
    onSuccess: (updated) => {
      queryClient.setQueryData(BOOKING_KEYS.detail(updated.id), updated);
      void queryClient.invalidateQueries({ queryKey: BOOKING_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ["provider"] });
      void queryClient.invalidateQueries({ queryKey: ["providers"] });
      toast.success("Đã hủy đơn đặt lịch");
    },
    onError: mutationErrorToast("Không thể hủy đơn đặt lịch"),
  });
}

function invalidateAfterReviewMutation(
  queryClient: ReturnType<typeof useQueryClient>,
  bookingId: string,
) {
  void queryClient.invalidateQueries({
    queryKey: BOOKING_KEYS.detail(bookingId),
  });
  void queryClient.invalidateQueries({ queryKey: BOOKING_KEYS.all });
  void queryClient.invalidateQueries({ queryKey: ["providers"] });
  void queryClient.invalidateQueries({ queryKey: ["discovery"] });
}

export function useCreateBookingReview() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      bookingId,
      payload,
    }: {
      bookingId: string;
      payload: CreateReviewPayload;
    }) => bookingServices.createBookingReview(bookingId, payload),
    onSuccess: (savedReview, variables) => {
      queryClient.setQueryData<BookingDetail>(
        BOOKING_KEYS.detail(variables.bookingId),
        (prev) =>
          prev
            ? { ...prev, review: savedReview, canReview: false }
            : prev,
      );
      invalidateAfterReviewMutation(queryClient, variables.bookingId);
      toast.success("Cảm ơn bạn đã gửi đánh giá dịch vụ!");
    },
    onError: mutationErrorToast("Không thể gửi đánh giá"),
  });
}

export function useUpdateBookingReview() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      bookingId,
      payload,
    }: {
      bookingId: string;
      payload: UpdateReviewPayload;
    }) => bookingServices.updateBookingReview(bookingId, payload),
    onSuccess: (savedReview, variables) => {
      queryClient.setQueryData<BookingDetail>(
        BOOKING_KEYS.detail(variables.bookingId),
        (prev) =>
          prev
            ? { ...prev, review: savedReview, canReview: false }
            : prev,
      );
      invalidateAfterReviewMutation(queryClient, variables.bookingId);
      toast.success("Đã cập nhật đánh giá dịch vụ!");
    },
    onError: mutationErrorToast("Không thể cập nhật đánh giá"),
  });
}

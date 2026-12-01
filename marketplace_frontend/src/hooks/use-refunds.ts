import { mutationErrorToast } from "@/lib/api/api-error";
import { refundServices } from "@/services/refund.services";
import type { AdminRefundFilter } from "@/types/booking.types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

export const REFUND_KEYS = {
  booking: (bookingId: string) => ["payments", "refunds", bookingId] as const,
  admin: (params?: { status?: AdminRefundFilter; page?: number; limit?: number }) =>
    ["admin", "refunds", params] as const,
};

export function useBookingRefunds(bookingId: string, enabled = true) {
  return useQuery({
    queryKey: REFUND_KEYS.booking(bookingId),
    queryFn: () => refundServices.getBookingRefunds(bookingId),
    enabled,
  });
}

export function useCreateRefundRequest() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: { bookingId: string; reason: string }) =>
      refundServices.createRefundRequest(input.bookingId, input.reason),
    onSuccess: (_created, input) => {
      void queryClient.invalidateQueries({ queryKey: REFUND_KEYS.booking(input.bookingId) });
      toast.success("Đã gửi yêu cầu hoàn tiền. Admin sẽ xét duyệt.");
    },
    onError: mutationErrorToast("Không gửi được yêu cầu hoàn tiền"),
  });
}

export function useAdminRefunds(params: {
  status?: AdminRefundFilter;
  page?: number;
  limit?: number;
}) {
  return useQuery({
    queryKey: REFUND_KEYS.admin(params),
    queryFn: () => refundServices.getAdminRefunds(params),
  });
}

export function useReviewRefund() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: {
      id: string;
      decision: "approve" | "reject";
      note: string;
    }) =>
      input.decision === "approve"
        ? refundServices.approveSimulated(input.id, input.note)
        : refundServices.reject(input.id, input.note),
    onSuccess: (updated, input) => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "refunds"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "settlements"] });
      void queryClient.invalidateQueries({
        queryKey: REFUND_KEYS.booking(updated.bookingId),
      });
      toast.success(
        input.decision === "approve"
          ? updated.paymentMode === "DEMO"
            ? "Đã xử lý hoàn tiền (mô phỏng)"
            : "Đã chấp thuận trong hệ thống. Chưa có tiền hoàn nào được chuyển qua ngân hàng"
          : "Đã từ chối yêu cầu hoàn tiền",
      );
    },
    onError: mutationErrorToast("Không xét duyệt được yêu cầu hoàn tiền"),
  });
}

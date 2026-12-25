import { mutationErrorToast } from "@/lib/api/api-error";
import { caseServices } from "@/services/case.services";
import type { BookingCaseAction, BookingCaseFilter } from "@/types/admin.types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

export function useBookingCases(params: { status: BookingCaseFilter; page: number }) {
  return useQuery({
    queryKey: ["admin", "cases", params],
    queryFn: () => caseServices.list(params),
  });
}

export function useResolveCase() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: { id: string; action: BookingCaseAction; note: string }) =>
      caseServices.resolve(input.id, input.action, input.note),
    onSuccess: () => {
      // Gỡ hồ sơ có thể kéo theo hoàn tiền, quyết toán và đổi trạng thái đơn
      void queryClient.invalidateQueries({ queryKey: ["admin"] });
      void queryClient.invalidateQueries({ queryKey: ["bookings"] });
      toast.success("Đã xử lý hồ sơ. Các mốc của đơn được đánh giá lại ngay");
    },
    onError: mutationErrorToast("Không xử lý được hồ sơ"),
  });
}

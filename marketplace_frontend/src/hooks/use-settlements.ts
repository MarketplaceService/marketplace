import { mutationErrorToast } from "@/lib/api/api-error";
import { settlementServices } from "@/services/settlement.services";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

export const SETTLEMENT_KEYS = {
  eligible: (params: { page?: number; limit?: number }) =>
    ["admin", "settlements", "eligible", params] as const,
  recorded: (params: { page?: number; limit?: number }) =>
    ["admin", "settlements", "recorded", params] as const,
  provider: (bookingId: string) => ["provider", "settlement", bookingId] as const,
};

export function useEligibleSettlements(params: { page?: number; limit?: number }) {
  return useQuery({
    queryKey: SETTLEMENT_KEYS.eligible(params),
    queryFn: () => settlementServices.getEligible(params),
  });
}

export function useRecordedSettlements(params: { page?: number; limit?: number }) {
  return useQuery({
    queryKey: SETTLEMENT_KEYS.recorded(params),
    queryFn: () => settlementServices.getRecorded(params),
  });
}

export function useRecordSettlement() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (bookingId: string) => settlementServices.recordSimulated(bookingId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "settlements"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "refunds"] });
      toast.success("Đã ghi nhận quyết toán (mô phỏng). Không có tiền nào được chuyển cho thợ");
    },
    onError: mutationErrorToast("Không ghi nhận được quyết toán"),
  });
}

export function useProviderSettlement(bookingId: string, enabled: boolean) {
  return useQuery({
    queryKey: SETTLEMENT_KEYS.provider(bookingId),
    queryFn: () => settlementServices.getProviderSettlement(bookingId),
    enabled,
  });
}

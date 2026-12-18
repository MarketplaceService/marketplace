import { mutationErrorToast } from "@/lib/api/api-error";
import { commissionServices } from "@/services/commission.services";
import type { PublishCommissionPolicyPayload } from "@/types/admin.types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

export const COMMISSION_KEYS = {
  adminHistory: (params: { page?: number; limit?: number }) =>
    ["admin", "commission-policies", params] as const,
  providerOverview: ["provider", "commission-policy"] as const,
};

export function useAdminCommissionPolicies(params: {
  page?: number;
  limit?: number;
}) {
  return useQuery({
    queryKey: COMMISSION_KEYS.adminHistory(params),
    queryFn: () => commissionServices.getAdminHistory(params),
  });
}

export function usePublishCommissionPolicy() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: PublishCommissionPolicyPayload) =>
      commissionServices.publishPolicy(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["admin", "commission-policies"],
      });
      void queryClient.invalidateQueries({
        queryKey: COMMISSION_KEYS.providerOverview,
      });
      toast.success(
        "Đã công bố chính sách hoa hồng mới và gửi thông báo tới toàn bộ Thợ",
      );
    },
    onError: mutationErrorToast("Không thể công bố chính sách hoa hồng"),
  });
}

export function useProviderCommissionPolicy() {
  return useQuery({
    queryKey: COMMISSION_KEYS.providerOverview,
    queryFn: () => commissionServices.getProviderOverview(),
  });
}

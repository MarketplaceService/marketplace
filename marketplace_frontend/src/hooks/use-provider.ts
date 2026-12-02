import { DISCOVERY_KEYS } from "@/hooks/use-discovery";
import { mutationErrorToast } from "@/lib/api/api-error";
import {
  providerServices,
  type CheckServiceAreaPayload,
  type RegisterProviderPayload,
  type UpdateServiceAreaPayload,
} from "@/services/provider.services";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

export const PROVIDER_KEYS = {
  myProfile: ["provider", "me"] as const,
  publicProfile: (id: string) => ["providers", id] as const,
  reviews: (id: string, params?: { page?: number; limit?: number }) =>
    ["providers", id, "reviews", params] as const,
  radar: (id: string) => ["providers", id, "radar"] as const,
  adminList: (filters?: { search?: string; category?: string; status?: string }) =>
    ["admin", "providers", filters] as const,
  adminDetail: (id: string) => ["admin", "providers", id] as const,
};

export function useMyProviderProfile(options?: {
  /** Hỏi lại định kỳ khi hồ sơ đang chờ duyệt, để thấy kết quả duyệt mà không cần tải lại trang */
  pollWhilePendingMs?: number;
}) {
  const pollMs = options?.pollWhilePendingMs;
  return useQuery({
    queryKey: PROVIDER_KEYS.myProfile,
    queryFn: () => providerServices.getMyProfile(),
    staleTime: 1000 * 60,
    refetchInterval: pollMs
      ? (query) => (query.state.data?.status === "PENDING" ? pollMs : false)
      : false,
  });
}

export function useRegisterProvider() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: RegisterProviderPayload) =>
      providerServices.register(payload),
    onSuccess: (data) => {
      queryClient.setQueryData(PROVIDER_KEYS.myProfile, data);
      queryClient.invalidateQueries({ queryKey: ["provider"] });
      queryClient.invalidateQueries({ queryKey: ["admin", "providers"] });
      toast.success("Hồ sơ đăng ký đã được gửi thành công và đang chờ xét duyệt!");
    },
    onError: mutationErrorToast("Có lỗi xảy ra khi nộp hồ sơ đăng ký"),
  });
}

/** Lỗi do trang Lịch & Vùng phục vụ tự báo theo từng phần khi lưu, nên hook không hiện toast */
export function useUpdateServiceArea() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: UpdateServiceAreaPayload) =>
      providerServices.updateServiceArea(payload),
    onSuccess: (data) => {
      queryClient.setQueryData(PROVIDER_KEYS.myProfile, data);
      void queryClient.invalidateQueries({ queryKey: ["providers"] });
    },
  });
}

export function usePublicProvider(id: string) {
  return useQuery({
    queryKey: PROVIDER_KEYS.publicProfile(id),
    queryFn: () => providerServices.getPublicProfile(id),
    enabled: !!id,
    retry: false,
  });
}

export function useProviderReviews(
  id: string,
  params?: { page?: number; limit?: number },
) {
  return useQuery({
    queryKey: PROVIDER_KEYS.reviews(id, params),
    queryFn: () => providerServices.getProviderReviews(id, params),
    enabled: !!id,
    retry: false,
  });
}

export function useProviderRadar(id: string) {
  return useQuery({
    queryKey: PROVIDER_KEYS.radar(id),
    queryFn: () => providerServices.getProviderRadar(id),
    enabled: !!id,
    retry: false,
  });
}

export function useCheckServiceArea() {
  return useMutation({
    mutationFn: (payload: CheckServiceAreaPayload) =>
      providerServices.checkServiceArea(payload),
  });
}

export function useAdminProviders(filters?: {
  search?: string;
  category?: string;
  status?: string;
  page?: number;
  limit?: number;
}) {
  return useQuery({
    queryKey: PROVIDER_KEYS.adminList(filters),
    queryFn: () => providerServices.adminList(filters),
  });
}

export function useAdminProviderDetail(id?: string) {
  return useQuery({
    queryKey: PROVIDER_KEYS.adminDetail(id ?? ""),
    queryFn: () => providerServices.adminGetDetail(id!),
    enabled: !!id,
  });
}

export function useAdminApproveProvider() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => providerServices.adminApprove(id),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["admin", "providers"] });
      queryClient.invalidateQueries({ queryKey: DISCOVERY_KEYS.all });
      queryClient.setQueryData(PROVIDER_KEYS.adminDetail(updated.id), updated);
      toast.success("Đã phê duyệt hồ sơ và nâng quyền Thợ thành công!");
    },
    onError: mutationErrorToast("Có lỗi xảy ra khi phê duyệt hồ sơ"),
  });
}

export function useAdminRejectProvider() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      providerServices.adminReject(id, reason),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["admin", "providers"] });
      queryClient.setQueryData(PROVIDER_KEYS.adminDetail(updated.id), updated);
      toast.success("Đã từ chối hồ sơ kèm lý do");
    },
    onError: mutationErrorToast("Có lỗi xảy ra khi từ chối hồ sơ"),
  });
}


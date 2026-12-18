import { mutationErrorToast } from "@/lib/api/api-error";
import { reportServices } from "@/services/report.services";
import type {
  CreateReportPayload,
  ReportSortOrder,
  ReportStatus,
  ReportTargetType,
  ResolveReportPayload,
} from "@/types/report.types";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";

export const reportKeys = {
  all: ["reports"] as const,
  my: (params?: {
    status?: ReportStatus | "ALL";
    bookingId?: string;
    page?: number;
    limit?: number;
  }) => ["reports", "my", params] as const,
  adminList: (params?: {
    status?: ReportStatus | "ALL";
    targetType?: ReportTargetType | "ALL";
    search?: string;
    sort?: ReportSortOrder;
    page?: number;
    limit?: number;
  }) => ["reports", "admin", "list", params] as const,
  adminDetail: (id: string) => ["reports", "admin", "detail", id] as const,
};

export function useMyReports(
  params?: {
    status?: ReportStatus | "ALL";
    bookingId?: string;
    page?: number;
    limit?: number;
  },
  enabled = true,
) {
  return useQuery({
    queryKey: reportKeys.my(params),
    queryFn: () => reportServices.getMyReports(params),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useCreateReport() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateReportPayload) =>
      reportServices.createReport(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: reportKeys.all });
      toast.success(
        "Đã gửi báo cáo thành công. Ban quản trị Servigo sẽ tiếp nhận và xác minh trong 24 giờ.",
      );
    },
    onError: mutationErrorToast("Không thể gửi báo cáo, vui lòng thử lại"),
  });
}

export function useAdminReports(
  params?: {
    status?: ReportStatus | "ALL";
    targetType?: ReportTargetType | "ALL";
    search?: string;
    sort?: ReportSortOrder;
    page?: number;
    limit?: number;
  },
  enabled = true,
) {
  return useQuery({
    queryKey: reportKeys.adminList(params),
    queryFn: () => reportServices.getAdminReports(params),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useAdminReportDetail(reportId?: string, enabled = true) {
  return useQuery({
    queryKey: reportKeys.adminDetail(reportId ?? ""),
    queryFn: () => reportServices.getAdminReportDetail(reportId!),
    enabled: Boolean(reportId) && enabled,
  });
}

export function useReviewAdminReport() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (reportId: string) =>
      reportServices.reviewAdminReport(reportId),
    onSuccess: (updated) => {
      queryClient.setQueryData(reportKeys.adminDetail(updated.id), updated);
      queryClient.invalidateQueries({ queryKey: reportKeys.all });
      toast.success(`Đã nhận xem xét báo cáo #${updated.reportCode}`);
    },
    onError: mutationErrorToast("Không thể nhận xem xét báo cáo"),
  });
}

export function useResolveAdminReport() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      reportId,
      payload,
    }: {
      reportId: string;
      payload: ResolveReportPayload;
    }) => reportServices.resolveAdminReport(reportId, payload),
    onSuccess: (updated, variables) => {
      queryClient.setQueryData(reportKeys.adminDetail(updated.id), updated);
      queryClient.invalidateQueries({ queryKey: reportKeys.all });
      if (variables.payload.disputeAction === "REFUND_CUSTOMER") {
        queryClient.invalidateQueries({ queryKey: ["bookings"] });
        queryClient.invalidateQueries({ queryKey: ["payments"] });
        queryClient.invalidateQueries({ queryKey: ["admin", "refunds"] });
        queryClient.invalidateQueries({ queryKey: ["admin", "settlements"] });
        toast.success(
          `Đã chấp nhận khiếu nại #${updated.reportCode}, hủy đơn và ghi nhận hoàn tiền cho khách hàng`,
        );
      } else if (variables.payload.disputeAction === "KEEP_FOR_PROVIDER") {
        toast.success(
          `Đã bác khiếu nại #${updated.reportCode} và giữ nguyên kết quả hoàn thành cho nhà cung cấp`,
        );
      } else if (updated.status === "RESOLVED") {
        toast.success(`Đã giải quyết báo cáo #${updated.reportCode}`);
      } else {
        toast.success(`Đã từ chối báo cáo #${updated.reportCode}`);
      }
    },
    onError: mutationErrorToast("Không thể chốt kết luận báo cáo"),
  });
}

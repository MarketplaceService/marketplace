import api from "@/lib/axios";
import type {
  AdminReportDetail,
  AdminReportsResponse,
  CreateReportPayload,
  MyReportsResponse,
  ReportSortOrder,
  ReportStatus,
  ReportTargetType,
  ReporterReportItem,
  ResolveReportPayload,
} from "@/types/report.types";

export const reportServices = {
  createReport: async (
    payload: CreateReportPayload,
  ): Promise<ReporterReportItem> => {
    const res = await api.post<ReporterReportItem>("/reports", payload);
    return res.data;
  },

  getMyReports: async (params?: {
    status?: ReportStatus | "ALL";
    bookingId?: string;
    page?: number;
    limit?: number;
  }): Promise<MyReportsResponse> => {
    const res = await api.get<MyReportsResponse>("/reports/my", { params });
    return res.data;
  },

  getAdminReports: async (params?: {
    status?: ReportStatus | "ALL";
    targetType?: ReportTargetType | "ALL";
    search?: string;
    sort?: ReportSortOrder;
    page?: number;
    limit?: number;
  }): Promise<AdminReportsResponse> => {
    const res = await api.get<AdminReportsResponse>("/admin/reports", {
      params,
    });
    return res.data;
  },

  getAdminReportDetail: async (reportId: string): Promise<AdminReportDetail> => {
    const res = await api.get<AdminReportDetail>(`/admin/reports/${reportId}`);
    return res.data;
  },

  reviewAdminReport: async (reportId: string): Promise<AdminReportDetail> => {
    const res = await api.patch<AdminReportDetail>(
      `/admin/reports/${reportId}/review`,
    );
    return res.data;
  },

  resolveAdminReport: async (
    reportId: string,
    payload: ResolveReportPayload,
  ): Promise<AdminReportDetail> => {
    const res = await api.post<AdminReportDetail>(
      `/admin/reports/${reportId}/resolve`,
      payload,
    );
    return res.data;
  },
};

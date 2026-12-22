import axiosInstance from "@/lib/axios";
import type {
  BookingCaseAction,
  BookingCaseFilter,
  BookingCaseListResponse,
} from "@/types/admin.types";

/** Hồ sơ xác minh: đơn có mâu thuẫn hoặc tiền chưa rõ, các bước tự động đang tạm dừng */
export const caseServices = {
  list: async (params: {
    status: BookingCaseFilter;
    page: number;
  }): Promise<BookingCaseListResponse> => {
    const { data } = await axiosInstance.get<BookingCaseListResponse>("/admin/booking-cases", {
      params,
    });
    return data;
  },

  resolve: async (id: string, action: BookingCaseAction, note: string): Promise<void> => {
    await axiosInstance.post(`/admin/booking-cases/${id}/resolve`, { action, note });
  },
};

import axiosInstance from "@/lib/axios";
import type {
  AdminRefundFilter,
  AdminRefundListResponse,
  AdminRefundRequest,
  RefundRequest,
} from "@/types/booking.types";

/** Hoàn tiền mô phỏng: chỉ ghi nhận yêu cầu và quyết định, không chuyển tiền */
export const refundServices = {
  getBookingRefunds: async (bookingId: string): Promise<RefundRequest[]> => {
    const { data } = await axiosInstance.get<RefundRequest[]>(
      `/bookings/${bookingId}/refund-requests`,
    );
    return data;
  },

  createRefundRequest: async (
    bookingId: string,
    reason: string,
  ): Promise<RefundRequest> => {
    const { data } = await axiosInstance.post<RefundRequest>(
      `/bookings/${bookingId}/refund-requests`,
      { reason },
    );
    return data;
  },

  getAdminRefunds: async (params: {
    status?: AdminRefundFilter;
    page?: number;
    limit?: number;
  }): Promise<AdminRefundListResponse> => {
    const { data } = await axiosInstance.get<AdminRefundListResponse>(
      "/admin/refund-requests",
      { params },
    );
    return data;
  },

  approveSimulated: async (id: string, note: string): Promise<AdminRefundRequest> => {
    const { data } = await axiosInstance.post<AdminRefundRequest>(
      `/admin/refund-requests/${id}/approve-simulated`,
      { note },
    );
    return data;
  },

  reject: async (id: string, note: string): Promise<AdminRefundRequest> => {
    const { data } = await axiosInstance.post<AdminRefundRequest>(
      `/admin/refund-requests/${id}/reject`,
      { note },
    );
    return data;
  },
};

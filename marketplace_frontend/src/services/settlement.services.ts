import axiosInstance from "@/lib/axios";
import type {
  EligibleSettlement,
  Paginated,
  ProviderSettlement,
  ProviderSettlementInfo,
} from "@/types/booking.types";

/** Quyết toán thợ mô phỏng: chỉ ghi nhận, không chuyển khoản */
export const settlementServices = {
  getEligible: async (params: { page?: number; limit?: number }) => {
    const { data } = await axiosInstance.get<Paginated<EligibleSettlement>>(
      "/admin/provider-settlements/eligible",
      { params },
    );
    return data;
  },

  getRecorded: async (params: { page?: number; limit?: number }) => {
    const { data } = await axiosInstance.get<Paginated<ProviderSettlement>>(
      "/admin/provider-settlements",
      { params },
    );
    return data;
  },

  recordSimulated: async (bookingId: string): Promise<ProviderSettlement> => {
    const { data } = await axiosInstance.post<ProviderSettlement>(
      `/admin/provider-settlements/${bookingId}/record-simulated`,
    );
    return data;
  },

  getProviderSettlement: async (bookingId: string): Promise<ProviderSettlementInfo> => {
    const { data } = await axiosInstance.get<ProviderSettlementInfo>(
      `/provider/bookings/${bookingId}/settlement`,
    );
    return data;
  },
};

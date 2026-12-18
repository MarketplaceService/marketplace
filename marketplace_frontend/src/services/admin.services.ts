import api from "@/lib/axios";
import type {
  AdminBookingDetail,
  AdminBookingsResponse,
  AdminKpiPeriod,
  AdminKpiResponse,
  AdminPendingTasks,
  CommissionChartGranularity,
} from "@/types/admin.types";
import type { BookingStatus } from "@/types/booking.types";

export const adminServices = {
  async getPendingTasks(): Promise<AdminPendingTasks> {
    const res = await api.get("/admin/dashboard/pending");
    return res.data;
  },

  async getKpi(params: {
    period?: AdminKpiPeriod;
    from?: string;
    to?: string;
    chartGranularity?: CommissionChartGranularity;
  }): Promise<AdminKpiResponse> {
    const res = await api.get("/admin/dashboard/kpi", { params });
    return res.data;
  },

  async listBookings(params: {
    search?: string;
    category?: string;
    status?: BookingStatus;
    from?: string;
    to?: string;
    page?: number;
    limit?: number;
  }): Promise<AdminBookingsResponse> {
    const res = await api.get("/admin/bookings", { params });
    return res.data;
  },

  async getBookingDetail(bookingId: string): Promise<AdminBookingDetail> {
    const res = await api.get(`/admin/bookings/${bookingId}`);
    return res.data;
  },
};

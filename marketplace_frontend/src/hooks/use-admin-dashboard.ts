import { adminServices } from "@/services/admin.services";
import type {
  AdminKpiPeriod,
  CommissionChartGranularity,
} from "@/types/admin.types";
import type { BookingStatus } from "@/types/booking.types";
import { useQuery } from "@tanstack/react-query";

export const ADMIN_DASHBOARD_KEYS = {
  pending: ["admin", "dashboard", "pending"] as const,
  kpi: (params: {
    period?: AdminKpiPeriod;
    from?: string;
    to?: string;
    chartGranularity?: CommissionChartGranularity;
  }) => ["admin", "dashboard", "kpi", params] as const,
  bookings: (params: {
    search?: string;
    category?: string;
    status?: BookingStatus;
    from?: string;
    to?: string;
    page?: number;
    limit?: number;
  }) => ["admin", "bookings", params] as const,
  bookingDetail: (id: string) => ["admin", "bookings", "detail", id] as const,
};

export function useAdminPendingTasks() {
  return useQuery({
    queryKey: ADMIN_DASHBOARD_KEYS.pending,
    queryFn: () => adminServices.getPendingTasks(),
  });
}

export function useAdminKpi(
  params: {
    period?: AdminKpiPeriod;
    from?: string;
    to?: string;
    chartGranularity?: CommissionChartGranularity;
  },
  enabled = true,
) {
  return useQuery({
    queryKey: ADMIN_DASHBOARD_KEYS.kpi(params),
    queryFn: () => adminServices.getKpi(params),
    enabled,
  });
}

export function useAdminBookings(params: {
  search?: string;
  category?: string;
  status?: BookingStatus;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}) {
  return useQuery({
    queryKey: ADMIN_DASHBOARD_KEYS.bookings(params),
    queryFn: () => adminServices.listBookings(params),
  });
}

export function useAdminBookingDetail(bookingId: string | null) {
  return useQuery({
    queryKey: ADMIN_DASHBOARD_KEYS.bookingDetail(bookingId ?? ""),
    queryFn: () => adminServices.getBookingDetail(bookingId!),
    enabled: Boolean(bookingId),
  });
}

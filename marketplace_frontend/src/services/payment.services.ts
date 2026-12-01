import axiosInstance from "@/lib/axios";
import type {
  BookingPaymentSummary,
  PaymentMethod,
  PaymentMethodsResponse,
  PaymentStatusResponse,
} from "@/types/booking.types";

export const paymentServices = {
  /** Chế độ thanh toán của server (DEMO hoặc PAYOS_LIVE) và các phương thức đang bật */
  getMethods: async (): Promise<PaymentMethodsResponse> => {
    const { data } = await axiosInstance.get<PaymentMethodsResponse>(
      "/payments/methods",
    );
    return data;
  },

  /** Trạng thái đọc từ database, dùng để polling */
  getPayment: async (id: string): Promise<PaymentStatusResponse> => {
    const { data } = await axiosInstance.get<PaymentStatusResponse>(
      `/payments/${id}`,
    );
    return data;
  },

  /** Hỏi PayOS trạng thái thật rồi cập nhật database */
  syncPayment: async (id: string): Promise<PaymentStatusResponse> => {
    const { data } = await axiosInstance.post<PaymentStatusResponse>(
      `/payments/${id}/sync`,
    );
    return data;
  },

  getBookingPayments: async (
    bookingId: string,
  ): Promise<BookingPaymentSummary[]> => {
    const { data } = await axiosInstance.get<BookingPaymentSummary[]>(
      `/bookings/${bookingId}/payments`,
    );
    return data;
  },

  /** Chỉ chạy khi server ở chế độ DEMO: ghi kết quả mô phỏng, không có tiền thật */
  simulateDemoPayment: async (
    paymentId: string,
    outcome: "success" | "failure",
  ): Promise<PaymentStatusResponse> => {
    const { data } = await axiosInstance.post<PaymentStatusResponse>(
      `/demo/payments/${paymentId}/${outcome}`,
    );
    return data;
  },

  /** Thanh toán (sau khi thợ xác nhận), thanh toán lại hoặc đổi phương thức */
  createBookingPayment: async (
    bookingId: string,
    paymentMethod: PaymentMethod,
  ): Promise<PaymentStatusResponse> => {
    const { data } = await axiosInstance.post<PaymentStatusResponse>(
      `/bookings/${bookingId}/payments`,
      { paymentMethod },
    );
    return data;
  },
};

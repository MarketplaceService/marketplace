import axiosInstance from "@/lib/axios";
import type {
  BookingDetail,
  BookingPreviewPayload,
  BookingPreviewResponse,
  BookingRevision,
  BookingReviewItem,
  BookingStatus,
  CreateBookingPayload,
  CreateReviewPayload,
  CustomerBookingTab,
  InspectionPhoto,
  MyBookingsResponse,
  PaymentMethod,
  ProviderBookingTab,
  ProviderBookingsResponse,
  ProviderWalletResponse,
  SubmitInspectionPayload,
  UpdateReviewPayload,
} from "@/types/booking.types";

export const bookingServices = {
  previewBooking: async (
    payload: BookingPreviewPayload,
  ): Promise<BookingPreviewResponse> => {
    const { data } = await axiosInstance.post<BookingPreviewResponse>(
      "/bookings/preview",
      payload,
    );
    return data;
  },

  uploadInitialImages: async (files: File[]): Promise<InspectionPhoto[]> => {
    const formData = new FormData();
    files.forEach((file) => {
      formData.append("images", file);
    });

    const { data } = await axiosInstance.post<{ images: InspectionPhoto[] }>(
      "/bookings/initial-images",
      formData,
      { headers: { "Content-Type": "multipart/form-data" } },
    );
    return data.images;
  },

  createBooking: async (payload: CreateBookingPayload): Promise<BookingDetail> => {
    const { data } = await axiosInstance.post<BookingDetail>("/bookings", payload);
    return data;
  },

  getMyBookings: async (params?: {
    tab?: CustomerBookingTab;
    status?: BookingStatus;
    page?: number;
    limit?: number;
  }): Promise<MyBookingsResponse> => {
    const { data } = await axiosInstance.get<MyBookingsResponse>("/bookings/my", {
      params,
    });
    return data;
  },

  getBookingDetail: async (id: string): Promise<BookingDetail> => {
    const { data } = await axiosInstance.get<BookingDetail>(`/bookings/${id}`);
    return data;
  },

  /** Dấu vân tay các đơn của tôi (khách hoặc thợ), đổi khi có gì thay đổi. Chạy nền nên không toast lỗi */
  getMyBookingsRevision: async (): Promise<BookingRevision> => {
    const { data } = await axiosInstance.get<BookingRevision>(
      "/bookings/my/revision",
      { silent: true },
    );
    return data;
  },

  completeBooking: async (
    id: string,
    payload: { expectedTotal: number; acknowledgeMissingPhotos?: boolean },
  ): Promise<BookingDetail> => {
    const { data } = await axiosInstance.post<BookingDetail>(
      `/bookings/${id}/complete`,
      payload,
    );
    return data;
  },

  /** true: khách báo thợ đang làm. false: phủ nhận lời báo của bên kia */
  reportWork: async (id: string, working: boolean): Promise<BookingDetail> => {
    const { data } = await axiosInstance.post<BookingDetail>(`/bookings/${id}/work-report`, {
      working,
    });
    return data;
  },

  confirmCash: async (id: string, amount: number): Promise<BookingDetail> => {
    const { data } = await axiosInstance.post<BookingDetail>(
      `/provider/bookings/${id}/cash-confirmation`,
      { amount },
    );
    return data;
  },

  cancelBooking: async (id: string, reason: string): Promise<BookingDetail> => {
    const { data } = await axiosInstance.post<BookingDetail>(`/bookings/${id}/cancel`, {
      reason,
    });
    return data;
  },

  createBookingReview: async (
    bookingId: string,
    payload: CreateReviewPayload,
  ): Promise<BookingReviewItem> => {
    const { data } = await axiosInstance.post<BookingReviewItem>(
      `/bookings/${bookingId}/reviews`,
      payload,
    );
    return data;
  },

  updateBookingReview: async (
    bookingId: string,
    payload: UpdateReviewPayload,
  ): Promise<BookingReviewItem> => {
    const { data } = await axiosInstance.patch<BookingReviewItem>(
      `/bookings/${bookingId}/reviews`,
      payload,
    );
    return data;
  },

  getProviderBookings: async (params?: {
    tab?: ProviderBookingTab;
    status?: BookingStatus;
    date?: string;
    page?: number;
    limit?: number;
  }): Promise<ProviderBookingsResponse> => {
    const { data } = await axiosInstance.get<ProviderBookingsResponse>(
      "/provider/bookings",
      { params },
    );
    return data;
  },

  confirmBooking: async (id: string): Promise<BookingDetail> => {
    const { data } = await axiosInstance.post<BookingDetail>(
      `/provider/bookings/${id}/confirm`,
    );
    return data;
  },

  rejectBooking: async (id: string, reason: string): Promise<BookingDetail> => {
    const { data } = await axiosInstance.post<BookingDetail>(
      `/provider/bookings/${id}/reject`,
      { reason },
    );
    return data;
  },

  startBooking: async (id: string): Promise<BookingDetail> => {
    const { data } = await axiosInstance.post<BookingDetail>(
      `/provider/bookings/${id}/start`,
    );
    return data;
  },

  uploadInspectionImage: async (
    bookingId: string,
    kind: "before" | "after",
    file: File,
  ): Promise<InspectionPhoto> => {
    const formData = new FormData();
    formData.append("image", file);

    const { data } = await axiosInstance.post<InspectionPhoto>(
      `/provider/bookings/${bookingId}/inspection/upload`,
      formData,
      {
        params: { kind },
        headers: { "Content-Type": "multipart/form-data" },
      },
    );
    return data;
  },

  submitInspection: async (
    bookingId: string,
    payload: SubmitInspectionPayload,
  ): Promise<BookingDetail> => {
    const { data } = await axiosInstance.post<BookingDetail>(
      `/provider/bookings/${bookingId}/inspection`,
      payload,
    );
    return data;
  },

  getProviderWallet: async (params?: {
    month?: string;
    page?: number;
    limit?: number;
    paymentMethod?: PaymentMethod;
  }): Promise<ProviderWalletResponse> => {
    const { data } = await axiosInstance.get<ProviderWalletResponse>(
      "/provider/wallet",
      { params },
    );
    return data;
  },
};

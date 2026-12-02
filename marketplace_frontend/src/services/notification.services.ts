import axiosInstance from "@/lib/axios";
import type {
  NotificationItem,
  NotificationReadStatus,
  NotificationsPageResponse,
} from "@/types/notification.types";

export const notificationServices = {
  getMyNotifications: async (params?: {
    page?: number;
    limit?: number;
    unreadOnly?: boolean;
    status?: NotificationReadStatus;
  }): Promise<NotificationsPageResponse> => {
    const { data } = await axiosInstance.get<NotificationsPageResponse>(
      "/notifications",
      { params },
    );
    return data;
  },

  markAsRead: async (
    id: string,
  ): Promise<{ notification: NotificationItem; unreadCount: number }> => {
    const { data } = await axiosInstance.patch<{
      notification: NotificationItem;
      unreadCount: number;
    }>(`/notifications/${id}/read`);
    return data;
  },

  markAllAsRead: async (): Promise<{
    updatedCount: number;
    unreadCount: number;
    readAt: string;
  }> => {
    const { data } = await axiosInstance.patch<{
      updatedCount: number;
      unreadCount: number;
      readAt: string;
    }>("/notifications/read-all");
    return data;
  },
};

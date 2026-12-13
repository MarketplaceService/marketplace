"use client";

import { BOOKING_KEYS } from "@/hooks/use-bookings";
import { chatQueryKeys } from "@/hooks/use-chat";
import { mutationErrorToast } from "@/lib/api/api-error";
import { getNotificationSocket } from "@/lib/notifications/notification-socket";
import {
  playNotificationSound,
  unlockNotificationAudio,
} from "@/lib/notifications/notification-sound";
import { notificationServices } from "@/services/notification.services";
import type {
  NotificationItem,
  NotificationReadStatus,
  NotificationsPageResponse,
} from "@/types/notification.types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { toast } from "sonner";

export interface NotificationListParams {
  page?: number;
  limit?: number;
  unreadOnly?: boolean;
  status?: NotificationReadStatus;
}

export const notificationQueryKeys = {
  all: ["notifications"] as const,
  list: (params?: NotificationListParams) =>
    [...notificationQueryKeys.all, "list", params ?? {}] as const,
};

export function useNotifications(
  params?: NotificationListParams,
  enabled = true,
) {
  return useQuery({
    queryKey: notificationQueryKeys.list(params),
    queryFn: () => notificationServices.getMyNotifications(params),
    enabled,
    staleTime: 15 * 1000,
  });
}

export function useMarkNotificationRead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => notificationServices.markAsRead(id),
    onSuccess: (res) => {
      queryClient.setQueriesData<NotificationsPageResponse>(
        { queryKey: notificationQueryKeys.all },
        (prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            unreadCount: res.unreadCount,
            items: prev.items.map((item) =>
              item.id === res.notification.id ? res.notification : item,
            ),
          };
        },
      );
      void queryClient.invalidateQueries({
        queryKey: notificationQueryKeys.all,
      });
    },
    onError: mutationErrorToast("Không thể đánh dấu đã đọc"),
  });
}

export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => notificationServices.markAllAsRead(),
    onSuccess: (res) => {
      queryClient.setQueriesData<NotificationsPageResponse>(
        { queryKey: notificationQueryKeys.all },
        (prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            unreadCount: 0,
            items: prev.items.map((item) =>
              item.isRead ? item : { ...item, isRead: true, readAt: res.readAt },
            ),
          };
        },
      );
      void queryClient.invalidateQueries({
        queryKey: notificationQueryKeys.all,
      });
    },
    onError: mutationErrorToast("Không thể đánh dấu tất cả đã đọc"),
  });
}

/**
 * Kết nối Socket.IO `/notifications` theo `user.id`,
 * tự động cập nhật badge & danh sách thông báo khi có sự kiện mới hoặc khi kết nối lại.
 */
export function useNotificationsRealtime(
  enabled: boolean,
  currentUserId?: string,
) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled || !currentUserId) return;

    const socket = getNotificationSocket(currentUserId);

    const handleConnectOrReconnect = () => {
      void queryClient.invalidateQueries({
        queryKey: notificationQueryKeys.all,
      });
    };

    const handleNewNotification = (payload: {
      notification: NotificationItem;
      unreadCount: number;
    }) => {
      for (const query of queryClient.getQueryCache().findAll({
        queryKey: notificationQueryKeys.all,
      })) {
        const listParams = query.queryKey[2] as NotificationListParams | undefined;
        const isReadOnlyTab = listParams?.status === "read";

        queryClient.setQueryData<NotificationsPageResponse>(
          query.queryKey,
          (prev) => {
            if (!prev) return prev;
            if (isReadOnlyTab) {
              return { ...prev, unreadCount: payload.unreadCount };
            }
            const alreadyExists = prev.items.some(
              (item) => item.id === payload.notification.id,
            );
            if (alreadyExists) {
              return { ...prev, unreadCount: payload.unreadCount };
            }
            return {
              ...prev,
              unreadCount: payload.unreadCount,
              total: prev.total + 1,
              items: [payload.notification, ...prev.items].slice(0, prev.limit),
            };
          },
        );
      }
      void queryClient.invalidateQueries({
        queryKey: notificationQueryKeys.all,
      });

      if (payload.notification.type === "BOOKING") {
        void queryClient.invalidateQueries({ queryKey: BOOKING_KEYS.all });
        void queryClient.invalidateQueries({ queryKey: ["provider", "bookings"] });
      } else if (payload.notification.type === "MESSAGE") {
        void queryClient.invalidateQueries({
          queryKey: [...chatQueryKeys.all, "conversations"],
        });
      } else if (payload.notification.type === "SYSTEM") {
        void queryClient.invalidateQueries({ queryKey: ["provider"] });
        void queryClient.invalidateQueries({ queryKey: ["auth"] });
        if (payload.notification.referenceType === "REPORT") {
          void queryClient.invalidateQueries({ queryKey: ["reports"] });
        }
      }

      playNotificationSound();
      toast.info(payload.notification.title, {
        description: payload.notification.body,
      });
    };

    const handleNotificationRead = (payload: {
      notificationId: string;
      readAt: string;
      unreadCount: number;
    }) => {
      queryClient.setQueriesData<NotificationsPageResponse>(
        { queryKey: notificationQueryKeys.all },
        (prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            unreadCount: payload.unreadCount,
            items: prev.items.map((item) =>
              item.id === payload.notificationId
                ? { ...item, isRead: true, readAt: payload.readAt }
                : item,
            ),
          };
        },
      );
      void queryClient.invalidateQueries({
        queryKey: notificationQueryKeys.all,
      });
    };

    const handleReadAll = (payload: { readAt: string }) => {
      queryClient.setQueriesData<NotificationsPageResponse>(
        { queryKey: notificationQueryKeys.all },
        (prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            unreadCount: 0,
            items: prev.items.map((item) =>
              item.isRead
                ? item
                : { ...item, isRead: true, readAt: payload.readAt },
            ),
          };
        },
      );
      void queryClient.invalidateQueries({
        queryKey: notificationQueryKeys.all,
      });
    };

    const handleAudioUnlock = () => {
      unlockNotificationAudio();
    };

    window.addEventListener("pointerdown", handleAudioUnlock, {
      once: true,
      passive: true,
    });
    window.addEventListener("keydown", handleAudioUnlock, {
      once: true,
      passive: true,
    });

    socket.on("connect", handleConnectOrReconnect);
    socket.on("notification:new", handleNewNotification);
    socket.on("notification:read", handleNotificationRead);
    socket.on("notification:read_all", handleReadAll);

    if (!socket.connected) {
      socket.connect();
    }

    return () => {
      window.removeEventListener("pointerdown", handleAudioUnlock);
      window.removeEventListener("keydown", handleAudioUnlock);
      socket.off("connect", handleConnectOrReconnect);
      socket.off("notification:new", handleNewNotification);
      socket.off("notification:read", handleNotificationRead);
      socket.off("notification:read_all", handleReadAll);
    };
  }, [enabled, currentUserId, queryClient]);
}

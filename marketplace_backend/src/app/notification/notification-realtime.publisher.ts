import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';
import {
  NotificationReferenceType,
  NotificationType,
} from 'src/shared/types/notification-type.enum';

export interface SerializedNotification {
  id: string;
  userId: string;
  title: string;
  body: string;
  type: NotificationType;
  referenceType: NotificationReferenceType | null;
  referenceId: string | null;
  readAt: string | null;
  isRead: boolean;
  createdAt: string;
  updatedAt: string;
}

export const notificationUserRoom = (userId: string) =>
  `notification_user_${userId}`;

@Injectable()
export class NotificationRealtimePublisher {
  private server: Server | null = null;

  attachServer(server: Server) {
    this.server = server;
  }

  emitNewNotification(
    userId: string,
    notification: SerializedNotification,
    unreadCount: number,
  ) {
    if (!this.server) return;

    this.server.to(notificationUserRoom(userId)).emit('notification:new', {
      notification,
      unreadCount,
    });
  }

  emitNotificationRead(
    userId: string,
    notificationId: string,
    readAt: string,
    unreadCount: number,
  ) {
    if (!this.server) return;

    this.server.to(notificationUserRoom(userId)).emit('notification:read', {
      notificationId,
      readAt,
      unreadCount,
    });
  }

  emitAllNotificationsRead(userId: string, readAt: string) {
    if (!this.server) return;

    this.server.to(notificationUserRoom(userId)).emit('notification:read_all', {
      readAt,
      unreadCount: 0,
    });
  }
}

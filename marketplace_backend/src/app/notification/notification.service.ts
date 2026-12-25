import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { PinoLogger } from 'nestjs-pino';
import { apiForbidden, apiNotFound } from 'src/shared/helpers/api-i18n';
import {
  type NotificationReferenceType,
  NotificationType,
} from 'src/shared/types/notification-type.enum';
import { toVnIsoString } from 'src/shared/utils/vn-time';
import { IsNull, Repository } from 'typeorm';
import { QueryNotificationsDto } from './dto/query-notifications.dto';
import { Notification } from './entities/notification.entity';
import {
  NotificationRealtimePublisher,
  SerializedNotification,
} from './notification-realtime.publisher';

export interface CreateNotificationInput {
  /** Truyền sẵn mã để gửi lại sau sự cố không tạo bản ghi thứ hai */
  id?: string;
  userId: string;
  title: string;
  body: string;
  type: NotificationType;
  referenceType?: NotificationReferenceType | null;
  referenceId?: string | null;
}

@Injectable()
export class NotificationService {
  constructor(
    @InjectRepository(Notification)
    private readonly notificationRepo: Repository<Notification>,
    private readonly realtimePublisher: NotificationRealtimePublisher,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(NotificationService.name);
  }

  serializeNotification(notification: Notification): SerializedNotification {
    return {
      id: notification.id,
      userId: notification.userId,
      title: notification.title,
      body: notification.body,
      type: notification.type,
      referenceType: notification.referenceType ?? null,
      referenceId: notification.referenceId ?? null,
      readAt: notification.readAt ? toVnIsoString(notification.readAt) : null,
      isRead: Boolean(notification.readAt),
      createdAt: toVnIsoString(notification.createdAt),
      updatedAt: toVnIsoString(notification.updatedAt),
    };
  }

  /**
   * Tạo bản ghi notification và đẩy realtime qua Socket.IO.
   * Luôn bọc try/catch + log qua Pino để lỗi thông báo KHÔNG làm rollback luồng nghiệp vụ chính.
   */
  async createNotification(
    input: CreateNotificationInput,
  ): Promise<SerializedNotification | null> {
    try {
      const saved = await this.notificationRepo.save(
        this.notificationRepo.create({
          ...(input.id ? { id: input.id } : {}),
          userId: input.userId,
          title: input.title.trim().slice(0, 200),
          body: input.body.trim(),
          type: input.type,
          referenceType: input.referenceType ?? null,
          referenceId: input.referenceId ?? null,
          readAt: null,
        }),
      );

      const serialized = this.serializeNotification(saved);
      const unreadCount = await this.countUnread(input.userId);
      this.realtimePublisher.emitNewNotification(
        input.userId,
        serialized,
        unreadCount,
      );

      return serialized;
    } catch (error: unknown) {
      this.logger.error({
        msg: 'notification.create_failed',
        userId: input.userId,
        type: input.type,
        referenceType: input.referenceType ?? null,
        referenceId: input.referenceId ?? null,
        error:
          error instanceof Error
            ? error.message
            : typeof error === 'string'
              ? error
              : 'Unknown error',
      });
      return null;
    }
  }

  async getMyNotifications(userId: string, query: QueryNotificationsDto) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(50, Number(query.limit) || 15));
    const skip = (page - 1) * limit;

    const qb = this.notificationRepo
      .createQueryBuilder('notification')
      .where('notification.userId = :userId', { userId });

    if (query.status === 'read') {
      qb.andWhere('notification.readAt IS NOT NULL');
    } else if (
      query.status === 'unread' ||
      (!query.status && query.unreadOnly)
    ) {
      qb.andWhere('notification.readAt IS NULL');
    }

    qb.orderBy('notification.createdAt', 'DESC')
      .addOrderBy('notification.id', 'DESC')
      .skip(skip)
      .take(limit);

    const [[items, total], unreadCount] = await Promise.all([
      qb.getManyAndCount(),
      this.countUnread(userId),
    ]);

    return {
      unreadCount,
      items: items.map((item) => this.serializeNotification(item)),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async markAsRead(userId: string, notificationId: string) {
    const notification = await this.notificationRepo.findOne({
      where: { id: notificationId },
    });

    if (!notification) {
      apiNotFound('errors.notification.notFound');
    }

    if (notification.userId !== userId) {
      apiForbidden('errors.notification.forbidden');
    }

    // Idempotent: nếu đã đọc trước đó thì giữ nguyên readAt hiện có
    let current = notification;
    if (!notification.readAt) {
      notification.readAt = new Date();
      current = await this.notificationRepo.save(notification);
    }

    const serialized = this.serializeNotification(current);
    const unreadCount = await this.countUnread(userId);
    if (serialized.readAt) {
      this.realtimePublisher.emitNotificationRead(
        userId,
        serialized.id,
        serialized.readAt,
        unreadCount,
      );
    }

    return {
      notification: serialized,
      unreadCount,
    };
  }

  async markAllAsRead(userId: string) {
    const now = new Date();
    const result = await this.notificationRepo.update(
      { userId, readAt: IsNull() },
      { readAt: now },
    );

    const readAtIso = toVnIsoString(now);
    this.realtimePublisher.emitAllNotificationsRead(userId, readAtIso);

    return {
      updatedCount: result.affected ?? 0,
      unreadCount: 0,
      readAt: readAtIso,
    };
  }

  async countUnread(userId: string): Promise<number> {
    return this.notificationRepo.count({
      where: { userId, readAt: IsNull() },
    });
  }
}

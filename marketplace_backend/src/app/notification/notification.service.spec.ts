import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { NotificationType } from 'src/shared/types/notification-type.enum';
import { Repository } from 'typeorm';
import { Notification } from './entities/notification.entity';
import { NotificationRealtimePublisher } from './notification-realtime.publisher';
import { NotificationService } from './notification.service';

describe('NotificationService', () => {
  const USER_ID = '01950000-0000-7000-8000-000000000001';
  const OTHER_USER_ID = '01950000-0000-7000-8000-000000000002';
  const NOTIF_ID = '01950000-0000-7000-8000-000000000010';
  const BOOKING_ID = '01950000-0000-7000-8000-000000000020';

  let notificationRepo: {
    create: jest.Mock;
    save: jest.Mock;
    findOne: jest.Mock;
    update: jest.Mock;
    count: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let realtimePublisher: {
    emitNewNotification: jest.Mock;
    emitNotificationRead: jest.Mock;
    emitAllNotificationsRead: jest.Mock;
  };
  let logger: {
    setContext: jest.Mock;
    error: jest.Mock;
  };
  let service: NotificationService;

  beforeEach(() => {
    notificationRepo = {
      create: jest.fn((v: Partial<Notification>) => v),
      save: jest.fn((v: Partial<Notification>) =>
        Promise.resolve({
          id: NOTIF_ID,
          createdAt: new Date('2026-11-28T10:00:00Z'),
          updatedAt: new Date('2026-11-28T10:00:00Z'),
          ...v,
        }),
      ),
      findOne: jest.fn(),
      update: jest.fn().mockResolvedValue({ affected: 2 }),
      count: jest.fn().mockResolvedValue(3),
      createQueryBuilder: jest.fn(),
    };

    realtimePublisher = {
      emitNewNotification: jest.fn(),
      emitNotificationRead: jest.fn(),
      emitAllNotificationsRead: jest.fn(),
    };

    logger = {
      setContext: jest.fn(),
      error: jest.fn(),
    };

    service = new NotificationService(
      notificationRepo as unknown as Repository<Notification>,
      realtimePublisher as unknown as NotificationRealtimePublisher,
      logger as unknown as PinoLogger,
    );
  });

  describe('createNotification() (S28.1)', () => {
    it('lưu bản ghi notification và đẩy realtime qua Socket.IO kèm unreadCount', async () => {
      notificationRepo.count.mockResolvedValue(1);

      const created = await service.createNotification({
        userId: USER_ID,
        title: 'Đơn #SV-001 đã được xác nhận',
        body: 'Thợ Minh đã xác nhận đơn của bạn',
        type: NotificationType.BOOKING,
        referenceType: 'BOOKING',
        referenceId: BOOKING_ID,
      });

      expect(created).toMatchObject({
        id: NOTIF_ID,
        userId: USER_ID,
        type: NotificationType.BOOKING,
        referenceType: 'BOOKING',
        referenceId: BOOKING_ID,
        isRead: false,
      });
      expect(realtimePublisher.emitNewNotification).toHaveBeenCalledWith(
        USER_ID,
        expect.objectContaining({ id: NOTIF_ID }),
        1,
      );
    });

    it('bắt lỗi nội bộ và log qua Pino khi lưu DB lỗi để không làm rollback luồng chính', async () => {
      notificationRepo.save.mockRejectedValueOnce(
        new Error('DB connection lost'),
      );

      const result = await service.createNotification({
        userId: USER_ID,
        title: 'Tin nhắn mới',
        body: 'Xin chào',
        type: NotificationType.MESSAGE,
        referenceType: 'CONVERSATION',
        referenceId: BOOKING_ID,
      });

      expect(result).toBeNull();
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({
          msg: 'notification.create_failed',
          userId: USER_ID,
        }),
      );
    });
  });

  describe('getMyNotifications() (S28.2)', () => {
    it('trả về danh sách thông báo của user sắp xếp createdAt DESC kèm unreadCount', async () => {
      const qb = {
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([
          [
            {
              id: NOTIF_ID,
              userId: USER_ID,
              title: 'Hồ sơ đã duyệt',
              body: 'Chúc mừng bạn',
              type: NotificationType.SYSTEM,
              referenceType: 'PROVIDER_PROFILE',
              referenceId: BOOKING_ID,
              readAt: null,
              createdAt: new Date('2026-11-28T10:00:00Z'),
              updatedAt: new Date('2026-11-28T10:00:00Z'),
            },
          ],
          1,
        ]),
      };
      notificationRepo.createQueryBuilder.mockReturnValue(qb);
      notificationRepo.count.mockResolvedValue(1);

      const res = await service.getMyNotifications(USER_ID, {
        page: 1,
        limit: 15,
        unreadOnly: true,
      });

      expect(qb.where).toHaveBeenCalledWith('notification.userId = :userId', {
        userId: USER_ID,
      });
      expect(qb.andWhere).toHaveBeenCalledWith('notification.readAt IS NULL');
      expect(qb.orderBy).toHaveBeenCalledWith('notification.createdAt', 'DESC');
      expect(res.unreadCount).toBe(1);
      expect(res.items).toHaveLength(1);
    });

    it('lọc thông báo đã đọc khi status là read', async () => {
      const readAt = new Date('2026-11-28T11:00:00Z');
      const qb = {
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([
          [
            {
              id: NOTIF_ID,
              userId: USER_ID,
              title: 'Đã xem',
              body: 'Nội dung đã đọc',
              type: NotificationType.BOOKING,
              referenceType: 'BOOKING',
              referenceId: BOOKING_ID,
              readAt,
              createdAt: new Date('2026-11-28T10:00:00Z'),
              updatedAt: readAt,
            },
          ],
          1,
        ]),
      };
      notificationRepo.createQueryBuilder.mockReturnValue(qb);
      notificationRepo.count.mockResolvedValue(0);

      const res = await service.getMyNotifications(USER_ID, {
        page: 1,
        limit: 15,
        status: 'read',
      });

      expect(qb.andWhere).toHaveBeenCalledWith(
        'notification.readAt IS NOT NULL',
      );
      expect(res.items[0]?.isRead).toBe(true);
    });
  });

  describe('markAsRead() & markAllAsRead() (S28.3)', () => {
    it('ném 404 nếu thông báo không tồn tại và 403 nếu không thuộc user hiện tại', async () => {
      notificationRepo.findOne.mockResolvedValueOnce(null);
      await expect(service.markAsRead(USER_ID, NOTIF_ID)).rejects.toThrow(
        NotFoundException,
      );

      notificationRepo.findOne.mockResolvedValueOnce({
        id: NOTIF_ID,
        userId: OTHER_USER_ID,
        readAt: null,
      });
      await expect(service.markAsRead(USER_ID, NOTIF_ID)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('đánh dấu đã đọc một thông báo theo tính chất idempotent', async () => {
      const existingReadAt = new Date('2026-11-28T09:00:00Z');
      notificationRepo.findOne.mockResolvedValueOnce({
        id: NOTIF_ID,
        userId: USER_ID,
        title: 'Test',
        body: 'Body',
        type: NotificationType.BOOKING,
        referenceType: 'BOOKING',
        referenceId: BOOKING_ID,
        readAt: existingReadAt,
        createdAt: new Date('2026-11-28T08:00:00Z'),
        updatedAt: existingReadAt,
      });
      notificationRepo.count.mockResolvedValueOnce(0);

      const res = await service.markAsRead(USER_ID, NOTIF_ID);
      expect(notificationRepo.save).not.toHaveBeenCalled();
      expect(res.notification.isRead).toBe(true);
      expect(res.unreadCount).toBe(0);
    });

    it('đánh dấu tất cả thông báo chưa đọc của user là đã đọc và phát sự kiện sync', async () => {
      const res = await service.markAllAsRead(USER_ID);
      expect(notificationRepo.update).toHaveBeenCalled();
      expect(res.updatedCount).toBe(2);
      expect(res.unreadCount).toBe(0);
      expect(realtimePublisher.emitAllNotificationsRead).toHaveBeenCalledWith(
        USER_ID,
        expect.any(String),
      );
    });
  });
});

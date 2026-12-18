import { BadRequestException } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { DataSource, Repository } from 'typeorm';
import { NotificationService } from '../notification/notification.service';
import { ProviderProfile } from '../provider/entities/provider-profile.entity';
import { User } from '../user/entities/user.entity';
import { CommissionService } from './commission.service';
import { CommissionPolicy } from './entities/commission-policy.entity';

describe('CommissionService', () => {
  let service: CommissionService;
  let policyRepo: jest.Mocked<Repository<CommissionPolicy>>;
  let providerRepo: jest.Mocked<Repository<ProviderProfile>>;
  let notificationService: jest.Mocked<
    Pick<NotificationService, 'createNotification'>
  >;
  let dataSource: { transaction: jest.Mock };

  beforeEach(() => {
    policyRepo = {
      findOne: jest.fn(),
      findAndCount: jest.fn(),
    } as unknown as jest.Mocked<Repository<CommissionPolicy>>;

    const qb = {
      innerJoin: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getRawMany: jest
        .fn()
        .mockResolvedValue([
          { userId: 'provider-user-1' },
          { userId: 'provider-user-2' },
        ]),
    };

    providerRepo = {
      createQueryBuilder: jest.fn().mockReturnValue(qb),
    } as unknown as jest.Mocked<Repository<ProviderProfile>>;

    notificationService = {
      createNotification: jest.fn().mockResolvedValue(null),
    };

    dataSource = {
      transaction: jest.fn(),
    };

    const logger = {
      setContext: jest.fn(),
      info: jest.fn(),
    } as unknown as PinoLogger;

    service = new CommissionService(
      dataSource as unknown as DataSource,
      policyRepo,
      providerRepo,
      notificationService as unknown as NotificationService,
      logger,
    );
  });

  it('trả về mặc định 10% nếu chưa có bản ghi chính sách hiệu lực', async () => {
    policyRepo.findOne.mockResolvedValueOnce(null);
    await expect(service.getActiveRate(new Date())).resolves.toBe(10);
  });

  it('chặn tỷ lệ ngoài khoảng 0 - 30%', async () => {
    const future = new Date(Date.now() + 8 * 24 * 60 * 60 * 1000).toISOString();
    await expect(
      service.publishPolicy('admin-1', {
        rate: 31,
        effectiveAt: future,
        reason: 'Tăng vượt giới hạn',
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.publishPolicy('admin-1', {
        rate: -1,
        effectiveAt: future,
        reason: 'Âm',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('chặn công bố nếu thời gian báo trước < 7 ngày hoặc thiếu lý do', async () => {
    const sixDaysLater = new Date(
      Date.now() + 6 * 24 * 60 * 60 * 1000,
    ).toISOString();
    await expect(
      service.publishPolicy('admin-1', {
        rate: 15,
        effectiveAt: sixDaysLater,
        reason: 'Thử nghiệm',
      }),
    ).rejects.toThrow(BadRequestException);

    const eightDaysLater = new Date(
      Date.now() + 8 * 24 * 60 * 60 * 1000,
    ).toISOString();
    await expect(
      service.publishPolicy('admin-1', {
        rate: 15,
        effectiveAt: eightDaysLater,
        reason: '   ',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('tạo phiên bản mới bất biến và gửi thông báo cho toàn bộ Thợ đã duyệt', async () => {
    const effectiveAt = new Date(Date.now() + 8 * 24 * 60 * 60 * 1000);
    const savedPolicy: CommissionPolicy = {
      id: 'policy-2',
      rate: 15,
      previousRate: 10,
      reason: 'Nâng cấp hạ tầng vận hành',
      effectiveAt,
      publishedAt: new Date(),
      publishedBy: 'admin-1',
      publishedByUser: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const txRepo = {
      findOne: jest.fn().mockResolvedValue({ rate: 10 }),
      create: jest.fn((v: Partial<CommissionPolicy>) => v),
      save: jest.fn().mockResolvedValue(savedPolicy),
    };
    dataSource.transaction.mockImplementation(
      (
        cb: (m: {
          getRepository: () => typeof txRepo;
        }) => Promise<CommissionPolicy>,
      ) => cb({ getRepository: () => txRepo }),
    );
    policyRepo.findOne.mockResolvedValue({
      ...savedPolicy,
      publishedByUser: { name: 'Admin Mẫu' } as User,
    });

    const result = await service.publishPolicy('admin-1', {
      rate: 15,
      effectiveAt: effectiveAt.toISOString(),
      reason: 'Nâng cấp hạ tầng vận hành',
    });

    expect(result.rate).toBe(15);
    expect(result.previousRate).toBe(10);
    expect(result.publishedByName).toBe('Admin Mẫu');
    expect(notificationService.createNotification).toHaveBeenCalledTimes(2);
    expect(notificationService.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'provider-user-1',
        title: expect.stringContaining('10% → 15%') as unknown,
        body: expect.stringContaining('Nâng cấp hạ tầng vận hành') as unknown,
      }),
    );
  });
});

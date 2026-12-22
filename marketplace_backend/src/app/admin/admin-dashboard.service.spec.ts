import { BadRequestException } from '@nestjs/common';
import { AdminDashboardService } from './admin-dashboard.service';

function makeQb(overrides: Partial<Record<string, jest.Mock>> = {}) {
  const qb: Record<string, jest.Mock> = {
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    innerJoin: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    groupBy: jest.fn().mockReturnThis(),
    getRawOne: jest.fn().mockResolvedValue(null),
    getRawMany: jest.fn().mockResolvedValue([]),
    getCount: jest.fn().mockResolvedValue(0),
    ...overrides,
  };
  return qb;
}

describe('AdminDashboardService', () => {
  it('resolvePeriod ném 400 nếu from > to hoặc custom thiếu ngày', () => {
    const service = new AdminDashboardService(
      { query: jest.fn().mockResolvedValue([]) } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    expect(() =>
      service.resolvePeriod({
        period: 'custom',
        from: '2026-12-20',
        to: '2026-12-10',
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      service.resolvePeriod({
        period: 'custom',
        from: '2026-12-10',
      }),
    ).toThrow(BadRequestException);
  });

  it('trả disputeRate = 0 khi không có booking trong kỳ lọc và tổng hợp đúng pending/KPI', async () => {
    const providerRepo = {
      count: jest.fn().mockResolvedValue(3),
      createQueryBuilder: jest.fn(() =>
        makeQb({ getCount: jest.fn().mockResolvedValue(8) }),
      ),
    };
    const reportRepo = {
      count: jest.fn().mockResolvedValue(2),
      createQueryBuilder: jest.fn(() =>
        makeQb({ getCount: jest.fn().mockResolvedValue(1) }),
      ),
    };
    const refundRepo = {
      count: jest.fn().mockResolvedValue(1),
    };
    const bookingRepo = {
      createQueryBuilder: jest.fn(() => makeQb()),
    };
    const paymentRepo = {
      createQueryBuilder: jest.fn(() =>
        makeQb({ getRawOne: jest.fn().mockResolvedValue({ total: '0' }) }),
      ),
    };
    const settlementRepo = {
      createQueryBuilder: jest.fn(() =>
        makeQb({
          getRawOne: jest.fn().mockResolvedValue({
            totalCommission: '50000',
            totalNet: '580000',
            totalGross: '630000',
            settledCount: '1',
          }),
        }),
      ),
    };
    const categoryRepo = {
      find: jest.fn().mockResolvedValue([]),
    };

    const service = new AdminDashboardService(
      {
        query: jest.fn((sql: string) =>
          Promise.resolve(sql.includes('booking_case') ? [{ count: 4 }] : []),
        ),
      } as never,
      providerRepo as never,
      reportRepo as never,
      refundRepo as never,
      bookingRepo as never,
      paymentRepo as never,
      settlementRepo as never,
      categoryRepo as never,
    );

    const pending = await service.getPendingTasks();
    expect(pending.pendingProviders).toBe(3);
    expect(pending.openReports).toBe(2);
    expect(pending.pendingRefunds).toBe(1);
    expect(pending.openCases).toBe(4);

    const kpi = await service.getKpi({
      period: '7d',
      chartGranularity: 'month',
    });
    expect(kpi.disputes.disputeRate).toBe(0);
    expect(kpi.settlements.totalPlatformCommission).toBe(50000);
    expect(kpi.settlements.totalProviderNetSettlement).toBe(580000);
    expect(kpi.commissionChart).toHaveLength(12);
    expect(kpi.trend7d).toHaveLength(7);
    expect(kpi.trend30d).toHaveLength(4);
  });
});

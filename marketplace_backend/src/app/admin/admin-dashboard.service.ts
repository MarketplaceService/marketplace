import {
  blockingRefundSql,
  openHoldSql,
} from 'src/app/booking/lifecycle/booking-case';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Booking } from 'src/app/booking/entities/booking.entity';
import { PaymentRefund } from 'src/app/payment/entities/payment-refund.entity';
import { Payment } from 'src/app/payment/entities/payment.entity';
import { ProviderSettlement } from 'src/app/payment/entities/provider-settlement.entity';
import { ProviderProfile } from 'src/app/provider/entities/provider-profile.entity';
import { Report } from 'src/app/report/entities/report.entity';
import { ServiceCategory } from 'src/app/service/entities/service-category.entity';
import { apiBadRequest } from 'src/shared/helpers/api-i18n';
import { BookingStatus } from 'src/shared/types/booking-status.enum';
import { PaymentMethod } from 'src/shared/types/payment-method.enum';
import { PaymentStatus } from 'src/shared/types/payment-status.enum';
import { RefundRequestStatus } from 'src/shared/types/refund-request-status.enum';
import { ReportStatus } from 'src/shared/types/report-status.enum';
import { VerificationStatus } from 'src/shared/types/verification-status.enum';
import {
  addDays,
  isValidDateOnly,
  todayInVietnam,
  vnDateTime,
} from 'src/shared/utils/vn-time';
import { DataSource, In, IsNull, Not, Repository } from 'typeorm';
import { AdminKpiQueryDto } from './dto/admin-dashboard.dto';

const COMPLETED_AT_EXPR = `COALESCE(booking.completed_at, (SELECT MIN(h.created_at) FROM booking_status_history h WHERE h.booking_id = booking.id AND h.new_status = 'COMPLETED'), booking.updated_at)`;

/** Tiền của đơn đã hủy, bị từ chối hoặc đã duyệt hoàn không phải doanh thu, dù giao dịch vẫn ghi là đã thu */
const REVENUE_PAYMENT_SQL = `EXISTS (SELECT 1 FROM booking rb WHERE rb.id = payment.booking_id
    AND rb.status NOT IN ('CANCELLED', 'REJECTED'))
  AND NOT EXISTS (SELECT 1 FROM payment_refund rr WHERE rr.payment_id = payment.id
    AND rr.status = 'approved_simulated')`;

export interface ResolvedPeriod {
  key: string;
  fromDate: string;
  toDate: string;
  start: Date;
  end: Date;
  prevStart: Date;
  prevEnd: Date;
  label: string;
}

@Injectable()
export class AdminDashboardService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(ProviderProfile)
    private readonly providerRepo: Repository<ProviderProfile>,
    @InjectRepository(Report)
    private readonly reportRepo: Repository<Report>,
    @InjectRepository(PaymentRefund)
    private readonly refundRepo: Repository<PaymentRefund>,
    @InjectRepository(Booking)
    private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(Payment)
    private readonly paymentRepo: Repository<Payment>,
    @InjectRepository(ProviderSettlement)
    private readonly settlementRepo: Repository<ProviderSettlement>,
    @InjectRepository(ServiceCategory)
    private readonly categoryRepo: Repository<ServiceCategory>,
  ) {}

  async getPendingTasks() {
    const [
      pendingProviders,
      openReports,
      openBookingDisputes,
      openProviderReports,
      pendingRefunds,
      eligibleSettlements,
      [{ count: openCases }],
    ] = await Promise.all([
      this.providerRepo.count({
        where: { verificationStatus: VerificationStatus.PENDING },
      }),
      this.reportRepo.count({
        where: { status: In([ReportStatus.OPEN, ReportStatus.REVIEWING]) },
      }),
      this.reportRepo.count({
        where: {
          status: In([ReportStatus.OPEN, ReportStatus.REVIEWING]),
          bookingId: Not(IsNull()),
        },
      }),
      this.reportRepo.count({
        where: {
          status: In([ReportStatus.OPEN, ReportStatus.REVIEWING]),
          bookingId: IsNull(),
        },
      }),
      this.refundRepo.count({
        where: { status: RefundRequestStatus.REQUESTED },
      }),
      this.bookingRepo
        .createQueryBuilder('booking')
        .innerJoin(
          Payment,
          'payment',
          'payment.booking_id = booking.id AND payment.status = :paid AND payment.payment_method = :online AND payment.manual_review_required = false',
          { paid: PaymentStatus.COMPLETED, online: PaymentMethod.PAYOS },
        )
        .where('booking.status = :completed', {
          completed: BookingStatus.COMPLETED,
        })
        .andWhere(
          'NOT EXISTS (SELECT 1 FROM provider_settlement s WHERE s.booking_id = booking.id)',
        )
        .andWhere(`NOT ${blockingRefundSql('booking.id', 'payment.id')}`)
        .andWhere(`NOT ${openHoldSql('booking.id')}`)
        .getCount(),
      this.dataSource.query<{ count: number }[]>(
        "SELECT count(*)::int AS count FROM booking_case WHERE status='OPEN'",
      ),
    ]);

    return {
      pendingProviders,
      openReports,
      openBookingDisputes,
      openProviderReports,
      pendingRefunds,
      eligibleSettlements,
      openCases,
      totalPendingTasks:
        pendingProviders +
        openReports +
        pendingRefunds +
        eligibleSettlements +
        openCases,
    };
  }

  async getKpi(query: AdminKpiQueryDto) {
    const resolved = this.resolvePeriod(query);
    const granularity = query.chartGranularity ?? 'day';

    const [
      currentRevenue,
      previousRevenue,
      bookingStatusRows,
      avgHandlingRow,
      activeProvidersCount,
      onlineProvidersCount,
      pendingProvidersCount,
      openReportsCount,
      bookingReportsInPeriod,
      settlementAgg,
      [codAgg],
      codBuckets,
      trend7d,
      trend30d,
      commissionChart,
      categoryBreakdown,
    ] = await Promise.all([
      this.sumRevenueInRange(resolved.start, resolved.end),
      this.sumRevenueInRange(resolved.prevStart, resolved.prevEnd),
      this.bookingRepo
        .createQueryBuilder('booking')
        .select('booking.status', 'status')
        .addSelect('COUNT(*)', 'count')
        .where('booking.createdAt >= :start', { start: resolved.start })
        .andWhere('booking.createdAt < :end', { end: resolved.end })
        .groupBy('booking.status')
        .getRawMany<{ status: BookingStatus; count: string }>(),
      this.bookingRepo
        .createQueryBuilder('booking')
        .select(
          `AVG(EXTRACT(EPOCH FROM (${COMPLETED_AT_EXPR} - booking.created_at)) / 60)`,
          'avg_minutes',
        )
        .where('booking.status = :completed', {
          completed: BookingStatus.COMPLETED,
        })
        .andWhere('booking.createdAt >= :start', { start: resolved.start })
        .andWhere('booking.createdAt < :end', { end: resolved.end })
        .getRawOne<{ avg_minutes: string | null }>(),
      this.providerRepo
        .createQueryBuilder('provider')
        .innerJoin('provider.user', 'user')
        .where('provider.verificationStatus = :approved', {
          approved: VerificationStatus.APPROVED,
        })
        .andWhere('user.deletedAt IS NULL')
        .getCount(),
      this.providerRepo
        .createQueryBuilder('provider')
        .innerJoin('provider.user', 'user')
        .where('provider.verificationStatus = :approved', {
          approved: VerificationStatus.APPROVED,
        })
        .andWhere('provider.isOnline = true')
        .andWhere('user.deletedAt IS NULL')
        .getCount(),
      this.providerRepo.count({
        where: { verificationStatus: VerificationStatus.PENDING },
      }),
      this.reportRepo.count({
        where: { status: In([ReportStatus.OPEN, ReportStatus.REVIEWING]) },
      }),
      this.reportRepo
        .createQueryBuilder('report')
        .where('report.bookingId IS NOT NULL')
        .andWhere('report.createdAt >= :start', { start: resolved.start })
        .andWhere('report.createdAt < :end', { end: resolved.end })
        .getCount(),
      this.settlementRepo
        .createQueryBuilder('s')
        .select('COALESCE(SUM(s.commissionAmount), 0)', 'totalCommission')
        .addSelect('COALESCE(SUM(s.netAmount), 0)', 'totalNet')
        .addSelect('COALESCE(SUM(s.grossAmount), 0)', 'totalGross')
        .addSelect('COUNT(*)', 'settledCount')
        .where('s.createdAt >= :start', { start: resolved.start })
        .andWhere('s.createdAt < :end', { end: resolved.end })
        .getRawOne<{
          totalCommission: string;
          totalNet: string;
          totalGross: string;
          settledCount: string;
        }>(),
      this.dataSource.query<{ total: number }[]>(
        'SELECT coalesce(sum(cod_collected),0)::float8 AS total FROM wallet_entry WHERE created_at >= $1 AND created_at < $2',
        [resolved.start, resolved.end],
      ),
      this.dataSource.query<{ bucket: string; total: number }[]>(
        `SELECT to_char(created_at AT TIME ZONE 'Asia/Ho_Chi_Minh',$1) AS bucket,
        sum(cod_collected)::float8 AS total FROM wallet_entry WHERE cod_collected<>0 GROUP BY 1`,
        [{ day: 'YYYY-MM-DD', month: 'YYYY-MM', year: 'YYYY' }[granularity]],
      ),
      this.buildDailyTrend(7),
      this.buildWeeklyTrend30d(),
      this.buildCommissionChart(granularity, resolved),
      this.buildCategoryBreakdown(resolved.start, resolved.end),
    ]);

    const statusCounts = new Map<BookingStatus, number>();
    for (const row of bookingStatusRows) {
      statusCounts.set(row.status, Number(row.count) || 0);
    }

    const completed = statusCounts.get(BookingStatus.COMPLETED) ?? 0;
    const inProgress =
      (statusCounts.get(BookingStatus.CONFIRMED) ?? 0) +
      (statusCounts.get(BookingStatus.IN_PROGRESS) ?? 0);
    const pending = statusCounts.get(BookingStatus.PENDING) ?? 0;
    const cancelled =
      (statusCounts.get(BookingStatus.CANCELLED) ?? 0) +
      (statusCounts.get(BookingStatus.REJECTED) ?? 0);
    const totalBookings = completed + inProgress + pending + cancelled;

    const completionRate =
      totalBookings > 0
        ? Number(((completed / totalBookings) * 100).toFixed(1))
        : 0;
    const disputeRate =
      totalBookings > 0
        ? Number(((bookingReportsInPeriod / totalBookings) * 100).toFixed(2))
        : 0;

    const growthPercent =
      previousRevenue > 0
        ? Number(
            (
              ((currentRevenue - previousRevenue) / previousRevenue) *
              100
            ).toFixed(1),
          )
        : currentRevenue > 0
          ? 100
          : 0;

    return {
      period: {
        key: resolved.key,
        from: resolved.fromDate,
        to: resolved.toDate,
        label: resolved.label,
      },
      revenue: {
        totalTransactionValue: currentRevenue,
        previousPeriodValue: previousRevenue,
        growthPercent,
      },
      bookings: {
        total: totalBookings,
        completed,
        inProgress,
        pending,
        cancelled,
        completionRate,
        avgHandlingMinutes: Math.round(
          Number(avgHandlingRow?.avg_minutes ?? 0) || 0,
        ),
      },
      providers: {
        activeCount: activeProvidersCount,
        onlineCount: onlineProvidersCount,
        pendingCount: pendingProvidersCount,
      },
      disputes: {
        openCount: openReportsCount,
        totalBookingReportsInPeriod: bookingReportsInPeriod,
        totalBookingsInPeriod: totalBookings,
        disputeRate,
      },
      settlements: {
        codCommission: codAgg?.total ?? 0,
        payosCommission: Number(settlementAgg?.totalCommission ?? 0),
        totalPlatformCommission: Math.round(
          Number(settlementAgg?.totalCommission ?? 0) + (codAgg?.total ?? 0),
        ),
        totalProviderNetSettlement: Math.round(
          Number(settlementAgg?.totalNet ?? 0),
        ),
        totalGrossSettlement: Math.round(
          Number(settlementAgg?.totalGross ?? 0),
        ),
        settledCount: Number(settlementAgg?.settledCount ?? 0),
      },
      trend7d,
      trend30d,
      commissionChartGranularity: granularity,
      commissionChart: commissionChart.map((point) => ({
        ...point,
        commissionAmount:
          point.commissionAmount +
          (codBuckets.find((row) => row.bucket === point.key)?.total ?? 0),
      })),
      categoryBreakdown,
    };
  }

  resolvePeriod(query: AdminKpiQueryDto): ResolvedPeriod {
    const today = todayInVietnam();
    const period = query.period ?? '30d';

    let fromDate = addDays(today, -29);
    let toDate = today;
    let label = '30 ngày qua';

    if (query.from || query.to || period === 'custom') {
      if (!query.from || !query.to) {
        apiBadRequest('errors.admin.invalidDateRange');
      }
      if (!isValidDateOnly(query.from) || !isValidDateOnly(query.to)) {
        apiBadRequest('errors.admin.invalidDateRange');
      }
      if (query.from > query.to) {
        apiBadRequest('errors.admin.invalidDateRange');
      }
      fromDate = query.from;
      toDate = query.to;
      label = `${fromDate} → ${toDate}`;
    } else if (period === 'today') {
      fromDate = today;
      toDate = today;
      label = 'Hôm nay';
    } else if (period === '7d') {
      fromDate = addDays(today, -6);
      toDate = today;
      label = '7 ngày qua';
    } else if (period === 'month') {
      fromDate = `${today.slice(0, 7)}-01`;
      toDate = today;
      label = `Tháng ${today.slice(5, 7)}/${today.slice(0, 4)}`;
    } else if (period === 'year') {
      fromDate = `${today.slice(0, 4)}-01-01`;
      toDate = today;
      label = `Năm ${today.slice(0, 4)}`;
    }

    const start = vnDateTime(fromDate, '00:00');
    const end = vnDateTime(addDays(toDate, 1), '00:00');
    const spanMs = Math.max(
      24 * 60 * 60 * 1000,
      end.getTime() - start.getTime(),
    );
    const prevEnd = new Date(start.getTime());
    const prevStart = new Date(start.getTime() - spanMs);

    return {
      key: period,
      fromDate,
      toDate,
      start,
      end,
      prevStart,
      prevEnd,
      label,
    };
  }

  private async sumRevenueInRange(start: Date, end: Date): Promise<number> {
    const paymentTsExpr = 'COALESCE(payment.paid_at, payment.updated_at)';
    const [paidRow, fallbackRow] = await Promise.all([
      this.paymentRepo
        .createQueryBuilder('payment')
        .select('COALESCE(SUM(payment.amount), 0)', 'total')
        .where('payment.status = :status', { status: PaymentStatus.COMPLETED })
        .andWhere('payment.manualReviewRequired = false')
        .andWhere(REVENUE_PAYMENT_SQL)
        .andWhere(`${paymentTsExpr} >= :start`, { start })
        .andWhere(`${paymentTsExpr} < :end`, { end })
        .getRawOne<{ total: string }>(),
      this.bookingRepo
        .createQueryBuilder('booking')
        .select('COALESCE(SUM(booking.totalPrice), 0)', 'total')
        .where('booking.status = :completed', {
          completed: BookingStatus.COMPLETED,
        })
        .andWhere(`${COMPLETED_AT_EXPR} >= :start`, { start })
        .andWhere(`${COMPLETED_AT_EXPR} < :end`, { end })
        .andWhere(
          // Chỉ đơn cũ chưa có giao dịch. Khoản COD chưa được xác nhận không tính là đã thu
          'NOT EXISTS (SELECT 1 FROM payment p WHERE p.booking_id = booking.id)',
        )
        .getRawOne<{ total: string }>(),
    ]);

    return Math.round(
      (Number(paidRow?.total ?? 0) || 0) +
        (Number(fallbackRow?.total ?? 0) || 0),
    );
  }

  private async buildDailyTrend(days: number) {
    const today = todayInVietnam();
    const dates: string[] = [];
    for (let i = days - 1; i >= 0; i -= 1) {
      dates.push(addDays(today, -i));
    }
    const start = vnDateTime(dates[0], '00:00');
    const end = vnDateTime(addDays(today, 1), '00:00');

    const [bookingRows, paymentRows] = await Promise.all([
      this.bookingRepo
        .createQueryBuilder('booking')
        .select(
          `to_char(booking.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD')`,
          'day',
        )
        .addSelect('COUNT(*)', 'count')
        .where('booking.createdAt >= :start', { start })
        .andWhere('booking.createdAt < :end', { end })
        .groupBy(
          `to_char(booking.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD')`,
        )
        .getRawMany<{ day: string; count: string }>(),
      this.paymentRepo
        .createQueryBuilder('payment')
        .select(
          `to_char(COALESCE(payment.paid_at, payment.updated_at) AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD')`,
          'day',
        )
        .addSelect('COALESCE(SUM(payment.amount), 0)', 'revenue')
        .where('payment.status = :status', { status: PaymentStatus.COMPLETED })
        .andWhere('payment.manualReviewRequired = false')
        .andWhere(REVENUE_PAYMENT_SQL)
        .andWhere('COALESCE(payment.paid_at, payment.updated_at) >= :start', {
          start,
        })
        .andWhere('COALESCE(payment.paid_at, payment.updated_at) < :end', {
          end,
        })
        .groupBy(
          `to_char(COALESCE(payment.paid_at, payment.updated_at) AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD')`,
        )
        .getRawMany<{ day: string; revenue: string }>(),
    ]);

    const countMap = new Map(
      bookingRows.map((r) => [r.day, Number(r.count) || 0]),
    );
    const revMap = new Map(
      paymentRows.map((r) => [r.day, Math.round(Number(r.revenue) || 0)]),
    );

    const dowLabels = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
    return dates.map((d) => {
      const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
      const shortDate = `${d.slice(8, 10)}/${d.slice(5, 7)}`;
      return {
        key: d,
        label:
          d === today
            ? `${dowLabels[dow]} (nay)`
            : `${dowLabels[dow]} ${shortDate}`,
        revenue: revMap.get(d) ?? 0,
        bookingCount: countMap.get(d) ?? 0,
      };
    });
  }

  private async buildWeeklyTrend30d() {
    const today = todayInVietnam();
    const weeks = [3, 2, 1, 0].map((idx) => {
      const endDate = addDays(today, -idx * 7);
      const startDate = addDays(endDate, -6);
      return {
        key: `${startDate}_${endDate}`,
        label: `Tuần ${4 - idx}`,
        start: vnDateTime(startDate, '00:00'),
        end: vnDateTime(addDays(endDate, 1), '00:00'),
      };
    });

    const results = await Promise.all(
      weeks.map(async (w) => {
        const [revenue, bookingCount] = await Promise.all([
          this.sumRevenueInRange(w.start, w.end),
          this.bookingRepo
            .createQueryBuilder('booking')
            .where('booking.createdAt >= :start', { start: w.start })
            .andWhere('booking.createdAt < :end', { end: w.end })
            .getCount(),
        ]);
        return {
          key: w.key,
          label: w.label,
          revenue,
          bookingCount,
        };
      }),
    );

    return results;
  }

  private async buildCommissionChart(
    granularity: 'day' | 'month' | 'year',
    resolved: ResolvedPeriod,
  ) {
    const today = todayInVietnam();
    if (granularity === 'day') {
      const dates: string[] = [];
      for (let i = 13; i >= 0; i -= 1) {
        dates.push(addDays(today, -i));
      }
      const start = vnDateTime(dates[0], '00:00');
      const end = vnDateTime(addDays(today, 1), '00:00');
      const rows = await this.settlementRepo
        .createQueryBuilder('s')
        .select(
          `to_char(s.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD')`,
          'bucket',
        )
        .addSelect('COALESCE(SUM(s.commissionAmount), 0)', 'commission')
        .addSelect('COALESCE(SUM(s.netAmount), 0)', 'net')
        .addSelect('COUNT(*)', 'count')
        .where('s.createdAt >= :start', { start })
        .andWhere('s.createdAt < :end', { end })
        .groupBy(
          `to_char(s.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD')`,
        )
        .getRawMany<{
          bucket: string;
          commission: string;
          net: string;
          count: string;
        }>();

      const map = new Map(rows.map((r) => [r.bucket, r]));
      return dates.map((d) => {
        const hit = map.get(d);
        return {
          key: d,
          label: `${d.slice(8, 10)}/${d.slice(5, 7)}`,
          commissionAmount: Math.round(Number(hit?.commission ?? 0)),
          netSettlementAmount: Math.round(Number(hit?.net ?? 0)),
          settledCount: Number(hit?.count ?? 0),
        };
      });
    }

    if (granularity === 'month') {
      const [yStr, mStr] = today.slice(0, 7).split('-');
      const curY = Number(yStr);
      const curM = Number(mStr) - 1;
      const months: string[] = [];
      for (let i = 11; i >= 0; i -= 1) {
        const d = new Date(Date.UTC(curY, curM - i, 1));
        months.push(
          `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`,
        );
      }
      const start = vnDateTime(`${months[0]}-01`, '00:00');
      const end =
        resolved.end > vnDateTime(addDays(today, 1), '00:00')
          ? resolved.end
          : vnDateTime(addDays(today, 1), '00:00');

      const rows = await this.settlementRepo
        .createQueryBuilder('s')
        .select(
          `to_char(s.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM')`,
          'bucket',
        )
        .addSelect('COALESCE(SUM(s.commissionAmount), 0)', 'commission')
        .addSelect('COALESCE(SUM(s.netAmount), 0)', 'net')
        .addSelect('COUNT(*)', 'count')
        .where('s.createdAt >= :start', { start })
        .andWhere('s.createdAt < :end', { end })
        .groupBy(
          `to_char(s.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM')`,
        )
        .getRawMany<{
          bucket: string;
          commission: string;
          net: string;
          count: string;
        }>();

      const map = new Map(rows.map((r) => [r.bucket, r]));
      return months.map((m) => {
        const hit = map.get(m);
        return {
          key: m,
          label: `T${Number(m.slice(5, 7))}/${m.slice(2, 4)}`,
          commissionAmount: Math.round(Number(hit?.commission ?? 0)),
          netSettlementAmount: Math.round(Number(hit?.net ?? 0)),
          settledCount: Number(hit?.count ?? 0),
        };
      });
    }

    const currentYear = Number(today.slice(0, 4));
    const years = [currentYear - 2, currentYear - 1, currentYear].map(String);
    const start = vnDateTime(`${years[0]}-01-01`, '00:00');

    const rows = await this.settlementRepo
      .createQueryBuilder('s')
      .select(
        `to_char(s.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY')`,
        'bucket',
      )
      .addSelect('COALESCE(SUM(s.commissionAmount), 0)', 'commission')
      .addSelect('COALESCE(SUM(s.netAmount), 0)', 'net')
      .addSelect('COUNT(*)', 'count')
      .where('s.createdAt >= :start', { start })
      .groupBy(`to_char(s.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY')`)
      .getRawMany<{
        bucket: string;
        commission: string;
        net: string;
        count: string;
      }>();

    const map = new Map(rows.map((r) => [r.bucket, r]));
    return years.map((y) => {
      const hit = map.get(y);
      return {
        key: y,
        label: y,
        commissionAmount: Math.round(Number(hit?.commission ?? 0)),
        netSettlementAmount: Math.round(Number(hit?.net ?? 0)),
        settledCount: Number(hit?.count ?? 0),
      };
    });
  }

  private async buildCategoryBreakdown(start: Date, end: Date) {
    const rootCategories = await this.categoryRepo.find({
      where: { parentId: IsNull() },
      order: { name: 'ASC' },
    });

    if (rootCategories.length === 0) return [];

    const rows = await this.dataSource.query<
      Array<{ root_category_id: string; booking_count: string }>
    >(
      `
      SELECT
        COALESCE(cat.parent_id, cat.id) AS root_category_id,
        COUNT(b.id) AS booking_count
      FROM booking b
      INNER JOIN service s ON s.id = b.service_id
      INNER JOIN service_category cat ON cat.id = s.category_id
      WHERE b.created_at >= $1 AND b.created_at < $2
      GROUP BY COALESCE(cat.parent_id, cat.id)
      `,
      [start, end],
    );

    const countByRoot = new Map(
      rows.map((r) => [r.root_category_id, Number(r.booking_count) || 0]),
    );
    const total = Array.from(countByRoot.values()).reduce((a, b) => a + b, 0);

    return rootCategories
      .map((cat) => {
        const bookingCount = countByRoot.get(cat.id) ?? 0;
        const percentage =
          total > 0 ? Math.round((bookingCount / total) * 100) : 0;
        return {
          id: cat.id,
          slug: cat.slug,
          name: cat.name,
          bookingCount,
          percentage,
        };
      })
      .sort((a, b) => b.bookingCount - a.bookingCount);
  }
}

import { Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { PinoLogger } from 'nestjs-pino';
import { NotificationService } from 'src/app/notification/notification.service';
import { ProviderProfile } from 'src/app/provider/entities/provider-profile.entity';
import { apiBadRequest } from 'src/shared/helpers/api-i18n';
import { NotificationType } from 'src/shared/types/notification-type.enum';
import { VerificationStatus } from 'src/shared/types/verification-status.enum';
import { toVnIsoString } from 'src/shared/utils/vn-time';
import {
  DataSource,
  EntityManager,
  LessThanOrEqual,
  MoreThan,
  Repository,
} from 'typeorm';
import {
  DEFAULT_COMMISSION_RATE,
  MAX_COMMISSION_RATE,
  MIN_COMMISSION_NOTICE_DAYS,
  MIN_COMMISSION_RATE,
} from './commission-calculator';
import { CreateCommissionPolicyDto } from './dto/create-commission-policy.dto';
import { QueryCommissionHistoryDto } from './dto/query-commission-history.dto';
import { CommissionPolicy } from './entities/commission-policy.entity';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface CommissionPolicyView {
  id: string;
  rate: number;
  previousRate: number | null;
  reason: string;
  effectiveAt: string;
  publishedAt: string;
  publishedBy: string | null;
  publishedByName: string | null;
  isActive: boolean;
}

export interface CommissionPolicyOverview {
  currentPolicy: CommissionPolicyView;
  upcomingPolicy: CommissionPolicyView | null;
  minNoticeDays: number;
}

function formatVnDateTimeLabel(date: Date): string {
  const vn = toVnIsoString(date);
  const [datePart, timePart] = vn.split('T');
  const [year, month, day] = datePart.split('-');
  return `${timePart.slice(0, 5)} ${day}/${month}/${year}`;
}

@Injectable()
export class CommissionService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(CommissionPolicy)
    private readonly policyRepo: Repository<CommissionPolicy>,
    @InjectRepository(ProviderProfile)
    private readonly providerRepo: Repository<ProviderProfile>,
    @Optional()
    private readonly notificationService: NotificationService | null,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(CommissionService.name);
  }

  /**
   * Lấy tỷ lệ hoa hồng đang có hiệu lực tại thời điểm `at`.
   * Dùng khi tạo booking mới để chốt tỷ lệ bất biến cho đơn đó.
   */
  async getActiveRate(
    at: Date = new Date(),
    manager?: EntityManager,
  ): Promise<number> {
    const repo = manager
      ? manager.getRepository(CommissionPolicy)
      : this.policyRepo;

    const active = await repo.findOne({
      where: { effectiveAt: LessThanOrEqual(at) },
      order: { effectiveAt: 'DESC', publishedAt: 'DESC' },
    });

    if (!active) return DEFAULT_COMMISSION_RATE;
    return Number(active.rate);
  }

  async getPolicyOverview(): Promise<CommissionPolicyOverview> {
    const now = new Date();
    const [active, upcoming] = await Promise.all([
      this.policyRepo.findOne({
        where: { effectiveAt: LessThanOrEqual(now) },
        relations: { publishedByUser: true },
        order: { effectiveAt: 'DESC', publishedAt: 'DESC' },
      }),
      this.policyRepo.findOne({
        where: { effectiveAt: MoreThan(now) },
        relations: { publishedByUser: true },
        order: { effectiveAt: 'ASC', publishedAt: 'DESC' },
      }),
    ]);

    const currentPolicy: CommissionPolicyView = active
      ? this.toView(active, true)
      : {
          id: 'default',
          rate: DEFAULT_COMMISSION_RATE,
          previousRate: null,
          reason: 'Chính sách hoa hồng mặc định của nền tảng Servigo',
          effectiveAt: toVnIsoString(now),
          publishedAt: toVnIsoString(now),
          publishedBy: null,
          publishedByName: null,
          isActive: true,
        };

    return {
      currentPolicy,
      upcomingPolicy: upcoming ? this.toView(upcoming, false) : null,
      minNoticeDays: MIN_COMMISSION_NOTICE_DAYS,
    };
  }

  async listHistory(query: QueryCommissionHistoryDto) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(50, Number(query.limit) || 10));
    const skip = (page - 1) * limit;

    const now = new Date();
    const [overview, [rows, total]] = await Promise.all([
      this.getPolicyOverview(),
      this.policyRepo.findAndCount({
        relations: { publishedByUser: true },
        order: { publishedAt: 'DESC', createdAt: 'DESC' },
        skip,
        take: limit,
      }),
    ]);

    const activeId = overview.currentPolicy.id;
    return {
      currentPolicy: overview.currentPolicy,
      upcomingPolicy: overview.upcomingPolicy,
      minNoticeDays: MIN_COMMISSION_NOTICE_DAYS,
      history: {
        items: rows.map((row) =>
          this.toView(row, row.id === activeId && row.effectiveAt <= now),
        ),
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  /**
   * Admin công bố phiên bản chính sách hoa hồng mới (S31.6):
   * - Tỷ lệ phải từ 0% đến 30%.
   * - Bắt buộc có lý do.
   * - Chỉ có hiệu lực sau ít nhất 7 ngày kể từ lúc công bố.
   * - Luôn tạo phiên bản mới, không sửa/xóa lịch sử cũ; gửi thông báo cho toàn bộ Thợ.
   */
  async publishPolicy(
    adminUserId: string,
    dto: CreateCommissionPolicyDto,
  ): Promise<CommissionPolicyView> {
    const rate = Math.round(Number(dto.rate) * 100) / 100;
    if (
      !Number.isFinite(rate) ||
      rate < MIN_COMMISSION_RATE ||
      rate > MAX_COMMISSION_RATE
    ) {
      apiBadRequest('errors.commission.invalidRate');
    }

    const reason = dto.reason?.trim() ?? '';
    if (!reason) {
      apiBadRequest('errors.commission.reasonRequired');
    }

    const effectiveAt = new Date(dto.effectiveAt);
    const now = new Date();
    if (Number.isNaN(effectiveAt.getTime())) {
      apiBadRequest('errors.commission.invalidEffectiveAt');
    }

    const minEffectiveTime =
      now.getTime() + MIN_COMMISSION_NOTICE_DAYS * DAY_MS;
    if (effectiveAt.getTime() < minEffectiveTime) {
      apiBadRequest('errors.commission.noticePeriodTooShort');
    }

    const saved = await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(CommissionPolicy);
      const current = await repo.findOne({
        where: { effectiveAt: LessThanOrEqual(now) },
        order: { effectiveAt: 'DESC', publishedAt: 'DESC' },
      });

      const previousRate = current
        ? Number(current.rate)
        : DEFAULT_COMMISSION_RATE;

      const created = repo.create({
        rate,
        previousRate,
        reason,
        effectiveAt,
        publishedAt: now,
        publishedBy: adminUserId,
      });

      return repo.save(created);
    });

    this.logger.info({
      msg: 'commission_policy.published',
      policyId: saved.id,
      previousRate: saved.previousRate,
      rate: saved.rate,
      effectiveAt: saved.effectiveAt.toISOString(),
      publishedBy: adminUserId,
    });

    await this.notifyApprovedProviders(saved);

    const withUser = await this.policyRepo.findOne({
      where: { id: saved.id },
      relations: { publishedByUser: true },
    });

    return this.toView(withUser ?? saved, false);
  }

  private async notifyApprovedProviders(policy: CommissionPolicy) {
    if (!this.notificationService) return;

    const providers = await this.providerRepo
      .createQueryBuilder('provider')
      .innerJoin('provider.user', 'user')
      .select('provider.userId', 'userId')
      .where('provider.verificationStatus = :status', {
        status: VerificationStatus.APPROVED,
      })
      .andWhere('user.deletedAt IS NULL')
      .getRawMany<{ userId: string }>();

    const oldRateText =
      policy.previousRate !== null
        ? `${Number(policy.previousRate)}%`
        : `${DEFAULT_COMMISSION_RATE}%`;
    const newRateText = `${Number(policy.rate)}%`;
    const effectiveLabel = formatVnDateTimeLabel(policy.effectiveAt);
    const title = `Thông báo thay đổi hoa hồng nền tảng (${oldRateText} → ${newRateText})`;
    const body = `Tỷ lệ hoa hồng nền tảng sẽ thay đổi từ ${oldRateText} thành ${newRateText}, áp dụng từ ${effectiveLabel}. Lý do: ${policy.reason}`;

    for (const row of providers) {
      await this.notificationService.createNotification({
        userId: row.userId,
        title,
        body,
        type: NotificationType.SYSTEM,
        referenceType: null,
        referenceId: policy.id,
      });
    }
  }

  private toView(
    row: CommissionPolicy,
    isActive: boolean,
  ): CommissionPolicyView {
    return {
      id: row.id,
      rate: Number(row.rate),
      previousRate: row.previousRate !== null ? Number(row.previousRate) : null,
      reason: row.reason,
      effectiveAt: toVnIsoString(row.effectiveAt),
      publishedAt: toVnIsoString(row.publishedAt),
      publishedBy: row.publishedBy,
      publishedByName: row.publishedByUser?.name ?? null,
      isActive,
    };
  }
}

import { WalletLedger } from '../payment/wallet/wallet-ledger';
import { LifecycleSignal } from '../payment/lifecycle-signal';
import {
  bookingParties,
  enqueueNotice,
  openCase,
} from '../booking/lifecycle/booking-case';
import { REVIEW_MS } from '../booking/lifecycle/lifecycle-rules';
import { Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { PinoLogger } from 'nestjs-pino';
import {
  BookingPaymentPort,
  BookingPaymentSummary,
} from 'src/app/booking/booking-payment.port';
import { BookingService } from 'src/app/booking/booking.service';
import type {
  BookingAddressSnapshot,
  BookingInspectionData,
} from 'src/app/booking/booking.types';
import { Booking } from 'src/app/booking/entities/booking.entity';
import { LifecycleRealtime } from 'src/app/booking/lifecycle/lifecycle-realtime';
import { ChatService } from 'src/app/chat/chat.service';
import { NotificationService } from 'src/app/notification/notification.service';
import { ProviderSettlement } from 'src/app/payment/entities/provider-settlement.entity';
import { ProviderProfile } from 'src/app/provider/entities/provider-profile.entity';
import { RealtimePublisher } from 'src/app/realtime/realtime.publisher';
import { User } from 'src/app/user/entities/user.entity';
import {
  apiBadRequest,
  apiConflict,
  apiForbidden,
  apiNotFound,
} from 'src/shared/helpers/api-i18n';
import { BookingStatus } from 'src/shared/types/booking-status.enum';
import { NotificationType } from 'src/shared/types/notification-type.enum';
import { ReportStatus } from 'src/shared/types/report-status.enum';
import { UserRole } from 'src/shared/types/user-role.enum';
import { VerificationStatus } from 'src/shared/types/verification-status.enum';
import {
  todayInVietnam,
  toVnDisplay,
  toVnIsoString,
} from 'src/shared/utils/vn-time';
import { DataSource, In, Repository } from 'typeorm';
import { CreateReportDto } from './dto/create-report.dto';
import {
  QueryAdminReportsDto,
  QueryMyReportsDto,
} from './dto/query-reports.dto';
import { ResolveReportDto } from './dto/resolve-report.dto';
import { Report } from './entities/report.entity';

export type ReportTargetType = 'BOOKING' | 'PROVIDER';

/** View dành cho người báo cáo (S29.2 & S30.3): tuyệt đối không chứa resolutionNote, resolvedBy hay provider_document */
export interface ReporterReportView {
  id: string;
  reportCode: string;
  targetType: ReportTargetType;
  bookingId: string | null;
  reportedProviderId: string | null;
  reason: string;
  description: string | null;
  status: ReportStatus;
  booking: {
    id: string;
    bookingCode: string;
    serviceTitleSnapshot: string;
    status: BookingStatus;
    totalPrice: number;
  } | null;
  provider: {
    id: string;
    displayName: string;
    avatarUrl: string | null;
  } | null;
  createdAt: string;
  updatedAt: string;
  /** Hạn xử lý 48 giờ kể từ lúc gửi */
  dueAt: string;
  overdue: boolean;
  resolvedAt: string | null;
}

export interface AdminReportListItem {
  id: string;
  reportCode: string;
  targetType: ReportTargetType;
  bookingId: string | null;
  reportedProviderId: string | null;
  reason: string;
  description: string | null;
  status: ReportStatus;
  resolutionNote: string | null;
  resolvedBy: string | null;
  resolvedByName: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  dueAt: string;
  overdue: boolean;
  reporter: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    role: UserRole;
  };
  provider: {
    id: string;
    displayName: string;
    phone: string | null;
    avatarUrl: string | null;
    verificationStatus: VerificationStatus;
    primaryServiceTitle: string | null;
  } | null;
  booking: {
    id: string;
    bookingCode: string;
    serviceTitleSnapshot: string;
    status: BookingStatus;
    totalPrice: number;
    scheduledStartAt: string;
  } | null;
}

export interface AdminReportDetailView extends AdminReportListItem {
  bookingDetail: {
    id: string;
    bookingCode: string;
    status: BookingStatus;
    serviceTitleSnapshot: string;
    totalPrice: number;
    scheduledStartAt: string;
    scheduledEndAt: string;
    customerNote: string | null;
    cancelReason: string | null;
    serviceAddressSnapshot: BookingAddressSnapshot;
    inspectionImages: BookingInspectionData | null;
    latestPayment: BookingPaymentSummary | null;
    payments: BookingPaymentSummary[];
    settlementRecorded: boolean;
    statusHistories: Array<{
      id: string;
      oldStatus: BookingStatus | null;
      newStatus: BookingStatus;
      changedBy: string | null;
      changedByName: string | null;
      reason: string | null;
      createdAt: string;
    }>;
  } | null;
}

export interface ReportStatusCounts {
  all: number;
  open: number;
  reviewing: number;
  resolved: number;
  rejected: number;
}

export function formatReportCode(id: string, createdAt: Date): string {
  const datePart = todayInVietnam(createdAt).replace(/-/g, '');
  const suffix = id.replace(/-/g, '').slice(-6).toUpperCase();
  return `RP-${datePart}-${suffix}`;
}

@Injectable()
export class ReportService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Report)
    private readonly reportRepo: Repository<Report>,
    @InjectRepository(Booking)
    private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(ProviderProfile)
    private readonly providerRepo: Repository<ProviderProfile>,
    @InjectRepository(ProviderSettlement)
    private readonly settlementRepo: Repository<ProviderSettlement>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly bookingService: BookingService,
    private readonly bookingPaymentPort: BookingPaymentPort,
    private readonly logger: PinoLogger,
    @Optional() private readonly chatService?: ChatService,
    @Optional() private readonly notificationService?: NotificationService,
    @Optional() private readonly realtimePublisher?: RealtimePublisher,
    @Optional() private readonly signal?: LifecycleSignal,
    @Optional() private readonly realtime?: LifecycleRealtime,
  ) {
    this.logger.setContext(ReportService.name);
  }

  /** S29.1 — Khách gửi báo cáo/khiếu nại vi phạm gắn đơn hàng hoặc hồ sơ thợ */
  async createReport(
    reporterId: string,
    dto: CreateReportDto,
  ): Promise<ReporterReportView> {
    if (!dto.bookingId && !dto.reportedProviderId) {
      apiBadRequest('errors.report.targetRequired');
    }

    let resolvedBookingId: string | null = null;
    let resolvedProviderId: string | null = null;
    let bookingCodeForNotice: string | null = null;

    if (dto.bookingId) {
      const booking = await this.bookingRepo.findOne({
        where: { id: dto.bookingId },
        select: {
          id: true,
          bookingCode: true,
          customerId: true,
          providerId: true,
        },
      });
      if (!booking) {
        apiNotFound('errors.booking.notFound');
      }
      if (booking.customerId !== reporterId) {
        apiForbidden('errors.booking.forbidden');
      }
      if (
        dto.reportedProviderId &&
        dto.reportedProviderId !== booking.providerId
      ) {
        apiBadRequest('errors.report.providerMismatch');
      }

      resolvedBookingId = booking.id;
      resolvedProviderId = booking.providerId;
      bookingCodeForNotice = booking.bookingCode;
    } else if (dto.reportedProviderId) {
      const provider = await this.providerRepo.findOne({
        where: { id: dto.reportedProviderId },
        relations: { user: true },
      });
      if (
        !provider ||
        !provider.user ||
        provider.user.deletedAt ||
        provider.verificationStatus !== VerificationStatus.APPROVED
      ) {
        apiNotFound('errors.provider.notFound');
      }
      if (provider.userId === reporterId) {
        apiBadRequest('errors.report.selfReport');
      }
      resolvedProviderId = provider.id;
    }

    const now = new Date();
    const saved = await this.dataSource.transaction(async (manager) => {
      if (resolvedBookingId) {
        // Khóa đơn để khiếu nại sát hạn không chạy xen với tự hoàn tất hoặc tự quyết toán
        await manager.getRepository(Booking).findOne({
          where: { id: resolvedBookingId },
          select: { id: true },
          lock: { mode: 'for_no_key_update' },
        });
        // Mỗi đơn chỉ một khiếu nại đang mở, để gửi lặp không giữ đơn tạm dừng vô hạn
        const alreadyOpen = await manager.getRepository(Report).exists({
          where: {
            bookingId: resolvedBookingId,
            status: In([ReportStatus.OPEN, ReportStatus.REVIEWING]),
          },
        });
        if (alreadyOpen) apiConflict('errors.report.alreadyOpen');
        const repeated = await manager.getRepository(Report).exists({
          where: {
            bookingId: resolvedBookingId,
            status: ReportStatus.REJECTED,
            reason: dto.reason.trim(),
            description: dto.description.trim(),
          },
        });
        if (repeated) apiConflict('errors.report.repeated');
        const settled = await manager
          .getRepository(ProviderSettlement)
          .exists({ where: { bookingId: resolvedBookingId } });
        if (settled) {
          await openCase(manager, {
            bookingId: resolvedBookingId,
            code: 'POST_SETTLEMENT',
            now,
          });
        }
      }
      const repo = manager.getRepository(Report);
      const created = await repo.save(
        repo.create({
          reporterId,
          bookingId: resolvedBookingId,
          reportedProviderId: resolvedProviderId,
          reason: dto.reason.trim(),
          description: dto.description.trim(),
          status: ReportStatus.OPEN,
          dueAt: new Date(now.getTime() + REVIEW_MS),
          resolvedBy: null,
          resolutionNote: null,
          resolvedAt: null,
        }),
      );
      if (resolvedBookingId) {
        const party = await bookingParties(manager, resolvedBookingId);
        await enqueueNotice(manager, {
          key: `report-open:${created.id}`,
          to: [party.provider_user_id],
          bookingId: resolvedBookingId,
          title: `Đơn #${party.code} có khiếu nại`,
          body: `Khách đã gửi khiếu nại nên các bước tự động của đơn tạm dừng để quản trị viên xem xét. Hạn xử lý: ${toVnDisplay(created.dueAt)}.`,
        });
      }
      return created;
    });
    // Gửi ngay thông báo vừa ghi, không chờ tác vụ định kỳ
    if (resolvedBookingId) await this.signal?.emit(resolvedBookingId);

    const hydrated = await this.reportRepo.findOne({
      where: { id: saved.id },
      relations: {
        booking: true,
        reportedProvider: { user: true },
      },
    });
    const view = this.toReporterView(hydrated ?? saved);

    this.logger.info({
      msg: 'report.created',
      reportId: saved.id,
      bookingId: resolvedBookingId,
      reportedProviderId: resolvedProviderId,
    });

    this.realtimePublisher?.emitReportUpdated({
      reportId: saved.id,
      targetType: resolvedBookingId ? 'BOOKING' : 'PROVIDER',
      status: saved.status,
      action: 'created',
      bookingId: resolvedBookingId,
      reporterId,
      relatedUserIds: hydrated?.reportedProvider?.userId
        ? [hydrated.reportedProvider.userId]
        : undefined,
      includeAdmin: true,
    });

    await this.notifyAdminsNewReport(
      saved,
      view.reportCode,
      bookingCodeForNotice,
    );

    return view;
  }

  /** S29.2 — Khách theo dõi tiến độ xử lý khiếu nại của mình (tuyệt đối không trả resolutionNote) */
  async getMyReports(reporterId: string, query: QueryMyReportsDto) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(50, Number(query.limit) || 10));
    const skip = (page - 1) * limit;

    const qb = this.reportRepo
      .createQueryBuilder('report')
      .leftJoinAndSelect('report.booking', 'booking')
      .leftJoinAndSelect('report.reportedProvider', 'provider')
      .leftJoinAndSelect('provider.user', 'providerUser')
      .where('report.reporterId = :reporterId', { reporterId });

    if (query.status && query.status !== 'ALL') {
      qb.andWhere('report.status = :status', { status: query.status });
    }
    if (query.bookingId) {
      qb.andWhere('report.bookingId = :bookingId', {
        bookingId: query.bookingId,
      });
    }

    qb.orderBy('report.createdAt', 'DESC')
      .addOrderBy('report.id', 'DESC')
      .skip(skip)
      .take(limit);

    const [rows, total] = await qb.getManyAndCount();

    return {
      items: rows.map((row) => this.toReporterView(row)),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  /** S30.1 — Admin xem danh sách báo cáo vi phạm / tranh chấp (chỉ đọc, không đổi trạng thái) */
  async listForAdmin(query: QueryAdminReportsDto) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(50, Number(query.limit) || 10));
    const skip = (page - 1) * limit;
    const status = query.status ?? 'ALL';
    const targetType = query.targetType ?? 'ALL';
    const sort = query.sort ?? 'NEWEST';

    const qb = this.reportRepo
      .createQueryBuilder('report')
      .innerJoinAndSelect('report.reporter', 'reporter')
      .leftJoinAndSelect('report.booking', 'booking')
      .leftJoinAndSelect('booking.provider', 'bookingProvider')
      .leftJoinAndSelect('bookingProvider.user', 'bookingProviderUser')
      .leftJoinAndSelect('bookingProvider.services', 'bookingProviderServices')
      .leftJoinAndSelect('report.reportedProvider', 'provider')
      .leftJoinAndSelect('provider.user', 'providerUser')
      .leftJoinAndSelect('provider.services', 'providerServices')
      .leftJoinAndSelect('report.resolvedByUser', 'resolvedByUser');

    if (status !== 'ALL') {
      qb.andWhere('report.status = :status', { status });
    }

    if (targetType === 'BOOKING') {
      qb.andWhere('report.bookingId IS NOT NULL');
    } else if (targetType === 'PROVIDER') {
      qb.andWhere(
        'report.bookingId IS NULL AND report.reportedProviderId IS NOT NULL',
      );
    }

    if (query.search) {
      const cleaned = query.search.trim().replace(/^#+/, '');
      if (cleaned) {
        const term = `%${cleaned}%`;
        const codeSuffixMatch = cleaned.match(/^RP-\d{8}-([A-Za-z0-9]{4,6})$/i);
        const suffixTerm = codeSuffixMatch
          ? `%${codeSuffixMatch[1].toLowerCase()}`
          : term;

        qb.andWhere(
          `(
            unaccent(report.reason) ILIKE unaccent(:term)
            OR unaccent(COALESCE(report.description, '')) ILIKE unaccent(:term)
            OR unaccent(reporter.name) ILIKE unaccent(:term)
            OR unaccent(COALESCE(provider.display_name, '')) ILIKE unaccent(:term)
            OR unaccent(COALESCE(bookingProvider.display_name, '')) ILIKE unaccent(:term)
            OR COALESCE(booking.booking_code, '') ILIKE :term
            OR CAST(report.id AS text) ILIKE :suffixTerm
          )`,
          { term, suffixTerm },
        );
      }
    }

    if (sort === 'OLDEST') {
      qb.orderBy('report.createdAt', 'ASC').addOrderBy('report.id', 'ASC');
    } else {
      qb.orderBy('report.createdAt', 'DESC').addOrderBy('report.id', 'DESC');
    }

    qb.skip(skip).take(limit);

    const [[rows, total], counts, bookingDisputeCounts] = await Promise.all([
      qb.getManyAndCount(),
      this.getStatusCounts(false),
      this.getStatusCounts(true),
    ]);

    return {
      counts,
      bookingDisputeCounts,
      items: rows.map((row) => this.toAdminListItem(row)),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  /** S30.1 & S30.3 — Admin xem chi tiết hồ sơ báo cáo & ảnh bằng chứng đối soát (tuyệt đối không lộ provider_document) */
  async getDetailForAdmin(reportId: string): Promise<AdminReportDetailView> {
    const report = await this.reportRepo.findOne({
      where: { id: reportId },
      relations: {
        reporter: true,
        resolvedByUser: true,
        reportedProvider: { user: true, services: true },
        booking: {
          provider: { user: true, services: true },
          statusHistories: { changedByUser: true },
        },
      },
      order: {
        booking: {
          statusHistories: { createdAt: 'ASC' },
        },
      },
    });

    if (!report) {
      apiNotFound('errors.report.notFound');
    }

    const base = this.toAdminListItem(report);
    if (!report.booking) {
      return { ...base, bookingDetail: null };
    }

    const booking = report.booking;
    const [signedInspection, payments, settlementRecorded] = await Promise.all([
      this.bookingService.signBookingInspectionImages(booking.inspectionImages),
      this.bookingPaymentPort.findByBookingId(booking.id),
      this.settlementRepo.exists({ where: { bookingId: booking.id } }),
    ]);

    return {
      ...base,
      bookingDetail: {
        id: booking.id,
        bookingCode: booking.bookingCode,
        status: booking.status,
        serviceTitleSnapshot: booking.serviceTitleSnapshot,
        totalPrice: Number(booking.totalPrice),
        scheduledStartAt: toVnIsoString(booking.scheduledStartAt),
        scheduledEndAt: toVnIsoString(booking.scheduledEndAt),
        customerNote: booking.customerNote,
        cancelReason: booking.cancelReason,
        serviceAddressSnapshot: booking.serviceAddressSnapshot,
        inspectionImages: signedInspection,
        latestPayment: payments[0] ?? null,
        payments,
        settlementRecorded,
        statusHistories: (booking.statusHistories ?? []).map((history) => ({
          id: history.id,
          oldStatus: history.oldStatus,
          newStatus: history.newStatus,
          changedBy: history.changedBy,
          changedByName:
            history.actor === 'SYSTEM'
              ? 'Hệ thống'
              : (history.changedByUser?.name ?? null),
          reason: history.reason,
          createdAt: toVnIsoString(history.createdAt),
        })),
      },
    };
  }

  /** S30.1 — Admin nhận xem xét báo cáo đang OPEN -> REVIEWING (chống tranh chấp thao tác) */
  async startReview(
    reportId: string,
    adminId: string,
  ): Promise<AdminReportDetailView> {
    let claimedReporterId: string | null = null;
    let claimedBookingId: string | null = null;
    let reportCode = '';

    await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(Report);
      const report = await repo.findOne({
        where: { id: reportId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!report) {
        apiNotFound('errors.report.notFound');
      }

      if (report.status !== ReportStatus.OPEN) {
        apiConflict('errors.report.alreadyClaimed');
      }

      report.status = ReportStatus.REVIEWING;
      await repo.save(report);

      claimedReporterId = report.reporterId;
      claimedBookingId = report.bookingId;
      reportCode = formatReportCode(report.id, report.createdAt);
    });

    this.logger.info({
      msg: 'report.review.started',
      reportId,
      adminId,
    });

    this.realtimePublisher?.emitReportUpdated({
      reportId,
      targetType: claimedBookingId ? 'BOOKING' : 'PROVIDER',
      status: ReportStatus.REVIEWING,
      action: 'review_started',
      bookingId: claimedBookingId,
      reporterId: claimedReporterId ?? undefined,
      includeAdmin: true,
    });

    if (claimedReporterId && this.notificationService) {
      await this.notificationService.createNotification({
        userId: claimedReporterId,
        title: `Khiếu nại #${reportCode} đang được xem xét`,
        body: 'Ban quản trị Servigo đã tiếp nhận và đang tiến hành đối soát thông tin phản ánh của bạn.',
        type: NotificationType.SYSTEM,
        referenceType: 'REPORT',
        referenceId: reportId,
      });
    }

    return this.getDetailForAdmin(reportId);
  }

  /**
   * S30.2 — Admin xử lý báo cáo vi phạm (screen21) & phân xử tranh chấp đơn hàng (screen11).
   * - Bác bỏ khiếu nại (KEEP_FOR_PROVIDER): giữ đơn COMPLETED, giữ nguyên thanh toán.
   * - Chấp nhận khiếu nại hoàn tiền (REFUND_CUSTOMER): chuyển COMPLETED -> CANCELLED (ngoại lệ ADMIN)
   *   và hoàn tiền qua BookingPaymentPort.cancelOrRefund trong cùng transaction.
   */
  async resolveReport(
    reportId: string,
    admin: { id: string; role: UserRole },
    dto: ResolveReportDto,
  ): Promise<AdminReportDetailView> {
    const cleanNote = dto.resolutionNote.trim();
    if (!cleanNote) {
      apiBadRequest('errors.report.noteRequired');
    }

    // Bác khiếu nại nghĩa là giữ đơn cho thợ, kể cả khi người gọi không nêu rõ
    const requested = dto.disputeAction ?? 'NONE';
    const disputeAction =
      requested === 'NONE' && dto.decision === ReportStatus.REJECTED
        ? 'KEEP_FOR_PROVIDER'
        : requested;
    if (
      disputeAction === 'REFUND_CUSTOMER' &&
      dto.decision !== ReportStatus.RESOLVED
    ) {
      apiBadRequest('errors.report.bookingNotRefundable');
    }

    // Đọc trước bookingId để khóa Booking trước Report (đồng bộ thứ tự khóa với RefundService/SettlementService)
    const preloaded = await this.reportRepo.findOne({
      where: { id: reportId },
      select: { id: true, bookingId: true },
    });
    if (!preloaded) {
      apiNotFound('errors.report.notFound');
    }

    if (disputeAction === 'REFUND_CUSTOMER' && !preloaded.bookingId) {
      apiBadRequest('errors.report.bookingRequiredForRefund');
    }

    const watch = preloaded.bookingId
      ? await this.realtime?.watch(preloaded.bookingId)
      : undefined;

    let resolvedEvent: {
      reportId: string;
      reportCode: string;
      reporterId: string;
      bookingId: string | null;
      decision: ReportStatus;
      codWalletResolved: {
        providerId: string;
        providerUserId: string | null;
      } | null;
      disputeCancel: {
        bookingId: string;
        bookingCode: string;
        customerId: string;
        providerId: string;
        providerUserId: string | null;
        providerDisplayName: string;
        scheduledStartAt: Date;
        scheduledEndAt: Date;
        updatedAt: Date;
      } | null;
    } | null = null;

    await this.dataSource.transaction(async (manager) => {
      let disputeCancel: {
        bookingId: string;
        bookingCode: string;
        customerId: string;
        providerId: string;
        providerUserId: string | null;
        providerDisplayName: string;
        scheduledStartAt: Date;
        scheduledEndAt: Date;
        updatedAt: Date;
      } | null = null;

      let booking: Booking | null = null;
      if (preloaded.bookingId) {
        // Lock in the same order as acceptance and refund.
        booking = await manager.getRepository(Booking).findOne({
          where: { id: preloaded.bookingId },
          select: { id: true, providerId: true, status: true, codFee: true },
          lock: { mode: 'for_no_key_update' },
        });
      }

      const reportRepo = manager.getRepository(Report);
      const report = await reportRepo.findOne({
        where: { id: reportId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!report) {
        apiNotFound('errors.report.notFound');
      }

      if (
        report.status === ReportStatus.RESOLVED ||
        report.status === ReportStatus.REJECTED
      ) {
        apiConflict('errors.report.alreadyClosed');
      }

      if (disputeAction === 'REFUND_CUSTOMER') {
        if (!report.bookingId) {
          apiBadRequest('errors.report.bookingRequiredForRefund');
        }
        disputeCancel = await this.bookingService.cancelBookingInDispute(
          manager,
          {
            bookingId: report.bookingId,
            adminId: admin.id,
            reason: `Phân xử tranh chấp #${formatReportCode(report.id, report.createdAt)}: ${cleanNote}`,
          },
        );
      }

      report.status = dto.decision;
      report.resolvedBy = admin.id;
      report.resolvedAt = new Date();
      report.resolutionNote = cleanNote;
      await reportRepo.save(report);
      let codWalletResolved: {
        providerId: string;
        providerUserId: string | null;
      } | null = null;
      if (
        booking?.status === BookingStatus.COMPLETED &&
        !disputeCancel &&
        booking.codFee
      ) {
        await WalletLedger.finish(manager, booking, 'resolve');
        const provider = await manager.getRepository(ProviderProfile).findOne({
          where: { id: booking.providerId },
          select: { id: true, userId: true },
        });
        codWalletResolved = {
          providerId: booking.providerId,
          providerUserId: provider?.userId ?? null,
        };
      }
      if (disputeAction === 'KEEP_FOR_PROVIDER' && report.bookingId) {
        await this.bookingService.completeAfterVerdict(
          manager,
          report.bookingId,
          admin.id,
        );
      }
      // Đơn bị hủy theo phân xử đã có thông báo riêng. Không đưa ghi chú nội bộ của Admin vào đây
      if (report.bookingId && !disputeCancel) {
        const party = await bookingParties(manager, report.bookingId);
        await enqueueNotice(manager, {
          key: `report-closed:${report.id}`,
          to: [party.provider_user_id],
          bookingId: report.bookingId,
          title: `Khiếu nại của đơn #${party.code} ${dto.decision === ReportStatus.REJECTED ? 'đã bị bác' : 'đã được xử lý'}`,
          body: 'Quản trị viên đã có kết luận. Nếu không còn hồ sơ xác minh nào khác, đơn tiếp tục theo các thời hạn cũ.',
        });
      }

      resolvedEvent = {
        reportId: report.id,
        reportCode: formatReportCode(report.id, report.createdAt),
        reporterId: report.reporterId,
        bookingId: report.bookingId,
        decision: dto.decision,
        codWalletResolved,
        disputeCancel,
      };
    });

    const ev = resolvedEvent as {
      reportId: string;
      reportCode: string;
      reporterId: string;
      bookingId: string | null;
      decision: ReportStatus;
      codWalletResolved: {
        providerId: string;
        providerUserId: string | null;
      } | null;
      disputeCancel: {
        bookingId: string;
        bookingCode: string;
        customerId: string;
        providerId: string;
        providerUserId: string | null;
        providerDisplayName: string;
        scheduledStartAt: Date;
        scheduledEndAt: Date;
        updatedAt: Date;
      } | null;
    } | null;

    if (ev) {
      const relatedUserIds = [
        ev.disputeCancel?.customerId,
        ev.disputeCancel?.providerUserId,
        ev.codWalletResolved?.providerUserId,
      ].filter((id): id is string => Boolean(id) && id !== ev.reporterId);

      this.realtimePublisher?.emitReportUpdated({
        reportId: ev.reportId,
        targetType: ev.bookingId ? 'BOOKING' : 'PROVIDER',
        status: ev.decision,
        action: ev.decision === ReportStatus.RESOLVED ? 'resolved' : 'rejected',
        bookingId: ev.bookingId,
        reporterId: ev.reporterId,
        relatedUserIds,
        includeAdmin: true,
      });

      if (ev.disputeCancel) {
        if (ev.disputeCancel.providerUserId) {
          this.realtimePublisher?.emitBookingUpdated({
            bookingId: ev.disputeCancel.bookingId,
            customerId: ev.disputeCancel.customerId,
            providerId: ev.disputeCancel.providerId,
            providerUserId: ev.disputeCancel.providerUserId,
            action: 'dispute_cancelled',
            status: BookingStatus.CANCELLED,
            updatedAt: ev.disputeCancel.updatedAt,
            affectedSlotRange:
              ev.disputeCancel.scheduledEndAt > new Date()
                ? {
                    startAt: ev.disputeCancel.scheduledStartAt,
                    endAt: ev.disputeCancel.scheduledEndAt,
                  }
                : undefined,
          });
          this.realtimePublisher?.emitWalletUpdated({
            providerId: ev.disputeCancel.providerId,
            providerUserId: ev.disputeCancel.providerUserId,
            action: 'dispute_refunded',
          });
        }
        this.realtimePublisher?.emitRefundUpdated({
          refundId: ev.disputeCancel.bookingId,
          bookingId: ev.disputeCancel.bookingId,
          customerId: ev.disputeCancel.customerId,
          providerUserId: ev.disputeCancel.providerUserId ?? undefined,
          action: 'dispute_refunded',
          status: 'approved_simulated',
        });
      } else if (ev.codWalletResolved?.providerUserId) {
        this.realtimePublisher?.emitWalletUpdated({
          providerId: ev.codWalletResolved.providerId,
          providerUserId: ev.codWalletResolved.providerUserId,
          action: 'dispute_resolved_cod',
        });
      }
    }

    // Giữ đơn cho thợ có thể hoàn tất đơn hoặc cho hạn chạy tiếp; nhánh hoàn tiền đã phát ở trên
    if (!ev?.disputeCancel) await watch?.flush('dispute_closed');
    if (preloaded.bookingId) await this.signal?.emit(preloaded.bookingId);

    if (ev?.disputeCancel) {
      await this.bookingPaymentPort.releaseGatewayLinks(
        ev.disputeCancel.bookingId,
      );

      if (this.chatService && ev.disputeCancel.providerUserId) {
        try {
          await this.chatService.createSystemMessageForBooking({
            bookingId: ev.disputeCancel.bookingId,
            customerId: ev.disputeCancel.customerId,
            providerUserId: ev.disputeCancel.providerUserId,
            actorUserId: admin.id,
            content: `Quản trị viên đã chấp nhận khiếu nại #${ev.reportCode}, hủy đơn #${ev.disputeCancel.bookingCode} và ghi nhận hoàn tiền cho khách hàng`,
          });
        } catch {
          // Không làm gián đoạn kết quả xử lý tranh chấp nếu gửi tin nhắn hệ thống thất bại
        }
      }

      if (this.notificationService) {
        await this.notificationService.createNotification({
          userId: ev.disputeCancel.customerId,
          title: `Đơn #${ev.disputeCancel.bookingCode} đã được hủy & ghi nhận hoàn tiền`,
          body: `Quản trị viên đã chấp nhận khiếu nại #${ev.reportCode} của bạn.`,
          type: NotificationType.BOOKING,
          referenceType: 'BOOKING',
          referenceId: ev.disputeCancel.bookingId,
        });

        if (ev.disputeCancel.providerUserId) {
          await this.notificationService.createNotification({
            userId: ev.disputeCancel.providerUserId,
            title: `Đơn #${ev.disputeCancel.bookingCode} đã bị hủy sau xử lý tranh chấp`,
            body: `Quản trị viên đã chấp nhận khiếu nại #${ev.reportCode} và ghi nhận hoàn tiền cho khách hàng.`,
            type: NotificationType.BOOKING,
            referenceType: 'BOOKING',
            referenceId: ev.disputeCancel.bookingId,
          });
        }
      }
    }

    if (ev && this.notificationService) {
      // Tuyệt đối không đưa resolutionNote nội bộ vào nội dung thông báo gửi cho người báo cáo
      const isResolved = ev.decision === ReportStatus.RESOLVED;
      await this.notificationService.createNotification({
        userId: ev.reporterId,
        title: isResolved
          ? `Khiếu nại #${ev.reportCode} đã được giải quyết`
          : `Khiếu nại #${ev.reportCode} đã bị từ chối`,
        body: isResolved
          ? 'Ban quản trị Servigo đã hoàn tất xử lý báo cáo khiếu nại của bạn.'
          : 'Sau khi đối soát bằng chứng, ban quản trị Servigo đã từ chối yêu cầu khiếu nại này.',
        type: NotificationType.SYSTEM,
        referenceType: 'REPORT',
        referenceId: ev.reportId,
      });
    }

    this.logger.info({
      msg: 'report.resolved',
      reportId,
      adminId: admin.id,
      decision: dto.decision,
      disputeAction,
    });

    return this.getDetailForAdmin(reportId);
  }

  private async getStatusCounts(
    onlyBookingReports: boolean,
  ): Promise<ReportStatusCounts> {
    const qb = this.reportRepo
      .createQueryBuilder('report')
      .select('report.status', 'status')
      .addSelect('COUNT(*)', 'count');

    if (onlyBookingReports) {
      qb.where('report.bookingId IS NOT NULL');
    }

    const grouped = await qb
      .groupBy('report.status')
      .getRawMany<{ status: ReportStatus; count: string }>();

    const countOf = (st: ReportStatus) =>
      Number(grouped.find((item) => item.status === st)?.count ?? 0);

    const open = countOf(ReportStatus.OPEN);
    const reviewing = countOf(ReportStatus.REVIEWING);
    const resolved = countOf(ReportStatus.RESOLVED);
    const rejected = countOf(ReportStatus.REJECTED);

    return {
      all: open + reviewing + resolved + rejected,
      open,
      reviewing,
      resolved,
      rejected,
    };
  }

  private async notifyAdminsNewReport(
    report: Report,
    reportCode: string,
    bookingCode: string | null,
  ) {
    if (!this.notificationService) return;
    try {
      const admins = await this.userRepo.find({
        where: { role: In([UserRole.ADMIN]) },
        select: { id: true },
      });
      const scopeText = bookingCode
        ? `gắn đơn #${bookingCode}`
        : 'về hồ sơ nhà cung cấp';

      for (const admin of admins) {
        await this.notificationService.createNotification({
          userId: admin.id,
          title: `Báo cáo vi phạm mới #${reportCode}`,
          body: `Có phản ánh mới (${scopeText}): ${report.reason}`,
          type: NotificationType.SYSTEM,
          referenceType: 'REPORT',
          referenceId: report.id,
        });
      }
    } catch {
      // Không làm ảnh hưởng thao tác gửi báo cáo của người dùng
    }
  }

  /** Chuyển đổi sang DTO an toàn cho người báo cáo — tuyệt đối bỏ qua resolutionNote và resolvedBy */
  private toReporterView(report: Report): ReporterReportView {
    return {
      id: report.id,
      reportCode: formatReportCode(report.id, report.createdAt),
      targetType: report.bookingId ? 'BOOKING' : 'PROVIDER',
      bookingId: report.bookingId,
      reportedProviderId: report.reportedProviderId,
      reason: report.reason,
      description: report.description,
      status: report.status,
      booking: report.booking
        ? {
            id: report.booking.id,
            bookingCode: report.booking.bookingCode,
            serviceTitleSnapshot: report.booking.serviceTitleSnapshot,
            status: report.booking.status,
            totalPrice: Number(report.booking.totalPrice),
          }
        : null,
      provider: report.reportedProvider
        ? {
            id: report.reportedProvider.id,
            displayName: report.reportedProvider.displayName,
            avatarUrl: report.reportedProvider.user?.image ?? null,
          }
        : null,
      createdAt: toVnIsoString(report.createdAt),
      updatedAt: toVnIsoString(report.updatedAt),
      dueAt: toVnIsoString(report.dueAt),
      overdue: !report.resolvedAt && new Date() >= report.dueAt,
      resolvedAt: report.resolvedAt ? toVnIsoString(report.resolvedAt) : null,
    };
  }

  private toAdminListItem(report: Report): AdminReportListItem {
    // Đảm bảo nhất quán đối tượng khi cả booking_id và reported_provider_id cùng tồn tại
    const consistentProvider =
      report.booking?.provider ?? report.reportedProvider ?? null;

    return {
      id: report.id,
      reportCode: formatReportCode(report.id, report.createdAt),
      targetType: report.bookingId ? 'BOOKING' : 'PROVIDER',
      bookingId: report.bookingId,
      reportedProviderId:
        consistentProvider?.id ?? report.reportedProviderId ?? null,
      reason: report.reason,
      description: report.description,
      status: report.status,
      resolutionNote: report.resolutionNote,
      resolvedBy: report.resolvedBy,
      resolvedByName: report.resolvedByUser?.name ?? null,
      resolvedAt: report.resolvedAt ? toVnIsoString(report.resolvedAt) : null,
      createdAt: toVnIsoString(report.createdAt),
      updatedAt: toVnIsoString(report.updatedAt),
      dueAt: toVnIsoString(report.dueAt),
      overdue: !report.resolvedAt && new Date() >= report.dueAt,
      reporter: {
        id: report.reporter?.id ?? report.reporterId,
        name: report.reporter?.name ?? 'Người dùng',
        email: report.reporter?.email ?? '',
        phone:
          report.booking?.serviceAddressSnapshot?.phone ??
          report.reporter?.phone ??
          null,
        role: report.reporter?.role ?? UserRole.CUSTOMER,
      },
      provider: consistentProvider
        ? {
            id: consistentProvider.id,
            displayName: consistentProvider.displayName,
            phone: consistentProvider.phone,
            avatarUrl: consistentProvider.user?.image ?? null,
            verificationStatus: consistentProvider.verificationStatus,
            primaryServiceTitle:
              report.booking?.serviceTitleSnapshot ??
              consistentProvider.services?.[0]?.title ??
              null,
          }
        : null,
      booking: report.booking
        ? {
            id: report.booking.id,
            bookingCode: report.booking.bookingCode,
            serviceTitleSnapshot: report.booking.serviceTitleSnapshot,
            status: report.booking.status,
            totalPrice: Number(report.booking.totalPrice),
            scheduledStartAt: toVnIsoString(report.booking.scheduledStartAt),
          }
        : null,
    };
  }
}

import {
  enqueueNotice,
  openCase,
} from 'src/app/booking/lifecycle/booking-case';
import { REVIEW_MS } from 'src/app/booking/lifecycle/lifecycle-rules';
import { LifecycleSignal } from '../lifecycle-signal';
import { Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { PinoLogger } from 'nestjs-pino';
import { Booking } from 'src/app/booking/entities/booking.entity';
import { RealtimePublisher } from 'src/app/realtime/realtime.publisher';
import {
  apiConflict,
  apiForbidden,
  apiNotFound,
} from 'src/shared/helpers/api-i18n';
import { BookingStatus } from 'src/shared/types/booking-status.enum';
import { PaymentMethod } from 'src/shared/types/payment-method.enum';
import { PaymentMode } from 'src/shared/types/payment-mode.enum';
import { PaymentStatus } from 'src/shared/types/payment-status.enum';
import { RefundRequestStatus } from 'src/shared/types/refund-request-status.enum';
import { UserRole } from 'src/shared/types/user-role.enum';
import { getPgDriverErrorCode } from 'src/shared/utils/pg-error';
import { toVnDisplay, toVnIsoString } from 'src/shared/utils/vn-time';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { REFUND_LIST_STATUSES } from '../dto/refund.dto';
import { PaymentRefund } from '../entities/payment-refund.entity';
import { Payment } from '../entities/payment.entity';
import { ProviderSettlement } from '../entities/provider-settlement.entity';
import type { PaymentActor } from '../payment.service';

// Khách chỉ yêu cầu hoàn tiền khi đơn đã hoàn tất hoặc đã đóng. Đơn còn chạy thì hủy đơn trước
const REFUNDABLE_BOOKING_STATUSES: ReadonlySet<BookingStatus> = new Set([
  BookingStatus.COMPLETED,
  BookingStatus.CANCELLED,
  BookingStatus.REJECTED,
]);

export interface RefundRequestView {
  id: string;
  bookingId: string;
  paymentId: string;
  amount: number;
  reason: string;
  status: RefundRequestStatus;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  dueAt: string;
  overdue: boolean;
  /** Yêu cầu do hệ thống mở khi đóng đơn */
  requestedBySystem: boolean;
  /** Hệ thống tự duyệt mô phỏng sau 48 giờ */
  autoApproved: boolean;
  /** Luôn false: hoàn tiền chỉ là quyết định mô phỏng, không có chuyển khoản */
  isRealTransfer: false;
  paymentMode: PaymentMode;
  paymentMethod: PaymentMethod;
}

export interface AdminRefundRequestView extends RefundRequestView {
  booking: { id: string; bookingCode: string; status: BookingStatus };
  customer: { id: string; name: string; email: string | null } | null;
  provider: { id: string; displayName: string } | null;
  payment: {
    transactionId: string | null;
    paidAt: string | null;
    manualReviewRequired: boolean;
    manualReviewReason: string | null;
  };
  settlementRecorded: boolean;
  reviewedByName: string | null;
}

export interface ManualReviewPaymentView {
  paymentId: string;
  bookingId: string;
  bookingCode: string;
  bookingStatus: BookingStatus;
  customerName: string | null;
  amount: number;
  mode: PaymentMode;
  status: PaymentStatus;
  paidAt: string | null;
  reason: string | null;
  refundStatus: RefundRequestStatus | null;
}

export interface AdminRefundListResponse {
  items: AdminRefundRequestView[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts: Record<(typeof REFUND_LIST_STATUSES)[number], number>;
  manualReviewPayments: ManualReviewPaymentView[];
}

function manualReviewReasonOf(payment: Payment): string | null {
  const reason = payment.paymentDetails?.manualReviewReason;
  return typeof reason === 'string' ? reason : null;
}

/**
 * Yêu cầu hoàn tiền (S34.6): khách gửi, admin duyệt hoặc từ chối. Chỉ là nghiệp vụ mô phỏng:
 * không gọi ngân hàng, không gọi PayOS, không đổi trạng thái payment (BR10).
 * Khóa đơn trước rồi mới tới yêu cầu, giống quyết toán, để hai nhánh không chốt cùng lúc (T14).
 */
@Injectable()
export class RefundService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(PaymentRefund)
    private readonly refundRepo: Repository<PaymentRefund>,
    @InjectRepository(Payment)
    private readonly paymentRepo: Repository<Payment>,
    @InjectRepository(Booking)
    private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(ProviderSettlement)
    private readonly settlementRepo: Repository<ProviderSettlement>,
    private readonly logger: PinoLogger,
    @Optional() private readonly realtimePublisher?: RealtimePublisher,
    @Optional() private readonly signal?: LifecycleSignal,
  ) {
    this.logger.setContext(RefundService.name);
  }

  /** Khách yêu cầu hoàn toàn bộ khoản thanh toán online đã thu của đơn mình */
  async createRequest(
    bookingId: string,
    actor: PaymentActor,
    reason: string,
  ): Promise<RefundRequestView> {
    let created: PaymentRefund;
    try {
      created = await this.dataSource.transaction(async (manager) => {
        const booking = await this.lockBooking(manager, bookingId);
        if (!booking) {
          apiNotFound('errors.booking.notFound');
        }
        if (booking.customerId !== actor.id) {
          apiForbidden('errors.refund.forbidden');
        }
        if (!REFUNDABLE_BOOKING_STATUSES.has(booking.status)) {
          apiConflict('errors.refund.bookingNotEligible');
        }

        const refunds = await manager.getRepository(PaymentRefund).find({
          where: { bookingId },
          lock: { mode: 'pessimistic_write' },
        });
        if (refunds.some((r) => r.status === RefundRequestStatus.REQUESTED)) {
          apiConflict('errors.refund.alreadyOpen');
        }
        const approvedPaymentIds = new Set(
          refunds
            .filter((r) => r.status === RefundRequestStatus.APPROVED_SIMULATED)
            .map((r) => r.paymentId),
        );

        // Chỉ tiền khách trả online qua hệ thống. Tiền mặt khách trả thẳng cho thợ nên không hoàn qua đây
        const payments = await manager.getRepository(Payment).find({
          where: {
            bookingId,
            status: PaymentStatus.COMPLETED,
            paymentMethod: PaymentMethod.PAYOS,
          },
          order: { createdAt: 'DESC' },
        });
        const candidates = payments.filter(
          (p) => !approvedPaymentIds.has(p.id),
        );
        // Ưu tiên khoản cần admin xử lý (trả trùng, trả sau khi đơn đóng): đó là phần tiền thừa
        const target =
          candidates.find((p) => p.manualReviewRequired) ?? candidates[0];
        if (!target) {
          apiConflict('errors.refund.noPaidPayment');
        }

        // Gửi lại đúng yêu cầu đã bị từ chối chỉ để tạm dừng quyết toán thì không nhận
        if (
          refunds.some(
            (r) =>
              r.status === RefundRequestStatus.REJECTED &&
              r.paymentId === target.id &&
              r.reason.trim() === reason.trim(),
          )
        ) {
          apiConflict('errors.refund.repeated');
        }

        const now = new Date();
        const settled = await manager
          .getRepository(ProviderSettlement)
          .exists({ where: { bookingId } });
        if (settled) {
          await openCase(manager, { bookingId, code: 'POST_SETTLEMENT', now });
        }

        const repo = manager.getRepository(PaymentRefund);
        const saved = await repo.save(
          repo.create({
            bookingId,
            paymentId: target.id,
            requestedBy: actor.id,
            amount: Number(target.amount),
            reason,
            status: RefundRequestStatus.REQUESTED,
            reviewedBy: null,
            reviewNote: null,
            reviewedAt: null,
            dueAt: new Date(now.getTime() + REVIEW_MS),
            autoApproved: false,
            isRealTransfer: false,
          }),
        );
        await enqueueNotice(manager, {
          key: `refund-request:${saved.id}`,
          to: 'ADMINS',
          bookingId,
          title: `Yêu cầu hoàn mới cho đơn #${booking.bookingCode}`,
          body: `Khách yêu cầu hoàn ${Number(saved.amount).toLocaleString('vi-VN')}đ. Hạn xử lý: ${toVnDisplay(saved.dueAt)}.`,
        });
        return saved;
      });
    } catch (error) {
      // Lưới an toàn của unique index một phần: hai yêu cầu đang mở cho một đơn
      if (getPgDriverErrorCode(error) === '23505') {
        apiConflict('errors.refund.alreadyOpen');
      }
      throw error;
    }

    this.logger.info({
      msg: 'refund.requested',
      refundId: created.id,
      bookingId,
    });
    const bookingWithProvider = await this.bookingRepo.findOne({
      where: { id: bookingId },
      relations: { provider: true },
      select: {
        id: true,
        customerId: true,
        provider: { id: true, userId: true },
      },
    });
    if (bookingWithProvider) {
      this.realtimePublisher?.emitRefundUpdated({
        refundId: created.id,
        bookingId,
        customerId: bookingWithProvider.customerId,
        providerUserId: bookingWithProvider.provider?.userId,
        action: 'requested',
        status: created.status,
      });
    }
    // Gửi ngay thông báo vừa ghi, không chờ tác vụ định kỳ
    await this.signal?.emit(bookingId);
    const [view] = await this.loadViews([created.id]);
    return view;
  }

  async listForBooking(
    bookingId: string,
    actor: PaymentActor,
  ): Promise<RefundRequestView[]> {
    const booking = await this.bookingRepo.findOne({
      where: { id: bookingId },
      select: { id: true, customerId: true },
    });
    if (!booking) {
      apiNotFound('errors.booking.notFound');
    }
    if (actor.role !== UserRole.ADMIN && booking.customerId !== actor.id) {
      apiForbidden('errors.refund.forbidden');
    }

    const refunds = await this.refundRepo.find({
      where: { bookingId },
      relations: { payment: true },
      order: { createdAt: 'DESC' },
    });
    return refunds.map((refund) => this.toView(refund));
  }

  async adminList(query: {
    status?: (typeof REFUND_LIST_STATUSES)[number];
    page?: number;
    limit?: number;
  }): Promise<AdminRefundListResponse> {
    const status = query.status ?? 'requested';
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(50, Number(query.limit) || 10));

    const [rows, total] = await this.refundRepo.findAndCount({
      where: status === 'all' ? {} : { status: status as RefundRequestStatus },
      relations: {
        payment: true,
        booking: { customer: true, provider: true },
        reviewedByUser: true,
      },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    const bookingIds = [...new Set(rows.map((row) => row.bookingId))];
    const settled = bookingIds.length
      ? await this.settlementRepo.find({
          where: { bookingId: In(bookingIds) },
          select: { id: true, bookingId: true },
        })
      : [];
    const settledIds = new Set(settled.map((item) => item.bookingId));

    const grouped = await this.refundRepo
      .createQueryBuilder('refund')
      .select('refund.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('refund.status')
      .getRawMany<{ status: RefundRequestStatus; count: string }>();
    const countOf = (value: RefundRequestStatus) =>
      Number(grouped.find((item) => item.status === value)?.count ?? 0);
    const counts = {
      requested: countOf(RefundRequestStatus.REQUESTED),
      approved_simulated: countOf(RefundRequestStatus.APPROVED_SIMULATED),
      rejected: countOf(RefundRequestStatus.REJECTED),
      all: 0,
    };
    counts.all = counts.requested + counts.approved_simulated + counts.rejected;

    return {
      items: rows.map((row) =>
        this.toAdminView(row, settledIds.has(row.bookingId)),
      ),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      counts,
      manualReviewPayments: await this.listManualReviewPayments(),
    };
  }

  approveSimulated(
    id: string,
    admin: PaymentActor,
    note: string,
  ): Promise<AdminRefundRequestView> {
    return this.review(id, admin, note, RefundRequestStatus.APPROVED_SIMULATED);
  }

  reject(
    id: string,
    admin: PaymentActor,
    note: string,
  ): Promise<AdminRefundRequestView> {
    return this.review(id, admin, note, RefundRequestStatus.REJECTED);
  }

  /**
   * Admin chốt yêu cầu một lần duy nhất. Duyệt chỉ đổi trạng thái yêu cầu sang approved_simulated:
   * không gọi ngân hàng hay PayOS Payout, và giữ nguyên payment.status (BR10).
   */
  private async review(
    id: string,
    admin: PaymentActor,
    note: string,
    decision: RefundRequestStatus,
  ): Promise<AdminRefundRequestView> {
    const found = await this.refundRepo.findOne({
      where: { id },
      select: { id: true, bookingId: true },
    });
    if (!found) {
      apiNotFound('errors.refund.notFound');
    }

    await this.dataSource.transaction(async (manager) => {
      const booking = await this.lockBooking(manager, found.bookingId);
      const repo = manager.getRepository(PaymentRefund);
      const refund = await repo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!refund) {
        apiNotFound('errors.refund.notFound');
      }
      if (refund.status !== RefundRequestStatus.REQUESTED) {
        apiConflict('errors.refund.alreadyReviewed');
      }

      if (decision === RefundRequestStatus.APPROVED_SIMULATED) {
        // Đơn đã quyết toán cho thợ: hoàn tiền nằm ngoài phạm vi demo, không duyệt tự động
        const settled = await manager
          .getRepository(ProviderSettlement)
          .exists({ where: { bookingId: refund.bookingId } });
        if (settled) {
          apiConflict('errors.refund.settlementRecorded');
        }
      }

      refund.status = decision;
      refund.reviewedBy = admin.id;
      refund.reviewNote = note;
      refund.reviewedAt = new Date();
      await repo.save(refund);
      if (booking) {
        const amount = Number(refund.amount).toLocaleString('vi-VN');
        const approved = decision === RefundRequestStatus.APPROVED_SIMULATED;
        await enqueueNotice(manager, {
          key: `refund-reviewed:${refund.id}`,
          to: [booking.customerId],
          bookingId: booking.id,
          title: `Yêu cầu hoàn của đơn #${booking.bookingCode} ${approved ? 'đã được duyệt' : 'bị từ chối'}`,
          body: approved
            ? `Quản trị viên chấp thuận hoàn ${amount}đ. Đây là kết quả mô phỏng, không có chuyển khoản thật.`
            : `Quản trị viên từ chối yêu cầu hoàn ${amount}đ. Mở đơn để xem lý do.`,
        });
      }
    });

    this.logger.info({
      msg: 'refund.reviewed',
      refundId: id,
      decision,
      realTransfer: false,
    });
    const bookingWithProvider = await this.bookingRepo.findOne({
      where: { id: found.bookingId },
      relations: { provider: true },
      select: {
        id: true,
        customerId: true,
        provider: { id: true, userId: true },
      },
    });
    if (bookingWithProvider) {
      this.realtimePublisher?.emitRefundUpdated({
        refundId: id,
        bookingId: found.bookingId,
        customerId: bookingWithProvider.customerId,
        providerUserId: bookingWithProvider.provider?.userId,
        action:
          decision === RefundRequestStatus.APPROVED_SIMULATED
            ? 'approved'
            : 'rejected',
        status: decision,
      });
    }
    await this.signal?.emit(found.bookingId);
    const [view] = await this.loadAdminViews([id]);
    return view;
  }

  private async listManualReviewPayments(): Promise<ManualReviewPaymentView[]> {
    const payments = await this.paymentRepo.find({
      where: { manualReviewRequired: true },
      relations: { booking: { customer: true } },
      order: { updatedAt: 'DESC' },
      take: 50,
    });
    if (payments.length === 0) return [];

    const refunds = await this.refundRepo.find({
      where: { paymentId: In(payments.map((p) => p.id)) },
      select: { id: true, paymentId: true, status: true, createdAt: true },
      order: { createdAt: 'DESC' },
    });

    return payments.map((payment) => ({
      paymentId: payment.id,
      bookingId: payment.bookingId,
      bookingCode: payment.booking?.bookingCode ?? '',
      bookingStatus: payment.booking?.status ?? BookingStatus.CANCELLED,
      customerName: payment.booking?.customer?.name ?? null,
      // Khoản trả thiếu: số thực nhận, không phải số phải thu
      amount:
        payment.status === PaymentStatus.PROCESSING
          ? Number(payment.paymentDetails?.amountPaid) || 0
          : Number(payment.amount),
      mode: payment.mode,
      status: payment.status,
      paidAt: payment.paidAt ? toVnIsoString(payment.paidAt) : null,
      reason: manualReviewReasonOf(payment),
      refundStatus:
        refunds.find((refund) => refund.paymentId === payment.id)?.status ??
        null,
    }));
  }

  private async loadViews(ids: string[]): Promise<RefundRequestView[]> {
    const rows = await this.refundRepo.find({
      where: { id: In(ids) },
      relations: { payment: true },
    });
    return rows.map((row) => this.toView(row));
  }

  private async loadAdminViews(
    ids: string[],
  ): Promise<AdminRefundRequestView[]> {
    const rows = await this.refundRepo.find({
      where: { id: In(ids) },
      relations: {
        payment: true,
        booking: { customer: true, provider: true },
        reviewedByUser: true,
      },
    });
    const settled = await this.settlementRepo.find({
      where: { bookingId: In(rows.map((row) => row.bookingId)) },
      select: { id: true, bookingId: true },
    });
    const settledIds = new Set(settled.map((item) => item.bookingId));
    return rows.map((row) =>
      this.toAdminView(row, settledIds.has(row.bookingId)),
    );
  }

  private toView(refund: PaymentRefund): RefundRequestView {
    return {
      id: refund.id,
      bookingId: refund.bookingId,
      paymentId: refund.paymentId,
      amount: Number(refund.amount),
      reason: refund.reason,
      status: refund.status,
      reviewNote: refund.reviewNote,
      reviewedAt: refund.reviewedAt ? toVnIsoString(refund.reviewedAt) : null,
      createdAt: toVnIsoString(refund.createdAt),
      dueAt: toVnIsoString(refund.dueAt),
      overdue:
        refund.status === RefundRequestStatus.REQUESTED &&
        new Date() >= refund.dueAt,
      requestedBySystem: refund.requestedBy === null,
      autoApproved: refund.autoApproved,
      isRealTransfer: false,
      paymentMode: refund.payment?.mode ?? PaymentMode.PAYOS_LIVE,
      paymentMethod: refund.payment?.paymentMethod ?? PaymentMethod.PAYOS,
    };
  }

  private toAdminView(
    refund: PaymentRefund,
    settlementRecorded: boolean,
  ): AdminRefundRequestView {
    const booking = refund.booking;
    return {
      ...this.toView(refund),
      booking: {
        id: refund.bookingId,
        bookingCode: booking?.bookingCode ?? '',
        status: booking?.status ?? BookingStatus.CANCELLED,
      },
      customer: booking?.customer
        ? {
            id: booking.customer.id,
            name: booking.customer.name,
            email: booking.customer.email ?? null,
          }
        : null,
      provider: booking?.provider
        ? { id: booking.provider.id, displayName: booking.provider.displayName }
        : null,
      payment: {
        transactionId: refund.payment?.transactionId ?? null,
        paidAt: refund.payment?.paidAt
          ? toVnIsoString(refund.payment.paidAt)
          : null,
        manualReviewRequired: refund.payment?.manualReviewRequired ?? false,
        manualReviewReason: refund.payment
          ? manualReviewReasonOf(refund.payment)
          : null,
      },
      settlementRecorded,
      reviewedByName: refund.autoApproved
        ? 'Hệ thống'
        : (refund.reviewedByUser?.name ?? null),
    };
  }

  private lockBooking(
    manager: EntityManager,
    bookingId: string,
  ): Promise<Booking | null> {
    return manager.getRepository(Booking).findOne({
      where: { id: bookingId },
      lock: { mode: 'pessimistic_write' },
    });
  }
}

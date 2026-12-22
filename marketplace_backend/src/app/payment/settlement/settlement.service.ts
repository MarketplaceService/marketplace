import { WalletLedger } from '../wallet/wallet-ledger';
import {
  blockingRefundSql,
  enqueueNotice,
  hasOpenHold,
  openHoldSql,
  recordHistory,
} from 'src/app/booking/lifecycle/booking-case';
import { Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { PinoLogger } from 'nestjs-pino';
import { Booking } from 'src/app/booking/entities/booking.entity';
import { RealtimePublisher } from 'src/app/realtime/realtime.publisher';
import type {
  BookingAddressSnapshot,
  BookingInspectionData,
} from 'src/app/booking/booking.types';
import {
  calculateSettlementBreakdown,
  DEFAULT_COMMISSION_RATE,
} from 'src/app/commission/commission-calculator';
import {
  apiConflict,
  apiForbidden,
  apiNotFound,
} from 'src/shared/helpers/api-i18n';
import { BookingStatus } from 'src/shared/types/booking-status.enum';
import { PaymentMethod } from 'src/shared/types/payment-method.enum';
import { PaymentMode } from 'src/shared/types/payment-mode.enum';
import { PaymentStatus } from 'src/shared/types/payment-status.enum';
import { ProviderSettlementStatus } from 'src/shared/types/provider-settlement-status.enum';
import { RefundRequestStatus } from 'src/shared/types/refund-request-status.enum';
import { getPgDriverErrorCode } from 'src/shared/utils/pg-error';
import { toVnIsoString } from 'src/shared/utils/vn-time';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { PaymentRefund } from '../entities/payment-refund.entity';
import { Payment } from '../entities/payment.entity';
import { ProviderSettlement } from '../entities/provider-settlement.entity';
import type { PaymentActor } from '../payment.service';

// Yêu cầu hoàn đang mở của đơn, hoặc khoản thu này đã được duyệt hoàn, thì không quyết toán (BR11).
// Khoản trả trùng đã duyệt hoàn không chặn khoản thu chính
const blockingRefunds = (bookingId: string, paymentId: string) => [
  { bookingId, status: RefundRequestStatus.REQUESTED },
  { paymentId, status: RefundRequestStatus.APPROVED_SIMULATED },
];

/** Quyết toán được thực hiện bởi ai. Bản ghi không có người ghi nhận là của hệ thống */
export type SettlementActor = 'ADMIN' | 'SYSTEM';

// Thời điểm đơn hoàn tất, giống cách ví thợ tính
const COMPLETED_AT_EXPR = `COALESCE(booking.completed_at, (SELECT MIN(h.created_at) FROM booking_status_history h WHERE h.booking_id = booking.id AND h.new_status = 'COMPLETED'), booking.updated_at)`;

export interface EligibleSettlementView {
  bookingId: string;
  bookingCode: string;
  providerId: string;
  providerName: string | null;
  customerName: string | null;
  serviceTitle: string;
  completedAt: string;
  /** Quá mốc này hệ thống tự ghi nhận nếu đơn vẫn đủ điều kiện */
  settlementDueAt: string | null;
  paymentId: string;
  /** Tiền quyết toán cho Thợ sau khi trừ hoa hồng sàn */
  amount: number;
  grossAmount: number;
  onlinePaidAmount: number;
  directCashAmount: number;
  serviceSubtotal: number;
  distanceFee: number;
  extraMaterialsTotal: number;
  commissionRate: number;
  commissionAmount: number;
  netAmount: number;
  paymentMode: PaymentMode;
  paidAt: string | null;
}

export interface SettlementView {
  id: string;
  bookingId: string;
  bookingCode: string;
  providerId: string;
  providerName: string | null;
  paymentId: string;
  amount: number;
  grossAmount: number;
  commissionRate: number;
  commissionAmount: number;
  netAmount: number;
  serviceSubtotal: number;
  distanceFee: number;
  extraMaterialsTotal: number;
  directCashAmount: number;
  paymentMode: PaymentMode;
  status: ProviderSettlementStatus;
  /** Luôn true: chỉ là ghi nhận, không có tiền nào được chuyển cho thợ */
  isSimulated: true;
  recordedBy: SettlementActor;
  recordedByName: string | null;
  recordedAt: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export type ProviderSettlementState =
  | 'recorded_simulated'
  | 'awaiting_admin'
  | 'refund_blocked'
  | 'under_review'
  | 'not_completed'
  | 'cash_direct'
  | 'not_applicable';

export interface ProviderSettlementInfo {
  state: ProviderSettlementState;
  settlement: SettlementView | null;
  message: string;
  /** Hạn chót quyết toán, chỉ có khi đang chờ */
  dueAt: string | null;
}

const PROVIDER_STATE_MESSAGES: Record<ProviderSettlementState, string> = {
  recorded_simulated:
    'Đã ghi nhận quyết toán (mô phỏng). Chưa có khoản chuyển khoản thật nào tới bạn.',
  awaiting_admin:
    'Đơn đủ điều kiện, đang chờ admin ghi nhận quyết toán (mô phỏng). Quá hạn, hệ thống tự ghi nhận.',
  under_review:
    'Đơn đang có khiếu nại hoặc hồ sơ xác minh nên tạm dừng quyết toán tới khi có kết quả.',
  refund_blocked:
    'Khách có yêu cầu hoàn tiền đang xét hoặc đã được chấp thuận nên đơn chưa được quyết toán.',
  not_completed: 'Đơn chưa hoàn tất nên chưa quyết toán.',
  cash_direct:
    'Đơn trả tiền mặt: bạn nhận tiền trực tiếp từ khách lúc nghiệm thu, không quyết toán qua hệ thống.',
  not_applicable: 'Đơn không có khoản thanh toán online nào để quyết toán.',
};

function pageOf(query: { page?: number; limit?: number }) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Math.min(50, Number(query.limit) || 10));
  return { page, limit, skip: (page - 1) * limit };
}

/**
 * Quyết toán cho thợ (S34.7), chỉ là ghi nhận mô phỏng: không gọi PayOS Payout, không chuyển khoản.
 * Đơn COMPLETED đủ điều kiện được Admin quyết toán ngay. Sau 72 giờ mà chưa ghi nhận thì tác vụ thời hạn
 * gọi cùng hàm recordSimulated với admin = null, nên hai bên luôn kiểm tra cùng một bộ điều kiện.
 */
@Injectable()
export class SettlementService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(ProviderSettlement)
    private readonly settlementRepo: Repository<ProviderSettlement>,
    @InjectRepository(Booking)
    private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(Payment)
    private readonly paymentRepo: Repository<Payment>,
    @InjectRepository(PaymentRefund)
    private readonly refundRepo: Repository<PaymentRefund>,
    private readonly logger: PinoLogger,
    @Optional() private readonly realtimePublisher?: RealtimePublisher,
  ) {
    this.logger.setContext(SettlementService.name);
  }

  /**
   * Đơn đủ điều kiện: đã hoàn tất, có khoản thu online được tính cho đơn, không có yêu cầu hoàn tiền
   * đang mở hay đã chấp thuận, và chưa quyết toán.
   */
  async listEligible(query: {
    page?: number;
    limit?: number;
  }): Promise<Paginated<EligibleSettlementView>> {
    const { page, limit, skip } = pageOf(query);

    const qb = this.bookingRepo
      .createQueryBuilder('booking')
      .innerJoin(
        Payment,
        'payment',
        'payment.booking_id = booking.id AND payment.status = :paid AND payment.payment_method = :online AND payment.manual_review_required = false',
        { paid: PaymentStatus.COMPLETED, online: PaymentMethod.PAYOS },
      )
      .leftJoin('booking.provider', 'provider')
      .leftJoin('booking.customer', 'customer')
      .where('booking.status = :completed', {
        completed: BookingStatus.COMPLETED,
      })
      .andWhere(
        'NOT EXISTS (SELECT 1 FROM provider_settlement s WHERE s.booking_id = booking.id)',
      )
      .andWhere(`NOT ${blockingRefundSql('booking.id', 'payment.id')}`)
      .andWhere(`NOT ${openHoldSql('booking.id')}`);

    const total = await qb.clone().getCount();
    const rows = await qb
      .select([
        'booking.id AS booking_id',
        'booking.booking_code AS booking_code',
        'booking.provider_id AS provider_id',
        'booking.total_price AS total_price',
        'booking.commission_rate AS commission_rate',
        'booking.service_address_snapshot AS service_address_snapshot',
        'booking.inspection_images AS inspection_images',
        'booking.service_title_snapshot AS service_title',
        'booking.settlement_due_at AS settlement_due_at',
        'provider.display_name AS provider_name',
        'customer.name AS customer_name',
        'payment.id AS payment_id',
        'payment.amount AS amount',
        'payment.mode AS payment_mode',
        'payment.paid_at AS paid_at',
      ])
      .addSelect(COMPLETED_AT_EXPR, 'completed_at')
      .orderBy('completed_at', 'ASC')
      .offset(skip)
      .limit(limit)
      .getRawMany<{
        booking_id: string;
        booking_code: string;
        provider_id: string;
        total_price: string;
        commission_rate: string;
        service_address_snapshot: BookingAddressSnapshot | null;
        inspection_images: BookingInspectionData | null;
        service_title: string;
        provider_name: string | null;
        customer_name: string | null;
        payment_id: string;
        amount: string;
        payment_mode: PaymentMode;
        paid_at: Date | null;
        completed_at: Date;
        settlement_due_at: Date | null;
      }>();

    return {
      items: rows.map((row) => {
        const breakdown = calculateSettlementBreakdown({
          totalPrice: Number(row.total_price ?? row.amount),
          serviceAddressSnapshot: row.service_address_snapshot,
          inspectionImages: row.inspection_images,
          onlinePaidAmount: Number(row.amount),
          commissionRate: Number(
            row.commission_rate ?? DEFAULT_COMMISSION_RATE,
          ),
        });
        return {
          bookingId: row.booking_id,
          bookingCode: row.booking_code,
          providerId: row.provider_id,
          providerName: row.provider_name,
          customerName: row.customer_name,
          serviceTitle: row.service_title,
          completedAt: toVnIsoString(new Date(row.completed_at)),
          settlementDueAt: row.settlement_due_at
            ? toVnIsoString(new Date(row.settlement_due_at))
            : null,
          paymentId: row.payment_id,
          amount: breakdown.netAmount,
          grossAmount: breakdown.grossAmount,
          onlinePaidAmount: breakdown.onlinePaidAmount,
          directCashAmount: breakdown.directCashAmount,
          serviceSubtotal: breakdown.serviceSubtotal,
          distanceFee: breakdown.distanceFee,
          extraMaterialsTotal: breakdown.extraMaterialsTotal,
          commissionRate: breakdown.commissionRate,
          commissionAmount: breakdown.commissionAmount,
          netAmount: breakdown.netAmount,
          paymentMode: row.payment_mode,
          paidAt: row.paid_at ? toVnIsoString(new Date(row.paid_at)) : null,
        };
      }),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async listRecorded(query: {
    page?: number;
    limit?: number;
  }): Promise<Paginated<SettlementView>> {
    const { page, limit, skip } = pageOf(query);
    const [rows, total] = await this.settlementRepo.findAndCount({
      relations: {
        booking: true,
        provider: true,
        payment: true,
        recordedByUser: true,
      },
      order: { createdAt: 'DESC' },
      skip,
      take: limit,
    });
    return {
      items: rows.map((row) => this.toView(row)),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  /**
   * Ghi nhận quyết toán mô phỏng, `admin` null khi hệ thống tự làm vì quá hạn. Khóa đơn trước (giống duyệt hoàn tiền) để quyết toán và hoàn
   * tiền không cùng được chốt (T14); unique trên booking_id chặn ghi hai lần (T15).
   */
  async recordSimulated(
    bookingId: string,
    admin: PaymentActor | null,
  ): Promise<SettlementView> {
    let createdId: string;
    try {
      createdId = await this.dataSource.transaction(async (manager) => {
        const booking = await this.lockBooking(manager, bookingId);
        if (!booking) {
          apiNotFound('errors.booking.notFound');
        }
        if (booking.status !== BookingStatus.COMPLETED) {
          apiConflict('errors.settlement.bookingNotCompleted');
        }
        if (
          !admin &&
          (!booking.settlementDueAt || new Date() < booking.settlementDueAt)
        ) {
          apiConflict('errors.settlement.notDue');
        }
        if (await hasOpenHold(manager, bookingId)) {
          apiConflict('errors.settlement.underReview');
        }

        const payment = await manager.getRepository(Payment).findOne({
          where: {
            bookingId,
            status: PaymentStatus.COMPLETED,
            paymentMethod: PaymentMethod.PAYOS,
            manualReviewRequired: false,
          },
          lock: { mode: 'pessimistic_write' },
        });
        if (!payment) {
          apiConflict('errors.settlement.noPaidPayment');
        }

        const blockingRefund = await manager
          .getRepository(PaymentRefund)
          .exists({ where: blockingRefunds(bookingId, payment.id) });
        if (blockingRefund) {
          apiConflict('errors.settlement.refundOpen');
        }

        const repo = manager.getRepository(ProviderSettlement);
        if (await repo.exists({ where: { bookingId } })) {
          apiConflict('errors.settlement.alreadyRecorded');
        }

        const breakdown = calculateSettlementBreakdown({
          totalPrice: Number(booking.totalPrice ?? payment.amount),
          serviceAddressSnapshot: booking.serviceAddressSnapshot,
          inspectionImages: booking.inspectionImages,
          onlinePaidAmount: Number(payment.amount),
          commissionRate: Number(
            booking.commissionRate ?? DEFAULT_COMMISSION_RATE,
          ),
        });

        const saved = await repo.save(
          repo.create({
            bookingId,
            providerId: booking.providerId,
            paymentId: payment.id,
            amount: breakdown.netAmount,
            grossAmount: breakdown.grossAmount,
            commissionRate: breakdown.commissionRate,
            commissionAmount: breakdown.commissionAmount,
            netAmount: breakdown.netAmount,
            status: ProviderSettlementStatus.RECORDED_SIMULATED,
            recordedBy: admin?.id ?? null,
            isSimulated: true,
          }),
        );
        const ledger = await WalletLedger.lock(manager, booking.providerId);
        await ledger.settle(booking.id, breakdown.netAmount);

        const net = breakdown.netAmount.toLocaleString('vi-VN');
        await recordHistory(manager, {
          bookingId,
          oldStatus: booking.status,
          newStatus: booking.status,
          userId: admin?.id ?? null,
          event: 'SETTLED',
          reason: admin
            ? 'Quản trị viên ghi nhận quyết toán (mô phỏng)'
            : 'Hệ thống tự ghi nhận quyết toán (mô phỏng) vì quá 72 giờ',
          deadlineAt: booking.settlementDueAt,
        });
        const [owner] = await manager.query<{ user_id: string }[]>(
          'SELECT user_id FROM provider_profile WHERE id=$1',
          [booking.providerId],
        );
        if (owner?.user_id) {
          await enqueueNotice(manager, {
            key: `settled:${bookingId}`,
            to: [owner.user_id],
            bookingId,
            title: `Đơn #${booking.bookingCode} đã được quyết toán`,
            body: `Ví của bạn được ghi có ${net}đ (mô phỏng, chưa trừ phần bù nợ nếu có). Người thực hiện: ${admin ? 'Quản trị viên' : 'Hệ thống'}.`,
          });
        }
        return saved.id;
      });
    } catch (error) {
      if (getPgDriverErrorCode(error) === '23505') {
        apiConflict('errors.settlement.alreadyRecorded');
      }
      throw error;
    }

    this.logger.info({
      msg: 'settlement.recorded',
      bookingId,
      settlementId: createdId,
      realTransfer: false,
    });
    const row = await this.settlementRepo.findOne({
      where: { id: createdId },
      relations: {
        booking: true,
        provider: true,
        payment: true,
        recordedByUser: true,
      },
    });
    if (!row) {
      apiNotFound('errors.booking.notFound');
    }
    if (row.provider?.userId) {
      this.realtimePublisher?.emitSettlementUpdated({
        settlementId: row.id,
        bookingId: row.bookingId,
        providerId: row.providerId,
        providerUserId: row.provider.userId,
        action: 'recorded',
      });
      this.realtimePublisher?.emitWalletUpdated({
        providerId: row.providerId,
        providerUserId: row.provider.userId,
        action: 'settlement_recorded',
      });
    }
    return this.toView(row);
  }

  /** Thợ xem trạng thái quyết toán của đơn mình, không bao giờ hiện là "đã chuyển khoản" */
  async getForProvider(
    bookingId: string,
    actor: PaymentActor,
  ): Promise<ProviderSettlementInfo> {
    const booking = await this.bookingRepo.findOne({
      where: { id: bookingId },
      relations: { provider: true },
      select: {
        id: true,
        status: true,
        settlementDueAt: true,
        provider: { id: true, userId: true },
      },
    });
    if (!booking) {
      apiNotFound('errors.booking.notFound');
    }
    if (booking.provider?.userId !== actor.id) {
      apiForbidden('errors.booking.forbidden');
    }

    const settlement = await this.settlementRepo.findOne({
      where: { bookingId },
      relations: {
        booking: true,
        provider: true,
        payment: true,
        recordedByUser: true,
      },
    });
    if (settlement) {
      return this.providerInfo('recorded_simulated', this.toView(settlement));
    }
    if (booking.status !== BookingStatus.COMPLETED) {
      return this.providerInfo('not_completed');
    }

    const payments = await this.paymentRepo.find({
      where: {
        bookingId,
        // Khoản COD còn pending khi thợ chưa xác nhận đã thu
        status: In([PaymentStatus.COMPLETED, PaymentStatus.PENDING]),
        manualReviewRequired: false,
      },
      select: { id: true, paymentMethod: true, status: true },
    });
    const online = payments.find(
      (p) =>
        p.paymentMethod === PaymentMethod.PAYOS &&
        p.status === PaymentStatus.COMPLETED,
    );
    if (!online) {
      return this.providerInfo(
        payments.some((p) => p.paymentMethod === PaymentMethod.COD)
          ? 'cash_direct'
          : 'not_applicable',
      );
    }

    const blocked = await this.refundRepo.exists({
      where: blockingRefunds(bookingId, online.id),
    });
    if (blocked) return this.providerInfo('refund_blocked');
    if (await hasOpenHold(this.dataSource.manager, bookingId)) {
      return this.providerInfo('under_review');
    }
    return this.providerInfo('awaiting_admin', null, booking.settlementDueAt);
  }

  private providerInfo(
    state: ProviderSettlementState,
    settlement: SettlementView | null = null,
    dueAt: Date | null = null,
  ): ProviderSettlementInfo {
    return {
      state,
      settlement,
      message: PROVIDER_STATE_MESSAGES[state],
      dueAt: dueAt ? toVnIsoString(dueAt) : null,
    };
  }

  private toView(row: ProviderSettlement): SettlementView {
    const netAmount = Number(row.netAmount ?? row.amount);
    const grossAmount = Number(
      row.grossAmount ?? row.payment?.amount ?? row.amount,
    );
    const commissionRate = Number(row.commissionRate ?? 0);
    const commissionAmount = Number(row.commissionAmount ?? 0);
    const bookingTotal = Number(row.booking?.totalPrice ?? grossAmount);
    const breakdown = calculateSettlementBreakdown({
      totalPrice: bookingTotal,
      serviceAddressSnapshot: row.booking?.serviceAddressSnapshot,
      inspectionImages: row.booking?.inspectionImages,
      onlinePaidAmount: grossAmount,
      commissionRate,
    });

    return {
      id: row.id,
      bookingId: row.bookingId,
      bookingCode: row.booking?.bookingCode ?? '',
      providerId: row.providerId,
      providerName: row.provider?.displayName ?? null,
      paymentId: row.paymentId,
      amount: netAmount,
      grossAmount,
      commissionRate,
      commissionAmount,
      netAmount,
      serviceSubtotal: breakdown.serviceSubtotal,
      distanceFee: breakdown.distanceFee,
      extraMaterialsTotal: breakdown.extraMaterialsTotal,
      directCashAmount: Math.max(0, bookingTotal - grossAmount),
      paymentMode: row.payment?.mode ?? PaymentMode.PAYOS_LIVE,
      status: row.status,
      isSimulated: true,
      recordedBy: row.recordedBy ? 'ADMIN' : 'SYSTEM',
      recordedByName: row.recordedBy
        ? (row.recordedByUser?.name ?? null)
        : 'Hệ thống',
      recordedAt: toVnIsoString(row.createdAt),
    };
  }

  private lockBooking(
    manager: EntityManager,
    bookingId: string,
  ): Promise<Booking | null> {
    return manager.getRepository(Booking).findOne({
      where: { id: bookingId },
      lock: { mode: 'for_no_key_update' },
    });
  }
}

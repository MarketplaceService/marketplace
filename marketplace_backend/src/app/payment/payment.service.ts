import { WalletService, DEBT_ORDER_BASE } from './wallet/wallet.service';
import { LostCod, WalletLedger } from './wallet/wallet-ledger';
import { LifecycleSignal } from './lifecycle-signal';
import { directCash } from 'src/app/booking/lifecycle/lifecycle-rules';
import { Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomInt } from 'crypto';
import { PinoLogger } from 'nestjs-pino';
import type { BookingPaymentSummary } from 'src/app/booking/booking-payment.port';
import { Booking } from 'src/app/booking/entities/booking.entity';
import { RealtimePublisher } from 'src/app/realtime/realtime.publisher';
import {
  apiBadGateway,
  apiBadRequest,
  apiConflict,
  apiForbidden,
  apiNotFound,
  apiServiceUnavailable,
} from 'src/shared/helpers/api-i18n';
import { BookingStatus } from 'src/shared/types/booking-status.enum';
import { PaymentMethod } from 'src/shared/types/payment-method.enum';
import { PaymentMode } from 'src/shared/types/payment-mode.enum';
import { PaymentStatus } from 'src/shared/types/payment-status.enum';
import { RefundRequestStatus } from 'src/shared/types/refund-request-status.enum';
import { UserRole } from 'src/shared/types/user-role.enum';
import { toVnIsoString } from 'src/shared/utils/vn-time';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { PaymentRefund } from './entities/payment-refund.entity';
import { Payment } from './entities/payment.entity';
import { ProviderSettlement } from './entities/provider-settlement.entity';
import {
  GatewayLinkState,
  PaymentGatewayError,
} from './gateways/payment-gateway';
import { PaymentGatewayRegistry } from './gateways/payment-gateway.registry';
import { parsePayosDateTime } from './payos/payos.service';

/** Hai phương thức đang chạy thật. Các giá trị khác của enum chừa sẵn cho sau này */
export const ENABLED_PAYMENT_METHODS: ReadonlySet<string> = new Set<string>([
  PaymentMethod.COD,
  PaymentMethod.PAYOS,
]);

function isEnabledPaymentMethod(value: string): value is PaymentMethod {
  return ENABLED_PAYMENT_METHODS.has(value);
}

const ACTIVE_PAYMENT_STATUSES: ReadonlySet<PaymentStatus> = new Set([
  PaymentStatus.PENDING,
  PaymentStatus.PROCESSING,
]);

// Chỉ thu tiền sau khi thợ đã xác nhận và trước khi đơn kết thúc (BR01)
const PAYABLE_BOOKING_STATUSES: ReadonlySet<BookingStatus> = new Set([
  BookingStatus.CONFIRMED,
  BookingStatus.IN_PROGRESS,
]);

const CLOSED_BOOKING_STATUSES: ReadonlySet<BookingStatus> = new Set([
  BookingStatus.CANCELLED,
  BookingStatus.REJECTED,
]);

// Mỗi giao dịch chỉ hỏi PayOS tối đa một lần trong khoảng này
const SYNC_MIN_INTERVAL_MS = 5_000;

// Các khóa trong payment_details được trả cho client. Cờ nội bộ và mã tham chiếu bị giữ lại
const PUBLIC_DETAIL_KEYS = [
  'qrCode',
  'bin',
  'accountNumber',
  'accountName',
  'description',
  'amountPaid',
  'cancellationReason',
  'refundNote',
  'failureReason',
  'manualReviewReason',
] as const;

/** Lý do một khoản tiền thật cần admin xử lý thủ công */
export type ManualReviewReason =
  | 'paid_after_booking_closed'
  | 'duplicate_payment'
  | 'partial_payment_booking_closed';

export interface PaymentActor {
  id: string;
  role: UserRole;
}

export interface PaymentMethodOption {
  method: PaymentMethod;
  enabled: boolean;
  reason: string | null;
}

export interface PaymentMethodsResponse {
  /** Chế độ của giao dịch mới, do server quyết định */
  mode: PaymentMode;
  methods: PaymentMethodOption[];
}

export interface PaymentStatusResponse {
  payment: BookingPaymentSummary;
  booking: { id: string; bookingCode: string; status: BookingStatus };
}

type PaymentDetails = Record<string, unknown>;

type AccessBooking = Pick<
  Booking,
  | 'id'
  | 'bookingCode'
  | 'status'
  | 'customerId'
  | 'totalPrice'
  | 'startDeadlineAt'
  | 'workReportedAt'
> & { provider?: { userId: string } | null };

/**
 * Mã đơn PayOS: 16 chữ số theo thời gian, nhỏ hơn Number.MAX_SAFE_INTEGER để JSON không làm tròn.
 * Lấy cả mốc mili giây nhân 1000 cộng số ngẫu nhiên (không cắt vài chữ số cuối), kèm kiểm tra unique trong DB.
 * Không dùng sequence vì nhiều máy dev có thể dùng chung một kênh PayOS.
 */
export function generatePayosOrderCode(): number {
  return Date.now() * 1000 + randomInt(1000);
}

/** Khoản đã thu được tính là tiền của đơn (khoản cần admin xử lý không tính) */
export function isCountedPaid(payment: {
  status: PaymentStatus;
  manualReviewRequired: boolean;
}): boolean {
  return (
    payment.status === PaymentStatus.COMPLETED && !payment.manualReviewRequired
  );
}

/**
 * Giao dịch chính của đơn: khoản đã thu (hoặc đã hoàn theo cách cũ) nếu có,
 * rồi tới khoản tiền về cần admin xử lý, nếu không thì giao dịch mới nhất.
 */
export function pickPrimaryPayment<
  T extends { status: PaymentStatus; manualReviewRequired: boolean },
>(newestFirst: T[]): T | null {
  return (
    newestFirst.find((p) => isCountedPaid(p)) ??
    newestFirst.find((p) => p.status === PaymentStatus.REFUNDED) ??
    newestFirst.find((p) => p.status === PaymentStatus.COMPLETED) ??
    newestFirst[0] ??
    null
  );
}

function orderPrimaryFirst<
  T extends { status: PaymentStatus; manualReviewRequired: boolean },
>(newestFirst: T[]): T[] {
  const primary = pickPrimaryPayment(newestFirst);
  return primary
    ? [primary, ...newestFirst.filter((item) => item !== primary)]
    : newestFirst;
}

function mergeDetails(
  base: PaymentDetails | null,
  patch: PaymentDetails,
): PaymentDetails {
  return { ...(base ?? {}), ...patch };
}

function withoutKeys(
  base: PaymentDetails | null,
  keys: string[],
): PaymentDetails {
  const copy = { ...(base ?? {}) };
  for (const key of keys) delete copy[key];
  return copy;
}

function toStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown';
}

function toPublicDetails(
  details: PaymentDetails | null,
): PaymentDetails | null {
  if (!details) return null;
  const picked: PaymentDetails = {};
  for (const key of PUBLIC_DETAIL_KEYS) {
    if (details[key] !== undefined) picked[key] = details[key];
  }
  return Object.keys(picked).length > 0 ? picked : null;
}

/** Đã mở phiên thanh toán ở cổng (link PayOS hoặc phiên DEMO). Dòng chỉ ghi ý định lúc đặt đơn thì chưa */
function hasCheckout(payment: Payment): boolean {
  return payment.expiresAt !== null;
}

function isCreateUncertain(payment: Payment): boolean {
  return payment.paymentDetails?.gatewayCreateUncertain === true;
}

/** Giao dịch PayOS thật có thể đang tồn tại ở PayOS (đã có link, hoặc tạo link bị gián đoạn) */
function hasLiveFootprint(payment: Payment): boolean {
  return (
    payment.mode === PaymentMode.PAYOS_LIVE &&
    payment.payosOrderCode !== null &&
    (payment.paymentLinkId !== null || isCreateUncertain(payment))
  );
}

export function toPaymentSummary(payment: Payment): BookingPaymentSummary {
  return {
    id: payment.id,
    bookingId: payment.bookingId,
    paymentMethod: payment.paymentMethod,
    mode: payment.mode,
    amount: Number(payment.amount),
    currency: payment.currency,
    status: payment.status,
    manualReviewRequired: payment.manualReviewRequired,
    transactionId: payment.transactionId,
    payosOrderCode: payment.payosOrderCode,
    paymentLinkUrl: payment.paymentLinkUrl,
    paymentDetails: toPublicDetails(payment.paymentDetails),
    expiresAt: payment.expiresAt ? toVnIsoString(payment.expiresAt) : null,
    paidAt: payment.paidAt ? toVnIsoString(payment.paidAt) : null,
    refundedAt: payment.refundedAt ? toVnIsoString(payment.refundedAt) : null,
    createdAt: toVnIsoString(payment.createdAt),
  };
}

@Injectable()
export class PaymentService {
  private readonly lastSyncAt = new Map<string, number>();

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Payment)
    private readonly paymentRepo: Repository<Payment>,
    @InjectRepository(Booking)
    private readonly bookingRepo: Repository<Booking>,
    private readonly gateways: PaymentGatewayRegistry,
    private readonly logger: PinoLogger,
    private readonly wallets: WalletService,
    @Optional() private readonly realtimePublisher?: RealtimePublisher,
    @Optional() private readonly signal?: LifecycleSignal,
  ) {
    this.logger.setContext(PaymentService.name);
  }

  private async emitPaymentRealtime(
    paymentId: string,
    action: string,
    options: {
      includeWallet?: boolean;
      affectedCustomerIds?: string[];
    } = {},
  ) {
    if (!this.realtimePublisher) return;

    const payment = await this.paymentRepo.findOne({
      where: { id: paymentId },
    });
    if (!payment) return;

    const booking = await this.bookingRepo.findOne({
      where: { id: payment.bookingId },
      relations: { provider: true },
      select: {
        id: true,
        customerId: true,
        providerId: true,
        provider: { id: true, userId: true },
      },
    });
    if (!booking) return;

    const providerUserId = booking.provider?.userId;
    this.realtimePublisher.emitPaymentUpdated({
      paymentId: payment.id,
      bookingId: payment.bookingId,
      customerId: booking.customerId,
      providerUserId,
      action,
      status: payment.status,
      manualReviewRequired: payment.manualReviewRequired,
      includeAdmin:
        payment.manualReviewRequired ||
        payment.status === PaymentStatus.COMPLETED ||
        payment.status === PaymentStatus.REFUNDED,
    });

    if (
      providerUserId &&
      (options.includeWallet ||
        payment.status === PaymentStatus.COMPLETED ||
        (options.affectedCustomerIds && options.affectedCustomerIds.length > 0))
    ) {
      this.realtimePublisher.emitWalletUpdated({
        providerId: booking.providerId,
        providerUserId,
        action: `payment_${action}`,
        affectedCustomerIds: options.affectedCustomerIds,
      });
    }
  }

  get currentMode(): PaymentMode {
    return this.gateways.currentMode;
  }

  getAvailableMethods(): PaymentMethodsResponse {
    const gateway = this.gateways.current();
    return {
      mode: gateway.mode,
      methods: [
        {
          method: PaymentMethod.PAYOS,
          enabled: gateway.isReady(),
          reason: gateway.unavailableReason(),
        },
        { method: PaymentMethod.COD, enabled: true, reason: null },
        { method: PaymentMethod.VNPAY, enabled: false, reason: 'Sắp ra mắt' },
        { method: PaymentMethod.MOMO, enabled: false, reason: 'Sắp ra mắt' },
        { method: PaymentMethod.ZALOPAY, enabled: false, reason: 'Sắp ra mắt' },
      ],
    };
  }

  // ---------------------------------------------------------------------------
  // Các hàm BookingService gọi qua BookingPaymentPort
  // ---------------------------------------------------------------------------

  /**
   * Chạy trong transaction tạo đơn. Chỉ ghi phương thức khách chọn, chưa tạo link hay QR:
   * tiền chỉ được thu sau khi thợ xác nhận đơn (BR01).
   */
  async initPayment(
    manager: EntityManager,
    input: { bookingId: string; amount: number; paymentMethod?: string },
  ): Promise<BookingPaymentSummary | null> {
    const method = this.resolveMethod(input.paymentMethod);
    const amount = Math.round(Number(input.amount));
    if (!(amount > 0)) return null;

    const payment = await this.insertPayment(
      manager,
      input.bookingId,
      method,
      amount,
    );
    return toPaymentSummary(payment);
  }

  /**
   * Chạy trong transaction thợ bắt đầu làm (CONFIRMED → IN_PROGRESS), sau khi đơn đã bị khóa.
   * Đơn trả trước phải có khoản đã thu (BR05). Đơn tiền mặt trả sau khi nghiệm thu nên không bị chặn.
   */
  async assertReadyToStart(
    manager: EntityManager,
    bookingId: string,
  ): Promise<void> {
    const payments = await manager.getRepository(Payment).find({
      where: { bookingId },
      order: { createdAt: 'DESC' },
      lock: { mode: 'pessimistic_write' },
    });

    // Đơn tạo trước khi có module thanh toán: giữ hành vi cũ
    if (payments.length === 0) return;
    if (payments.some((p) => isCountedPaid(p))) return;

    const active = payments.find((p) => ACTIVE_PAYMENT_STATUSES.has(p.status));
    if (
      active?.paymentMethod === PaymentMethod.COD &&
      active.status === PaymentStatus.PENDING
    ) {
      return;
    }
    apiConflict('errors.payment.prepaidRequired');
  }

  /** Chạy trong transaction nghiệm thu. Ném 409 thì cả lượt nghiệm thu rollback */
  async markCompletedOnAcceptance(
    manager: EntityManager,
    bookingId: string,
  ): Promise<BookingPaymentSummary | null> {
    const repo = manager.getRepository(Payment);
    const payments = await repo.find({
      where: { bookingId },
      order: { createdAt: 'DESC' },
      lock: { mode: 'pessimistic_write' },
    });

    // Đơn tạo trước khi có module thanh toán: không có giao dịch nào, cho nghiệm thu như cũ
    if (payments.length === 0) return null;

    const paid = payments.find((p) => isCountedPaid(p));
    if (paid) return toPaymentSummary(paid);

    const cod = payments.find(
      (p) =>
        p.paymentMethod === PaymentMethod.COD &&
        p.status === PaymentStatus.PENDING,
    );
    if (!cod) {
      apiConflict('errors.payment.unpaid');
    }

    // Nghiệm thu không phải bằng chứng đã thu tiền: khoản COD chờ thợ xác nhận (confirmDirectCash)
    return toPaymentSummary(cod);
  }

  async confirmDirectCash(
    manager: EntityManager,
    input: { bookingId: string; totalPrice: number; amount: number },
  ): Promise<void> {
    const repo = manager.getRepository(Payment);
    const payments = await repo.find({
      where: { bookingId: input.bookingId },
      order: { createdAt: 'DESC' },
      lock: { mode: 'pessimistic_write' },
    });
    const cash = directCash(
      { totalPrice: input.totalPrice, cashConfirmedAt: null },
      payments,
    );
    if (cash.status !== 'UNCONFIRMED') {
      apiConflict('errors.booking.noCashDue');
    }
    if (cash.amount !== input.amount) {
      apiConflict('errors.booking.amountChanged');
    }
    const cod = payments.find(
      (p) =>
        p.paymentMethod === PaymentMethod.COD &&
        p.status === PaymentStatus.PENDING,
    );
    if (cod) {
      cod.status = PaymentStatus.COMPLETED;
      cod.paidAt = new Date();
      await repo.save(cod);
    }
  }

  async switchToCash(
    manager: EntityManager,
    bookingId: string,
    amount: number,
  ): Promise<void> {
    const repo = manager.getRepository(Payment);
    const payments = await repo.find({
      where: { bookingId },
      lock: { mode: 'pessimistic_write' },
    });
    this.assertNotPaid(payments);
    const open = payments.filter((p) => p.status === PaymentStatus.PENDING);
    for (const payment of open) {
      this.markCancelled(
        payment,
        'Quản trị viên chuyển đơn sang trả trực tiếp cho thợ',
      );
    }
    if (open.length > 0) await repo.save(open);
    await this.insertPayment(manager, bookingId, PaymentMethod.COD, amount);
  }

  async reconcile(bookingId: string): Promise<boolean> {
    const payments = await this.paymentRepo.find({
      where: { bookingId, paymentMethod: PaymentMethod.PAYOS },
    });
    let known = true;
    for (const payment of payments) {
      await this.expireDemoIfNeeded(payment);
      if (
        !hasLiveFootprint(payment) ||
        payment.status === PaymentStatus.COMPLETED ||
        payment.status === PaymentStatus.REFUNDED
      ) {
        continue;
      }
      if (!this.gateways.payosGateway.isReady()) {
        known = false;
        continue;
      }
      if (
        isCreateUncertain(payment) &&
        payment.status === PaymentStatus.PENDING
      ) {
        await this.settleUncertainCreate(payment.id);
        const after = await this.paymentRepo.findOne({
          where: { id: payment.id },
        });
        if (after?.status === PaymentStatus.PENDING) known = false;
        continue;
      }
      try {
        const state = await this.gateways.payosGateway.fetchState(
          payment.payosOrderCode,
        );
        await this.applyGatewayState(payment.id, state);
      } catch (error) {
        if (!(error instanceof PaymentGatewayError)) throw error;
        known = false;
      }
    }
    return known;
  }

  /**
   * Chạy trong transaction hủy hoặc từ chối đơn. Hủy link không phải hoàn tiền (BR08):
   * khoản đã thu giữ nguyên completed, khách gửi yêu cầu hoàn tiền nếu cần.
   */
  async cancelPendingPayments(
    manager: EntityManager,
    bookingId: string,
    reason: string,
  ): Promise<BookingPaymentSummary | null> {
    const repo = manager.getRepository(Payment);
    const payments = await repo.find({
      where: { bookingId },
      order: { createdAt: 'DESC' },
      lock: { mode: 'pessimistic_write' },
    });

    const changed: Payment[] = [];
    for (const payment of payments) {
      if (payment.status === PaymentStatus.PENDING) {
        this.markCancelled(payment, reason);
        changed.push(payment);
      } else if (
        payment.paymentMethod === PaymentMethod.COD &&
        payment.status === PaymentStatus.COMPLETED
      ) {
        // Đơn không hoàn tất thì xác nhận thu tiền mặt không còn được tính là doanh thu
        this.markCancelled(payment, reason);
        payment.paidAt = null;
        changed.push(payment);
      } else if (payment.status === PaymentStatus.PROCESSING) {
        // Tiền đã về một phần: giữ nguyên số đã nhận, chặn link nhận thêm và chờ admin xử lý
        this.flagManualReview(payment, 'partial_payment_booking_closed');
        if (hasLiveFootprint(payment)) {
          payment.paymentDetails = mergeDetails(payment.paymentDetails, {
            gatewayCancelPending: true,
            cancellationReason: reason,
          });
        }
        changed.push(payment);
      }
    }

    if (changed.length > 0) {
      await repo.save(changed);
    }

    const primary = pickPrimaryPayment(payments);
    return primary ? toPaymentSummary(primary) : null;
  }

  /**
   * Chạy trong transaction cập nhật biên bản nghiệm thu khi thợ thêm/sửa/xóa vật tư phát sinh.
   * - Đơn đã thanh toán online trước (completed): giữ nguyên giao dịch đã chốt, không sửa số tiền đã thu.
   * - Đơn COD hoặc online chưa mở link checkout: cập nhật payment.amount theo tổng tiền mới.
   * - Đơn online đã mở link PayOS/DEMO với số tiền cũ nhưng chưa thanh toán: hủy link cũ và tạo ý định mới.
   */
  async syncAmountOnBookingUpdate(
    manager: EntityManager,
    bookingId: string,
    newAmount: number,
  ): Promise<BookingPaymentSummary | null> {
    const normalized = Math.round(Number(newAmount));
    if (!(normalized > 0)) return null;

    const repo = manager.getRepository(Payment);
    const payments = await repo.find({
      where: { bookingId },
      order: { createdAt: 'DESC' },
      lock: { mode: 'pessimistic_write' },
    });

    if (payments.length === 0) return null;

    const paid = payments.find((p) => isCountedPaid(p));
    if (paid) {
      // Thợ đã xác nhận thu tiền mặt theo số cũ: xác nhận đó hết hiệu lực
      if (
        paid.paymentMethod === PaymentMethod.COD &&
        Math.round(Number(paid.amount)) !== normalized
      ) {
        paid.amount = normalized;
        paid.status = PaymentStatus.PENDING;
        paid.paidAt = null;
        await repo.save(paid);
      }
      return toPaymentSummary(paid);
    }

    const pendingPayments = payments.filter(
      (p) => p.status === PaymentStatus.PENDING,
    );
    if (pendingPayments.length === 0) {
      const primary = pickPrimaryPayment(payments);
      return primary ? toPaymentSummary(primary) : null;
    }

    const updatedList: Payment[] = [...payments];
    let replacementCreated = false;

    for (const payment of pendingPayments) {
      if (Math.round(Number(payment.amount)) === normalized) continue;

      if (
        payment.paymentMethod === PaymentMethod.COD ||
        !hasCheckout(payment)
      ) {
        payment.amount = normalized;
        await repo.save(payment);
      } else {
        this.markCancelled(
          payment,
          'Tổng tiền đơn đã cập nhật do vật tư phát sinh',
        );
        await repo.save(payment);

        if (!replacementCreated) {
          const fresh = await this.insertPayment(
            manager,
            bookingId,
            payment.paymentMethod,
            normalized,
          );
          updatedList.unshift(fresh);
          replacementCreated = true;
        }
      }
    }

    const primary = pickPrimaryPayment(updatedList);
    return primary ? toPaymentSummary(primary) : null;
  }

  /**
   * Chạy trong transaction Admin phân xử tranh chấp chấp nhận hoàn tiền cho khách (#137 S30.2).
   * - Chặn 409 nếu đơn đã được ghi nhận quyết toán cho thợ.
   * - Hủy các giao dịch đang chờ, gắn cờ manual_review nếu đang processing, và chuyển giao dịch đã thu
   *   sang trạng thái refunded kèm refundNote.
   * - Đồng bộ đóng yêu cầu hoàn tiền đang mở (nếu có) sang approved_simulated.
   */
  async cancelOrRefund(
    manager: EntityManager,
    bookingId: string,
    reason: string,
    adminId?: string,
  ): Promise<BookingPaymentSummary | null> {
    const settled = await manager
      .getRepository(ProviderSettlement)
      .exists({ where: { bookingId } });
    if (settled) {
      apiConflict('errors.refund.settlementRecorded');
    }

    const repo = manager.getRepository(Payment);
    const payments = await repo.find({
      where: { bookingId },
      order: { createdAt: 'DESC' },
      lock: { mode: 'pessimistic_write' },
    });

    const changed: Payment[] = [];
    const now = new Date();
    for (const payment of payments) {
      if (payment.status === PaymentStatus.PENDING) {
        this.markCancelled(payment, reason);
        changed.push(payment);
      } else if (payment.status === PaymentStatus.PROCESSING) {
        this.flagManualReview(payment, 'partial_payment_booking_closed');
        if (hasLiveFootprint(payment)) {
          payment.paymentDetails = mergeDetails(payment.paymentDetails, {
            gatewayCancelPending: true,
            cancellationReason: reason,
          });
        }
        changed.push(payment);
      } else if (isCountedPaid(payment)) {
        if (payment.paymentMethod === PaymentMethod.COD) {
          // Tiền mặt không nằm trên sàn nên hủy ghi nhận thu thay vì đánh dấu đã hoàn tiền
          this.markCancelled(payment, reason);
          payment.paidAt = null;
        } else {
          payment.status = PaymentStatus.REFUNDED;
          payment.refundedAt = now;
          payment.paymentDetails = mergeDetails(payment.paymentDetails, {
            refundNote: reason,
          });
        }
        changed.push(payment);
      }
    }

    if (changed.length > 0) {
      await repo.save(changed);
    }

    const refundRepo = manager.getRepository(PaymentRefund);
    const openRefunds = await refundRepo.find({
      where: { bookingId, status: RefundRequestStatus.REQUESTED },
      lock: { mode: 'pessimistic_write' },
    });
    if (openRefunds.length > 0) {
      for (const refund of openRefunds) {
        refund.status = RefundRequestStatus.APPROVED_SIMULATED;
        refund.reviewedBy = adminId ?? null;
        refund.reviewNote = reason;
        refund.reviewedAt = now;
      }
      await refundRepo.save(openRefunds);
    }

    const primary = pickPrimaryPayment(payments);
    return primary ? toPaymentSummary(primary) : null;
  }

  /** Chạy sau commit: hủy trên PayOS các link vừa bị hủy trong DB. Lỗi chỉ ghi log */
  async releaseGatewayLinks(bookingId: string): Promise<void> {
    try {
      const payments = await this.paymentRepo.find({
        where: { bookingId, mode: PaymentMode.PAYOS_LIVE },
      });

      for (const payment of payments) {
        if (
          !payment.payosOrderCode ||
          payment.paymentDetails?.gatewayCancelPending !== true
        ) {
          continue;
        }

        const reason =
          typeof payment.paymentDetails.cancellationReason === 'string'
            ? payment.paymentDetails.cancellationReason
            : 'Giao dịch đã bị hủy';
        const done = await this.cancelAtGatewaySafely(
          payment.payosOrderCode,
          reason,
        );
        if (done) {
          await this.paymentRepo.update(
            { id: payment.id },
            {
              paymentDetails: {
                ...withoutKeys(payment.paymentDetails, [
                  'gatewayCancelPending',
                ]),
                gatewayCancelledAt: new Date().toISOString(),
              },
            },
          );
        }
      }
    } catch (error) {
      this.logger.error({
        msg: 'payment.release.failed',
        bookingId,
        error: errorMessage(error),
      });
    }
  }

  async findByBookingId(bookingId: string): Promise<BookingPaymentSummary[]> {
    const payments = await this.paymentRepo.find({
      where: { bookingId },
      order: { createdAt: 'DESC' },
    });
    return orderPrimaryFirst(payments).map(toPaymentSummary);
  }

  async findLatestByBookingIds(
    bookingIds: string[],
  ): Promise<Map<string, BookingPaymentSummary>> {
    const result = new Map<string, BookingPaymentSummary>();
    if (bookingIds.length === 0) return result;

    const payments = await this.paymentRepo.find({
      where: { bookingId: In(bookingIds) },
      order: { createdAt: 'DESC' },
    });

    const grouped = new Map<string, Payment[]>();
    for (const payment of payments) {
      const list = grouped.get(payment.bookingId) ?? [];
      list.push(payment);
      grouped.set(payment.bookingId, list);
    }

    for (const [bookingId, list] of grouped) {
      const primary = pickPrimaryPayment(list);
      if (primary) result.set(bookingId, toPaymentSummary(primary));
    }
    return result;
  }

  // ---------------------------------------------------------------------------
  // Endpoint thanh toán
  // ---------------------------------------------------------------------------

  async getPaymentStatus(
    paymentId: string,
    actor: PaymentActor,
  ): Promise<PaymentStatusResponse> {
    const { payment, booking } = await this.loadAccessible(paymentId, actor, {
      allowProvider: true,
    });
    return this.buildStatus(payment, booking);
  }

  /**
   * Đối soát với cổng, dùng khi webhook bị lỡ hoặc khi khách quay về từ trang PayOS.
   * Query string của return URL không được dùng làm bằng chứng đã trả tiền (BR06).
   */
  async syncPayment(
    paymentId: string,
    actor: PaymentActor,
  ): Promise<PaymentStatusResponse> {
    const { payment, booking } = await this.loadAccessible(paymentId, actor, {
      allowProvider: false,
    });

    const previousStatus = payment.status;
    if (payment.mode === PaymentMode.DEMO) {
      await this.expireDemoIfNeeded(payment);
      const next = await this.getStatusById(payment.id);
      if (next.payment.status !== previousStatus) {
        await this.emitPaymentRealtime(payment.id, 'synced');
      }
      return next;
    }

    if (!this.shouldAskGateway(payment) || this.syncedRecently(payment.id)) {
      return this.buildStatus(payment, booking);
    }

    if (
      isCreateUncertain(payment) &&
      payment.status === PaymentStatus.PENDING
    ) {
      await this.settleUncertainCreate(payment.id);
      const next = await this.getStatusById(payment.id);
      if (next.payment.status !== previousStatus) {
        await this.emitPaymentRealtime(payment.id, 'synced');
      }
      return next;
    }

    let state: GatewayLinkState;
    try {
      state = await this.gateways.payosGateway.fetchState(
        payment.payosOrderCode,
      );
    } catch (error) {
      if (error instanceof PaymentGatewayError) {
        apiBadGateway('errors.payment.gatewayFailed');
      }
      throw error;
    }

    await this.applyGatewayState(payment.id, state);
    await this.releaseGatewayLinks(payment.bookingId);
    // Phát trước khi đơn đi tiếp theo khoản tiền vừa đối soát
    if (
      (await this.getStatusById(payment.id)).payment.status !== previousStatus
    ) {
      await this.emitPaymentRealtime(payment.id, 'synced');
    }
    await this.signal?.emit(payment.bookingId);
    return this.getStatusById(payment.id);
  }

  /**
   * Webhook của PayOS. Chỉ ghi nhận khi chữ ký đúng (SDK kiểm), data.code là "00", và orderCode,
   * paymentLinkId, tiền tệ khớp giao dịch. Gọi lặp với cùng mã tham chiếu không ghi thêm lần nào.
   */
  async handlePayosWebhook(body: unknown): Promise<{ success: true }> {
    const data = await this.gateways.payosGateway.verifyWebhook(body);

    if (data.code !== '00') {
      this.logger.warn({
        msg: 'payment.webhook.notSuccess',
        orderCode: data.orderCode,
        code: data.code,
      });
      return { success: true };
    }

    if (data.orderCode >= DEBT_ORDER_BASE) {
      await this.wallets.webhook(
        data.orderCode,
        data.paymentLinkId,
        data.currency,
      );
      return { success: true };
    }
    const payment = await this.paymentRepo.findOne({
      where: { payosOrderCode: data.orderCode },
    });

    // Payload mẫu khi xác nhận URL webhook (orderCode 123) rơi vào đây: vẫn trả 200, không tạo gì
    if (!payment) {
      this.logger.warn({
        msg: 'payment.webhook.unknownOrder',
        orderCode: data.orderCode,
      });
      return { success: true };
    }

    const mismatch =
      payment.mode !== PaymentMode.PAYOS_LIVE
        ? 'mode'
        : payment.paymentLinkId !== null &&
            data.paymentLinkId !== payment.paymentLinkId
          ? 'paymentLinkId'
          : data.currency.toUpperCase() !== payment.currency.toUpperCase()
            ? 'currency'
            : !(data.amount > 0)
              ? 'amount'
              : null;
    if (mismatch) {
      this.logger.warn({
        msg: 'payment.webhook.mismatch',
        field: mismatch,
        paymentId: payment.id,
        orderCode: data.orderCode,
      });
      return { success: true };
    }

    let webhookApplied = false;
    await this.dataSource.transaction(async (manager) => {
      await this.lockBooking(manager, payment.bookingId);
      const locked = await this.lockPayment(manager, payment.id);
      if (!locked) return;

      const references = toStringArray(locked.paymentDetails?.references);
      if (data.reference && references.includes(data.reference)) return;

      const paidBefore = Number(locked.paymentDetails?.amountPaid) || 0;
      await this.applyPaidAmount(manager, locked, {
        totalPaid: paidBefore + data.amount,
        reference: data.reference || null,
        paidAt: parsePayosDateTime(data.transactionDateTime) ?? new Date(),
        references: data.reference
          ? [...references, data.reference]
          : references,
        paymentLinkId: data.paymentLinkId,
      });
      webhookApplied = true;
    });

    await this.releaseGatewayLinks(payment.bookingId);
    if (webhookApplied) {
      await this.emitPaymentRealtime(payment.id, 'webhook_confirmed', {
        includeWallet: true,
      });
    }
    await this.signal?.emit(payment.bookingId);
    return { success: true };
  }

  async listBookingPayments(
    bookingId: string,
    actor: PaymentActor,
  ): Promise<BookingPaymentSummary[]> {
    const booking = await this.loadBookingForAccess(bookingId);
    this.assertAccess(booking, actor, true);
    return this.findByBookingId(bookingId);
  }

  /**
   * Khách thanh toán (mở phiên PayOS hoặc DEMO), thanh toán lại, hoặc đổi phương thức.
   * Chỉ khi đơn đã được thợ xác nhận (T01). Link PayOS cũ được đối soát và hủy trước khi tạo link mới.
   */
  async createBookingPayment(
    bookingId: string,
    actor: PaymentActor,
    rawMethod: string,
  ): Promise<PaymentStatusResponse> {
    const method = this.resolveMethod(rawMethod);
    const mode = this.currentMode;

    const booking = await this.loadBookingForAccess(bookingId);
    if (booking.customerId !== actor.id) {
      apiForbidden('errors.payment.forbidden');
    }
    // While waiting for confirmation only change the preference, never open a checkout.
    if (
      booking.status === BookingStatus.PENDING &&
      method === PaymentMethod.PAYOS
    ) {
      const id = await this.dataSource.transaction(async (manager) => {
        const locked = await this.lockBooking(manager, bookingId);
        if (
          !locked ||
          locked.customerId !== actor.id ||
          locked.status !== BookingStatus.PENDING
        )
          apiConflict('errors.payment.notPayable');
        const repo = manager.getRepository(Payment);
        const active = await repo.findOne({
          where: { bookingId, status: PaymentStatus.PENDING },
          lock: { mode: 'pessimistic_write' },
        });
        if (
          !active ||
          active.paymentMethod !== PaymentMethod.COD ||
          hasCheckout(active)
        )
          apiConflict('errors.payment.notPayable');
        active.paymentMethod = PaymentMethod.PAYOS;
        active.mode = this.currentMode;
        await repo.save(active);
        return active.id;
      });
      await this.emitPaymentRealtime(id, 'method_changed');
      return this.getStatusById(id);
    }
    this.assertPayableBooking(booking);

    const payments = await this.paymentRepo.find({
      where: { bookingId },
      order: { createdAt: 'DESC' },
    });
    this.assertNotPaid(payments);

    // Bước đối soát, ngoài transaction vì phải gọi PayOS
    const reusable = this.findReusable(payments, method, mode, new Date());
    for (const old of payments) {
      if (
        old !== reusable &&
        old.status === PaymentStatus.PENDING &&
        hasLiveFootprint(old)
      ) {
        await this.reconcileBeforeReplace(old, method === PaymentMethod.COD);
      }
    }
    await this.releaseGatewayLinks(bookingId);
    const stillCancelling = await this.paymentRepo.find({
      where: { bookingId, mode: PaymentMode.PAYOS_LIVE },
    });
    if (
      stillCancelling.some(
        (p) => p.paymentDetails?.gatewayCancelPending === true,
      )
    ) {
      // Link cũ chưa hủy được ở PayOS thì vẫn nhận tiền được: không mở thêm link
      apiConflict('errors.payment.reconcilePending');
    }

    let affected: LostCod[] = [];
    const result = await this.dataSource.transaction(async (manager) => {
      const locked = await this.lockBooking(manager, bookingId);
      if (!locked) {
        apiNotFound('errors.booking.notFound');
      }
      if (locked.customerId !== actor.id) {
        apiForbidden('errors.payment.forbidden');
      }
      this.assertPayableBooking(locked);

      const repo = manager.getRepository(Payment);
      const current = await repo.find({
        where: { bookingId },
        order: { createdAt: 'DESC' },
        lock: { mode: 'pessimistic_write' },
      });
      this.assertNotPaid(current);
      if (method === PaymentMethod.COD)
        affected = await WalletLedger.hold(manager, locked, true);

      const now = new Date();
      const reuse = this.findReusable(current, method, mode, now);
      if (reuse) {
        return {
          paymentId: reuse.id,
          needsCheckout: method !== PaymentMethod.COD && !hasCheckout(reuse),
        };
      }

      const superseded = current.filter(
        (p) => p.status === PaymentStatus.PENDING,
      );
      for (const old of superseded) {
        if (
          hasCheckout(old) &&
          old.expiresAt !== null &&
          old.expiresAt <= now
        ) {
          old.status = PaymentStatus.EXPIRED;
          if (hasLiveFootprint(old)) {
            old.paymentDetails = mergeDetails(old.paymentDetails, {
              gatewayCancelPending: true,
            });
          }
        } else {
          this.markCancelled(
            old,
            'Khách đổi phương thức hoặc tạo lần thanh toán mới',
          );
        }
      }
      if (superseded.length > 0) {
        await repo.save(superseded);
      }

      const created = await this.insertPayment(
        manager,
        bookingId,
        method,
        Math.round(Number(locked.totalPrice)),
      );
      return {
        paymentId: created.id,
        needsCheckout: method !== PaymentMethod.COD,
      };
    });

    await this.releaseGatewayLinks(bookingId);
    if (affected.length) await this.wallets.notifyLostCod(affected);
    if (result.needsCheckout) {
      await this.createCheckout(result.paymentId);
    }
    await this.emitPaymentRealtime(result.paymentId, 'created', {
      includeWallet: method === PaymentMethod.COD,
      affectedCustomerIds: affected.map((row) => row.customerId),
    });
    await this.signal?.emit(bookingId);
    return this.getStatusById(result.paymentId);
  }

  /**
   * Endpoint DEMO: ghi kết quả mô phỏng cho giao dịch DEMO, chỉ khi server chạy PAYMENT_MODE=DEMO.
   * Không bao giờ sửa được giao dịch PAYOS_LIVE (T04).
   */
  async simulateDemoResult(
    paymentId: string,
    actor: PaymentActor,
    outcome: 'success' | 'failure',
  ): Promise<PaymentStatusResponse> {
    if (this.currentMode !== PaymentMode.DEMO) {
      apiForbidden('errors.payment.demoDisabled');
    }

    const { payment } = await this.loadAccessible(paymentId, actor, {
      allowProvider: false,
    });
    if (
      payment.mode !== PaymentMode.DEMO ||
      payment.paymentMethod !== PaymentMethod.PAYOS
    ) {
      apiConflict('errors.payment.demoOnly');
    }
    await this.expireDemoIfNeeded(payment);

    await this.dataSource.transaction(async (manager) => {
      const booking = await this.lockBooking(manager, payment.bookingId);
      if (!booking || booking.customerId !== actor.id) {
        apiForbidden('errors.payment.forbidden');
      }
      const locked = await this.lockPayment(manager, paymentId);
      if (locked?.status === PaymentStatus.EXPIRED) {
        apiConflict('errors.payment.checkoutExpired');
      }
      if (
        !locked ||
        locked.status !== PaymentStatus.PENDING ||
        !hasCheckout(locked)
      ) {
        apiConflict('errors.payment.notPayable');
      }
      // DEMO không có tiền thật nên chặn hẳn sau hạn bắt đầu. Tiền PayOS thật về muộn vẫn phải ghi nhận
      this.assertPayableBooking(booking);

      if (outcome === 'failure') {
        locked.status = PaymentStatus.FAILED;
        locked.paymentDetails = mergeDetails(locked.paymentDetails, {
          failureReason: 'Mô phỏng: thanh toán thất bại',
        });
        await manager.getRepository(Payment).save(locked);
        return;
      }

      await this.applyPaidAmount(manager, locked, {
        totalPaid: Number(locked.amount),
        reference: `DEMO-${locked.id}`,
        paidAt: new Date(),
      });
    });

    await this.emitPaymentRealtime(
      paymentId,
      outcome === 'success' ? 'demo_completed' : 'demo_failed',
      { includeWallet: outcome === 'success' },
    );
    await this.signal?.emit(payment.bookingId);
    return this.getStatusById(paymentId);
  }

  // ---------------------------------------------------------------------------
  // Nội bộ
  // ---------------------------------------------------------------------------

  private resolveMethod(raw?: string): PaymentMethod {
    const method: string = raw ?? PaymentMethod.COD;
    if (!isEnabledPaymentMethod(method)) {
      apiBadRequest('errors.payment.methodUnsupported');
    }
    if (method === PaymentMethod.PAYOS && !this.gateways.current().isReady()) {
      apiServiceUnavailable('errors.payment.payosNotConfigured');
    }
    return method;
  }

  private assertPayableBooking(
    booking: Pick<Booking, 'status' | 'startDeadlineAt' | 'workReportedAt'>,
  ): void {
    const { status } = booking;
    if (status === BookingStatus.PENDING) {
      apiConflict('errors.payment.bookingNotConfirmed');
    }
    if (!PAYABLE_BOOKING_STATUSES.has(status)) {
      apiConflict('errors.payment.bookingClosed');
    }
    // Link mới không kéo dài hạn bắt đầu. Đơn đang xác minh vì khách báo thợ đang làm thì vẫn trả được
    if (
      status === BookingStatus.CONFIRMED &&
      booking.startDeadlineAt &&
      new Date() >= booking.startDeadlineAt &&
      !booking.workReportedAt
    ) {
      apiConflict('errors.booking.deadlinePassed');
    }
  }

  private assertNotPaid(payments: Payment[]): void {
    if (payments.some((p) => isCountedPaid(p))) {
      apiConflict('errors.payment.alreadyPaid');
    }
    if (payments.some((p) => p.status === PaymentStatus.PROCESSING)) {
      apiConflict('errors.payment.processing');
    }
  }

  /**
   * Giao dịch dùng lại được cho yêu cầu này (F5 hoặc bấm lặp không sinh thêm link):
   * cùng phương thức, cùng chế độ, và phiên thanh toán còn hạn hoặc chưa mở.
   */
  private findReusable(
    payments: Payment[],
    method: PaymentMethod,
    mode: PaymentMode,
    now: Date,
  ): Payment | null {
    const candidate = payments.find((p) => p.status === PaymentStatus.PENDING);
    if (!candidate || candidate.paymentMethod !== method) return null;
    if (method === PaymentMethod.COD) return candidate;
    if (candidate.mode !== mode || isCreateUncertain(candidate)) return null;
    if (!hasCheckout(candidate)) return candidate;
    return candidate.expiresAt !== null && candidate.expiresAt > now
      ? candidate
      : null;
  }

  private async insertPayment(
    manager: EntityManager,
    bookingId: string,
    method: PaymentMethod,
    amount: number,
  ): Promise<Payment> {
    const repo = manager.getRepository(Payment);
    return repo.save(
      repo.create({
        bookingId,
        paymentMethod: method,
        mode: this.currentMode,
        amount,
        currency: 'VND',
        status: PaymentStatus.PENDING,
        manualReviewRequired: false,
        transactionId: null,
        payosOrderCode: null,
        paymentLinkId: null,
        paymentLinkUrl: null,
        paymentDetails: null,
        expiresAt: null,
        paidAt: null,
        refundedAt: null,
      }),
    );
  }

  private async allocateOrderCode(): Promise<number> {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const candidate = generatePayosOrderCode();
      const taken = await this.paymentRepo.exists({
        where: { payosOrderCode: candidate },
      });
      if (!taken) return candidate;
    }
    throw new Error('Không sinh được mã đơn PayOS chưa dùng');
  }

  /** Mở phiên thanh toán ở cổng theo chế độ của giao dịch. Chạy ngoài transaction */
  private async createCheckout(paymentId: string): Promise<void> {
    const payment = await this.paymentRepo.findOne({
      where: { id: paymentId },
    });
    if (
      !payment ||
      payment.status !== PaymentStatus.PENDING ||
      payment.paymentMethod !== PaymentMethod.PAYOS ||
      hasCheckout(payment)
    ) {
      return;
    }

    const gateway = this.gateways.forMode(payment.mode);
    if (!gateway.isReady()) {
      await this.markFailed(
        payment,
        gateway.unavailableReason() ?? 'Cổng thanh toán chưa sẵn sàng',
        null,
      );
      return;
    }

    const booking = await this.bookingRepo.findOne({
      where: { id: payment.bookingId },
      select: { id: true, bookingCode: true },
    });
    if (!booking) return;

    let orderCode = payment.payosOrderCode;
    if (payment.mode === PaymentMode.PAYOS_LIVE && orderCode === null) {
      // Lưu mã trước khi gọi PayOS để còn tra cứu được nếu lệnh tạo link bị gián đoạn
      orderCode = await this.allocateOrderCode();
      const saved = await this.paymentRepo.update(
        { id: payment.id, status: PaymentStatus.PENDING },
        { payosOrderCode: orderCode },
      );
      if (!saved.affected) return;
    }

    try {
      const checkout = await gateway.createCheckout({
        paymentId: payment.id,
        orderCode,
        amount: Math.round(Number(payment.amount)),
        bookingCode: booking.bookingCode,
      });

      // Chỉ ghi khi giao dịch vẫn đang chờ: đơn có thể vừa bị hủy trong lúc gọi cổng
      const result = await this.paymentRepo.update(
        { id: payment.id, status: PaymentStatus.PENDING },
        {
          paymentLinkId: checkout.paymentLinkId,
          paymentLinkUrl: checkout.checkoutUrl,
          expiresAt: checkout.expiresAt,
          paymentDetails: mergeDetails(
            withoutKeys(payment.paymentDetails, [
              'gatewayCreateUncertain',
              'failureReason',
            ]),
            checkout.details,
          ),
        },
      );
      if (!result.affected && payment.mode === PaymentMode.PAYOS_LIVE) {
        await this.cancelAtGatewaySafely(orderCode, 'Giao dịch đã bị hủy');
      }
    } catch (error) {
      if (!(error instanceof PaymentGatewayError)) throw error;

      if (error.uncertain && payment.mode === PaymentMode.PAYOS_LIVE) {
        // PayOS có thể đã tạo link: không kết luận thất bại, tra cứu trước (S34.2)
        await this.paymentRepo.update(
          { id: payment.id, status: PaymentStatus.PENDING },
          {
            paymentDetails: mergeDetails(payment.paymentDetails, {
              gatewayCreateUncertain: true,
            }),
          },
        );
        await this.settleUncertainCreate(payment.id);
        return;
      }
      await this.markFailed(payment, error.message, error.code);
    }
  }

  /**
   * Lệnh tạo link bị gián đoạn: hỏi PayOS orderCode đó. Chưa có thì đánh dấu thất bại (an toàn để tạo lại),
   * có mà chưa trả thì hủy (không còn dữ liệu QR), đã trả thì ghi nhận. Vẫn chưa hỏi được thì giữ cờ.
   */
  private async settleUncertainCreate(paymentId: string): Promise<void> {
    const payment = await this.paymentRepo.findOne({
      where: { id: paymentId },
    });
    if (
      !payment ||
      payment.status !== PaymentStatus.PENDING ||
      payment.payosOrderCode === null
    ) {
      return;
    }

    const gateway = this.gateways.payosGateway;
    try {
      let state = await gateway.fetchState(payment.payosOrderCode);
      if (state.status === 'PENDING') {
        await gateway.cancelCheckout(
          payment.payosOrderCode,
          'Mất kết nối khi tạo link thanh toán',
        );
        state = { status: 'NOT_FOUND' };
      }
      await this.applyGatewayState(payment.id, state);
    } catch (error) {
      if (!(error instanceof PaymentGatewayError)) throw error;
      this.logger.warn({
        msg: 'payment.create.stillUncertain',
        paymentId: payment.id,
      });
    }
  }

  /**
   * Trước khi thay link PayOS cũ: hỏi link đó đã được trả chưa rồi hủy nó.
   * Không tạo link mới khi chưa rõ kết quả, vì link cũ vẫn có thể nhận tiền.
   */
  private async reconcileBeforeReplace(
    payment: Payment,
    switchingToCod: boolean,
  ): Promise<void> {
    if (isCreateUncertain(payment)) {
      await this.settleUncertainCreate(payment.id);
      const after = await this.paymentRepo.findOne({
        where: { id: payment.id },
      });
      if (after?.status === PaymentStatus.PENDING) {
        apiConflict('errors.payment.reconcilePending');
      }
      if (after && isCountedPaid(after)) {
        apiConflict('errors.payment.alreadyPaid');
      }
      return;
    }

    const gateway = this.gateways.payosGateway;
    const reason = 'Khách đổi phương thức hoặc tạo lần thanh toán mới';
    let state: GatewayLinkState;
    try {
      state = await gateway.fetchState(payment.payosOrderCode);
      // COD can still fail its wallet check. Only cancel the QR after commit
      // via releaseGatewayLinks, so a rejected switch leaves the old link usable.
      if (switchingToCod && state.status === 'PENDING') return;
      if (state.status === 'PENDING') {
        try {
          await gateway.cancelCheckout(payment.payosOrderCode, reason);
          state = {
            status: 'CANCELLED',
            paymentLinkId: state.paymentLinkId,
            reason,
          };
        } catch (cancelError) {
          if (!(cancelError instanceof PaymentGatewayError)) throw cancelError;
          // PayOS từ chối hủy: có thể khách vừa trả. Hỏi lại một lần
          state = await gateway.fetchState(payment.payosOrderCode);
        }
      }
    } catch (error) {
      if (error instanceof PaymentGatewayError) {
        apiConflict('errors.payment.reconcilePending');
      }
      throw error;
    }

    if (state.status === 'PENDING') {
      apiConflict('errors.payment.reconcilePending');
    }
    await this.applyGatewayState(payment.id, state, { cancelledByUs: true });
    if (state.status === 'PAID') {
      apiConflict('errors.payment.alreadyPaid');
    }
    if (state.status === 'PROCESSING' || state.status === 'UNDERPAID') {
      apiConflict('errors.payment.processing');
    }
  }

  /** Ghi trạng thái lấy từ cổng, khóa đơn rồi tới giao dịch */
  private async applyGatewayState(
    paymentId: string,
    state: GatewayLinkState,
    options: { cancelledByUs?: boolean } = {},
  ): Promise<void> {
    const payment = await this.paymentRepo.findOne({
      where: { id: paymentId },
      select: { id: true, bookingId: true },
    });
    if (!payment) return;

    await this.dataSource.transaction(async (manager) => {
      await this.lockBooking(manager, payment.bookingId);
      const locked = await this.lockPayment(manager, paymentId);
      if (locked) {
        await this.applyStateLocked(manager, locked, state, options);
      }
    });
  }

  private async applyStateLocked(
    manager: EntityManager,
    payment: Payment,
    state: GatewayLinkState,
    options: { cancelledByUs?: boolean },
  ): Promise<void> {
    const repo = manager.getRepository(Payment);
    const cleanDetails = () =>
      withoutKeys(payment.paymentDetails, ['gatewayCreateUncertain']);

    switch (state.status) {
      case 'PAID':
      case 'PROCESSING':
      case 'UNDERPAID': {
        const latest = state.transactions[state.transactions.length - 1];
        const references = [
          ...new Set([
            ...toStringArray(payment.paymentDetails?.references),
            ...state.transactions
              .map((tx) => tx.reference)
              .filter((ref): ref is string => Boolean(ref)),
          ]),
        ];
        payment.paymentDetails = cleanDetails();
        await this.applyPaidAmount(manager, payment, {
          // PayOS báo PAID nghĩa là đã đủ tiền, kể cả khi thiếu trường amountPaid
          totalPaid:
            state.status === 'PAID'
              ? Math.max(state.amountPaid, Number(payment.amount))
              : state.amountPaid,
          reference: latest?.reference ?? null,
          paidAt: latest?.paidAt ?? new Date(),
          references,
          paymentLinkId: state.paymentLinkId,
        });
        return;
      }
      case 'PENDING':
        return;
      case 'CANCELLED':
        if (payment.status === PaymentStatus.PENDING) {
          payment.status = PaymentStatus.CANCELLED;
          payment.paymentDetails = mergeDetails(
            withoutKeys(cleanDetails(), ['gatewayCancelPending']),
            {
              cancellationReason: state.reason || 'Đã hủy trên trang PayOS',
              ...(options.cancelledByUs
                ? { gatewayCancelledAt: new Date().toISOString() }
                : {}),
            },
          );
          await repo.save(payment);
        }
        return;
      case 'EXPIRED':
      case 'FAILED':
        if (payment.status === PaymentStatus.PENDING) {
          payment.status =
            state.status === 'EXPIRED'
              ? PaymentStatus.EXPIRED
              : PaymentStatus.FAILED;
          payment.paymentDetails = cleanDetails();
          await repo.save(payment);
        }
        return;
      case 'NOT_FOUND':
        if (
          payment.status === PaymentStatus.PENDING &&
          isCreateUncertain(payment)
        ) {
          payment.status = PaymentStatus.FAILED;
          payment.paymentDetails = mergeDetails(cleanDetails(), {
            failureReason:
              'Kết nối PayOS bị gián đoạn khi tạo link. Vui lòng tạo link mới',
          });
          await repo.save(payment);
        }
        return;
    }
  }

  /**
   * Ghi nhận tiền đã về (webhook, sync hoặc DEMO). Đủ tiền thì chốt giao dịch và hủy các giao dịch
   * còn chờ khác của đơn. Đơn đã đóng hoặc đã có khoản thu khác thì vẫn ghi completed (tiền thật đã về)
   * nhưng gắn cờ cần admin xử lý, không mở lại đơn (BR09).
   * Người gọi phải khóa đơn trước, rồi khóa giao dịch.
   */
  private async applyPaidAmount(
    manager: EntityManager,
    payment: Payment,
    input: {
      totalPaid: number;
      reference: string | null;
      paidAt: Date;
      references?: string[];
      paymentLinkId?: string | null;
    },
  ): Promise<void> {
    const repo = manager.getRepository(Payment);

    if (
      payment.status === PaymentStatus.COMPLETED ||
      payment.status === PaymentStatus.REFUNDED
    ) {
      this.logger.warn({
        msg: 'payment.paid.alreadySettled',
        paymentId: payment.id,
      });
      return;
    }

    if (input.paymentLinkId && !payment.paymentLinkId) {
      payment.paymentLinkId = input.paymentLinkId;
    }
    payment.paymentDetails = mergeDetails(payment.paymentDetails, {
      amountPaid: input.totalPaid,
      ...(input.references ? { references: input.references } : {}),
    });

    const booking = await manager.getRepository(Booking).findOne({
      where: { id: payment.bookingId },
      select: { id: true, status: true, providerId: true, codFee: true },
    });
    const bookingClosed =
      !booking || CLOSED_BOOKING_STATUSES.has(booking.status);

    if (input.totalPaid < Number(payment.amount)) {
      // Chuyển thiếu: chưa phải đã thanh toán (T08)
      payment.status = PaymentStatus.PROCESSING;
      if (bookingClosed) {
        this.flagManualReview(payment, 'partial_payment_booking_closed');
      }
      await repo.save(payment);
      return;
    }

    const others = await repo.find({
      where: { bookingId: payment.bookingId },
      lock: { mode: 'pessimistic_write' },
    });
    const otherPayments = others.filter((p) => p.id !== payment.id);
    const paidElsewhere = otherPayments.some((p) => isCountedPaid(p));

    payment.status = PaymentStatus.COMPLETED;
    payment.paidAt = input.paidAt;
    payment.transactionId = await this.availableTransactionId(
      manager,
      input.reference,
      payment.id,
    );

    if (bookingClosed || paidElsewhere) {
      this.flagManualReview(
        payment,
        paidElsewhere ? 'duplicate_payment' : 'paid_after_booking_closed',
      );
      this.logger.warn({
        msg: 'payment.paid.needsManualReview',
        paymentId: payment.id,
        bookingId: payment.bookingId,
        reason: payment.paymentDetails?.manualReviewReason,
      });
      await repo.save(payment);
      return;
    }

    const stillOpen = otherPayments.filter((p) =>
      ACTIVE_PAYMENT_STATUSES.has(p.status),
    );
    for (const other of stillOpen) {
      this.markCancelled(other, 'Đơn đã được thanh toán bằng giao dịch khác');
    }
    await repo.save([payment, ...stillOpen]);
    if (booking && payment.paymentMethod === PaymentMethod.PAYOS)
      await WalletLedger.finish(manager, booking, 'online');
  }

  private flagManualReview(payment: Payment, reason: ManualReviewReason): void {
    payment.manualReviewRequired = true;
    payment.paymentDetails = mergeDetails(payment.paymentDetails, {
      manualReviewReason: reason,
    });
  }

  private markCancelled(payment: Payment, reason: string): void {
    payment.status = PaymentStatus.CANCELLED;
    payment.paymentDetails = mergeDetails(payment.paymentDetails, {
      cancellationReason: reason,
      ...(hasLiveFootprint(payment) ? { gatewayCancelPending: true } : {}),
    });
  }

  private async markFailed(
    payment: Payment,
    reason: string,
    code: string | null,
  ): Promise<void> {
    await this.paymentRepo.update(
      { id: payment.id, status: PaymentStatus.PENDING },
      {
        status: PaymentStatus.FAILED,
        paymentDetails: mergeDetails(
          withoutKeys(payment.paymentDetails, ['gatewayCreateUncertain']),
          { failureReason: reason, ...(code ? { failureCode: code } : {}) },
        ),
      },
    );
  }

  private async expireDemoIfNeeded(payment: Payment): Promise<void> {
    if (
      payment.mode === PaymentMode.DEMO &&
      payment.status === PaymentStatus.PENDING &&
      payment.expiresAt !== null &&
      payment.expiresAt <= new Date()
    ) {
      await this.paymentRepo.update(
        { id: payment.id, status: PaymentStatus.PENDING },
        { status: PaymentStatus.EXPIRED },
      );
    }
  }

  private async availableTransactionId(
    manager: EntityManager,
    reference: string | null,
    paymentId: string,
  ): Promise<string | null> {
    if (!reference) return null;
    const owner = await manager.getRepository(Payment).findOne({
      where: { transactionId: reference },
      select: { id: true },
    });
    if (owner && owner.id !== paymentId) {
      this.logger.warn({ msg: 'payment.reference.duplicated', paymentId });
      return null;
    }
    return reference.slice(0, 150);
  }

  /** true khi đã hủy xong hoặc PayOS từ chối dứt khoát (link đã trả, đã hủy, không tồn tại) */
  private async cancelAtGatewaySafely(
    orderCode: number | null,
    reason: string,
  ): Promise<boolean> {
    try {
      await this.gateways.payosGateway.cancelCheckout(orderCode, reason);
      return true;
    } catch (error) {
      if (error instanceof PaymentGatewayError && !error.uncertain) {
        return true;
      }
      this.logger.error({
        msg: 'payment.cancelLink.failed',
        orderCode,
        error: errorMessage(error),
      });
      return false;
    }
  }

  private shouldAskGateway(payment: Payment): boolean {
    return (
      payment.paymentMethod === PaymentMethod.PAYOS &&
      hasLiveFootprint(payment) &&
      payment.status !== PaymentStatus.COMPLETED &&
      payment.status !== PaymentStatus.REFUNDED &&
      this.gateways.payosGateway.isReady()
    );
  }

  private syncedRecently(paymentId: string): boolean {
    const now = Date.now();
    const last = this.lastSyncAt.get(paymentId) ?? 0;
    if (now - last < SYNC_MIN_INTERVAL_MS) return true;

    if (this.lastSyncAt.size > 1000) {
      for (const [id, at] of this.lastSyncAt) {
        if (now - at > SYNC_MIN_INTERVAL_MS) this.lastSyncAt.delete(id);
      }
    }
    this.lastSyncAt.set(paymentId, now);
    return false;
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

  private lockPayment(
    manager: EntityManager,
    paymentId: string,
  ): Promise<Payment | null> {
    return manager.getRepository(Payment).findOne({
      where: { id: paymentId },
      lock: { mode: 'pessimistic_write' },
    });
  }

  private async loadAccessible(
    paymentId: string,
    actor: PaymentActor,
    options: { allowProvider: boolean },
  ): Promise<{ payment: Payment; booking: AccessBooking }> {
    const payment = await this.paymentRepo.findOne({
      where: { id: paymentId },
    });
    if (!payment) {
      apiNotFound('errors.payment.notFound');
    }
    const booking = await this.loadBookingForAccess(payment.bookingId);
    this.assertAccess(booking, actor, options.allowProvider);
    return { payment, booking };
  }

  private async loadBookingForAccess(
    bookingId: string,
  ): Promise<AccessBooking> {
    const booking = await this.bookingRepo.findOne({
      where: { id: bookingId },
      relations: { provider: true },
      select: {
        id: true,
        bookingCode: true,
        status: true,
        customerId: true,
        totalPrice: true,
        startDeadlineAt: true,
        workReportedAt: true,
        provider: { id: true, userId: true },
      },
    });
    if (!booking) {
      apiNotFound('errors.booking.notFound');
    }
    return booking;
  }

  private assertAccess(
    booking: AccessBooking,
    actor: PaymentActor,
    allowProvider: boolean,
  ): void {
    if (actor.role === UserRole.ADMIN) return;
    if (booking.customerId === actor.id) return;
    if (allowProvider && booking.provider?.userId === actor.id) return;
    apiForbidden('errors.payment.forbidden');
  }

  private async getStatusById(
    paymentId: string,
  ): Promise<PaymentStatusResponse> {
    const payment = await this.paymentRepo.findOne({
      where: { id: paymentId },
    });
    if (!payment) {
      apiNotFound('errors.payment.notFound');
    }
    const booking = await this.loadBookingForAccess(payment.bookingId);
    return this.buildStatus(payment, booking);
  }

  private buildStatus(
    payment: Payment,
    booking: AccessBooking,
  ): PaymentStatusResponse {
    return {
      payment: toPaymentSummary(payment),
      booking: {
        id: booking.id,
        bookingCode: booking.bookingCode,
        status: booking.status,
      },
    };
  }
}

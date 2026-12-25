import {
  ConflictException,
  Injectable,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PinoLogger } from 'nestjs-pino';
import { PaymentRefund } from 'src/app/payment/entities/payment-refund.entity';
import { Payment } from 'src/app/payment/entities/payment.entity';
import { LifecycleSignal } from 'src/app/payment/lifecycle-signal';
import { SettlementService } from 'src/app/payment/settlement/settlement.service';
import { WalletLedger } from 'src/app/payment/wallet/wallet-ledger';
import { BookingStatus } from 'src/shared/types/booking-status.enum';
import { PaymentMethod } from 'src/shared/types/payment-method.enum';
import { PaymentStatus } from 'src/shared/types/payment-status.enum';
import { RefundRequestStatus } from 'src/shared/types/refund-request-status.enum';
import { toVnDisplay } from 'src/shared/utils/vn-time';
import { DataSource, EntityManager } from 'typeorm';
import { BookingPaymentPort } from '../booking-payment.port';
import { hasRequiredInspectionPhotos } from '../booking-state-machine';
import { Booking } from '../entities/booking.entity';
import {
  bookingParties,
  enqueueNotice,
  hasOpenHold,
  openCase,
  openHoldSql,
  recordHistory,
  resolveCases,
  SETTLEABLE_PAYMENT_SQL,
} from './booking-case';
import { LifecycleNoticeService } from './lifecycle-notice.service';
import { LifecycleRealtime } from './lifecycle-realtime';
import {
  CaseCode,
  CLOSE_REASONS,
  directCash,
  isMoneyClear,
  markCompleted,
  markStarted,
  MoneyState,
  moneyState,
  RECURRING_CASES,
  REVIEW_MS,
  SystemCloseCode,
  WORK_CASES,
} from './lifecycle-rules';

const BATCH = 100;
const IDLE_RETRY = '5 minutes';
/** Báo Admin khi một đơn xử lý lỗi liên tiếp đủ số lần này */
const ALERT_AFTER_ATTEMPTS = 3;

const ACTIVE = [
  BookingStatus.PENDING,
  BookingStatus.CONFIRMED,
  BookingStatus.IN_PROGRESS,
];
const CLOSED = [BookingStatus.CANCELLED, BookingStatus.REJECTED];

/** Tiền đã nhận của một giao dịch online, kể cả thiếu hoặc thừa */
function receivedAmount(payment: Payment): number {
  const reported = Number(payment.paymentDetails?.amountPaid) || 0;
  return payment.status === PaymentStatus.COMPLETED
    ? Math.max(reported, Number(payment.amount))
    : payment.status === PaymentStatus.PROCESSING
      ? reported
      : 0;
}

const isDuplicate = (payment: Payment) =>
  payment.paymentDetails?.manualReviewReason === 'duplicate_payment';

const COUNTED_ONLINE = `SELECT 1 FROM payment p WHERE p.booking_id=b.id AND p.payment_method='payos'
  AND p.status='completed' AND NOT p.manual_review_required`;

/**
 * Đẩy đơn qua các bước khi hết hạn, theo giờ máy chủ và không cần ai mở trang.
 * Mỗi bước khóa đơn, đọc lại điều kiện rồi ghi trong một transaction, nên chạy lặp, chạy song song
 * hoặc chạy bù sau khi máy chủ tắt đều cho cùng kết quả.
 * Thứ tự khóa: đơn, giao dịch, ví (giống các luồng thủ công).
 */
@Injectable()
export class BookingLifecycleService implements OnApplicationBootstrap {
  private queue: Promise<void> = Promise.resolve();
  private busy = false;

  constructor(
    private readonly dataSource: DataSource,
    private readonly payments: BookingPaymentPort,
    private readonly settlements: SettlementService,
    private readonly notices: LifecycleNoticeService,
    private readonly realtime: LifecycleRealtime,
    signal: LifecycleSignal,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(BookingLifecycleService.name);
    signal.register(async (bookingId) => {
      await this.runOne(bookingId, true);
      await this.notices.flush();
    });
  }

  /** Quét bù các hạn đã qua trong lúc máy chủ tắt */
  onApplicationBootstrap(): void {
    this.onSchedule();
  }

  @Cron(CronExpression.EVERY_30_SECONDS)
  onSchedule(): void {
    if (this.busy) return;
    void this.tick().catch((error: unknown) => {
      this.logger.error({
        msg: 'lifecycle.tick.failed',
        error: error instanceof Error ? error.message : 'unknown',
      });
    });
  }

  tick(): Promise<void> {
    const run = this.queue.then(() => this.runDue());
    this.queue = run.catch((): void => undefined);
    return run;
  }

  private async runDue(): Promise<void> {
    this.busy = true;
    try {
      const seen = new Set<string>();
      for (;;) {
        const due = (await this.findDue(new Date())).filter(
          (id) => !seen.has(id),
        );
        if (due.length === 0) break;
        for (const id of due) {
          seen.add(id);
          await this.runOne(id);
        }
      }
      const now = new Date();
      await this.notices.remind(now);
      await this.notices.remindOverdue(now);
      await this.notices.flush();
    } finally {
      this.busy = false;
    }
  }

  private async findDue(now: Date): Promise<string[]> {
    const rows = await this.dataSource.query<{ id: string }[]>(
      `SELECT b.id FROM booking b
       WHERE (b.lifecycle_next_run_at IS NULL OR b.lifecycle_next_run_at <= $1) AND (
         (NOT ${openHoldSql('b.id')} AND (
           (b.status='PENDING' AND b.accept_deadline_at <= $1)
           OR (b.status='CONFIRMED' AND b.start_deadline_at <= $1)
           OR (b.status='IN_PROGRESS' AND COALESCE(b.acceptance_deadline_at, b.evidence_deadline_at) <= $1)
           OR (b.status='COMPLETED' AND b.settlement_due_at <= $1 AND ${SETTLEABLE_PAYMENT_SQL}
             AND NOT EXISTS (SELECT 1 FROM provider_settlement s WHERE s.booking_id=b.id))
           OR EXISTS (SELECT 1 FROM payment_refund r WHERE r.booking_id=b.id AND r.status='requested'
             AND r.requested_by IS NULL AND r.due_at <= $1 AND b.close_code = ANY($2))))
         OR EXISTS (SELECT 1 FROM booking_case c WHERE c.booking_id=b.id AND c.status='OPEN' AND c.code = ANY($3))
         OR (b.status IN ('CANCELLED','REJECTED') AND EXISTS (SELECT 1 FROM payment p
           WHERE p.booking_id=b.id AND p.payment_method='payos' AND (
             p.payment_details LIKE '%"gatewayCancelPending":true%'
             OR ((p.status='completed' OR p.status='processing')
               AND (p.manual_review_required OR b.close_code IS NOT NULL)
               AND NOT EXISTS (SELECT 1 FROM payment_refund r WHERE r.payment_id=p.id)))))
       )
       ORDER BY b.lifecycle_next_run_at NULLS FIRST, b.updated_at LIMIT ${BATCH}`,
      [now, Object.keys(CLOSE_REASONS), RECURRING_CASES],
    );
    return rows.map((row) => row.id);
  }

  /** Lỗi của một đơn không chặn đơn khác: lùi lịch thử lại và báo Admin nếu lỗi lặp lại */
  private async runOne(bookingId: string, signalled = false): Promise<void> {
    try {
      const progressed = await this.process(bookingId);
      await this.dataSource.query(
        `UPDATE booking SET lifecycle_attempts=0, lifecycle_error=NULL,
           lifecycle_next_run_at=CASE WHEN $3 THEN NULL ELSE $2::timestamptz + interval '${IDLE_RETRY}' END
         WHERE id=$1`,
        // Đơn vừa có thay đổi thì không lùi lịch, để không lỡ hạn kế tiếp
        [bookingId, new Date(), progressed || signalled],
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown';
      this.logger.error({
        msg: 'lifecycle.process.failed',
        bookingId,
        error: message,
      });
      const [rows] = await this.dataSource.query<
        [{ attempts: number; code: string }[], number]
      >(
        `UPDATE booking SET lifecycle_attempts=lifecycle_attempts+1, lifecycle_error=$3,
           lifecycle_next_run_at=$2::timestamptz + least(power(2, least(lifecycle_attempts, 6)), 60) * interval '1 minute'
         WHERE id=$1 RETURNING lifecycle_attempts AS attempts, booking_code AS code`,
        [bookingId, new Date(), message.slice(0, 500)],
      );
      if (rows[0]?.attempts === ALERT_AFTER_ATTEMPTS) {
        await enqueueNotice(this.dataSource.manager, {
          key: `failure:${bookingId}:${Date.now()}`,
          to: 'ADMINS',
          bookingId,
          title: `Lỗi vận hành: đơn #${rows[0].code}`,
          body: `Hệ thống chưa xử lý được bước quá hạn sau ${ALERT_AFTER_ATTEMPTS} lần và vẫn đang thử lại. Hãy kiểm tra nhật ký máy chủ.`,
        });
      }
    }
  }

  /** Đi qua mọi bước đã đủ điều kiện theo đúng thứ tự. Trả true nếu có thay đổi */
  async process(bookingId: string): Promise<boolean> {
    const watch = await this.realtime.watch(bookingId);
    let progressed = false;
    try {
      for (let i = 0; i < 8; i += 1) {
        let known: boolean | null = null;
        if (await this.needsReconcile(bookingId)) {
          known = await this.payments.reconcile(bookingId);
          await this.payments.releaseGatewayLinks(bookingId);
        }
        const result = await this.dataSource.transaction((manager) =>
          this.step(manager, bookingId, new Date(), known),
        );
        if (result === 'none') break;
        progressed = true;
        // Báo ngay khi trạng thái đã commit, không chờ các lượt gọi PayOS phía sau
        await watch.flush('lifecycle');
        if (result === 'closed') {
          // Hủy link rồi hỏi lại một lần, phòng khi khách vừa trả ngay trước lúc hủy
          await this.payments.releaseGatewayLinks(bookingId);
          await this.payments.reconcile(bookingId);
        }
      }
      return (await this.settleIfDue(bookingId)) || progressed;
    } finally {
      // Kể cả hồ sơ mở hoặc gỡ mà đơn chưa đi tiếp, và phần đã commit trước khi gặp lỗi
      await watch.flush('lifecycle');
    }
  }

  private async needsReconcile(bookingId: string): Promise<boolean> {
    const [row] = await this.dataSource.query<{ needed: boolean }[]>(
      `SELECT NOT EXISTS (${COUNTED_ONLINE}) AND (
         (b.status='CONFIRMED' AND b.start_deadline_at <= $2)
         OR (b.status='IN_PROGRESS' AND b.acceptance_deadline_at <= $2)
         OR EXISTS (SELECT 1 FROM booking_case c WHERE c.booking_id=b.id AND c.status='OPEN' AND c.code = ANY($3))
         OR (b.status IN ('CANCELLED','REJECTED') AND EXISTS (SELECT 1 FROM payment p WHERE p.booking_id=b.id
           AND p.payment_details LIKE '%"gatewayCancelPending":true%'))
       ) AS needed FROM booking b WHERE b.id=$1`,
      [bookingId, new Date(), RECURRING_CASES],
    );
    return row?.needed === true;
  }

  private async step(
    manager: EntityManager,
    bookingId: string,
    now: Date,
    gatewayKnown: boolean | null,
  ): Promise<'none' | 'moved' | 'closed'> {
    const booking = await manager.getRepository(Booking).findOne({
      where: { id: bookingId },
      lock: { mode: 'for_no_key_update' },
    });
    if (!booking) return 'none';
    const payments = await manager.getRepository(Payment).find({
      where: { bookingId },
      order: { createdAt: 'DESC' },
      lock: { mode: 'pessimistic_write' },
    });
    const money = moneyState(payments);

    await this.syncCases(manager, booking, payments, money, gatewayKnown, now);
    if (ACTIVE.includes(booking.status)) {
      if (await hasOpenHold(manager, bookingId)) return 'none';
      return this.advance(manager, booking, payments, money, now);
    }
    const opened = await this.ensureRefund(manager, booking, payments, now);
    const approved = await this.autoApproveRefund(
      manager,
      booking,
      payments,
      now,
    );
    return opened || approved ? 'moved' : 'none';
  }

  private async advance(
    manager: EntityManager,
    booking: Booking,
    payments: Payment[],
    money: MoneyState,
    now: Date,
  ): Promise<'none' | 'moved' | 'closed'> {
    const past = (deadline: Date | null) =>
      deadline !== null && now >= deadline;

    switch (booking.status) {
      case BookingStatus.PENDING:
        if (!past(booking.acceptDeadlineAt)) return 'none';
        await this.close(manager, booking, 'PROVIDER_NO_RESPONSE', now);
        return 'closed';

      case BookingStatus.CONFIRMED:
        if (booking.workReportedAt && isMoneyClear(money)) {
          await this.startFromReport(manager, booking);
          return 'moved';
        }
        if (!past(booking.startDeadlineAt)) return 'none';
        await this.close(
          manager,
          booking,
          // Tiền về sau hạn thì thợ không có cơ hội bắt đầu, không tính là thợ không đến
          isMoneyClear(money) &&
            !payments.some(
              (p) =>
                p.paymentMethod !== PaymentMethod.COD &&
                p.paidAt !== null &&
                p.paidAt >= booking.startDeadlineAt,
            )
            ? 'PROVIDER_NO_SHOW'
            : 'CUSTOMER_UNPAID',
          now,
        );
        return 'closed';

      case BookingStatus.IN_PROGRESS:
        if (hasRequiredInspectionPhotos(booking.inspectionImages)) {
          if (!past(booking.acceptanceDeadlineAt)) return 'none';
          await this.completeSilently(manager, booking, payments, now);
          return 'moved';
        }
        if (!past(booking.evidenceDeadlineAt)) return 'none';
        await this.close(manager, booking, 'NO_EVIDENCE', now);
        return 'closed';

      default:
        return 'none';
    }
  }

  /** Mở hoặc gỡ hồ sơ theo tình trạng tiền thực tế */
  private async syncCases(
    manager: EntityManager,
    booking: Booking,
    payments: Payment[],
    money: MoneyState,
    gatewayKnown: boolean | null,
    now: Date,
  ): Promise<void> {
    const bookingId = booking.id;
    const active = ACTIVE.includes(booking.status);
    const wanted = new Map<CaseCode, { sourceKey?: string; detail?: string }>();
    const resolve: CaseCode[] = [];

    const partial = payments.find(
      (p) => p.status === PaymentStatus.PROCESSING && receivedAmount(p) > 0,
    );
    if (partial && money !== 'ONLINE_PAID') {
      wanted.set('PAYMENT_PARTIAL', {
        sourceKey: partial.id,
        detail: `Đã nhận ${receivedAmount(partial).toLocaleString('vi-VN')}đ trên ${Number(partial.amount).toLocaleString('vi-VN')}đ`,
      });
    } else resolve.push('PAYMENT_PARTIAL');

    if (active) {
      const workClaimed =
        (booking.status === BookingStatus.CONFIRMED &&
          booking.workReportedAt !== null &&
          booking.startDeadlineAt !== null &&
          now >= booking.startDeadlineAt) ||
        (booking.status === BookingStatus.IN_PROGRESS &&
          booking.acceptanceDeadlineAt !== null &&
          now >= booking.acceptanceDeadlineAt);
      if (workClaimed && money === 'UNPAID') wanted.set('PAYMENT_UNPAID', {});
      else resolve.push('PAYMENT_UNPAID');

      if (gatewayKnown === false && !isMoneyClear(money)) {
        wanted.set('PAYMENT_UNKNOWN', {});
      } else if (gatewayKnown === true || isMoneyClear(money)) {
        resolve.push('PAYMENT_UNKNOWN');
      }
    } else {
      await resolveCases(manager, {
        bookingId,
        // Đơn cũ đã hoàn tất mà vẫn thiếu mốc quyết toán thì phải chờ Admin rà soát
        codes:
          CLOSED.includes(booking.status) || booking.settlementDueAt
            ? [...WORK_CASES, 'LEGACY_REVIEW']
            : WORK_CASES,
        adminId: null,
        resolution: 'AUTO',
        note: 'Đơn đã có kết quả',
        now,
      });
    }

    for (const [code, extra] of wanted) {
      await openCase(manager, {
        bookingId,
        code,
        ...extra,
        once: !active,
        now,
      });
    }
    await resolveCases(manager, {
      bookingId,
      codes: resolve,
      adminId: null,
      resolution: 'AUTO',
      note: 'Trạng thái tiền đã được đối chiếu',
      now,
    });

    for (const payment of payments) {
      if (
        payment.status !== PaymentStatus.COMPLETED ||
        payment.paymentMethod === PaymentMethod.COD
      )
        continue;
      if (receivedAmount(payment) > Number(payment.amount)) {
        await openCase(manager, {
          bookingId,
          code: 'PAYMENT_OVERPAID',
          sourceKey: payment.id,
          once: true,
          detail: `Đã nhận ${receivedAmount(payment).toLocaleString('vi-VN')}đ trên ${Number(payment.amount).toLocaleString('vi-VN')}đ`,
          now,
        });
      }
      if (isDuplicate(payment)) {
        await openCase(manager, {
          bookingId,
          code: 'PAYMENT_DUPLICATE',
          sourceKey: payment.id,
          once: true,
          now,
        });
      }
    }
  }

  private async startFromReport(
    manager: EntityManager,
    booking: Booking,
  ): Promise<void> {
    const startedAt = booking.workReportedAt;
    booking.status = BookingStatus.IN_PROGRESS;
    markStarted(booking, startedAt);
    await manager.getRepository(Booking).save(booking);
    await recordHistory(manager, {
      bookingId: booking.id,
      oldStatus: BookingStatus.CONFIRMED,
      newStatus: BookingStatus.IN_PROGRESS,
      userId: null,
      event: 'STARTED_FROM_REPORT',
      reason: `Bắt đầu theo báo "Thợ đang làm" lúc ${toVnDisplay(startedAt)}`,
      deadlineAt: booking.evidenceDeadlineAt,
    });
    const party = await bookingParties(manager, booking.id);
    await enqueueNotice(manager, {
      key: `started:${booking.id}`,
      to: [party.provider_user_id],
      bookingId: booking.id,
      title: `Khách báo bạn đang làm đơn #${party.code}`,
      body: `Đơn đã chuyển sang Đang thực hiện. Nếu không đúng, hãy phản hồi trong đơn. Hạn làm dự kiến: ${toVnDisplay(booking.workDueAt)}.`,
    });
  }

  private async close(
    manager: EntityManager,
    booking: Booking,
    code: SystemCloseCode,
    now: Date,
  ): Promise<void> {
    const oldStatus = booking.status;
    const reason = CLOSE_REASONS[code];
    const deadlineAt =
      code === 'PROVIDER_NO_RESPONSE'
        ? booking.acceptDeadlineAt
        : code === 'NO_EVIDENCE'
          ? booking.evidenceDeadlineAt
          : booking.startDeadlineAt;
    booking.status = BookingStatus.CANCELLED;
    booking.closeCode = code;
    booking.cancelReason = reason;
    booking.cancelledBy = null;
    await manager.getRepository(Booking).save(booking);
    await recordHistory(manager, {
      bookingId: booking.id,
      oldStatus,
      newStatus: BookingStatus.CANCELLED,
      userId: null,
      event: code,
      reason,
      deadlineAt,
    });
    await this.payments.cancelPendingPayments(manager, booking.id, reason);
    await WalletLedger.finish(manager, booking, 'cancel');
    const payments = await manager.getRepository(Payment).find({
      where: { bookingId: booking.id },
      order: { createdAt: 'DESC' },
    });
    const refund = await this.ensureRefund(manager, booking, payments, now);

    const party = await bookingParties(manager, booking.id);
    const customerHint =
      code === 'PROVIDER_NO_RESPONSE'
        ? ' Khung giờ đã được trả lại, bạn có thể đặt lại với thợ khác.'
        : refund
          ? ' Hệ thống đã mở yêu cầu hoàn tiền (mô phỏng) cho bạn.'
          : '';
    await enqueueNotice(manager, {
      key: `closed:${booking.id}`,
      to: [party.customer_id],
      bookingId: booking.id,
      title: `Đơn #${party.code} đã được hệ thống đóng`,
      body: `${reason}.${customerHint}`,
    });
    await enqueueNotice(manager, {
      key: `closed:${booking.id}`,
      to: [party.provider_user_id],
      bookingId: booking.id,
      title: `Đơn #${party.code} đã được hệ thống đóng`,
      body: `${reason}. Lịch và khoản giữ hoa hồng (nếu có) đã được trả lại.`,
    });
  }

  private async completeSilently(
    manager: EntityManager,
    booking: Booking,
    payments: Payment[],
    now: Date,
  ): Promise<void> {
    const deadlineAt = booking.acceptanceDeadlineAt;
    const cash = directCash(booking, payments);
    const cashNote =
      cash.status === 'UNCONFIRMED'
        ? `. Tiền mặt chưa được xác nhận: ${cash.amount.toLocaleString('vi-VN')}đ`
        : '';
    booking.status = BookingStatus.COMPLETED;
    markCompleted(booking, now);
    await manager.getRepository(Booking).save(booking);
    await recordHistory(manager, {
      bookingId: booking.id,
      oldStatus: BookingStatus.IN_PROGRESS,
      newStatus: BookingStatus.COMPLETED,
      userId: null,
      event: 'AUTO_COMPLETED',
      reason: `Tự hoàn tất vì khách không phản hồi trong 24 giờ${cashNote}`,
      deadlineAt,
    });
    const paid = await this.payments.markCompletedOnAcceptance(
      manager,
      booking.id,
    );
    if (paid?.paymentMethod === String(PaymentMethod.COD)) {
      await WalletLedger.finish(manager, booking, 'accept');
    }
    const party = await bookingParties(manager, booking.id);
    await enqueueNotice(manager, {
      key: `completed:${booking.id}`,
      to: [party.customer_id],
      bookingId: booking.id,
      title: `Đơn #${party.code} đã tự hoàn tất`,
      body: 'Bạn chưa phản hồi trong 24 giờ kể từ khi thợ nộp biên bản. Bạn vẫn có thể gửi khiếu nại trong đơn.',
    });
    await enqueueNotice(manager, {
      key: `completed:${booking.id}`,
      to: [party.provider_user_id],
      bookingId: booking.id,
      title: `Đơn #${party.code} đã tự hoàn tất`,
      body: `Khách không phản hồi trong 24 giờ${cashNote}.`,
    });
  }

  /** Mở yêu cầu hoàn cho tiền online đã thu của đơn đã đóng, kể cả tiền về muộn */
  private async ensureRefund(
    manager: EntityManager,
    booking: Booking,
    payments: Payment[],
    now: Date,
  ): Promise<boolean> {
    const closed = CLOSED.includes(booking.status);
    const repo = manager.getRepository(PaymentRefund);
    const refunds = await repo.find({ where: { bookingId: booking.id } });
    const open = refunds.find(
      (r) => r.status === RefundRequestStatus.REQUESTED,
    );
    if (open) {
      const payment = payments.find((p) => p.id === open.paymentId);
      if (
        open.requestedBy === null &&
        payment &&
        receivedAmount(payment) > 0 &&
        receivedAmount(payment) !== Number(open.amount)
      ) {
        // Khoản về thiếu được chuyển tiếp sau khi mở yêu cầu
        open.amount = receivedAmount(payment);
        await repo.save(open);
        return true;
      }
      return false;
    }
    const waiting = await manager.query<{ source_key: string }[]>(
      `SELECT source_key FROM booking_case WHERE booking_id=$1 AND status='OPEN' AND source_key IS NOT NULL`,
      [booking.id],
    );
    const target = payments.find(
      (p) =>
        p.paymentMethod !== PaymentMethod.COD &&
        receivedAmount(p) > 0 &&
        // Khách tự hủy đơn thì tự gửi yêu cầu như trước; tiền về muộn vẫn được mở tự động
        (closed
          ? booking.closeCode !== null || p.manualReviewRequired
          : isDuplicate(p)) &&
        !refunds.some((r) => r.paymentId === p.id) &&
        !waiting.some((row) => row.source_key === p.id),
    );
    if (!target) return false;

    const dueAt = new Date(now.getTime() + REVIEW_MS);
    const amount = receivedAmount(target);
    await repo.save(
      repo.create({
        bookingId: booking.id,
        paymentId: target.id,
        requestedBy: null,
        amount,
        reason: closed
          ? `Hệ thống mở yêu cầu vì đơn đã đóng: ${booking.cancelReason ?? 'không rõ lý do'}`
          : 'Hệ thống mở yêu cầu cho khoản thanh toán trùng',
        status: RefundRequestStatus.REQUESTED,
        reviewedBy: null,
        reviewNote: null,
        reviewedAt: null,
        dueAt,
        autoApproved: false,
        isRealTransfer: false,
      }),
    );
    const party = await bookingParties(manager, booking.id);
    await enqueueNotice(manager, {
      key: `refund-open:${target.id}`,
      to: 'ADMINS',
      bookingId: booking.id,
      title: `Yêu cầu hoàn mới cho đơn #${party.code}`,
      body: `Hệ thống mở yêu cầu hoàn ${amount.toLocaleString('vi-VN')}đ. Hạn xử lý: ${toVnDisplay(dueAt)}.`,
    });
    await enqueueNotice(manager, {
      key: `refund-open:${target.id}`,
      to: [party.customer_id],
      bookingId: booking.id,
      title: `Đã mở yêu cầu hoàn cho đơn #${party.code}`,
      body: `Số tiền ${amount.toLocaleString('vi-VN')}đ đang chờ duyệt (mô phỏng), hạn xử lý ${toVnDisplay(dueAt)}. Bạn không cần gửi thêm yêu cầu.`,
    });
    return true;
  }

  /** Chỉ duyệt mô phỏng yêu cầu do chính hệ thống mở, tiền khớp đủ và không vướng tranh chấp */
  private async autoApproveRefund(
    manager: EntityManager,
    booking: Booking,
    payments: Payment[],
    now: Date,
  ): Promise<boolean> {
    if (!booking.closeCode || !(booking.closeCode in CLOSE_REASONS)) {
      return false;
    }
    const repo = manager.getRepository(PaymentRefund);
    const refund = await repo.findOne({
      where: { bookingId: booking.id, status: RefundRequestStatus.REQUESTED },
      lock: { mode: 'pessimistic_write' },
    });
    if (!refund || refund.requestedBy !== null || now < refund.dueAt) {
      return false;
    }
    const payment = payments.find((p) => p.id === refund.paymentId);
    if (
      !payment ||
      payment.status !== PaymentStatus.COMPLETED ||
      isDuplicate(payment) ||
      receivedAmount(payment) !== Number(payment.amount) ||
      Number(refund.amount) !== Number(payment.amount) ||
      (await hasOpenHold(manager, booking.id))
    ) {
      return false;
    }
    const [settled] = await manager.query<unknown[]>(
      'SELECT 1 FROM provider_settlement WHERE booking_id=$1',
      [booking.id],
    );
    if (settled) return false;

    refund.status = RefundRequestStatus.APPROVED_SIMULATED;
    refund.autoApproved = true;
    refund.reviewedAt = now;
    refund.reviewNote =
      'Hệ thống tự duyệt sau 48 giờ. Đây là kết quả mô phỏng, không có chuyển khoản thật';
    await repo.save(refund);
    await recordHistory(manager, {
      bookingId: booking.id,
      oldStatus: booking.status,
      newStatus: booking.status,
      userId: null,
      event: 'REFUND_AUTO_APPROVED',
      reason: `Tự duyệt hoàn mô phỏng ${Number(refund.amount).toLocaleString('vi-VN')}đ vì quá 48 giờ`,
      deadlineAt: refund.dueAt,
    });
    const party = await bookingParties(manager, booking.id);
    await enqueueNotice(manager, {
      key: `refund-auto:${refund.id}`,
      to: [party.customer_id],
      bookingId: booking.id,
      title: `Yêu cầu hoàn của đơn #${party.code} đã được duyệt`,
      body: `Hệ thống ghi nhận hoàn ${Number(refund.amount).toLocaleString('vi-VN')}đ. Đây là kết quả mô phỏng, không có chuyển khoản thật.`,
    });
    return true;
  }

  private async settleIfDue(bookingId: string): Promise<boolean> {
    const [row] = await this.dataSource.query<{ due: boolean }[]>(
      `SELECT b.status='COMPLETED' AND b.settlement_due_at <= $2 AND ${SETTLEABLE_PAYMENT_SQL}
         AND NOT EXISTS (SELECT 1 FROM provider_settlement s WHERE s.booking_id=b.id) AS due
       FROM booking b WHERE b.id=$1`,
      [bookingId, new Date()],
    );
    if (!row?.due) return false;
    try {
      await this.settlements.recordSimulated(bookingId, null);
      return true;
    } catch (error) {
      // Admin vừa ghi nhận, hoặc đơn đang vướng khiếu nại hay hoàn tiền: không phải lỗi vận hành
      if (error instanceof ConflictException) return false;
      throw error;
    }
  }
}

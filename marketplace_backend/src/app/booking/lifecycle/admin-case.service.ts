import { Injectable } from '@nestjs/common';
import { Payment } from 'src/app/payment/entities/payment.entity';
import { LifecycleSignal } from 'src/app/payment/lifecycle-signal';
import { LostCod, WalletLedger } from 'src/app/payment/wallet/wallet-ledger';
import { WalletService } from 'src/app/payment/wallet/wallet.service';
import { apiConflict, apiNotFound } from 'src/shared/helpers/api-i18n';
import { BookingStatus } from 'src/shared/types/booking-status.enum';
import { toVnIsoString } from 'src/shared/utils/vn-time';
import { DataSource, EntityManager } from 'typeorm';
import { BookingPaymentPort } from '../booking-payment.port';
import { hasRequiredInspectionPhotos } from '../booking-state-machine';
import {
  CaseAction,
  ListCasesQueryDto,
  ResolveCaseDto,
} from '../dto/booking-action.dto';
import { Booking } from '../entities/booking.entity';
import {
  bookingParties,
  enqueueNotice,
  recordHistory,
  resolveCases,
} from './booking-case';
import { LifecycleRealtime } from './lifecycle-realtime';
import {
  ACCEPTANCE_MS,
  ADMIN_CLOSE_CODE,
  CaseCode,
  EVIDENCE_MS,
  isMoneyClear,
  markCompleted,
  MoneyState,
  moneyState,
  RECURRING_CASES,
  START_GRACE_MS,
  WORK_CASES,
} from './lifecycle-rules';

const ACTIVE: string[] = [
  BookingStatus.PENDING,
  BookingStatus.CONFIRMED,
  BookingStatus.IN_PROGRESS,
];
const WORKING: string[] = [BookingStatus.CONFIRMED, BookingStatus.IN_PROGRESS];
const PAGE_SIZE = 10;

function allowedActions(
  code: CaseCode,
  status: string,
  money: MoneyState,
): CaseAction[] {
  const actions: CaseAction[] = [];
  const active = ACTIVE.includes(status);
  if (!active || !RECURRING_CASES.includes(code) || isMoneyClear(money)) {
    actions.push('RESUME');
  }
  if (WORKING.includes(status) && money === 'UNPAID') {
    actions.push('SWITCH_TO_CASH');
  }
  if (active) actions.push('CANCEL');
  return actions;
}

interface CaseRow {
  id: string;
  booking_id: string;
  booking_code: string;
  booking_status: BookingStatus;
  code: CaseCode;
  reason: string;
  status: 'OPEN' | 'RESOLVED';
  opened_at: Date;
  due_at: Date;
  resolved_at: Date | null;
  resolution: string | null;
  resolution_note: string | null;
  resolver: string | null;
  customer_name: string | null;
  provider_name: string | null;
  total_price: string;
  payments: Payment[] | null;
}

@Injectable()
export class AdminCaseService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly payments: BookingPaymentPort,
    private readonly wallets: WalletService,
    private readonly signal: LifecycleSignal,
    private readonly realtime: LifecycleRealtime,
  ) {}

  async list(query: ListCasesQueryDto) {
    const status = query.status ?? 'OPEN';
    const page = Math.max(1, query.page ?? 1);
    const now = new Date();
    const filter = {
      OPEN: `c.status='OPEN' AND $1::timestamptz IS NOT NULL`,
      OVERDUE: `c.status='OPEN' AND c.due_at <= $1`,
      RESOLVED: `c.status='RESOLVED' AND $1::timestamptz IS NOT NULL`,
    }[status];
    const [rows, [counts]] = await Promise.all([
      this.dataSource.query<CaseRow[]>(
        `SELECT c.*, b.booking_code, b.status AS booking_status, b.total_price,
           cu.name AS customer_name, pp.display_name AS provider_name, ru.name AS resolver,
           (SELECT json_agg(json_build_object('status',p.status,'paymentMethod',p.payment_method,
              'manualReviewRequired',p.manual_review_required,'amount',p.amount))
            FROM payment p WHERE p.booking_id=b.id) AS payments
         FROM booking_case c JOIN booking b ON b.id=c.booking_id
         JOIN "user" cu ON cu.id=b.customer_id JOIN provider_profile pp ON pp.id=b.provider_id
         LEFT JOIN "user" ru ON ru.id=c.resolved_by
         WHERE ${filter}
         ORDER BY ${status === 'RESOLVED' ? 'c.resolved_at DESC' : 'c.due_at'}, c.id
         LIMIT ${PAGE_SIZE} OFFSET $2`,
        [now, (page - 1) * PAGE_SIZE],
      ),
      this.dataSource.query<
        { open: number; overdue: number; resolved: number }[]
      >(
        `SELECT count(*) FILTER (WHERE status='OPEN')::int AS open,
           count(*) FILTER (WHERE status='OPEN' AND due_at <= $1)::int AS overdue,
           count(*) FILTER (WHERE status='RESOLVED')::int AS resolved FROM booking_case`,
        [now],
      ),
    ]);
    const total = {
      OPEN: counts.open,
      OVERDUE: counts.overdue,
      RESOLVED: counts.resolved,
    }[status];
    return {
      items: rows.map((row) => ({
        id: row.id,
        bookingId: row.booking_id,
        bookingCode: row.booking_code,
        bookingStatus: row.booking_status,
        customerName: row.customer_name,
        providerName: row.provider_name,
        totalPrice: Number(row.total_price),
        code: row.code,
        reason: row.reason,
        status: row.status,
        openedAt: toVnIsoString(row.opened_at),
        dueAt: toVnIsoString(row.due_at),
        overdue: row.status === 'OPEN' && now >= row.due_at,
        resolvedAt: row.resolved_at ? toVnIsoString(row.resolved_at) : null,
        resolvedByName:
          row.status === 'OPEN'
            ? null
            : row.resolution === 'AUTO'
              ? 'Hệ thống'
              : row.resolver,
        resolution: row.resolution,
        resolutionNote: row.resolution_note,
        actions:
          row.status === 'OPEN'
            ? allowedActions(
                row.code,
                row.booking_status,
                moneyState(row.payments ?? []),
              )
            : [],
      })),
      counts,
      total,
      page,
      limit: PAGE_SIZE,
      totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    };
  }

  async resolve(caseId: string, adminId: string, dto: ResolveCaseDto) {
    const [found] = await this.dataSource.query<{ booking_id: string }[]>(
      'SELECT booking_id FROM booking_case WHERE id=$1',
      [caseId],
    );
    if (!found) apiNotFound('errors.case.notFound');
    const bookingId = found.booking_id;
    let affected: LostCod[] = [];
    const watch = await this.realtime.watch(bookingId);

    await this.dataSource.transaction(async (manager) => {
      const now = new Date();
      const booking = await manager.getRepository(Booking).findOne({
        where: { id: bookingId },
        lock: { mode: 'for_no_key_update' },
      });
      const [row] = await manager.query<{ code: CaseCode; status: string }[]>(
        'SELECT code,status FROM booking_case WHERE id=$1 FOR UPDATE',
        [caseId],
      );
      if (!booking || row?.status !== 'OPEN') apiConflict('errors.case.closed');
      const money = moneyState(
        await manager.getRepository(Payment).find({ where: { bookingId } }),
      );
      if (
        !allowedActions(row.code, booking.status, money).includes(dto.action)
      ) {
        apiConflict(
          dto.action === 'RESUME'
            ? 'errors.case.stillBlocked'
            : 'errors.case.actionNotAllowed',
        );
      }

      let codes: CaseCode[] = [row.code];
      if (dto.action === 'CANCEL') {
        // Đóng đơn thì mọi vướng mắc về công việc hết ý nghĩa; khoản thừa hoặc trùng vẫn cần đối soát
        codes = [...codes, ...WORK_CASES, 'PAYMENT_PARTIAL', 'LEGACY_REVIEW'];
        await this.cancel(manager, booking, adminId);
      } else if (dto.action === 'SWITCH_TO_CASH') {
        codes = [...codes, 'PAYMENT_UNPAID', 'PAYMENT_UNKNOWN'];
        await this.payments.switchToCash(
          manager,
          bookingId,
          Math.round(Number(booking.totalPrice)),
        );
        affected = await WalletLedger.hold(manager, booking, true);
      } else if (row.code === 'LEGACY_REVIEW') {
        await this.restoreMarks(manager, booking, now);
      }
      await resolveCases(manager, {
        bookingId,
        codes,
        adminId,
        resolution: dto.action,
        note: dto.note,
        now,
      });
    });

    await watch.flush('case_resolved', {
      affectedCustomerIds: affected.map((row) => row.customerId),
    });
    await this.payments.releaseGatewayLinks(bookingId);
    if (affected.length) await this.wallets.notifyLostCod(affected);
    // Gỡ vướng xong thì các mốc cũ được đánh giá lại ngay
    await this.signal.emit(bookingId);
    return { success: true };
  }

  private async cancel(
    manager: EntityManager,
    booking: Booking,
    adminId: string,
  ) {
    const oldStatus = booking.status;
    const reason = 'Quản trị viên đóng đơn sau khi xác minh';
    booking.status = BookingStatus.CANCELLED;
    booking.closeCode = ADMIN_CLOSE_CODE;
    booking.cancelledBy = adminId;
    booking.cancelReason = reason;
    const cashVoided = booking.cashConfirmedAt !== null;
    booking.cashConfirmedAt = null;
    booking.cashConfirmedBy = null;
    booking.cashConfirmedAmount = null;
    await manager.getRepository(Booking).save(booking);
    await recordHistory(manager, {
      bookingId: booking.id,
      oldStatus,
      newStatus: BookingStatus.CANCELLED,
      userId: adminId,
      event: ADMIN_CLOSE_CODE,
      reason: cashVoided
        ? `${reason}. Xác nhận đã thu tiền trước đó hết hiệu lực`
        : reason,
    });
    await this.payments.cancelPendingPayments(manager, booking.id, reason);
    await WalletLedger.finish(manager, booking, 'cancel');
    const party = await bookingParties(manager, booking.id);
    await enqueueNotice(manager, {
      key: `closed:${booking.id}`,
      to: [party.customer_id, party.provider_user_id],
      bookingId: booking.id,
      title: `Đơn #${party.code} đã được đóng`,
      body: `${reason}. Nếu có tiền online đã thu, hệ thống mở yêu cầu hoàn để xét duyệt.`,
    });
  }

  /** Đơn cũ đã được rà soát: đặt mốc mới tính từ bây giờ, không áp mốc cũ thiếu tin cậy */
  private async restoreMarks(
    manager: EntityManager,
    booking: Booking,
    now: Date,
  ) {
    const later = (ms: number) => new Date(now.getTime() + ms);
    if (booking.status === BookingStatus.PENDING) {
      // Giờ hẹn đã qua nên không còn nhận được nữa
      booking.acceptDeadlineAt = now;
    } else if (booking.status === BookingStatus.CONFIRMED) {
      booking.startDeadlineAt = later(START_GRACE_MS);
    } else if (booking.status === BookingStatus.IN_PROGRESS) {
      booking.startedAt ??= now;
      booking.workDueAt = now;
      booking.evidenceDeadlineAt = later(EVIDENCE_MS);
      if (hasRequiredInspectionPhotos(booking.inspectionImages)) {
        booking.acceptanceDeadlineAt = later(ACCEPTANCE_MS);
      }
    } else if (booking.status === BookingStatus.COMPLETED) {
      markCompleted(booking, now);
    }
    await manager.getRepository(Booking).save(booking);
  }
}

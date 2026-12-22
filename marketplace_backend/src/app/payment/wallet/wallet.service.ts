import { Injectable, Optional } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { DataSource } from 'typeorm';
import { NotificationService } from 'src/app/notification/notification.service';
import { RealtimePublisher } from 'src/app/realtime/realtime.publisher';
import {
  apiConflict,
  apiNotFound,
  apiServiceUnavailable,
  apiBadGateway,
} from 'src/shared/helpers/api-i18n';
import { NotificationType } from 'src/shared/types/notification-type.enum';
import { PaymentMode } from 'src/shared/types/payment-mode.enum';
import { PaymentGatewayRegistry } from '../gateways/payment-gateway.registry';
import { PaymentGatewayError } from '../gateways/payment-gateway';
import {
  CREDIT_LIMIT,
  LostCod,
  WalletLedger,
  walletFunds,
} from './wallet-ledger';

export const DEBT_ORDER_BASE = 4_000_000_000_000_000;
type Repayment = {
  id: string;
  provider_id: string;
  amount: number;
  mode: PaymentMode;
  order_code: string;
  link_id: string | null;
  checkout_url: string | null;
  status: 'pending' | 'closed' | 'paid' | 'review';
  expires_at: Date;
  applied: number;
  received: string;
};
export type HistoryQuery = {
  page?: number;
  month?: string;
  kind?: string;
  bookingCode?: string;
};

@Injectable()
export class WalletService {
  constructor(
    private readonly db: DataSource,
    private readonly gateways: PaymentGatewayRegistry,
    private readonly notifications: NotificationService,
    @Optional() private readonly realtimePublisher?: RealtimePublisher,
  ) {}

  private async providerUserId(providerId: string): Promise<string | null> {
    const [row] = await this.db.query<{ user_id: string }[]>(
      'SELECT user_id FROM provider_profile WHERE id=$1',
      [providerId],
    );
    return row?.user_id ?? null;
  }

  async providerId(userId: string) {
    const [provider] = await this.db.query<{ id: string }[]>(
      'SELECT id FROM provider_profile WHERE user_id=$1',
      [userId],
    );
    if (!provider) apiNotFound('errors.wallet.missing');
    return provider.id;
  }

  async notifyLostCod(rows: LostCod[]) {
    for (const row of rows) {
      await this.notifications.createNotification({
        userId: row.customerId,
        type: NotificationType.BOOKING,
        referenceType: 'BOOKING',
        referenceId: row.id,
        title: 'Vui lòng chọn lại cách thanh toán',
        body: `Đơn ${row.bookingCode} hiện chưa hỗ trợ thanh toán trực tiếp. Bạn có thể đổi Thợ hoặc chọn PayOS.`,
      });
    }
  }

  async details(id: string, query: HistoryQuery, admin = false) {
    const { page = 1, kind, month, bookingCode } = query;
    const pageSize = 5;
    const offset = (page - 1) * pageSize;
    const historyFilter = `FROM wallet_entry e LEFT JOIN booking b ON e.booking_id=b.id
        WHERE e.provider_id=$1 AND ($2::text IS NULL OR e.kind=$2)
        AND ($3::text IS NULL OR to_char(e.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM')=$3)
        AND ($4::text IS NULL OR b.booking_code ILIKE '%'||$4||'%')`;
    const params = [id, kind ?? null, month ?? null, bookingCode ?? null];
    const [funds, holds, entries, [{ total }], requests] = await Promise.all([
      walletFunds(this.db.manager, id),
      this.db.query<unknown[]>(
        `SELECT c.booking_id AS "bookingId",b.booking_code AS "bookingCode",
        c.cash::float8,c.credit FROM wallet_cod c JOIN booking b ON b.id=c.booking_id
        WHERE c.provider_id=$1 AND c.state='held' ORDER BY b.created_at DESC`,
        [id],
      ),
      this.db.query<unknown[]>(
        `SELECT e.id,e.kind,e.amount::float8, e.before_state AS "before",e.after_state AS "after",
        e.created_at AS "createdAt", b.booking_code AS "bookingCode",e.cod_collected::float8 AS "codCollected",
        'completed' AS status
        ${historyFilter}
        ORDER BY e.id DESC LIMIT $5 OFFSET $6`,
        [...params, pageSize, offset],
      ),
      this.db.query<{ total: number }[]>(
        `SELECT count(*)::int AS total ${historyFilter}`,
        params,
      ),
      this.db.query<Repayment[]>(
        `SELECT * FROM wallet_repayment WHERE provider_id=$1 AND status IN ('pending','review') ORDER BY created_at DESC`,
        [id],
      ),
    ]);
    return {
      ...funds,
      limit: CREDIT_LIMIT,
      available: funds.balance - funds.held,
      remaining: CREDIT_LIMIT - funds.reserved - funds.debt,
      holds,
      entries,
      total,
      pageSize,
      hasNext: offset + entries.length < total,
      mode: this.gateways.currentMode,
      requests: requests.map((row) =>
        admin ? { ...this.view(row), checkoutUrl: null } : this.view(row),
      ),
    };
  }

  async overview(search = '', onlyDebt = false, page = 1) {
    const [providers, [totals]] = await Promise.all([
      this.db.query<unknown[]>(
        `SELECT p.display_name AS name,p.id,w.balance::float8,w.held::float8,w.debt,w.reserved
        FROM provider_wallet w JOIN provider_profile p ON p.id=w.provider_id
        WHERE (NOT $2 OR w.debt>0) AND ($1='' OR p.display_name ILIKE '%'||$1||'%' OR
          EXISTS (SELECT 1 FROM booking b WHERE b.provider_id=p.id AND b.booking_code ILIKE '%'||$1||'%'))
        ORDER BY w.debt DESC,p.display_name,p.id LIMIT 16 OFFSET $3`,
        [search, onlyDebt, (page - 1) * 15],
      ),
      this.db.query<Record<string, number>[]>(`SELECT
        (SELECT coalesce(sum(debt),0)::float8 FROM provider_wallet) AS debt,
        (SELECT coalesce(sum(cod_collected),0)::float8 FROM wallet_entry) AS cod,
        (SELECT coalesce(sum(commission_amount),0)::float8 FROM provider_settlement) AS payos,
        (SELECT coalesce(sum(net_amount),0)::float8 FROM provider_settlement) AS settled`),
    ]);
    return {
      providers: providers.slice(0, 15),
      hasNext: providers.length > 15,
      totals,
    };
  }

  async withdraw(userId: string, amount: number, requestId: string) {
    const id = await this.providerId(userId);
    const affected = await this.db.transaction(async (m) =>
      (await WalletLedger.lock(m, id)).withdraw(amount, requestId),
    );
    await this.notifyLostCod(affected);
    this.realtimePublisher?.emitWalletUpdated({
      providerId: id,
      providerUserId: userId,
      action: 'withdrawn',
      affectedCustomerIds: affected.map((row) => row.customerId),
    });
    return { success: true };
  }

  private view(row: Repayment) {
    return {
      id: row.id,
      amount: row.amount,
      mode: row.mode,
      status: row.status,
      applied: row.applied,
      received: Number(row.received),
      expiresAt: row.expires_at,
      checkoutUrl: row.status === 'pending' ? row.checkout_url : null,
    };
  }

  async start(userId: string, amount: number, requestId: string) {
    const providerId = await this.providerId(userId);
    const gateway = this.gateways.current();
    if (!gateway.isReady())
      apiServiceUnavailable('errors.payment.payosNotConfigured');
    const orderCode = DEBT_ORDER_BASE + Date.now() * 1000 + randomInt(1000);
    const row = await this.db.transaction(async (m) => {
      const wallet = await WalletLedger.lock(m, providerId);
      const [existing] = await m.query<Repayment[]>(
        `SELECT * FROM wallet_repayment WHERE provider_id=$1
        AND (id=$2 OR status='pending') ORDER BY (id=$2) DESC LIMIT 1`,
        [providerId, requestId],
      );
      if (existing) {
        if (existing.amount !== amount) apiConflict('errors.wallet.pending');
        return existing;
      }
      if (
        !Number.isSafeInteger(amount) ||
        amount <= 0 ||
        amount > wallet.funds.debt
      )
        apiConflict('errors.wallet.repay');
      const [created] = await m.query<Repayment[]>(
        `INSERT INTO wallet_repayment(id,provider_id,amount,mode,order_code,status,expires_at)
        VALUES($1,$2,$3,$4,$5,'pending',$6) RETURNING *`,
        [
          requestId,
          providerId,
          amount,
          gateway.mode,
          orderCode,
          new Date(Date.now() + gateway.checkoutTtlMinutes * 60000),
        ],
      );
      return created;
    });
    if (Number(row.order_code) !== orderCode || row.mode === PaymentMode.DEMO) {
      if (Number(row.order_code) === orderCode) {
        this.realtimePublisher?.emitWalletUpdated({
          providerId,
          providerUserId: userId,
          action: 'repayment_started',
        });
      }
      return this.view(row);
    }
    try {
      const link = await gateway.createCheckout({
        paymentId: row.id,
        bookingCode: String(orderCode),
        orderCode,
        amount,
        purpose: 'debt',
      });
      await this.db.query(
        'UPDATE wallet_repayment SET link_id=$2,checkout_url=$3,expires_at=$4 WHERE id=$1',
        [row.id, link.paymentLinkId, link.checkoutUrl, link.expiresAt],
      );
      this.realtimePublisher?.emitWalletUpdated({
        providerId,
        providerUserId: userId,
        action: 'repayment_started',
      });
      return this.view(await this.lookup(providerId, row.id));
    } catch (error) {
      if (error instanceof PaymentGatewayError && !error.uncertain) {
        await this.db.query(
          "UPDATE wallet_repayment SET status='closed' WHERE id=$1 AND status='pending'",
          [row.id],
        );
        this.realtimePublisher?.emitWalletUpdated({
          providerId,
          providerUserId: userId,
          action: 'repayment_closed',
        });
      }
      apiBadGateway('errors.wallet.gateway');
    }
  }

  private async lookup(providerId: string, id: string) {
    const [row] = await this.db.query<Repayment[]>(
      'SELECT * FROM wallet_repayment WHERE provider_id=$1 AND id=$2',
      [providerId, id],
    );
    if (!row) apiNotFound('errors.wallet.missing');
    return row;
  }

  async sync(userId: string, id: string, demo?: 'success' | 'cancel') {
    const row = await this.lookup(await this.providerId(userId), id);
    if (row.status !== 'pending') return this.view(row);
    if (
      demo &&
      (row.mode !== PaymentMode.DEMO ||
        this.gateways.currentMode !== PaymentMode.DEMO)
    )
      apiConflict('errors.wallet.demo');
    if (row.mode === PaymentMode.DEMO) {
      if (row.expires_at <= new Date() || demo === 'cancel')
        return this.apply(row, 0);
      if (demo === 'success') return this.apply(row, row.amount);
      return this.view(row);
    }
    return this.reconcile(row);
  }

  // The webhook signature is checked by PaymentService. Re-read the authoritative
  // cumulative amount from PayOS instead of summing repeated webhook deliveries.
  async webhook(orderCode: number, linkId: string, currency: string) {
    const [row] = await this.db.query<Repayment[]>(
      'SELECT * FROM wallet_repayment WHERE order_code=$1',
      [orderCode],
    );
    if (
      !row ||
      row.mode !== PaymentMode.PAYOS_LIVE ||
      currency !== 'VND' ||
      (row.link_id && row.link_id !== linkId) ||
      row.status === 'paid' ||
      row.status === 'review'
    )
      return;
    await this.reconcile(row, linkId);
  }

  private async reconcile(row: Repayment, linkId = row.link_id) {
    const state = await this.gateways.payosGateway.fetchState(
      Number(row.order_code),
    );
    if (state.status === 'NOT_FOUND') {
      if (row.expires_at <= new Date()) return this.apply(row, 0);
      return this.view(row);
    }
    if (linkId && state.paymentLinkId !== linkId)
      apiConflict('errors.wallet.gateway');
    if (
      state.status === 'PAID' &&
      Number.isSafeInteger(state.amountPaid) &&
      state.amountPaid > 0
    )
      return this.apply(row, state.amountPaid);
    if (['CANCELLED', 'EXPIRED', 'FAILED'].includes(state.status))
      return this.apply(row, 0);
    return this.view(row);
  }

  private async apply(row: Repayment, received: number) {
    let changedStatus: string | null = null;
    const view = await this.db.transaction(async (m) => {
      const wallet = await WalletLedger.lock(m, row.provider_id);
      const [locked] = await m.query<Repayment[]>(
        'SELECT * FROM wallet_repayment WHERE id=$1 FOR UPDATE',
        [row.id],
      );
      if (
        locked.status === 'paid' ||
        locked.status === 'review' ||
        (locked.mode === PaymentMode.DEMO && locked.status !== 'pending')
      )
        return this.view(locked);
      if (
        locked.mode === PaymentMode.DEMO &&
        (received > wallet.funds.debt || locked.expires_at <= new Date())
      )
        received = 0;
      // A settlement/refund may have paid down the debt while the QR was open.
      const applied = Math.min(wallet.funds.debt, locked.amount, received);
      const status = !received
        ? 'closed'
        : received === locked.amount && applied === received
          ? 'paid'
          : 'review';
      if (applied) await wallet.repay(applied, 'repayment');
      await m.query(
        'UPDATE wallet_repayment SET status=$2,received=$3,applied=$4 WHERE id=$1',
        [locked.id, status, received, applied],
      );
      changedStatus = status;
      return this.view({
        ...locked,
        status,
        received: String(received),
        applied,
      });
    });

    if (changedStatus) {
      const providerUserId = await this.providerUserId(row.provider_id);
      if (providerUserId) {
        this.realtimePublisher?.emitWalletUpdated({
          providerId: row.provider_id,
          providerUserId,
          action: `repayment_${changedStatus}`,
        });
      }
    }

    return view;
  }
}

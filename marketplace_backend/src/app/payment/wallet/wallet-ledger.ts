import { EntityManager } from 'typeorm';
import { Booking } from 'src/app/booking/entities/booking.entity';
import { apiConflict, apiNotFound } from 'src/shared/helpers/api-i18n';
import { PaymentMethod } from 'src/shared/types/payment-method.enum';
import { PaymentStatus } from 'src/shared/types/payment-status.enum';
import { Payment } from '../entities/payment.entity';

export const CREDIT_LIMIT = 100_000;
export const ENTRY_TYPES = [
  'hold',
  'release',
  'charge',
  'refund',
  'settlement',
  'offset',
  'repayment',
  'withdrawal',
] as const;
type EntryType = (typeof ENTRY_TYPES)[number];
type Funds = { balance: number; held: number; debt: number; reserved: number };
type Cod = { cash: number; credit: number; outstanding: number; state: string };
export type LostCod = { id: string; customerId: string; bookingCode: string };

export function capacity(funds: Funds) {
  return (
    funds.balance - funds.held + CREDIT_LIMIT - funds.debt - funds.reserved
  );
}

export async function walletFunds(
  manager: EntityManager,
  providerId: string,
  lock = false,
) {
  const [funds] = await manager.query<Funds[]>(
    `SELECT balance::float8, held::float8, debt, reserved FROM provider_wallet
     WHERE provider_id=$1 ${lock ? 'FOR UPDATE' : ''}`,
    [providerId],
  );
  if (!funds) apiNotFound('errors.wallet.missing');
  return funds;
}

// Lock order: booking (if any), payment, wallet, then individual COD debts.
// All writes use the caller's transaction. Positive balances never include credit.
export class WalletLedger {
  private constructor(
    private readonly manager: EntityManager,
    private readonly providerId: string,
    readonly funds: Funds,
  ) {}

  static async lock(manager: EntityManager, providerId: string) {
    return new WalletLedger(
      manager,
      providerId,
      await walletFunds(manager, providerId, true),
    );
  }

  private async record(
    kind: EntryType,
    amount: number,
    change: Partial<Funds>,
    bookingId: string | null,
    collected = 0,
    requestId?: string,
  ) {
    const next = { ...this.funds };
    for (const key of Object.keys(change) as (keyof Funds)[])
      next[key] += change[key] ?? 0;
    if (!Object.values(next).every(Number.isSafeInteger))
      throw new Error('Invalid wallet amount');
    await this.manager.query(
      'UPDATE provider_wallet SET balance=$2, held=$3, debt=$4, reserved=$5 WHERE provider_id=$1',
      [this.providerId, next.balance, next.held, next.debt, next.reserved],
    );
    await this.manager.query(
      `INSERT INTO wallet_entry(provider_id,kind,amount,booking_id,before_state,after_state,cod_collected,request_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        this.providerId,
        kind,
        amount,
        bookingId,
        this.funds,
        next,
        collected,
        requestId ?? null,
      ],
    );
    Object.assign(this.funds, next);
  }

  private async affected(previous: number, exclude?: string) {
    return this.manager.query<LostCod[]>(
      `SELECT b.id, b.customer_id AS "customerId", b.booking_code AS "bookingCode"
       FROM booking b WHERE b.provider_id=$1 AND b.status='PENDING'
       AND b.cod_fee > $2 AND b.cod_fee <= $3 AND b.id IS DISTINCT FROM $4::uuid
       AND EXISTS (SELECT 1 FROM payment p WHERE p.booking_id=b.id AND p.payment_method='cod' AND p.status='pending')`,
      [this.providerId, capacity(this.funds), previous, exclude ?? null],
    );
  }

  async withdraw(amount: number, requestId: string): Promise<LostCod[]> {
    const [prior] = await this.manager.query<{ amount: string }[]>(
      'SELECT amount FROM wallet_entry WHERE provider_id=$1 AND request_id=$2',
      [this.providerId, requestId],
    );
    if (prior) {
      if (Number(prior.amount) !== amount)
        apiConflict('errors.wallet.duplicate');
      return [];
    }
    if (
      !Number.isSafeInteger(amount) ||
      amount <= 0 ||
      amount > this.funds.balance - this.funds.held
    )
      apiConflict('errors.wallet.withdraw');
    const previous = capacity(this.funds);
    await this.record(
      'withdrawal',
      amount,
      { balance: -amount },
      null,
      0,
      requestId,
    );
    return this.affected(previous);
  }

  async settle(bookingId: string, net: number) {
    await this.record('settlement', net, { balance: net }, bookingId);
    await this.repay(Math.min(net, this.funds.debt), 'offset');
  }

  // Apply oldest debt first, so a later refund reverses only the original order's fees.
  async repay(amount: number, kind: 'repayment' | 'offset') {
    if (!amount) return;
    if (amount < 0 || amount > this.funds.debt)
      apiConflict('errors.wallet.repay');
    const rows = await this.manager.query<
      { booking_id: string; outstanding: number }[]
    >(
      `SELECT booking_id,outstanding FROM wallet_cod WHERE provider_id=$1 AND outstanding>0
       ORDER BY charged_at,booking_id FOR UPDATE`,
      [this.providerId],
    );
    for (const row of rows) {
      const paid = Math.min(amount, row.outstanding);
      await this.manager.query(
        'UPDATE wallet_cod SET outstanding=outstanding-$2 WHERE booking_id=$1',
        [row.booking_id, paid],
      );
      await this.record(
        kind,
        paid,
        { balance: kind === 'offset' ? -paid : 0, debt: -paid },
        row.booking_id,
        paid,
      );
      amount -= paid;
      if (!amount) return;
    }
    throw new Error('Unbalanced COD debt');
  }

  static async hold(
    manager: EntityManager,
    booking: Booking,
    customerSwitch = false,
  ): Promise<LostCod[]> {
    const fee = booking.codFee;
    if (!fee) return [];
    if (
      !customerSwitch &&
      !(await manager.getRepository(Payment).exists({
        where: {
          bookingId: booking.id,
          paymentMethod: PaymentMethod.COD,
          status: PaymentStatus.PENDING,
        },
      }))
    )
      return [];
    const wallet = await WalletLedger.lock(manager, booking.providerId);
    const [existing] = await manager.query<{ state: string }[]>(
      'SELECT state FROM wallet_cod WHERE booking_id=$1',
      [booking.id],
    );
    if (existing?.state === 'held') return [];
    const previous = capacity(wallet.funds);
    if (existing || fee > previous)
      apiConflict(
        customerSwitch
          ? 'errors.wallet.codUnavailable'
          : 'errors.wallet.insufficient',
      );
    const cash = Math.min(fee, wallet.funds.balance - wallet.funds.held);
    const credit = fee - cash;
    await manager.query(
      `INSERT INTO wallet_cod(booking_id,provider_id,cash,credit,state) VALUES ($1,$2,$3,$4,'held')`,
      [booking.id, booking.providerId, cash, credit],
    );
    await wallet.record(
      'hold',
      fee,
      { held: cash, reserved: credit },
      booking.id,
    );
    return wallet.affected(previous, booking.id);
  }

  static async finish(
    manager: EntityManager,
    booking: Booking,
    action: 'accept' | 'resolve' | 'cancel' | 'online',
  ) {
    if (!booking.codFee) return;
    const wallet = await WalletLedger.lock(manager, booking.providerId);
    const [row] = await manager.query<Cod[]>(
      `SELECT cash::float8,credit,outstanding,state
      FROM wallet_cod WHERE booking_id=$1 FOR UPDATE`,
      [booking.id],
    );
    if (!row || row.state === 'refunded' || row.state === 'released') {
      if (action === 'accept') apiConflict('errors.wallet.noHold');
      return;
    }
    const { cash, credit, outstanding } = row;
    const amount = cash + credit;
    if (row.state === 'charged') {
      if (action !== 'cancel') return;
      const refund = amount - outstanding;
      await manager.query(
        "UPDATE wallet_cod SET state='refunded',outstanding=0 WHERE booking_id=$1",
        [booking.id],
      );
      await wallet.record(
        'refund',
        amount,
        { balance: refund, debt: -outstanding },
        booking.id,
        -refund,
      );
      return;
    }
    if (action === 'accept' || action === 'resolve') {
      const pending = await manager.query<unknown[]>(
        "SELECT 1 FROM report WHERE booking_id=$1 AND status IN ('OPEN','REVIEWING') LIMIT 1",
        [booking.id],
      );
      if (pending.length) return;
      await manager.query(
        "UPDATE wallet_cod SET state='charged',outstanding=credit,charged_at=clock_timestamp() WHERE booking_id=$1",
        [booking.id],
      );
      await wallet.record(
        'charge',
        amount,
        { balance: -cash, held: -cash, reserved: -credit, debt: credit },
        booking.id,
        cash,
      );
    } else {
      await manager.query(
        "UPDATE wallet_cod SET state='released' WHERE booking_id=$1",
        [booking.id],
      );
      await wallet.record(
        'release',
        amount,
        { held: -cash, reserved: -credit },
        booking.id,
      );
    }
  }
}

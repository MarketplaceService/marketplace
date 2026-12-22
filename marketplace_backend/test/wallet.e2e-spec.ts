import request from 'supertest';
import { AdminDashboardService } from 'src/app/admin/admin-dashboard.service';
import { DEBT_ORDER_BASE } from 'src/app/payment/wallet/wallet.service';
import { v7 as uuid } from 'uuid';
import { BookingService } from 'src/app/booking/booking.service';
import { PaymentService } from 'src/app/payment/payment.service';
import { SettlementService } from 'src/app/payment/settlement/settlement.service';
import { PaymentGatewayRegistry } from 'src/app/payment/gateways/payment-gateway.registry';
import {
  WalletLedger,
  walletFunds,
} from 'src/app/payment/wallet/wallet-ledger';
import { WalletService } from 'src/app/payment/wallet/wallet.service';
import { ReportService } from 'src/app/report/report.service';
import { PaymentMode } from 'src/shared/types/payment-mode.enum';
import { PaymentMethod } from 'src/shared/types/payment-method.enum';
import { UserRole } from 'src/shared/types/user-role.enum';
import { ReportStatus } from 'src/shared/types/report-status.enum';
import {
  addDays,
  dayOfWeekOf,
  todayInVietnam,
  vnDateTime,
} from 'src/shared/utils/vn-time';
import {
  createE2EApp,
  createTestUserWithSession,
  type E2EContext,
} from './e2e-helpers';

describe('#162 Provider wallet (PostgreSQL, DEMO)', () => {
  let ctx: E2EContext;
  const provider = uuid(),
    other = uuid(),
    category = uuid(),
    serviceId = uuid(),
    addressId = uuid();
  const date = addDays(todayInVietnam(), 4);
  let customer: { id: string; role: UserRole; token: string };
  let worker: { id: string; role: UserRole; token: string };
  let second: { id: string; role: UserRole; token: string };
  let admin: { id: string; role: UserRole; token: string };
  const users: string[] = [];
  const query = (sql: string, args: unknown[] = []) =>
    ctx.dataSource.query<unknown[]>(sql, args);
  const funds = () => walletFunds(ctx.dataSource.manager, provider);
  const wallet = () => ctx.app.get(WalletService);
  const bookings = () => ctx.app.get(BookingService);
  const payments = () => ctx.app.get(PaymentService);
  const confirm = (id: string) => bookings().confirmBooking(worker.id, id);
  const get = (path: string, actor = worker) =>
    request(ctx.app.getHttpServer())
      .get('/api/v1/' + path)
      .set('Authorization', 'Bearer ' + actor.token);
  const post = (path: string, body: object, actor = worker) =>
    request(ctx.app.getHttpServer())
      .post('/api/v1/' + path)
      .set('Authorization', 'Bearer ' + actor.token)
      .send(body);
  const payload = (hour: number) => ({
    serviceId,
    addressId,
    scheduledStartAt: vnDateTime(date, hour + ':00').toISOString(),
  });
  const book = async (hour: number, method = PaymentMethod.COD) => {
    const { id } = await bookings().createBooking(customer.id, {
      ...payload(hour),
      paymentMethod: method,
    });
    return id;
  };
  const complete = async (id: string) => {
    // Isolate the acceptance hook from the external photo storage service.
    await query(
      `UPDATE booking SET status='IN_PROGRESS',inspection_images='{"before":[{}],"after":[{}]}' WHERE id=$1`,
      [id],
    );
    return bookings().completeBooking(customer.id, id);
  };
  const dispute = async (id: string) => {
    const reportId = uuid();
    await query(
      `INSERT INTO report(id,booking_id,reporter_id,reported_provider_id,reason,description,status,due_at)
      VALUES ($1,$2,$3,$4,'Test','Wallet dispute','OPEN',now()+interval '48 hours')`,
      [reportId, id, customer.id, provider],
    );
    return (refund: boolean) =>
      ctx.app.get(ReportService).resolveReport(reportId, admin, {
        decision: refund ? ReportStatus.RESOLVED : ReportStatus.REJECTED,
        resolutionNote: 'Test verdict',
        disputeAction: refund ? 'REFUND_CUSTOMER' : 'KEEP_FOR_PROVIDER',
      });
  };
  beforeAll(async () => {
    ctx = await createE2EApp();
    if (ctx.app.get(PaymentGatewayRegistry).currentMode !== PaymentMode.DEMO)
      throw new Error('Run wallet tests in DEMO only');
    const actor = async (role: 'provider' | 'customer' | 'admin') => {
      const { token, userId } = await createTestUserWithSession(
        ctx.dataSource,
        { role, email: uuid() + '@test.local', name: 'Wallet ' + role },
      );
      users.push(userId);
      return { token, id: userId, role: role as UserRole };
    };
    worker = await actor('provider');
    second = await actor('provider');
    customer = await actor('customer');
    admin = await actor('admin');
    await query(
      `INSERT INTO provider_profile(id,user_id,display_name,verification_status,is_online) VALUES
      ($1,$2,'Thợ Ví','APPROVED',true),($3,$4,'Thợ khác','APPROVED',true)`,
      [provider, worker.id, other, second.id],
    );
    await query(
      "INSERT INTO service_category(id,name,slug) VALUES ($1,'Test Wallet',$2)",
      [category, category],
    );
    await query(
      `INSERT INTO service(id,provider_id,category_id,title,description,base_price,price_unit,duration_minutes,status)
      VALUES ($1,$2,$3,'Test Wallet','Test',300000,'FIXED',60,'ACTIVE')`,
      [serviceId, provider, category],
    );
    await query(
      `INSERT INTO address(id,user_id,full_name,phone,address_line1,ward,city,latitude,longitude,is_default)
      VALUES ($1,$2,'Wallet','0911999888','123 Lê Văn Việt','Hiệp Phú','TP.HCM',10.8456,106.7719,true)`,
      [addressId, customer.id],
    );
    await query(
      `INSERT INTO provider_service_area(id,provider_id,area_name,center_latitude,center_longitude,radius_km,is_active)
      VALUES ($1,$2,'Q9',10.8456,106.7719,15,true)`,
      [uuid(), provider],
    );
    await query(
      `INSERT INTO provider_availability(id,provider_id,day_of_week,start_time,end_time,is_active)
      VALUES ($1,$2,$3,'08:00','21:00',true)`,
      [uuid(), provider, dayOfWeekOf(date)],
    );
  }, 30000);
  async function clean() {
    for (const table of [
      'wallet_repayment',
      'wallet_entry',
      'provider_settlement',
    ])
      await query('DELETE FROM ' + table + ' WHERE provider_id=$1', [provider]);
    for (const table of ['conversation', 'report', 'payment'])
      await query(
        'DELETE FROM ' +
          table +
          ' WHERE booking_id IN (SELECT id FROM booking WHERE provider_id=$1)',
        [provider],
      );
    await query('DELETE FROM booking WHERE provider_id=$1', [provider]);
    await query(
      'UPDATE provider_wallet SET balance=0,held=0,reserved=0,debt=0 WHERE provider_id=$1',
      [provider],
    );
  }
  afterEach(async () => {
    if (ctx) await clean();
  });
  afterAll(async () => {
    if (!ctx) return;
    try {
      await query('DELETE FROM service WHERE id=$1', [serviceId]);
      await query('DELETE FROM service_category WHERE id=$1', [category]);
      await query('DELETE FROM provider_profile WHERE id IN ($1,$2)', [
        provider,
        other,
      ]);
      await query('DELETE FROM address WHERE id=$1', [addressId]);
      await query('DELETE FROM notification WHERE user_id=ANY($1)', [users]);
      await query('DELETE FROM "user" WHERE id=ANY($1)', [users]);
    } finally {
      await ctx.close();
    }
  });

  it('reserves only on confirm, one concurrent winner, warns the loser without leaking funds', async () => {
    await query('UPDATE service SET base_price=600000 WHERE id=$1', [
      serviceId,
    ]);
    try {
      const a = await book(10),
        b = await book(12);
      expect((await funds()).reserved).toBe(0);
      const results = await Promise.allSettled([confirm(a), confirm(b)]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      const loser = results[0].status === 'rejected' ? a : b;
      expect(await funds()).toMatchObject({
        balance: 0,
        reserved: 60000,
        debt: 0,
      });
      const view = await bookings().getBookingDetail(customer, loser);
      expect(view).toMatchObject({ codAvailable: false });
      expect(view).not.toHaveProperty('commissionBreakdown');
      const list = await get('bookings/my', customer).expect(200);
      expect(JSON.stringify(list.body)).not.toMatch(
        /commissionBreakdown|reserved|codFee/,
      );
      expect(
        await query(
          "SELECT id FROM notification WHERE user_id=$1 AND reference_id=$2 AND title LIKE 'Vui lòng%'",
          [customer.id, loser],
        ),
      ).toHaveLength(1);
      expect(
        await bookings().previewBooking(customer.id, payload(14)),
      ).toMatchObject({ codAvailable: false });
      await expect(book(14)).rejects.toMatchObject({ status: 409 });
      const changed = await payments().createBookingPayment(
        loser,
        customer,
        'payos',
      );
      expect(changed.payment.paymentLinkUrl).toBeNull();
      await confirm(loser);
      await expect(
        payments().createBookingPayment(loser, customer, 'cod'),
      ).rejects.toMatchObject({ status: 409 });
      expect(
        (await bookings().getBookingDetail(customer, loser)).latestPayment
          ?.paymentMethod,
      ).toBe('payos');
    } finally {
      await query('UPDATE service SET base_price=300000 WHERE id=$1', [
        serviceId,
      ]);
    }
  });

  it('checks the exact boundary, exempts old and 0% bookings and releases on cancellation', async () => {
    const a = await book(10),
      b = await book(12),
      c = await book(14);
    await query('UPDATE booking SET cod_fee=100001 WHERE id=$1', [a]);
    await expect(confirm(a)).rejects.toMatchObject({ status: 409 });
    await query('UPDATE booking SET cod_fee=100000 WHERE id=$1', [a]);
    await confirm(a);
    await query('UPDATE booking SET cod_fee=NULL WHERE id=$1', [b]);
    await query('UPDATE booking SET commission_rate=0,cod_fee=0 WHERE id=$1', [
      c,
    ]);
    await confirm(b);
    await confirm(c);
    expect((await funds()).reserved).toBe(100000);
    await bookings().cancelBooking(customer, a, 'Đổi lịch');
    expect(await funds()).toMatchObject({ held: 0, reserved: 0, debt: 0 });
  });

  it('keeps a COD hold until online success, credits net only once, and offsets debt FIFO', async () => {
    const a = await book(10),
      b = await book(12);
    await confirm(a);
    await complete(a);
    await confirm(b);
    await payments().createBookingPayment(b, customer, 'payos');
    await payments().createBookingPayment(b, customer, 'cod');
    const { payment } = await payments().createBookingPayment(
      b,
      customer,
      'payos',
    );
    expect(await funds()).toMatchObject({ reserved: 30000, debt: 30000 });
    await payments().simulateDemoResult(payment.id, customer, 'success');
    expect(await funds()).toMatchObject({
      reserved: 0,
      debt: 30000,
      balance: 0,
    });
    await complete(b);
    const settle = () =>
      ctx.app.get(SettlementService).recordSimulated(b, admin);
    const write = jest
      .spyOn(WalletLedger.prototype, 'settle')
      .mockRejectedValueOnce(new Error('Ledger offline'));
    try {
      await expect(settle()).rejects.toThrow('Ledger offline');
      expect(
        await query('SELECT id FROM provider_settlement WHERE booking_id=$1', [
          b,
        ]),
      ).toHaveLength(0);
      expect(await funds()).toMatchObject({ debt: 30000, balance: 0 });
    } finally {
      write.mockRestore();
    }
    await settle();
    await expect(settle()).rejects.toMatchObject({ status: 409 });
    expect(await funds()).toMatchObject({ debt: 0, balance: 240000 });
    expect((await wallet().details(provider, {})).entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'settlement', amount: 270000 }),
        expect.objectContaining({ kind: 'offset', amount: 30000 }),
      ]),
    );
    await get('provider/wallet').expect(200);
    await get('admin/provider-wallets?debt=false', admin).expect(200);
  });

  it('holds during disputes, limits manual repayment, isolates owners and refunds only money actually collected', async () => {
    const id = await book(10);
    await confirm(id);
    const close = await dispute(id);
    await complete(id);
    expect(await funds()).toMatchObject({ reserved: 30000, debt: 0 });
    await close(false);
    expect(await funds()).toMatchObject({ reserved: 0, debt: 30000 });
    const path = 'provider/wallet/repayments';
    await post(path, { amount: 30001, requestId: uuid() }).expect(409);
    const body = { amount: 12000, requestId: uuid() };
    await post(path, body).expect(201);
    await post(path, body).expect(201);
    const demo = path + '/' + body.requestId + '/demo';
    await post(demo, { outcome: 'success' }, second).expect(404);
    await post(demo, { outcome: 'success' }).expect(201);
    await post(demo, { outcome: 'success' }).expect(201);
    expect((await funds()).debt).toBe(18000);
    await get('provider/wallet/ledger', customer).expect(403);
    await get('admin/provider-wallets/' + provider, second).expect(403);
    await get('provider/wallet/ledger?providerId=' + provider, second).expect(
      400,
    );
    const refund = await dispute(id);
    await refund(true);
    expect(await funds()).toMatchObject({ balance: 12000, debt: 0 });
    const view = await wallet().details(provider, { kind: 'refund' });
    expect(view.entries).toMatchObject([{ codCollected: -12000 }]);
  });

  it('collects mixed fees once, books only cash as revenue and reverses outstanding debt separately', async () => {
    await query(
      'UPDATE provider_wallet SET balance=20000 WHERE provider_id=$1',
      [provider],
    );
    const kpi = () => ctx.app.get(AdminDashboardService).getKpi({});
    const before = (await kpi()).settlements.codCommission;
    const id = await book(10);
    await confirm(id);
    expect(await funds()).toMatchObject({
      balance: 20000,
      held: 20000,
      reserved: 10000,
    });
    await expect(wallet().withdraw(worker.id, 1, uuid())).rejects.toMatchObject(
      { status: 409 },
    );
    await complete(id);
    expect(await funds()).toMatchObject({
      balance: 0,
      held: 0,
      reserved: 0,
      debt: 10000,
    });
    expect((await kpi()).settlements.codCommission).toBe(before + 20000);
    const close = await dispute(id);
    await close(true);
    expect(await funds()).toMatchObject({ balance: 20000, debt: 0 });
    expect((await kpi()).settlements.codCommission).toBe(before);
    const requestId = uuid();
    await Promise.all([
      wallet().withdraw(worker.id, 20000, requestId),
      wallet().withdraw(worker.id, 20000, requestId),
    ]);
    expect(
      (await wallet().details(provider, { kind: 'withdrawal' })).entries,
    ).toHaveLength(1);
  });

  it('does not double-collect when two verified callbacks arrive and never credits a surplus', async () => {
    const id = await book(10);
    await confirm(id);
    await complete(id);
    const orderCode = DEBT_ORDER_BASE + Date.now();
    const link = uuid();
    await query(
      `INSERT INTO wallet_repayment(id,provider_id,amount,mode,order_code,link_id,status,expires_at)
      VALUES($1,$2,30000,'PAYOS_LIVE',$3,$4,'pending',now()+interval '1 hour')`,
      [uuid(), provider, orderCode, link],
    );
    const gateway = ctx.app.get(PaymentGatewayRegistry).payosGateway;
    const verify = jest.spyOn(gateway, 'verifyWebhook').mockResolvedValue({
      code: '00',
      orderCode,
      currency: 'VND',
      paymentLinkId: link,
      amount: 35000,
    } as Awaited<ReturnType<typeof gateway.verifyWebhook>>);
    const fetch = jest.spyOn(gateway, 'fetchState').mockResolvedValue({
      status: 'PAID',
      paymentLinkId: link,
      amountPaid: 35000,
      transactions: [],
    });
    try {
      await wallet().webhook(orderCode, 'wrong', 'VND');
      expect(fetch).not.toHaveBeenCalled();
      await Promise.all([
        payments().handlePayosWebhook({}),
        payments().handlePayosWebhook({}),
      ]);
      expect(await funds()).toMatchObject({ balance: 0, debt: 0 });
      const data = await wallet().details(provider, { kind: 'repayment' });
      expect(data.entries).toMatchObject([{ amount: 30000 }]);
      expect(data.requests).toMatchObject([
        { applied: 30000, received: 35000, status: 'review' },
      ]);
    } finally {
      verify.mockRestore();
      fetch.mockRestore();
    }
  });

  it('serializes a dispute refund and a repayment for the same booking', async () => {
    const id = await book(10);
    await confirm(id);
    await complete(id);
    const pending = await wallet().start(worker.id, 30000, uuid());
    const close = await dispute(id);
    const [result] = await Promise.all([
      wallet().sync(worker.id, pending.id, 'success'),
      close(true),
    ]);
    expect(await funds()).toMatchObject({
      balance: result.applied,
      debt: 0,
      held: 0,
      reserved: 0,
    });
    const rows = await query(
      'SELECT sum(cod_collected)::int AS total FROM wallet_entry WHERE provider_id=$1',
      [provider],
    );
    expect(rows).toMatchObject([{ total: 0 }]);
  });

  it('does not take a stale demo repayment when the original charge has been refunded', async () => {
    const id = await book(10);
    await confirm(id);
    await complete(id);
    const repayment = await wallet().start(worker.id, 30000, uuid());
    const close = await dispute(id);
    await close(true);
    expect(
      await wallet().sync(worker.id, repayment.id, 'success'),
    ).toMatchObject({ status: 'closed', applied: 0 });
    expect(await funds()).toMatchObject({ balance: 0, debt: 0 });
  });

  it('serializes withdrawal against a mixed hold and rolls back when a ledger write fails', async () => {
    const id = await book(10);
    await query('UPDATE booking SET cod_fee=120000 WHERE id=$1', [id]);
    await query(
      'UPDATE provider_wallet SET balance=20000 WHERE provider_id=$1',
      [provider],
    );
    const key = uuid();
    const results = await Promise.allSettled([
      confirm(id),
      wallet().withdraw(worker.id, 20000, key),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    if (results[1].status === 'fulfilled')
      await wallet().withdraw(worker.id, 20000, key);
    else expect(await funds()).toMatchObject({ held: 20000, reserved: 100000 });
    const before = await funds();
    await expect(
      ctx.dataSource.transaction(async (manager) => {
        const ledger = await WalletLedger.lock(manager, provider);
        await ledger.settle(id, 100);
        await ledger.settle(id, 100);
      }),
    ).rejects.toMatchObject({ code: '23505' });
    expect(await funds()).toEqual(before);
    expect(
      (await wallet().details(provider, { kind: 'settlement' })).entries,
    ).toHaveLength(0);
  });
});

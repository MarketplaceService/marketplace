import { SchedulerRegistry } from '@nestjs/schedule';
import { AdminDashboardService } from 'src/app/admin/admin-dashboard.service';
import { BookingService } from 'src/app/booking/booking.service';
import { AdminCaseService } from 'src/app/booking/lifecycle/admin-case.service';
import { BookingLifecycleService } from 'src/app/booking/lifecycle/booking-lifecycle.service';
import { PaymentGatewayRegistry } from 'src/app/payment/gateways/payment-gateway.registry';
import { PaymentGatewayError } from 'src/app/payment/gateways/payment-gateway';
import { PaymentService } from 'src/app/payment/payment.service';
import { RefundService } from 'src/app/payment/refund/refund.service';
import { SettlementService } from 'src/app/payment/settlement/settlement.service';
import { walletFunds } from 'src/app/payment/wallet/wallet-ledger';
import { RealtimePublisher } from 'src/app/realtime/realtime.publisher';
import { ReportService } from 'src/app/report/report.service';
import { PrivateStorageService } from 'src/app/storage/private-storage.service';
import { PaymentMethod } from 'src/shared/types/payment-method.enum';
import { PaymentMode } from 'src/shared/types/payment-mode.enum';
import { ReportStatus } from 'src/shared/types/report-status.enum';
import { UserRole } from 'src/shared/types/user-role.enum';
import { addDays, todayInVietnam, vnDateTime } from 'src/shared/utils/vn-time';
import { v7 as uuid } from 'uuid';
import {
  createE2EApp,
  createTestUserWithSession,
  type E2EContext,
} from './e2e-helpers';

const MIN = 60_000;
const HOUR = 60 * MIN;

/** Chỉ giả Date; hẹn giờ thật vẫn chạy để Postgres và HTTP hoạt động bình thường */
const FAKE = {
  doNotFake: [
    'hrtime',
    'nextTick',
    'performance',
    'queueMicrotask',
    'requestAnimationFrame',
    'cancelAnimationFrame',
    'requestIdleCallback',
    'cancelIdleCallback',
    'setImmediate',
    'clearImmediate',
    'setInterval',
    'clearInterval',
    'setTimeout',
    'clearTimeout',
  ],
} as const;

interface BookingRow {
  status: string;
  close_code: string | null;
  accept_deadline_at: Date;
  start_deadline_at: Date;
  started_at: Date | null;
  work_due_at: Date;
  evidence_deadline_at: Date;
  acceptance_deadline_at: Date;
  settlement_due_at: Date;
  completed_at: Date;
  inspection_revision: number;
  cash_confirmed_at: Date | null;
}

describe('Thời hạn và tự xử lý đơn (PostgreSQL, DEMO, đồng hồ giả)', () => {
  let ctx: E2EContext;
  const provider = uuid(),
    category = uuid(),
    serviceId = uuid(),
    addressId = uuid();
  const day = addDays(todayInVietnam(), 10);
  /** 09:00 ngày làm việc; giờ hẹn mặc định 14:00 */
  const OPEN = vnDateTime(day, '09:00');
  const START = vnDateTime(day, '14:00');
  let customer: { id: string; role: UserRole };
  let worker: { id: string; role: UserRole };
  let admin: { id: string; role: UserRole };

  const query = <T = Record<string, unknown>>(
    sql: string,
    args: unknown[] = [],
  ) => ctx.dataSource.query<T[]>(sql, args);
  const at = (date: Date | number) => jest.setSystemTime(date);
  const plus = (date: Date, ms: number) => new Date(date.getTime() + ms);
  const bookings = () => ctx.app.get(BookingService);
  const payments = () => ctx.app.get(PaymentService);
  const cases = () => ctx.app.get(AdminCaseService);
  const tick = () => ctx.app.get(BookingLifecycleService).tick();
  const funds = () => walletFunds(ctx.dataSource.manager, provider);
  const row = async (id: string) =>
    (await query<BookingRow>('SELECT * FROM booking WHERE id=$1', [id]))[0];
  const events = async (id: string) =>
    (
      await query<{ event: string }>(
        'SELECT event FROM booking_status_history WHERE booking_id=$1 AND event IS NOT NULL ORDER BY created_at, id',
        [id],
      )
    ).map((r) => r.event);
  const refunds = (id: string) =>
    query<{
      status: string;
      auto_approved: boolean;
      amount: string;
      requested_by: string | null;
    }>(
      'SELECT status,auto_approved,amount,requested_by FROM payment_refund WHERE booking_id=$1',
      [id],
    );
  const settlements = (id: string) =>
    query<{ recorded_by: string | null; net_amount: string }>(
      'SELECT recorded_by,net_amount FROM provider_settlement WHERE booking_id=$1',
      [id],
    );
  const openCases = async (id: string) =>
    (
      await query<{ code: string }>(
        `SELECT code FROM booking_case WHERE booking_id=$1 AND status='OPEN' ORDER BY code`,
        [id],
      )
    ).map((r) => r.code);
  const notices = async (id: string, userId: string) =>
    (
      await query<{ title: string }>(
        'SELECT title FROM notification WHERE reference_id=$1 AND user_id=$2 ORDER BY created_at, id',
        [id, userId],
      )
    ).map((r) => r.title);
  const detail = (id: string, actor = customer) =>
    bookings().getBookingDetail(actor, id);

  const book = async (
    method = PaymentMethod.COD,
    start = START,
    now = OPEN,
  ) => {
    at(now);
    const { id } = await bookings().createBooking(customer.id, {
      serviceId,
      addressId,
      scheduledStartAt: start.toISOString(),
      paymentMethod: method,
    });
    return id;
  };
  const confirmed = async (method = PaymentMethod.COD) => {
    const id = await book(method);
    await bookings().confirmBooking(worker.id, id);
    return id;
  };
  const checkout = async (id: string) =>
    (await payments().createBookingPayment(id, customer, 'payos')).payment.id;
  const pay = async (id: string) =>
    payments().simulateDemoResult(await checkout(id), customer, 'success');
  const started = async (method = PaymentMethod.COD) => {
    const id = await confirmed(method);
    if (method === PaymentMethod.PAYOS) await pay(id);
    at(START);
    await bookings().startBooking(worker.id, id);
    return id;
  };
  const inspect = (id: string, note = 'ok', extra = 0) => {
    const photo = (kind: string) => [
      {
        url: `bookings/inspections/${id}/${kind}/1.jpg`,
        capturedAt: START.toISOString(),
      },
    ];
    return bookings().submitInspection(worker.id, id, {
      before: photo('before'),
      after: photo('after'),
      fieldNote: note,
      ...(extra
        ? {
            extraMaterials: [
              { name: 'Ống', quantity: 1, unitPrice: extra, reason: 'Hỏng' },
            ],
          }
        : {}),
    });
  };
  const inspected = async (method = PaymentMethod.COD, extra = 0) => {
    const id = await started(method);
    at(plus(START, HOUR));
    await inspect(id, 'ok', extra);
    return id;
  };
  const dispute = (id: string) =>
    ctx.app.get(ReportService).createReport(customer.id, {
      bookingId: id,
      reason: 'Chất lượng',
      description: 'Khiếu nại trong bài test',
    });
  const verdict = (reportId: string, refund: boolean) =>
    ctx.app.get(ReportService).resolveReport(reportId, admin, {
      decision: refund ? ReportStatus.RESOLVED : ReportStatus.REJECTED,
      resolutionNote: 'Kết luận test',
      disputeAction: refund ? 'REFUND_CUSTOMER' : 'KEEP_FOR_PROVIDER',
    });
  const resolveCase = async (
    id: string,
    action: 'RESUME' | 'CANCEL' | 'SWITCH_TO_CASH',
  ) => {
    const [found] = await query<{ id: string }>(
      `SELECT id FROM booking_case WHERE booking_id=$1 AND status='OPEN' ORDER BY opened_at LIMIT 1`,
      [id],
    );
    return cases().resolve(found.id, admin.id, {
      action,
      note: 'Đã đối chiếu',
    });
  };
  /** Biến giao dịch thành link PayOS thật và giả lập kết quả tra cứu */
  const live = async (
    paymentId: string,
    state: () => Promise<unknown>,
  ): Promise<() => void> => {
    await query(
      `UPDATE payment SET mode='PAYOS_LIVE', payment_link_id=$2, payos_order_code=$3 WHERE id=$1`,
      [paymentId, uuid(), Math.floor(Math.random() * 1e9) + 1],
    );
    const gateway = ctx.app.get(PaymentGatewayRegistry).payosGateway;
    const spies = [
      jest.spyOn(gateway, 'isReady').mockReturnValue(true),
      jest.spyOn(gateway, 'fetchState').mockImplementation(state as never),
      jest.spyOn(gateway, 'cancelCheckout').mockResolvedValue(undefined),
    ];
    return () => spies.forEach((spy) => spy.mockRestore());
  };
  const linkOf = async (paymentId: string) =>
    (
      await query<{ payment_link_id: string }>(
        'SELECT payment_link_id FROM payment WHERE id=$1',
        [paymentId],
      )
    )[0].payment_link_id;

  beforeAll(async () => {
    jest.useFakeTimers({ now: OPEN, doNotFake: [...FAKE.doNotFake] });
    ctx = await createE2EApp();
    if (ctx.app.get(PaymentGatewayRegistry).currentMode !== PaymentMode.DEMO)
      throw new Error('Chỉ chạy ở chế độ DEMO');
    // Bài test tự gọi tick() để kiểm soát thời điểm
    for (const job of ctx.app.get(SchedulerRegistry).getCronJobs().values())
      void job.stop();
    // Không gọi kho ảnh thật
    jest
      .spyOn(ctx.app.get(PrivateStorageService), 'signPaths')
      .mockImplementation((paths) =>
        Promise.resolve(new Map(paths.map((path) => [path, path]))),
      );
    const actor = async (role: 'provider' | 'customer' | 'admin') => {
      const { userId } = await createTestUserWithSession(ctx.dataSource, {
        role,
        email: uuid() + '@test.local',
        name: 'Lifecycle ' + role,
      });
      return { id: userId, role: role as UserRole };
    };
    worker = await actor('provider');
    customer = await actor('customer');
    admin = await actor('admin');
    await query(
      `INSERT INTO provider_profile(id,user_id,display_name,verification_status,is_online)
       VALUES ($1,$2,'Thợ Hạn','APPROVED',true)`,
      [provider, worker.id],
    );
    await query(
      `INSERT INTO service_category(id,name,slug) VALUES ($1::uuid,'Test hạn',$1::text)`,
      [category],
    );
    await query(
      `INSERT INTO service(id,provider_id,category_id,title,description,base_price,price_unit,duration_minutes,status)
       VALUES ($1,$2,$3,'Test hạn','Test',300000,'FIXED',60,'ACTIVE')`,
      [serviceId, provider, category],
    );
    await query(
      `INSERT INTO address(id,user_id,full_name,phone,address_line1,ward,city,latitude,longitude,is_default)
       VALUES ($1,$2,'Khách','0911999888','123 Lê Văn Việt','Hiệp Phú','TP.HCM',10.8456,106.7719,true)`,
      [addressId, customer.id],
    );
    await query(
      `INSERT INTO provider_service_area(id,provider_id,area_name,center_latitude,center_longitude,radius_km,is_active)
       VALUES ($1,$2,'Q9',10.8456,106.7719,15,true)`,
      [uuid(), provider],
    );
    for (let dow = 0; dow < 7; dow += 1)
      await query(
        `INSERT INTO provider_availability(id,provider_id,day_of_week,start_time,end_time,is_active)
         VALUES ($1,$2,$3,'08:00','21:00',true)`,
        [uuid(), provider, dow],
      );
  }, 60000);

  afterEach(async () => {
    if (!ctx) return;
    for (const table of [
      'wallet_entry',
      'provider_settlement',
      'provider_time_off',
    ])
      await query(`DELETE FROM ${table} WHERE provider_id=$1`, [provider]);
    for (const table of ['conversation', 'report', 'payment_refund', 'payment'])
      await query(
        `DELETE FROM ${table} WHERE booking_id IN (SELECT id FROM booking WHERE provider_id=$1)`,
        [provider],
      );
    await query('DELETE FROM booking WHERE provider_id=$1', [provider]);
    await query('DELETE FROM notification');
    await query('DELETE FROM lifecycle_notice');
    await query(
      'UPDATE provider_wallet SET balance=0,held=0,reserved=0,debt=0 WHERE provider_id=$1',
      [provider],
    );
  });
  afterAll(async () => {
    await ctx?.close();
    jest.useRealTimers();
  });

  describe('1. Chờ thợ nhận', () => {
    it('chốt hạn lúc đặt, báo trước ở màn đặt đơn và không đổi khi thợ sửa lịch', async () => {
      const night = vnDateTime(addDays(day, -1), '22:00');
      at(night);
      const start = vnDateTime(day, '10:00');
      const preview = await bookings().previewBooking(customer.id, {
        serviceId,
        addressId,
        scheduledStartAt: start.toISOString(),
      });
      const expected = vnDateTime(day, '08:30');
      expect(new Date(preview.acceptDeadlineAt)).toEqual(expected);
      const id = await book(PaymentMethod.COD, start, night);
      expect((await row(id)).accept_deadline_at).toEqual(expected);
      await query(
        `INSERT INTO provider_time_off(id,provider_id,start_at,end_at,reason) VALUES ($1,$2,$3,$4,'Nghỉ')`,
        [uuid(), provider, vnDateTime(day, '08:00'), vnDateTime(day, '09:00')],
      );
      await tick();
      expect((await row(id)).accept_deadline_at).toEqual(expected);
      // Nhận được ngoài giờ làm việc
      await bookings().confirmBooking(worker.id, id);
      expect((await row(id)).status).toBe('CONFIRMED');
    });

    it('trước hạn còn nhận được; đúng hạn thì tự hủy, trả lịch và báo hai bên đúng một lần', async () => {
      const id = await book();
      const deadline = (await row(id)).accept_deadline_at;
      expect(deadline).toEqual(plus(OPEN, 30 * MIN));
      at(plus(deadline, -5 * MIN));
      await tick();
      await tick();
      expect((await row(id)).status).toBe('PENDING');
      expect(
        (await notices(id, worker.id)).filter((t) => t.includes('sắp hết hạn')),
      ).toHaveLength(1);

      at(deadline);
      await Promise.all([tick(), tick()]);
      await tick();
      expect(await row(id)).toMatchObject({
        status: 'CANCELLED',
        close_code: 'PROVIDER_NO_RESPONSE',
      });
      expect(await refunds(id)).toHaveLength(0);
      expect(
        (await notices(id, customer.id)).filter((t) =>
          t.includes('hệ thống đóng'),
        ),
      ).toHaveLength(1);
      const view = await detail(id);
      expect(view.statusHistories.at(-1)).toMatchObject({
        actor: 'SYSTEM',
        changedByName: 'Hệ thống',
        event: 'PROVIDER_NO_RESPONSE',
      });
      // Khung giờ đã trống
      await expect(book()).resolves.toBeDefined();
    });

    it('bấm nhận sau hạn bị từ chối và đơn được đóng ngay, không cần chờ tác vụ định kỳ', async () => {
      const id = await book();
      at(plus(OPEN, 31 * MIN));
      await expect(
        bookings().confirmBooking(worker.id, id),
      ).rejects.toMatchObject({ status: 409 });
      expect((await row(id)).close_code).toBe('PROVIDER_NO_RESPONSE');
    });

    it('thợ chủ động từ chối không mang mã đóng của hệ thống', async () => {
      const id = await book();
      await bookings().rejectBooking(worker.id, id, 'Bận');
      expect(await row(id)).toMatchObject({
        status: 'REJECTED',
        close_code: null,
      });
    });
  });

  describe('2. Đã nhận', () => {
    it('COD không ai bắt đầu: nhắc hai bên, hết 60 phút thì đóng do thợ, trả giữ chỗ hoa hồng', async () => {
      const id = await confirmed();
      expect((await funds()).reserved).toBe(30000);
      at(START);
      await tick();
      expect(await notices(id, customer.id)).toEqual(
        expect.arrayContaining([expect.stringContaining('đã đến giờ hẹn')]),
      );
      at(plus(START, 60 * MIN - 1000));
      await tick();
      expect((await row(id)).status).toBe('CONFIRMED');
      at(plus(START, 60 * MIN));
      await tick();
      expect((await row(id)).close_code).toBe('PROVIDER_NO_SHOW');
      expect(await funds()).toMatchObject({ reserved: 0, debt: 0 });
      expect(await refunds(id)).toHaveLength(0);
    });

    it('PayOS chưa trả: link hết hạn không hủy đơn, link mới không gia hạn, tới hạn thì đóng do khách', async () => {
      const id = await confirmed(PaymentMethod.PAYOS);
      await checkout(id);
      at(plus(START, 10 * MIN));
      await tick();
      expect((await row(id)).status).toBe('CONFIRMED');
      await checkout(id);
      expect((await row(id)).start_deadline_at).toEqual(plus(START, HOUR));
      expect((await detail(id)).lifecycle).toMatchObject({
        step: 'AWAIT_PAYMENT',
        waitingFor: 'CUSTOMER',
      });
      at(plus(START, HOUR));
      await expect(checkout(id)).rejects.toMatchObject({ status: 409 });
      await tick();
      expect((await row(id)).close_code).toBe('CUSTOMER_UNPAID');
      expect(await refunds(id)).toHaveLength(0);
      const open = await query(
        `SELECT 1 FROM payment WHERE booking_id=$1 AND status='pending'`,
        [id],
      );
      expect(open).toHaveLength(0);
    });

    it('PayOS đã trả mà thợ không đến: đóng do thợ, tự mở hoàn, 48 giờ sau tự duyệt mô phỏng một lần', async () => {
      const id = await confirmed(PaymentMethod.PAYOS);
      await pay(id);
      at(plus(START, HOUR));
      await tick();
      expect((await row(id)).close_code).toBe('PROVIDER_NO_SHOW');
      expect(await refunds(id)).toMatchObject([
        { status: 'requested', requested_by: null },
      ]);
      at(plus(START, 49 * HOUR - 1000));
      await tick();
      expect((await refunds(id))[0].status).toBe('requested');
      at(plus(START, 49 * HOUR));
      await Promise.all([tick(), tick()]);
      expect(await refunds(id)).toMatchObject([
        { status: 'approved_simulated', auto_approved: true },
      ]);
      expect(
        (await events(id)).filter((e) => e === 'REFUND_AUTO_APPROVED'),
      ).toHaveLength(1);
      expect(await settlements(id)).toHaveLength(0);
    });

    it('khách báo thợ đang làm: lấy mốc báo làm lúc bắt đầu, lưu người báo', async () => {
      const id = await confirmed();
      at(plus(START, -MIN));
      await expect(
        bookings().reportWork(customer.id, id, true),
      ).rejects.toMatchObject({ status: 409 });
      const reported = plus(START, 20 * MIN);
      at(reported);
      await bookings().reportWork(customer.id, id, true);
      expect(await row(id)).toMatchObject({
        status: 'IN_PROGRESS',
        started_at: reported,
        work_due_at: plus(reported, HOUR),
        evidence_deadline_at: plus(reported, 25 * HOUR),
      });
      expect(await events(id)).toEqual(
        expect.arrayContaining(['WORK_REPORTED', 'STARTED_FROM_REPORT']),
      );
    });

    it('khách báo đang làm nhưng chưa trả online: xác minh có hạn, trả đủ thì tự đi tiếp', async () => {
      const id = await confirmed(PaymentMethod.PAYOS);
      const reported = plus(START, 20 * MIN);
      at(reported);
      await bookings().reportWork(customer.id, id, true);
      expect((await row(id)).status).toBe('CONFIRMED');
      at(plus(START, HOUR));
      await tick();
      expect((await row(id)).status).toBe('CONFIRMED');
      expect(await openCases(id)).toEqual(['PAYMENT_UNPAID']);
      await expect(resolveCase(id, 'RESUME')).rejects.toMatchObject({
        status: 409,
      });
      await pay(id);
      expect(await openCases(id)).toEqual([]);
      expect(await row(id)).toMatchObject({
        status: 'IN_PROGRESS',
        started_at: reported,
      });
    });

    it('Admin chuyển đơn chưa trả online sang trả trực tiếp: giữ hoa hồng và bắt đầu theo mốc cũ', async () => {
      const id = await confirmed(PaymentMethod.PAYOS);
      at(START);
      await bookings().reportWork(customer.id, id, true);
      at(plus(START, HOUR));
      await tick();
      await resolveCase(id, 'SWITCH_TO_CASH');
      expect((await row(id)).status).toBe('IN_PROGRESS');
      expect((await funds()).reserved).toBe(30000);
    });

    it('hai bên báo trái ngược: dừng tự động, quá 48 giờ báo Admin và nhắc lại mỗi 24 giờ', async () => {
      const id = await confirmed();
      at(START);
      await bookings().reportWork(customer.id, id, true);
      at(plus(START, 10 * MIN));
      await bookings().reportWork(worker.id, id, false);
      expect(await openCases(id)).toEqual(['WORK_CONFLICT']);
      at(plus(START, 47 * HOUR));
      await tick();
      expect((await row(id)).status).toBe('IN_PROGRESS');
      const overdue = async () =>
        (await notices(id, admin.id)).filter((t) => t.startsWith('Quá hạn'))
          .length;
      expect(await overdue()).toBe(0);
      at(plus(START, 49 * HOUR));
      await tick();
      await tick();
      expect(await overdue()).toBe(1);
      expect(
        (await cases().list({ status: 'OVERDUE' })).items[0],
      ).toMatchObject({
        bookingId: id,
        overdue: true,
      });
      at(plus(START, 73 * HOUR));
      await tick();
      expect(await overdue()).toBe(2);
      // Gỡ vướng: áp ngay mốc cũ đã qua
      await resolveCase(id, 'RESUME');
      expect((await row(id)).close_code).toBe('NO_EVIDENCE');
      expect((await funds()).reserved).toBe(0);
    });

    it('PayOS báo đã trả đủ khi đối chiếu tại hạn: không kết luận khách chưa trả', async () => {
      const id = await confirmed(PaymentMethod.PAYOS);
      const paymentId = await checkout(id);
      at(plus(START, HOUR));
      const restore = await live(paymentId, async () => ({
        status: 'PAID',
        paymentLinkId: await linkOf(paymentId),
        amountPaid: 300000,
        transactions: [
          { reference: uuid(), amount: 300000, paidAt: plus(START, 30 * MIN) },
        ],
      }));
      try {
        await tick();
        expect((await row(id)).close_code).toBe('PROVIDER_NO_SHOW');
        expect(await refunds(id)).toHaveLength(1);
      } finally {
        restore();
      }
    });

    it('không tra cứu được PayOS: chuyển xác minh, tra lại được thì tự xử lý tiếp', async () => {
      const id = await confirmed(PaymentMethod.PAYOS);
      const paymentId = await checkout(id);
      at(plus(START, HOUR));
      let up = false;
      const restore = await live(paymentId, async () => {
        if (!up) throw new PaymentGatewayError('timeout', null, true);
        return { status: 'EXPIRED', paymentLinkId: await linkOf(paymentId) };
      });
      try {
        await tick();
        expect((await row(id)).status).toBe('CONFIRMED');
        expect(await openCases(id)).toEqual(['PAYMENT_UNKNOWN']);
        up = true;
        at(plus(START, HOUR + 6 * MIN));
        await tick();
        expect(await openCases(id)).toEqual([]);
        expect((await row(id)).close_code).toBe('CUSTOMER_UNPAID');
      } finally {
        restore();
      }
    });

    it('tiền về thiếu: xác minh, đóng đơn thì mở hoàn đúng số đã nhận và không tự duyệt', async () => {
      const id = await confirmed(PaymentMethod.PAYOS);
      const paymentId = await checkout(id);
      at(plus(START, HOUR));
      const restore = await live(paymentId, async () => ({
        status: 'UNDERPAID',
        paymentLinkId: await linkOf(paymentId),
        amountPaid: 100000,
        transactions: [{ reference: uuid(), amount: 100000, paidAt: START }],
      }));
      try {
        await tick();
        expect(await openCases(id)).toEqual(['PAYMENT_PARTIAL']);
        await resolveCase(id, 'CANCEL');
        expect((await row(id)).close_code).toBe('ADMIN_VERIFICATION');
        // Đơn đã đóng nên khoản thiếu không mở lại hồ sơ chặn hoàn tiền
        expect((await refunds(id)).map((r) => Number(r.amount))).toEqual([
          100000,
        ]);
        at(plus(START, 60 * HOUR));
        await tick();
        expect((await refunds(id))[0].status).toBe('requested');
        expect(await notices(id, admin.id)).toEqual(
          expect.arrayContaining([expect.stringContaining('Quá hạn')]),
        );
      } finally {
        restore();
      }
    });

    it('tiền về sau khi đơn đã đóng: mở đúng một yêu cầu hoàn, đơn không sống lại', async () => {
      const id = await confirmed(PaymentMethod.PAYOS);
      const paymentId = await checkout(id);
      at(plus(START, HOUR));
      await tick();
      expect((await row(id)).close_code).toBe('CUSTOMER_UNPAID');
      const restore = await live(paymentId, async () => ({
        status: 'PAID',
        paymentLinkId: await linkOf(paymentId),
        amountPaid: 300000,
        transactions: [
          { reference: uuid(), amount: 300000, paidAt: new Date() },
        ],
      }));
      try {
        await payments().reconcile(id);
        at(plus(START, HOUR + 10 * MIN));
        await tick();
        await tick();
        expect(await refunds(id)).toHaveLength(1);
        expect((await row(id)).status).toBe('CANCELLED');
      } finally {
        restore();
      }
    });
  });

  describe('3. Đang làm, thiếu ảnh', () => {
    it('không ai phản hồi: nhắc khi quá hạn làm, thêm 24 giờ thì đóng, không tính hoàn tất hay doanh thu', async () => {
      const id = await started(PaymentMethod.PAYOS);
      const { work_due_at, evidence_deadline_at } = await row(id);
      expect(work_due_at).toEqual(plus(START, HOUR));
      expect(evidence_deadline_at).toEqual(plus(START, 25 * HOUR));
      at(work_due_at);
      await tick();
      expect((await detail(id)).lifecycle).toMatchObject({
        step: 'AWAIT_EVIDENCE',
        actions: expect.arrayContaining(['COMPLETE_WITHOUT_PHOTOS']) as unknown,
      });
      expect(await notices(id, worker.id)).toEqual(
        expect.arrayContaining([expect.stringContaining('bổ sung ảnh')]),
      );
      at(evidence_deadline_at);
      await tick();
      expect(await row(id)).toMatchObject({
        status: 'CANCELLED',
        close_code: 'NO_EVIDENCE',
        completed_at: null,
      });
      expect(await refunds(id)).toHaveLength(1);
      expect((await funds()).balance).toBe(0);
    });

    it('nộp ảnh trong 24 giờ thêm: bỏ hạn thiếu ảnh, sang nghiệm thu', async () => {
      const id = await started();
      at(plus(START, 24 * HOUR));
      await inspect(id);
      expect((await row(id)).acceptance_deadline_at).toEqual(
        plus(START, 48 * HOUR),
      );
      at(plus(START, 25 * HOUR));
      await tick();
      expect((await row(id)).status).toBe('IN_PROGRESS');
    });

    it('nộp ảnh sau hạn bị từ chối và đơn đóng ngay', async () => {
      const late = await started();
      at(plus(START, 25 * HOUR));
      await expect(inspect(late)).rejects.toMatchObject({ status: 409 });
      expect((await row(late)).close_code).toBe('NO_EVIDENCE');
    });

    it('khách xác nhận xong dù thiếu ảnh: chỉ sau hạn làm, phải khớp số tiền, có lịch sử riêng', async () => {
      const id = await started();
      const options = { acknowledgeMissingPhotos: true, expectedTotal: 300000 };
      await expect(
        bookings().completeBooking(customer.id, id, options),
      ).rejects.toMatchObject({ status: 409 });
      at(plus(START, 2 * HOUR));
      await expect(
        bookings().completeBooking(customer.id, id, {
          ...options,
          expectedTotal: 1,
        }),
      ).rejects.toMatchObject({ status: 409 });
      await expect(
        bookings().completeBooking(customer.id, id),
      ).rejects.toMatchObject({ status: expect.any(Number) as unknown });
      await bookings().completeBooking(customer.id, id, options);
      expect((await row(id)).status).toBe('COMPLETED');
      expect(await events(id)).toContain('COMPLETED_WITHOUT_PHOTOS');
    });

    it('khách phủ nhận thợ đã bắt đầu: dừng tự động để xác minh', async () => {
      const id = await started();
      await bookings().reportWork(customer.id, id, false);
      at(plus(START, 26 * HOUR));
      await tick();
      expect((await row(id)).status).toBe('IN_PROGRESS');
      expect(await openCases(id)).toEqual(['WORK_CONFLICT']);
      await resolveCase(id, 'CANCEL');
      expect(await row(id)).toMatchObject({ close_code: 'ADMIN_VERIFICATION' });
      expect((await funds()).reserved).toBe(0);
    });
  });

  describe('4. Nghiệm thu', () => {
    it('COD, khách im lặng: tự hoàn tất, trừ hoa hồng một lần, tiền mặt chưa xác nhận không tính thực thu', async () => {
      const id = await inspected();
      const deadline = plus(START, 25 * HOUR);
      expect((await row(id)).acceptance_deadline_at).toEqual(deadline);
      at(plus(deadline, -1000));
      await tick();
      expect((await row(id)).status).toBe('IN_PROGRESS');
      at(deadline);
      await Promise.all([tick(), tick()]);
      await tick();
      expect(await row(id)).toMatchObject({
        status: 'COMPLETED',
        completed_at: deadline,
      });
      expect(await funds()).toMatchObject({ reserved: 0, debt: 30000 });
      expect((await detail(id, worker)).directCash).toMatchObject({
        amount: 300000,
        status: 'UNCONFIRMED',
      });
      const before = await bookings().getProviderWallet(worker.id, {});
      expect(before.summary.completedNetThisMonth).toBe(0);

      await expect(
        bookings().confirmCash(worker.id, id, 1000),
      ).rejects.toMatchObject({ status: 409 });
      await Promise.allSettled([
        bookings().confirmCash(worker.id, id, 300000),
        bookings().confirmCash(worker.id, id, 300000),
      ]);
      expect((await detail(id, worker)).directCash.status).toBe('CONFIRMED');
      expect(
        (await events(id)).filter((e) => e === 'CASH_CONFIRMED'),
      ).toHaveLength(1);
      const after = await bookings().getProviderWallet(worker.id, {});
      expect(after.summary.completedNetThisMonth).toBe(270000);
      expect(await funds()).toMatchObject({ debt: 30000 });
      expect(await settlements(id)).toHaveLength(0);
    });

    it('gửi lại cùng nội dung không gia hạn; sửa thật thì gia hạn, sửa quá số lần thì xác minh', async () => {
      const id = await inspected();
      const first = (await row(id)).acceptance_deadline_at;
      at(plus(START, 2 * HOUR));
      await inspect(id);
      expect(await row(id)).toMatchObject({
        acceptance_deadline_at: first,
        inspection_revision: 1,
      });
      for (let i = 1; i <= 3; i += 1) {
        at(plus(START, (2 + i) * HOUR));
        await inspect(id, `sửa ${i}`);
      }
      const last = (await row(id)).acceptance_deadline_at;
      expect(last).toEqual(plus(START, 29 * HOUR));
      at(plus(START, 6 * HOUR));
      await inspect(id, 'sửa 4');
      expect(await row(id)).toMatchObject({
        acceptance_deadline_at: last,
        inspection_revision: 5,
      });
      expect(await openCases(id)).toEqual(['INSPECTION_STALLING']);
      await expect(inspect(id, 'sửa 5')).rejects.toMatchObject({ status: 409 });
      expect(
        await query(
          'SELECT 1 FROM booking_inspection_revision WHERE booking_id=$1',
          [id],
        ),
      ).toHaveLength(5);
    });

    it('đổi số tiền làm mất hiệu lực xác nhận đã thu', async () => {
      const id = await inspected();
      await bookings().confirmCash(worker.id, id, 300000);
      await inspect(id, 'thêm vật tư', 50000);
      expect((await row(id)).cash_confirmed_at).toBeNull();
      expect((await detail(id, worker)).directCash).toMatchObject({
        amount: 350000,
        status: 'UNCONFIRMED',
      });
      await bookings().confirmCash(worker.id, id, 350000);
      expect((await detail(id, worker)).directCash.status).toBe('CONFIRMED');
    });

    it('PayOS có phụ phí trả trực tiếp: tự hoàn tất, phụ phí không trừ ví và không vào quyết toán', async () => {
      const id = await inspected(PaymentMethod.PAYOS, 50000);
      expect((await detail(id, worker)).directCash).toMatchObject({
        amount: 50000,
        status: 'UNCONFIRMED',
      });
      at(plus(START, 25 * HOUR));
      await tick();
      expect((await row(id)).status).toBe('COMPLETED');
      expect(await funds()).toMatchObject({ debt: 0, balance: 0 });
      at(plus(START, 97 * HOUR));
      await tick();
      expect((await settlements(id)).map((s) => Number(s.net_amount))).toEqual([
        270000,
      ]);
      expect(await funds()).toMatchObject({ balance: 270000, debt: 0 });
    });

    it('khiếu nại sát hạn dừng tự hoàn tất; phân xử sau hạn thì đánh giá lại ngay theo mốc cũ', async () => {
      const id = await inspected();
      at(plus(START, 25 * HOUR - 1000));
      const report = await dispute(id);
      at(plus(START, 30 * HOUR));
      await tick();
      expect((await row(id)).status).toBe('IN_PROGRESS');
      expect((await detail(id)).lifecycle.step).toBe('VERIFYING');
      await verdict(report.id, false);
      expect((await row(id)).status).toBe('COMPLETED');
    });

    it('khiếu nại đơn thiếu ảnh, giữ cho thợ sau hạn: hoàn tất theo phân xử, không đóng thiếu bằng chứng', async () => {
      const id = await started();
      at(plus(START, 2 * HOUR));
      const report = await dispute(id);
      at(plus(START, 30 * HOUR));
      await verdict(report.id, false);
      expect((await row(id)).status).toBe('COMPLETED');
      expect(await events(id)).toContain('COMPLETED_BY_VERDICT');
      expect(await funds()).toMatchObject({ reserved: 0, debt: 30000 });
    });
  });

  describe('5. Quyết toán', () => {
    const completed = async () => {
      const id = await inspected(PaymentMethod.PAYOS);
      await bookings().completeBooking(customer.id, id);
      return id;
    };
    const DONE = plus(START, HOUR);

    it('Admin quyết toán sớm: hệ thống không ghi lần hai', async () => {
      const id = await completed();
      await ctx.app.get(SettlementService).recordSimulated(id, admin);
      at(plus(DONE, 80 * HOUR));
      await tick();
      expect(await settlements(id)).toMatchObject([{ recorded_by: admin.id }]);
      expect((await funds()).balance).toBe(270000);
    });

    it('sau 72 giờ hệ thống tự ghi, chạy cùng lúc với Admin vẫn chỉ một bản ghi', async () => {
      const id = await completed();
      expect((await row(id)).settlement_due_at).toEqual(plus(DONE, 72 * HOUR));
      at(plus(DONE, 72 * HOUR - 1000));
      await tick();
      expect(await settlements(id)).toHaveLength(0);
      expect((await detail(id, worker)).lifecycle.step).toBe(
        'AWAIT_SETTLEMENT',
      );
      at(plus(DONE, 72 * HOUR));
      await Promise.allSettled([
        tick(),
        ctx.app.get(SettlementService).recordSimulated(id, admin),
        tick(),
      ]);
      expect(await settlements(id)).toHaveLength(1);
      expect((await funds()).balance).toBe(270000);
    });

    it('hoàn tiền hoặc khiếu nại đang mở chặn quyết toán; gỡ sau 72 giờ thì quyết toán ngay', async () => {
      const id = await completed();
      const refund = await ctx.app
        .get(RefundService)
        .createRequest(id, customer, 'Muốn hoàn');
      const report = await dispute(id);
      at(plus(DONE, 80 * HOUR));
      await tick();
      expect(await settlements(id)).toHaveLength(0);
      await expect(
        ctx.app.get(SettlementService).recordSimulated(id, admin),
      ).rejects.toMatchObject({ status: 409 });
      await verdict(report.id, false);
      expect(await settlements(id)).toHaveLength(0);
      await ctx.app
        .get(RefundService)
        .reject(refund.id, admin, 'Không đủ căn cứ');
      expect(await settlements(id)).toMatchObject([{ recorded_by: null }]);
    });

    it('khách gửi yêu cầu hoàn: không tự duyệt sau 48 giờ, báo quá hạn', async () => {
      const id = await completed();
      await ctx.app.get(RefundService).createRequest(id, customer, 'Muốn hoàn');
      at(plus(DONE, 49 * HOUR));
      await tick();
      expect((await refunds(id))[0].status).toBe('requested');
      expect(await notices(id, admin.id)).toEqual(
        expect.arrayContaining([expect.stringContaining('Quá hạn')]),
      );
    });

    it('khiếu nại sau quyết toán chuyển đối soát', async () => {
      const id = await completed();
      await ctx.app.get(SettlementService).recordSimulated(id, admin);
      await dispute(id);
      expect(await openCases(id)).toEqual(['POST_SETTLEMENT']);
      expect(await settlements(id)).toHaveLength(1);
    });
  });

  describe('Chạy bù và độ tin cậy', () => {
    it('máy chủ tắt nhiều ngày: xử lý đúng thứ tự từ mốc cũ', async () => {
      const paid = await inspected(PaymentMethod.PAYOS);
      const next = plus(START, 3 * HOUR);
      const waiting = await book(
        PaymentMethod.COD,
        next,
        plus(START, 2 * HOUR),
      );
      at(plus(START, 200 * HOUR));
      await tick();
      expect((await row(waiting)).close_code).toBe('PROVIDER_NO_RESPONSE');
      expect((await row(paid)).status).toBe('COMPLETED');
      // Mốc 72 giờ tính từ lúc thật sự hoàn tất
      expect(await settlements(paid)).toHaveLength(0);
      at(plus(START, 272 * HOUR));
      await tick();
      expect(await settlements(paid)).toHaveLength(1);
    });

    it('một đơn lỗi không chặn đơn khác, thử lại có giãn cách và báo Admin', async () => {
      const id = await book();
      const other = await book(PaymentMethod.COD, vnDateTime(day, '17:00'));
      const service = ctx.app.get(BookingLifecycleService);
      const real = (bookingId: string): Promise<boolean> =>
        BookingLifecycleService.prototype.process.call(
          service,
          bookingId,
        ) as Promise<boolean>;
      const spy = jest
        .spyOn(service, 'process')
        .mockImplementation((bookingId) =>
          bookingId === id
            ? Promise.reject(new Error('hỏng'))
            : real(bookingId),
        );
      let now = plus(OPEN, HOUR);
      at(now);
      await tick();
      expect((await row(other)).status).toBe('CANCELLED');
      for (let i = 0; i < 3; i += 1) {
        now = plus(now, 10 * MIN);
        at(now);
        await tick();
      }
      expect(
        (await notices(id, admin.id)).filter((t) =>
          t.startsWith('Lỗi vận hành'),
        ),
      ).toHaveLength(1);
      spy.mockRestore();
      at(plus(now, 2 * HOUR));
      await tick();
      expect((await row(id)).status).toBe('CANCELLED');
    });

    it('đơn cũ thiếu mốc: chỉ chạy tự động sau khi Admin rà soát', async () => {
      const id = await started();
      await query(
        `UPDATE booking SET started_at=NULL,work_due_at=NULL,evidence_deadline_at=NULL WHERE id=$1`,
        [id],
      );
      await query(
        `INSERT INTO booking_case(booking_id,code,reason,opened_at,due_at) VALUES ($1,'LEGACY_REVIEW','cũ',$2,$3)`,
        [id, START, plus(START, 48 * HOUR)],
      );
      at(plus(START, 40 * HOUR));
      await tick();
      expect((await row(id)).status).toBe('IN_PROGRESS');
      await resolveCase(id, 'RESUME');
      expect((await row(id)).evidence_deadline_at).toEqual(
        plus(START, 64 * HOUR),
      );
      at(plus(START, 64 * HOUR));
      await tick();
      expect((await row(id)).close_code).toBe('NO_EVIDENCE');
    });

    it('danh sách của khách và thợ có hạn, bên đang chờ và thao tác được phép', async () => {
      const id = await book();
      const mine = await bookings().getMyBookings(customer.id, {});
      const theirs = await bookings().getProviderBookings(worker.id, {});
      expect(mine.items.find((b) => b.id === id)?.lifecycle).toMatchObject({
        step: 'AWAIT_ACCEPT',
        waitingFor: 'PROVIDER',
        actions: ['CANCEL'],
      });
      expect(theirs.items.find((b) => b.id === id)?.lifecycle.actions).toEqual([
        'CONFIRM',
        'REJECT',
      ]);
    });
  });

  describe('Quyền Admin, tiền và thông báo khi đơn tạm dừng', () => {
    const revenue = async () =>
      (
        await ctx.app.get(AdminDashboardService).getKpi({
          period: 'custom',
          from: day,
          to: addDays(day, 1),
        })
      ).revenue.totalTransactionValue;

    it('đơn đang xác minh hoặc có khiếu nại: khách và thợ không tự hủy được', async () => {
      const id = await confirmed(PaymentMethod.PAYOS);
      at(START);
      await bookings().reportWork(customer.id, id, true);
      await bookings().reportWork(worker.id, id, false);
      for (const actor of [customer, worker]) {
        expect((await detail(id, actor)).lifecycle.actions).not.toContain(
          'CANCEL',
        );
        await expect(
          bookings().cancelBooking(actor, id, 'Vượt mặt'),
        ).rejects.toMatchObject({ status: 409 });
      }
      expect((await row(id)).status).toBe('CONFIRMED');
      expect(await openCases(id)).toEqual(['WORK_CONFLICT']);
      // Admin vẫn đóng được qua hồ sơ
      await resolveCase(id, 'CANCEL');
      expect((await row(id)).status).toBe('CANCELLED');
    });

    it('khiếu nại đã bác thì khách lại hủy được đơn chưa làm', async () => {
      const id = await confirmed();
      const report = await dispute(id);
      await expect(
        bookings().cancelBooking(customer, id, 'x'),
      ).rejects.toMatchObject({ status: 409 });
      await verdict(report.id, false);
      await bookings().cancelBooking(customer, id, 'x');
      expect((await row(id)).status).toBe('CANCELLED');
    });

    it('Admin đóng đơn đã xác nhận thu tiền mặt: khoản đó không còn trong doanh thu', async () => {
      const id = await inspected();
      const base = await revenue();
      await bookings().confirmCash(worker.id, id, 300000);
      expect(await revenue()).toBe(base + 300000);
      for (let i = 1; i <= 4; i += 1) await inspect(id, `sửa ${i}`);
      await resolveCase(id, 'CANCEL');
      expect(await row(id)).toMatchObject({
        status: 'CANCELLED',
        cash_confirmed_at: null,
      });
      expect(await revenue()).toBe(base);
      expect(await refunds(id)).toHaveLength(0);
      expect(await funds()).toMatchObject({ reserved: 0, debt: 0 });
    });

    it.each([undefined, 'NONE'] as const)(
      'bác khiếu nại không nêu hành động (%s) ở đơn thiếu ảnh quá hạn: vẫn giữ đơn cho thợ',
      async (disputeAction) => {
        const id = await started(PaymentMethod.PAYOS);
        at(plus(START, 2 * HOUR));
        const report = await dispute(id);
        at(plus(START, 30 * HOUR));
        await ctx.app.get(ReportService).resolveReport(report.id, admin, {
          decision: ReportStatus.REJECTED,
          resolutionNote: 'Bác bỏ',
          disputeAction,
        });
        expect(await row(id)).toMatchObject({
          status: 'COMPLETED',
          close_code: null,
        });
        expect(await refunds(id)).toHaveLength(0);
      },
    );

    it('DEMO: phiên mở trước hạn không trả được sau hạn bắt đầu, không sinh yêu cầu hoàn', async () => {
      const id = await confirmed(PaymentMethod.PAYOS);
      at(plus(START, 55 * MIN));
      const paymentId = await checkout(id);
      at(plus(START, HOUR));
      await expect(
        payments().simulateDemoResult(paymentId, customer, 'success'),
      ).rejects.toMatchObject({ status: 409 });
      await tick();
      expect((await row(id)).close_code).toBe('CUSTOMER_UNPAID');
      expect(await refunds(id)).toHaveLength(0);
    });

    it('số đơn chờ nhận của thợ giảm ngay khi hết hạn, chưa cần tác vụ hủy chạy', async () => {
      const id = await book();
      const list = () =>
        bookings().getProviderBookings(worker.id, { tab: 'pending' });
      const deadline = (await row(id)).accept_deadline_at;
      const before = await list();
      expect(before.counts.pending).toBe(1);
      expect(new Date(before.nextAcceptDeadlineAt)).toEqual(deadline);
      at(deadline);
      expect(await list()).toMatchObject({
        counts: { pending: 0 },
        total: 0,
        nextAcceptDeadlineAt: null,
      });
      await tick();
      expect((await list()).counts).toMatchObject({ pending: 0, cancelled: 1 });
    });

    it('mỗi đơn chỉ một khiếu nại đang mở, gửi lặp không giữ đơn treo', async () => {
      const id = await inspected();
      at(plus(START, 24 * HOUR));
      const report = await dispute(id);
      at(plus(START, 40 * HOUR));
      await expect(dispute(id)).rejects.toMatchObject({ status: 409 });
      await verdict(report.id, false);
      expect((await row(id)).status).toBe('COMPLETED');
      // Nội dung vừa bị bác thì không gửi lại được; căn cứ mới thì chỉ nhận một
      await expect(dispute(id)).rejects.toMatchObject({ status: 409 });
      const fresh = () =>
        ctx.app.get(ReportService).createReport(customer.id, {
          bookingId: id,
          reason: 'Chất lượng',
          description: 'Căn cứ mới sau khi bị bác',
        });
      const again = await Promise.allSettled([fresh(), fresh()]);
      expect(again.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    });

    it('yêu cầu hoàn của khách: báo Admin khi gửi, báo khách khi có kết quả', async () => {
      const id = await inspected(PaymentMethod.PAYOS);
      await bookings().completeBooking(customer.id, id);
      const service = ctx.app.get(RefundService);
      const refund = await service.createRequest(id, customer, 'Muốn hoàn');
      expect(await notices(id, admin.id)).toEqual([
        expect.stringContaining('Yêu cầu hoàn mới'),
      ]);
      await service.reject(refund.id, admin, 'Không đủ căn cứ');
      expect(await notices(id, customer.id)).toEqual(
        expect.arrayContaining([expect.stringContaining('bị từ chối')]),
      );
      await expect(
        service.createRequest(id, customer, ' Muốn hoàn '),
      ).rejects.toMatchObject({ status: 409 });
      await expect(
        service.createRequest(id, customer, 'Có ảnh lỗi mới'),
      ).resolves.toMatchObject({ status: 'requested' });
    });

    it('doanh thu sàn bỏ đơn PayOS đã bị đóng, không đợi duyệt hoàn', async () => {
      const id = await confirmed(PaymentMethod.PAYOS);
      const base = await revenue();
      await pay(id);
      expect(await revenue()).toBe(base + 300000);
      at(plus(START, HOUR));
      await tick();
      expect((await row(id)).status).toBe('CANCELLED');
      expect(await revenue()).toBe(base);
    });

    it('đơn hoàn tất đã duyệt hoàn: không còn trong doanh thu sàn và thực nhận của thợ', async () => {
      const id = await inspected(PaymentMethod.PAYOS);
      await bookings().completeBooking(customer.id, id);
      const wallet = () => bookings().getProviderWallet(worker.id, {});
      const base = await revenue();
      expect((await wallet()).summary.completedNetThisMonth).toBe(270000);
      const service = ctx.app.get(RefundService);
      const refund = await service.createRequest(id, customer, 'x');
      await service.approveSimulated(refund.id, admin, 'ok');
      expect(await revenue()).toBe(base - 300000);
      const after = await wallet();
      expect(after.summary.completedNetThisMonth).toBe(0);
      expect(after.transactions.items[0].netAmount).toBe(0);
    });

    it('thực nhận từng đơn trong ví không gồm phụ phí tiền mặt chưa xác nhận', async () => {
      const id = await inspected(PaymentMethod.PAYOS, 50000);
      await bookings().completeBooking(customer.id, id);
      const net = async () => {
        const wallet = await bookings().getProviderWallet(worker.id, {});
        const item = wallet.transactions.items[0].netAmount;
        expect(wallet.summary.completedNetThisMonth).toBe(item);
        return item;
      };
      expect(await net()).toBe(270000);
      await bookings().confirmCash(worker.id, id, 50000);
      expect(await net()).toBe(320000);
    });

    it('thợ nhận đơn trả trước: khách được báo hạn thanh toán ngay', async () => {
      const bodies = async (id: string) =>
        (
          await query<{ body: string }>(
            'SELECT body FROM notification WHERE reference_id=$1 AND user_id=$2',
            [id, customer.id],
          )
        )
          .map((n) => n.body)
          .join(' ');
      expect(await bodies(await confirmed(PaymentMethod.PAYOS))).toContain(
        'Hãy thanh toán online trước',
      );
    });

    it('đơn cũ đã hoàn tất nhưng thiếu mốc: hệ thống không tự gỡ hồ sơ rà soát', async () => {
      const id = await inspected(PaymentMethod.PAYOS);
      await bookings().completeBooking(customer.id, id);
      await query(
        'UPDATE booking SET completed_at=NULL, settlement_due_at=NULL WHERE id=$1',
        [id],
      );
      await query(
        `INSERT INTO booking_case(booking_id,code,reason,opened_at,due_at) VALUES ($1,'LEGACY_REVIEW','cũ',$2,$3)`,
        [id, START, plus(START, 48 * HOUR)],
      );
      const service = ctx.app.get(RefundService);
      const refund = await service.createRequest(id, customer, 'x');
      await service.reject(refund.id, admin, 'x');
      expect(await openCases(id)).toEqual(['LEGACY_REVIEW']);
      await resolveCase(id, 'RESUME');
      expect(await openCases(id)).toEqual([]);
      expect((await row(id)).settlement_due_at).not.toBeNull();
    });
  });

  describe('Đúng từng mốc hạn và thao tác đồng thời', () => {
    it('hẹn ngay đầu ca: hạn nhận là giờ hẹn, thợ nhận được trước giờ mở cửa', async () => {
      const start = vnDateTime(day, '08:00');
      const id = await book(
        PaymentMethod.COD,
        start,
        vnDateTime(addDays(day, -1), '22:00'),
      );
      expect((await row(id)).accept_deadline_at).toEqual(start);
      at(plus(start, -1000));
      await tick();
      await bookings().confirmBooking(worker.id, id);
      expect((await row(id)).status).toBe('CONFIRMED');
    });

    it('đặt 15 phút trước khi hết ca, hôm sau nghỉ: phần còn lại tính vào ca kế tiếp', async () => {
      await query(
        `INSERT INTO provider_time_off(id,provider_id,start_at,end_at,reason) VALUES ($1,$2,$3,$4,'Nghỉ')`,
        [
          uuid(),
          provider,
          vnDateTime(addDays(day, -1), '00:00'),
          vnDateTime(day, '08:10'),
        ],
      );
      const id = await book(
        PaymentMethod.COD,
        vnDateTime(day, '11:00'),
        vnDateTime(addDays(day, -2), '20:45'),
      );
      expect((await row(id)).accept_deadline_at).toEqual(
        vnDateTime(day, '08:25'),
      );
    });

    it('hạn bổ sung ảnh: ngay trước hạn chưa đóng, đúng hạn thì đóng', async () => {
      const id = await started();
      const deadline = (await row(id)).evidence_deadline_at;
      at(plus(deadline, -1000));
      await tick();
      expect((await row(id)).status).toBe('IN_PROGRESS');
      at(deadline);
      await tick();
      expect((await row(id)).close_code).toBe('NO_EVIDENCE');
    });

    it('hồ sơ xác minh: trước 48 giờ chưa quá hạn, đúng 48 giờ báo mọi Admin, đúng 24 giờ sau nhắc lại', async () => {
      const other = await createTestUserWithSession(ctx.dataSource, {
        role: 'admin',
        email: uuid() + '@test.local',
        name: 'Admin 2',
      });
      const id = await confirmed();
      at(START);
      await bookings().reportWork(customer.id, id, true);
      await bookings().reportWork(worker.id, id, false);
      const overdue = async () =>
        Promise.all(
          [admin.id, other.userId].map(
            async (user) =>
              (await notices(id, user)).filter((t) => t.startsWith('Quá hạn'))
                .length,
          ),
        );
      const due = plus(START, 48 * HOUR);
      for (const [time, count] of [
        [plus(due, -1000), 0],
        [due, 1],
        [plus(due, 24 * HOUR - 1000), 1],
        [plus(due, 24 * HOUR), 2],
      ] as const) {
        at(time);
        await tick();
        await tick();
        expect(await overdue()).toEqual([count, count]);
      }
    });

    it('thợ bấm nhận đúng lúc hệ thống hủy: luôn hủy, không giữ hoa hồng', async () => {
      for (let i = 0; i < 10; i += 1) {
        const id = await book();
        at((await row(id)).accept_deadline_at);
        const [accept] = await Promise.allSettled([
          bookings().confirmBooking(worker.id, id),
          tick(),
          tick(),
        ]);
        expect(accept.status).toBe('rejected');
        expect((await row(id)).close_code).toBe('PROVIDER_NO_RESPONSE');
      }
      expect(await funds()).toMatchObject({ reserved: 0, debt: 0 });
    });

    it('khách nghiệm thu, thợ xác nhận tiền và tự hoàn tất cùng lúc: hoàn tất và trừ hoa hồng một lần', async () => {
      const id = await inspected();
      at((await row(id)).acceptance_deadline_at);
      await Promise.allSettled([
        bookings().completeBooking(customer.id, id),
        tick(),
        bookings().confirmCash(worker.id, id, 300000),
        tick(),
      ]);
      await tick();
      expect((await row(id)).status).toBe('COMPLETED');
      expect(
        await query(
          `SELECT 1 FROM booking_status_history WHERE booking_id=$1 AND old_status='IN_PROGRESS' AND new_status='COMPLETED'`,
          [id],
        ),
      ).toHaveLength(1);
      expect(
        await query(
          `SELECT 1 FROM wallet_entry WHERE booking_id=$1 AND kind='charge'`,
          [id],
        ),
      ).toHaveLength(1);
      expect(await funds()).toMatchObject({ reserved: 0, debt: 30000 });
    });

    it('Admin duyệt hoàn cùng lúc tự quyết toán quá hạn: chỉ hoàn, không ghi có ví', async () => {
      const id = await inspected(PaymentMethod.PAYOS);
      await bookings().completeBooking(customer.id, id);
      const service = ctx.app.get(RefundService);
      const refund = await service.createRequest(id, customer, 'x');
      at(plus(START, 80 * HOUR));
      await Promise.allSettled([
        service.approveSimulated(refund.id, admin, 'ok'),
        tick(),
        ctx.app.get(SettlementService).recordSimulated(id, admin),
      ]);
      await tick();
      expect((await refunds(id))[0].status).toBe('approved_simulated');
      expect(await settlements(id)).toHaveLength(0);
      expect((await funds()).balance).toBe(0);
    });

    it('tiền về thừa: dừng tự hoàn tất để xác minh, gỡ xong thì đi tiếp và không mở lại hồ sơ', async () => {
      const id = await inspected(PaymentMethod.PAYOS);
      await query('UPDATE payment SET payment_details=$2 WHERE booking_id=$1', [
        id,
        JSON.stringify({ amountPaid: 350000 }),
      ]);
      at((await row(id)).acceptance_deadline_at);
      await tick();
      expect((await row(id)).status).toBe('IN_PROGRESS');
      expect(await openCases(id)).toEqual(['PAYMENT_OVERPAID']);
      await resolveCase(id, 'RESUME');
      expect((await row(id)).status).toBe('COMPLETED');
      await tick();
      expect(await openCases(id)).toEqual([]);
    });
  });

  describe('Thông báo khi đơn tạm dừng và chạy tiếp', () => {
    it('Admin gỡ xác minh: khách và thợ đều được báo một lần', async () => {
      const id = await started();
      await bookings().reportWork(customer.id, id, false);
      await resolveCase(id, 'RESUME');
      await tick();
      for (const user of [customer, worker])
        expect(
          (await notices(id, user.id)).filter((t) => t.includes('chạy tiếp')),
        ).toHaveLength(1);
    });

    it('hệ thống tự gỡ xác minh khi tiền về đủ: hai bên được báo', async () => {
      const id = await confirmed(PaymentMethod.PAYOS);
      at(plus(START, 20 * MIN));
      await bookings().reportWork(customer.id, id, true);
      at(plus(START, HOUR));
      await tick();
      expect(await openCases(id)).toEqual(['PAYMENT_UNPAID']);
      await pay(id);
      for (const user of [customer, worker])
        expect(await notices(id, user.id)).toEqual(
          expect.arrayContaining([expect.stringContaining('chạy tiếp')]),
        );
    });

    it('Admin đóng đơn khi xác minh: không báo chạy tiếp', async () => {
      const id = await started();
      await bookings().reportWork(customer.id, id, false);
      await resolveCase(id, 'CANCEL');
      expect((await notices(id, worker.id)).join()).not.toContain('chạy tiếp');
    });

    it('khiếu nại: thợ được báo lúc đơn tạm dừng và khi có kết luận', async () => {
      const id = await inspected();
      const report = await dispute(id);
      expect(await notices(id, worker.id)).toEqual(
        expect.arrayContaining([expect.stringContaining('có khiếu nại')]),
      );
      await verdict(report.id, false);
      expect(await notices(id, worker.id)).toEqual(
        expect.arrayContaining([expect.stringContaining('đã bị bác')]),
      );
    });
  });

  describe('8. Realtime cho các bước tự động', () => {
    type Event = {
      kind: string;
      action: string;
      status?: string;
      freesSlot: boolean;
      customers?: string[];
      /** Trạng thái đọc từ kết nối khác ngay lúc phát */
      committed: Promise<string | undefined>;
    };
    let sent: Event[] = [];
    let spies: jest.SpyInstance[] = [];
    const kinds = () => sent.map((e) => e.kind).sort();
    const only = (kind: string) => sent.filter((e) => e.kind === kind);

    beforeEach(() => {
      sent = [];
      const publisher = ctx.app.get(RealtimePublisher);
      const record = (kind: string) => (input: unknown) => {
        const e = input as {
          action: string;
          status?: string;
          bookingId?: string;
          affectedSlotRange?: unknown;
          affectedCustomerIds?: string[];
        };
        sent.push({
          kind,
          action: e.action,
          status: e.status,
          freesSlot: Boolean(e.affectedSlotRange),
          customers: e.affectedCustomerIds,
          committed: e.bookingId
            ? row(e.bookingId).then((r: BookingRow | undefined) => r?.status)
            : Promise.resolve<string | undefined>(undefined),
        });
      };
      spies = (
        [
          ['emitBookingUpdated', 'booking'],
          ['emitPaymentUpdated', 'payment'],
          ['emitRefundUpdated', 'refund'],
          ['emitSettlementUpdated', 'settlement'],
          ['emitWalletUpdated', 'wallet'],
        ] as const
      ).map(([method, kind]) =>
        jest.spyOn(publisher, method).mockImplementation(record(kind)),
      );
    });
    afterEach(async () => {
      await Promise.all(sent.map((e) => e.committed));
      spies.forEach((spy) => spy.mockRestore());
    });

    it('thợ không nhận: phát sau commit, trả khung giờ, chạy lại không phát thêm', async () => {
      const id = await book();
      at((await row(id)).accept_deadline_at);
      sent = [];
      await tick();
      expect(only('booking')).toHaveLength(1);
      expect(only('booking')[0]).toMatchObject({
        status: 'CANCELLED',
        freesSlot: true,
      });
      await expect(only('booking')[0].committed).resolves.toBe('CANCELLED');
      sent = [];
      await tick();
      expect(sent).toEqual([]);
    });

    it('thợ không đến: báo hoàn tiền lúc mở và lúc tự duyệt', async () => {
      const id = await confirmed(PaymentMethod.PAYOS);
      await pay(id);
      at((await row(id)).start_deadline_at);
      sent = [];
      await tick();
      expect(only('refund')).toMatchObject([{ status: 'requested' }]);
      expect(only('booking')).toMatchObject([{ status: 'CANCELLED' }]);
      at(plus(new Date(), 48 * HOUR));
      sent = [];
      await tick();
      expect(only('refund')).toMatchObject([{ status: 'approved_simulated' }]);
    });

    it('COD tự hoàn tất rồi xác nhận thu tiền: đơn, thanh toán và ví đều được báo', async () => {
      const id = await inspected();
      at((await row(id)).acceptance_deadline_at);
      sent = [];
      await tick();
      expect(only('booking')).toMatchObject([{ status: 'COMPLETED' }]);
      expect(only('wallet')).toHaveLength(1);
      sent = [];
      await bookings().confirmCash(worker.id, id, 300000);
      expect(kinds()).toEqual(['booking', 'payment', 'wallet']);
      expect(only('payment')[0].status).toBe('completed');
    });

    it('PayOS tự quyết toán: báo quyết toán và ví', async () => {
      const id = await inspected(PaymentMethod.PAYOS);
      await bookings().completeBooking(customer.id, id);
      at((await row(id)).settlement_due_at);
      sent = [];
      await tick();
      expect(only('settlement')).toHaveLength(1);
      expect(only('wallet').length).toBeGreaterThan(0);
    });

    it('báo đang làm, phủ nhận và hồ sơ xác minh được Admin gỡ đều báo ngay', async () => {
      const id = await confirmed();
      at(START);
      sent = [];
      await bookings().reportWork(customer.id, id, true);
      expect(only('booking').at(-1)).toMatchObject({ status: 'IN_PROGRESS' });
      sent = [];
      await bookings().reportWork(worker.id, id, false);
      // Trạng thái đơn không đổi, chỉ mở hồ sơ
      expect(only('booking')).toMatchObject([
        { action: 'work_refuted', status: 'IN_PROGRESS' },
      ]);
      sent = [];
      await resolveCase(id, 'CANCEL');
      expect(only('booking')[0]).toMatchObject({
        action: 'case_resolved',
        status: 'CANCELLED',
        freesSlot: true,
      });
      expect(only('wallet').length).toBeGreaterThan(0);
    });

    it('phân xử giữ đơn cho thợ sau hạn ảnh: báo đơn hoàn tất', async () => {
      const id = await started();
      const { id: reportId } = await dispute(id);
      at((await row(id)).evidence_deadline_at);
      sent = [];
      await verdict(reportId, false);
      expect(only('booking')).toMatchObject([
        { action: 'dispute_closed', status: 'COMPLETED' },
      ]);
      await expect(only('booking')[0].committed).resolves.toBe('COMPLETED');
    });

    it('lỗi khi phát không làm hỏng bước nghiệp vụ', async () => {
      const id = await book();
      at((await row(id)).accept_deadline_at);
      const spy = jest
        .spyOn(ctx.app.get(RealtimePublisher), 'emitBookingUpdated')
        .mockImplementation(() => {
          throw new Error('socket hỏng');
        });
      await tick();
      spy.mockRestore();
      expect((await row(id)).status).toBe('CANCELLED');
      const [{ attempts }] = await query<{ attempts: number }>(
        'SELECT lifecycle_attempts AS attempts FROM booking WHERE id=$1',
        [id],
      );
      expect(attempts).toBe(0);
    });
  });
});

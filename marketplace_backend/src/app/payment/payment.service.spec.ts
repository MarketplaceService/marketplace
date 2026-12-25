import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { BookingStatus } from 'src/shared/types/booking-status.enum';
import { PaymentMethod } from 'src/shared/types/payment-method.enum';
import { PaymentMode } from 'src/shared/types/payment-mode.enum';
import { PaymentStatus } from 'src/shared/types/payment-status.enum';
import { RefundRequestStatus } from 'src/shared/types/refund-request-status.enum';
import { UserRole } from 'src/shared/types/user-role.enum';
import { FindOperator } from 'typeorm';
import { PaymentRefund } from './entities/payment-refund.entity';
import { Payment } from './entities/payment.entity';
import { ProviderSettlement } from './entities/provider-settlement.entity';
import { DemoPaymentGateway } from './gateways/demo-payment.gateway';
import {
  GatewayLinkState,
  PaymentGatewayError,
} from './gateways/payment-gateway';
import { PaymentService, pickPrimaryPayment } from './payment.service';

const CUSTOMER = { id: 'customer-1', role: UserRole.CUSTOMER };
const PROVIDER = { id: 'provider-user-1', role: UserRole.PROVIDER };
const STRANGER = { id: 'someone-else', role: UserRole.CUSTOMER };
const BOOKING_ID = 'booking-1';
const ORDER_CODE = 1795777480086001;

type Where = Record<string, unknown>;

function matches(row: Record<string, unknown>, where: Where = {}): boolean {
  return Object.entries(where).every(([key, condition]) => {
    const value = row[key];
    if (condition instanceof FindOperator) {
      const operand = condition.value as unknown;
      switch (condition.type) {
        case 'in':
          return (operand as unknown[]).includes(value);
        case 'not':
          return value !== operand;
        case 'isNull':
          return value === null || value === undefined;
        default:
          throw new Error(`Operator chưa hỗ trợ: ${condition.type}`);
      }
    }
    return value === condition;
  });
}

const copyPayment = (row: Payment): Payment =>
  Object.assign(new Payment(), {
    ...row,
    paymentDetails: row.paymentDetails ? { ...row.paymentDetails } : null,
  });

/** Repository giả lưu trong bộ nhớ, trả bản sao để service phải gọi save hoặc update mới đổi được dữ liệu */
class FakePaymentRepo {
  rows: Payment[] = [];
  private seq = 0;
  readonly save = jest.fn((input: Payment | Payment[]) => {
    const list = Array.isArray(input) ? input : [input];
    for (const item of list) {
      if (!item.id) {
        this.seq += 1;
        item.id = `pay-${this.seq}`;
        item.createdAt = new Date(Date.UTC(2026, 10, 27, 0, 0, this.seq));
      }
      item.updatedAt = new Date();
      const index = this.rows.findIndex((row) => row.id === item.id);
      if (index >= 0) this.rows[index] = copyPayment(item);
      else this.rows.push(copyPayment(item));
    }
    return Promise.resolve(input);
  });

  create(values: Partial<Payment>): Payment {
    return Object.assign(new Payment(), values);
  }

  find(options: { where?: Where } = {}): Promise<Payment[]> {
    return Promise.resolve(
      this.rows
        .filter((row) => matches(row as never, options.where))
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .map(copyPayment),
    );
  }

  async findOne(options: { where?: Where } = {}): Promise<Payment | null> {
    const [first] = await this.find(options);
    return first ?? null;
  }

  exists(options: { where?: Where } = {}): Promise<boolean> {
    return Promise.resolve(
      this.rows.some((row) => matches(row as never, options.where)),
    );
  }

  update(criteria: Where, patch: Partial<Payment>) {
    const targets = this.rows.filter((row) => matches(row as never, criteria));
    for (const row of targets) Object.assign(row, patch);
    return Promise.resolve({ affected: targets.length });
  }

  get(id: string): Payment {
    const row = this.rows.find((item) => item.id === id);
    if (!row) throw new Error(`Không có payment ${id}`);
    return row;
  }

  seed(values: Partial<Payment>): Payment {
    this.seq += 1;
    const row = Object.assign(new Payment(), {
      id: `pay-${this.seq}`,
      bookingId: BOOKING_ID,
      paymentMethod: PaymentMethod.COD,
      mode: PaymentMode.PAYOS_LIVE,
      amount: 200000,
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
      createdAt: new Date(Date.UTC(2026, 10, 27, 0, 0, this.seq)),
      updatedAt: new Date(),
      ...values,
    });
    this.rows.push(row);
    return row;
  }
}

const linkState = (
  status: 'PAID' | 'PENDING' | 'CANCELLED' | 'EXPIRED',
): GatewayLinkState => {
  if (status === 'PAID') {
    return {
      status,
      paymentLinkId: 'link-1',
      amountPaid: 200000,
      transactions: [
        {
          reference: 'FT-SYNC',
          amount: 200000,
          paidAt: new Date('2026-11-27T07:05:00Z'),
        },
      ],
    };
  }
  if (status === 'CANCELLED') {
    return { status, paymentLinkId: 'link-1', reason: 'Khách hủy' };
  }
  return { status, paymentLinkId: 'link-1' };
};

describe('PaymentService', () => {
  let paymentRepo: FakePaymentRepo;
  let booking: {
    id: string;
    bookingCode: string;
    status: BookingStatus;
    customerId: string;
    totalPrice: number;
    provider: { id: string; userId: string };
  };
  let currentMode: PaymentMode;
  let payos: {
    mode: PaymentMode;
    isReady: jest.Mock;
    unavailableReason: jest.Mock;
    checkoutTtlMinutes: number;
    createCheckout: jest.Mock;
    fetchState: jest.Mock;
    cancelCheckout: jest.Mock;
    verifyWebhook: jest.Mock;
  };
  let manager: { getRepository: jest.Mock };
  let settlementRepo: { exists: jest.Mock };
  let refundRepo: { find: jest.Mock; save: jest.Mock };
  let service: PaymentService;

  const liveLink = (values: Partial<Payment> = {}) =>
    paymentRepo.seed({
      paymentMethod: PaymentMethod.PAYOS,
      payosOrderCode: ORDER_CODE,
      paymentLinkId: 'link-1',
      paymentLinkUrl: 'https://pay.payos.vn/web/link-1',
      expiresAt: new Date(Date.now() + 10 * 60_000),
      ...values,
    });

  const webhookData = (data: Partial<Record<string, unknown>> = {}) => ({
    orderCode: ORDER_CODE,
    amount: 200000,
    description: 'SVAABBCC',
    accountNumber: '0123456789',
    reference: 'FT-001',
    transactionDateTime: '2026-11-27 14:05:00',
    currency: 'VND',
    paymentLinkId: 'link-1',
    code: '00',
    desc: 'success',
    ...data,
  });

  beforeEach(() => {
    paymentRepo = new FakePaymentRepo();
    currentMode = PaymentMode.PAYOS_LIVE;
    booking = {
      id: BOOKING_ID,
      bookingCode: 'SV-20261127-AABBCC',
      status: BookingStatus.CONFIRMED,
      customerId: CUSTOMER.id,
      totalPrice: 200000,
      provider: { id: 'provider-1', userId: PROVIDER.id },
    };
    const bookingRepo = {
      findOne: jest.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(where.id === booking.id ? { ...booking } : null),
      ),
    };
    payos = {
      mode: PaymentMode.PAYOS_LIVE,
      isReady: jest.fn(() => true),
      unavailableReason: jest.fn(() => null),
      checkoutTtlMinutes: 15,
      createCheckout: jest.fn((input: { orderCode: number }) =>
        Promise.resolve({
          paymentLinkId: `link-${input.orderCode}`,
          checkoutUrl: `https://pay.payos.vn/web/link-${input.orderCode}`,
          expiresAt: new Date(Date.now() + 15 * 60_000),
          details: {
            qrCode: '000201010212',
            bin: '970422',
            accountNumber: '0123456789',
            accountName: 'NGUYEN VAN A',
            description: 'SVAABBCC',
          },
        }),
      ),
      fetchState: jest.fn(),
      cancelCheckout: jest.fn().mockResolvedValue(undefined),
      verifyWebhook: jest.fn((body: { data: unknown }) =>
        Promise.resolve(body.data),
      ),
    };
    const demo = new DemoPaymentGateway({
      getOrThrow: () => ({ linkTtlMinutes: 15 }),
    } as never);
    const gateways = {
      get currentMode() {
        return currentMode;
      },
      current: () => (currentMode === PaymentMode.DEMO ? demo : payos),
      forMode: (mode: PaymentMode) =>
        mode === PaymentMode.DEMO ? demo : payos,
      payosGateway: payos,
    };
    settlementRepo = {
      exists: jest.fn().mockResolvedValue(false),
    };
    refundRepo = {
      find: jest.fn().mockResolvedValue([]),
      save: jest.fn((rows: unknown) => Promise.resolve(rows)),
    };
    manager = {
      getRepository: jest.fn((entity: unknown) => {
        if (entity === Payment) return paymentRepo;
        if (entity === ProviderSettlement) return settlementRepo;
        if (entity === PaymentRefund) return refundRepo;
        return bookingRepo;
      }),
    };
    const dataSource = {
      transaction: jest.fn((cb: (m: typeof manager) => Promise<unknown>) =>
        cb(manager),
      ),
    };
    service = new PaymentService(
      dataSource as never,
      paymentRepo as never,
      bookingRepo as never,
      gateways as never,
      {
        setContext: jest.fn(),
        error: jest.fn(),
        warn: jest.fn(),
        info: jest.fn(),
      } as never,
      { notifyLostCod: jest.fn(), webhook: jest.fn() } as never,
    );
  });

  describe('phương thức và chế độ', () => {
    it('PAYOS_LIVE có khóa: PayOS bật; thiếu khóa: tắt kèm lý do cấu hình', () => {
      expect(service.getAvailableMethods()).toMatchObject({
        mode: PaymentMode.PAYOS_LIVE,
        methods: expect.arrayContaining([
          { method: PaymentMethod.PAYOS, enabled: true, reason: null },
          { method: PaymentMethod.COD, enabled: true, reason: null },
        ]) as unknown,
      });

      payos.isReady.mockReturnValue(false);
      payos.unavailableReason.mockReturnValue('thiếu PAYOS_CLIENT_ID');
      const payosOption = service
        .getAvailableMethods()
        .methods.find((m) => m.method === PaymentMethod.PAYOS);
      expect(payosOption).toEqual({
        method: PaymentMethod.PAYOS,
        enabled: false,
        reason: 'thiếu PAYOS_CLIENT_ID',
      });
    });

    it('T16: DEMO bật thanh toán online kể cả khi không có khóa PayOS', () => {
      currentMode = PaymentMode.DEMO;
      payos.isReady.mockReturnValue(false);

      const result = service.getAvailableMethods();
      expect(result.mode).toBe(PaymentMode.DEMO);
      expect(
        result.methods.find((m) => m.method === PaymentMethod.PAYOS)?.enabled,
      ).toBe(true);
    });
  });

  describe('tạo đơn (chỉ ghi ý định, chưa thu tiền)', () => {
    it('không gửi phương thức thì ghi tiền mặt đang chờ', async () => {
      const summary = await service.initPayment(manager as never, {
        bookingId: BOOKING_ID,
        amount: 200000,
      });

      expect(summary).toMatchObject({
        paymentMethod: PaymentMethod.COD,
        mode: PaymentMode.PAYOS_LIVE,
        status: PaymentStatus.PENDING,
        amount: 200000,
      });
    });

    it('chọn PayOS: chưa có orderCode, link hay QR, không gọi cổng (BR01)', async () => {
      const summary = await service.initPayment(manager as never, {
        bookingId: BOOKING_ID,
        amount: 200000,
        paymentMethod: PaymentMethod.PAYOS,
      });

      expect(summary).toMatchObject({
        paymentMethod: PaymentMethod.PAYOS,
        payosOrderCode: null,
        paymentLinkUrl: null,
        expiresAt: null,
      });
      expect(payos.createCheckout).not.toHaveBeenCalled();
    });

    it('lưu chế độ của server lúc tạo', async () => {
      currentMode = PaymentMode.DEMO;
      const summary = await service.initPayment(manager as never, {
        bookingId: BOOKING_ID,
        amount: 200000,
        paymentMethod: PaymentMethod.PAYOS,
      });
      expect(summary?.mode).toBe(PaymentMode.DEMO);
    });

    it('từ chối phương thức chưa hỗ trợ, và PayOS khi PAYOS_LIVE thiếu khóa', async () => {
      await expect(
        service.initPayment(manager as never, {
          bookingId: BOOKING_ID,
          amount: 200000,
          paymentMethod: PaymentMethod.VNPAY,
        }),
      ).rejects.toThrow(BadRequestException);

      payos.isReady.mockReturnValue(false);
      await expect(
        service.initPayment(manager as never, {
          bookingId: BOOKING_ID,
          amount: 200000,
          paymentMethod: PaymentMethod.PAYOS,
        }),
      ).rejects.toThrow(ServiceUnavailableException);
    });
  });

  describe('khách thanh toán sau khi thợ xác nhận', () => {
    it('T01: đơn PENDING không tạo được thanh toán', async () => {
      booking.status = BookingStatus.PENDING;
      paymentRepo.seed({ paymentMethod: PaymentMethod.PAYOS });

      await expect(
        service.createBookingPayment(BOOKING_ID, CUSTOMER, PaymentMethod.PAYOS),
      ).rejects.toThrow(ConflictException);
      expect(payos.createCheckout).not.toHaveBeenCalled();
    });

    it('chỉ chủ đơn được thanh toán; đơn đã kết thúc thì 409', async () => {
      await expect(
        service.createBookingPayment(BOOKING_ID, STRANGER, PaymentMethod.COD),
      ).rejects.toThrow(ForbiddenException);

      booking.status = BookingStatus.CANCELLED;
      await expect(
        service.createBookingPayment(BOOKING_ID, CUSTOMER, PaymentMethod.COD),
      ).rejects.toThrow(ConflictException);
    });

    it('T05: LIVE dùng lại dòng đã chọn lúc đặt đơn, tạo link PayOS có orderCode 16 chữ số', async () => {
      const intent = paymentRepo.seed({ paymentMethod: PaymentMethod.PAYOS });

      const { payment } = await service.createBookingPayment(
        BOOKING_ID,
        CUSTOMER,
        PaymentMethod.PAYOS,
      );

      expect(payment.id).toBe(intent.id);
      expect(String(payment.payosOrderCode)).toMatch(/^\d{16}$/);
      expect(payment.paymentLinkUrl).toMatch(/^https:\/\/pay\.payos\.vn\//);
      expect(payment.expiresAt).not.toBeNull();
      expect(payment.paymentDetails).toEqual({
        qrCode: '000201010212',
        bin: '970422',
        accountNumber: '0123456789',
        accountName: 'NGUYEN VAN A',
        description: 'SVAABBCC',
      });
      expect(paymentRepo.rows).toHaveLength(1);
    });

    it('bấm lặp hoặc F5 trả lại link còn hạn, không tạo link thứ hai', async () => {
      paymentRepo.seed({ paymentMethod: PaymentMethod.PAYOS });

      const first = await service.createBookingPayment(
        BOOKING_ID,
        CUSTOMER,
        PaymentMethod.PAYOS,
      );
      const second = await service.createBookingPayment(
        BOOKING_ID,
        CUSTOMER,
        PaymentMethod.PAYOS,
      );

      expect(second.payment.id).toBe(first.payment.id);
      expect(payos.createCheckout).toHaveBeenCalledTimes(1);
      expect(paymentRepo.rows).toHaveLength(1);
    });

    it('T02: DEMO mở phiên mô phỏng, không gọi PayOS', async () => {
      currentMode = PaymentMode.DEMO;
      paymentRepo.seed({
        paymentMethod: PaymentMethod.PAYOS,
        mode: PaymentMode.DEMO,
      });

      const { payment } = await service.createBookingPayment(
        BOOKING_ID,
        CUSTOMER,
        PaymentMethod.PAYOS,
      );

      expect(payment).toMatchObject({
        mode: PaymentMode.DEMO,
        payosOrderCode: null,
        paymentLinkUrl: null,
      });
      expect(payment.expiresAt).not.toBeNull();
      expect(payos.createCheckout).not.toHaveBeenCalled();
      expect(payos.fetchState).not.toHaveBeenCalled();
    });

    it('không đổi chế độ của dòng đã tạo: server chuyển sang DEMO thì tạo dòng DEMO mới', async () => {
      const liveIntent = paymentRepo.seed({
        paymentMethod: PaymentMethod.PAYOS,
      });
      currentMode = PaymentMode.DEMO;

      const { payment } = await service.createBookingPayment(
        BOOKING_ID,
        CUSTOMER,
        PaymentMethod.PAYOS,
      );

      expect(payment.id).not.toBe(liveIntent.id);
      expect(payment.mode).toBe(PaymentMode.DEMO);
      expect(paymentRepo.get(liveIntent.id)).toMatchObject({
        mode: PaymentMode.PAYOS_LIVE,
        status: PaymentStatus.CANCELLED,
      });
    });

    it('đổi sang tiền mặt: đối soát trước, chỉ hủy link PayOS cũ sau khi đổi thành công', async () => {
      const old = liveLink();
      payos.fetchState.mockResolvedValue(linkState('PENDING'));

      const { payment } = await service.createBookingPayment(
        BOOKING_ID,
        CUSTOMER,
        PaymentMethod.COD,
      );

      expect(payos.cancelCheckout).toHaveBeenCalledWith(
        ORDER_CODE,
        expect.any(String),
      );
      expect(payment.paymentMethod).toBe(PaymentMethod.COD);
      expect(paymentRepo.get(old.id).status).toBe(PaymentStatus.CANCELLED);
      expect(
        paymentRepo.get(old.id).paymentDetails?.gatewayCancelledAt,
      ).toBeDefined();
    });

    it('link cũ hóa ra đã được trả: ghi nhận khoản đó và trả 409, không tạo dòng mới', async () => {
      const old = liveLink();
      payos.fetchState.mockResolvedValue(linkState('PAID'));

      await expect(
        service.createBookingPayment(BOOKING_ID, CUSTOMER, PaymentMethod.COD),
      ).rejects.toThrow(ConflictException);

      expect(paymentRepo.get(old.id).status).toBe(PaymentStatus.COMPLETED);
      expect(paymentRepo.rows).toHaveLength(1);
    });

    it('không hỏi được PayOS về link cũ: 409 và không tạo link mới', async () => {
      liveLink();
      payos.fetchState.mockRejectedValue(
        new PaymentGatewayError('PayOS không phản hồi', null, true),
      );

      await expect(
        service.createBookingPayment(BOOKING_ID, CUSTOMER, PaymentMethod.COD),
      ).rejects.toThrow(ConflictException);
      expect(paymentRepo.rows).toHaveLength(1);
      expect(payos.createCheckout).not.toHaveBeenCalled();
    });

    it('link đã quá hạn: ghi expired và tạo link mới', async () => {
      const old = liveLink({ expiresAt: new Date(Date.now() - 60_000) });
      payos.fetchState.mockResolvedValue(linkState('EXPIRED'));

      const { payment } = await service.createBookingPayment(
        BOOKING_ID,
        CUSTOMER,
        PaymentMethod.PAYOS,
      );

      expect(payment.id).not.toBe(old.id);
      expect(paymentRepo.get(old.id).status).toBe(PaymentStatus.EXPIRED);
      expect(payos.createCheckout).toHaveBeenCalledTimes(1);
    });

    it('đã có khoản thu hoặc đang xử lý thì 409', async () => {
      liveLink({ status: PaymentStatus.COMPLETED });
      await expect(
        service.createBookingPayment(BOOKING_ID, CUSTOMER, PaymentMethod.COD),
      ).rejects.toThrow(ConflictException);

      paymentRepo.rows = [];
      liveLink({ status: PaymentStatus.PROCESSING });
      await expect(
        service.createBookingPayment(BOOKING_ID, CUSTOMER, PaymentMethod.COD),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('tạo link bị gián đoạn: đối soát trước khi kết luận', () => {
    beforeEach(() => {
      paymentRepo.seed({ paymentMethod: PaymentMethod.PAYOS });
      payos.createCheckout.mockRejectedValue(
        new PaymentGatewayError('PayOS không phản hồi', null, true),
      );
    });

    it('PayOS chưa có orderCode đó: đánh dấu failed để tạo lại an toàn', async () => {
      payos.fetchState.mockResolvedValue({ status: 'NOT_FOUND' });

      const { payment } = await service.createBookingPayment(
        BOOKING_ID,
        CUSTOMER,
        PaymentMethod.PAYOS,
      );

      expect(payment.status).toBe(PaymentStatus.FAILED);
      expect(payment.paymentDetails?.failureReason).toBeDefined();
    });

    it('PayOS đã tạo link nhưng mất dữ liệu QR: hủy link đó rồi đánh dấu failed', async () => {
      payos.fetchState.mockResolvedValue(linkState('PENDING'));

      const { payment } = await service.createBookingPayment(
        BOOKING_ID,
        CUSTOMER,
        PaymentMethod.PAYOS,
      );

      expect(payos.cancelCheckout).toHaveBeenCalled();
      expect(payment.status).toBe(PaymentStatus.FAILED);
    });

    it('vẫn chưa hỏi được: giữ pending kèm cờ, lần sau đối soát tiếp', async () => {
      payos.fetchState.mockRejectedValue(
        new PaymentGatewayError('PayOS không phản hồi', null, true),
      );

      const { payment } = await service.createBookingPayment(
        BOOKING_ID,
        CUSTOMER,
        PaymentMethod.PAYOS,
      );

      expect(payment.status).toBe(PaymentStatus.PENDING);
      expect(
        paymentRepo.get(payment.id).paymentDetails?.gatewayCreateUncertain,
      ).toBe(true);
    });

    it('PayOS từ chối dứt khoát: failed kèm mã lỗi', async () => {
      payos.createCheckout.mockRejectedValue(
        new PaymentGatewayError('Thông tin không hợp lệ', '20', false),
      );

      const { payment } = await service.createBookingPayment(
        BOOKING_ID,
        CUSTOMER,
        PaymentMethod.PAYOS,
      );

      expect(payment.status).toBe(PaymentStatus.FAILED);
      expect(paymentRepo.get(payment.id).paymentDetails?.failureCode).toBe(
        '20',
      );
    });
  });

  describe('state machine của đơn', () => {
    it('T11: đơn trả trước chưa trả thì thợ không bắt đầu được', async () => {
      liveLink();
      await expect(
        service.assertReadyToStart(manager as never, BOOKING_ID),
      ).rejects.toThrow(ConflictException);

      paymentRepo.rows = [];
      liveLink({ status: PaymentStatus.COMPLETED, manualReviewRequired: true });
      await expect(
        service.assertReadyToStart(manager as never, BOOKING_ID),
      ).rejects.toThrow(ConflictException);
    });

    it('đã thu, tiền mặt trả sau, hoặc đơn cũ không có giao dịch: bắt đầu được', async () => {
      await expect(
        service.assertReadyToStart(manager as never, BOOKING_ID),
      ).resolves.toBeUndefined();

      paymentRepo.seed({ paymentMethod: PaymentMethod.COD });
      await expect(
        service.assertReadyToStart(manager as never, BOOKING_ID),
      ).resolves.toBeUndefined();

      paymentRepo.rows = [];
      liveLink({ status: PaymentStatus.COMPLETED });
      await expect(
        service.assertReadyToStart(manager as never, BOOKING_ID),
      ).resolves.toBeUndefined();
    });

    it('nghiệm thu không tự nhận tiền mặt, chặn đơn online chưa trả', async () => {
      const cod = paymentRepo.seed({ paymentMethod: PaymentMethod.COD });
      await service.markCompletedOnAcceptance(manager as never, BOOKING_ID);
      expect(paymentRepo.get(cod.id).status).toBe(PaymentStatus.PENDING);

      paymentRepo.rows = [];
      liveLink();
      await expect(
        service.markCompletedOnAcceptance(manager as never, BOOKING_ID),
      ).rejects.toThrow(ConflictException);
    });

    it('hủy đơn: khoản đã thu giữ completed (không refunded), dòng chờ bị hủy kèm link PayOS', async () => {
      const paid = liveLink({
        status: PaymentStatus.COMPLETED,
        paymentLinkId: 'link-paid',
        payosOrderCode: ORDER_CODE + 1,
      });
      const pending = liveLink();

      await service.cancelPendingPayments(
        manager as never,
        BOOKING_ID,
        'Khách bận',
      );
      await service.releaseGatewayLinks(BOOKING_ID);

      expect(paymentRepo.get(paid.id)).toMatchObject({
        status: PaymentStatus.COMPLETED,
        refundedAt: null,
      });
      expect(paymentRepo.get(pending.id).status).toBe(PaymentStatus.CANCELLED);
      expect(payos.cancelCheckout).toHaveBeenCalledWith(
        ORDER_CODE,
        'Khách bận',
      );
      expect(
        paymentRepo.get(pending.id).paymentDetails?.gatewayCancelPending,
      ).toBeUndefined();
    });

    it('hủy đơn khi tiền về một phần: giữ số đã nhận và gắn cờ cần admin xử lý', async () => {
      const partial = liveLink({
        status: PaymentStatus.PROCESSING,
        paymentDetails: { amountPaid: 50000 },
      });

      await service.cancelPendingPayments(
        manager as never,
        BOOKING_ID,
        'Khách bận',
      );

      expect(paymentRepo.get(partial.id)).toMatchObject({
        status: PaymentStatus.PROCESSING,
        manualReviewRequired: true,
      });
    });
  });

  describe('webhook PayOS', () => {
    it('T07: chữ ký sai thì không ghi gì', async () => {
      liveLink();
      payos.verifyWebhook.mockRejectedValue(new BadRequestException());

      await expect(
        service.handlePayosWebhook({ data: webhookData() }),
      ).rejects.toThrow(BadRequestException);
      expect(paymentRepo.save).not.toHaveBeenCalled();
    });

    it('T09: đủ tiền thì chốt một lần, gửi lặp ba lần không ghi thêm', async () => {
      const payment = liveLink();
      const other = paymentRepo.seed({ paymentMethod: PaymentMethod.COD });

      for (let i = 0; i < 3; i += 1) {
        await expect(
          service.handlePayosWebhook({ data: webhookData() }),
        ).resolves.toEqual({ success: true });
      }

      expect(paymentRepo.get(payment.id)).toMatchObject({
        status: PaymentStatus.COMPLETED,
        transactionId: 'FT-001',
        manualReviewRequired: false,
      });
      expect(paymentRepo.get(payment.id).paidAt?.toISOString()).toBe(
        '2026-11-27T07:05:00.000Z',
      );
      expect(paymentRepo.get(payment.id).paymentDetails?.amountPaid).toBe(
        200000,
      );
      expect(paymentRepo.get(other.id).status).toBe(PaymentStatus.CANCELLED);
    });

    it('T08: đúng chữ ký nhưng thiếu tiền thì chưa completed', async () => {
      const payment = liveLink();

      await service.handlePayosWebhook({
        data: webhookData({ amount: 50000 }),
      });
      expect(paymentRepo.get(payment.id).status).toBe(PaymentStatus.PROCESSING);

      await service.handlePayosWebhook({
        data: webhookData({ amount: 150000, reference: 'FT-002' }),
      });
      expect(paymentRepo.get(payment.id).status).toBe(PaymentStatus.COMPLETED);
    });

    it('paymentLinkId, tiền tệ hoặc data.code không khớp thì bỏ qua', async () => {
      const payment = liveLink();

      await service.handlePayosWebhook({
        data: webhookData({ paymentLinkId: 'link-khac' }),
      });
      await service.handlePayosWebhook({
        data: webhookData({ currency: 'USD' }),
      });
      await service.handlePayosWebhook({ data: webhookData({ code: '01' }) });

      expect(paymentRepo.get(payment.id).status).toBe(PaymentStatus.PENDING);
    });

    it('orderCode lạ (payload mẫu 123 khi xác nhận webhook) vẫn trả 200, không tạo gì', async () => {
      await expect(
        service.handlePayosWebhook({ data: webhookData({ orderCode: 123 }) }),
      ).resolves.toEqual({ success: true });
      expect(paymentRepo.rows).toHaveLength(0);
    });

    it('T10: tiền về sau khi đơn bị hủy: ghi đã thu, gắn cờ admin, không mở lại đơn', async () => {
      booking.status = BookingStatus.CANCELLED;
      const payment = liveLink({ status: PaymentStatus.CANCELLED });

      await service.handlePayosWebhook({ data: webhookData() });

      expect(paymentRepo.get(payment.id)).toMatchObject({
        status: PaymentStatus.COMPLETED,
        manualReviewRequired: true,
      });
      expect(
        paymentRepo.get(payment.id).paymentDetails?.manualReviewReason,
      ).toBe('paid_after_booking_closed');
      expect(booking.status).toBe(BookingStatus.CANCELLED);
    });

    it('trả trùng khi đơn đã có khoản thu: vẫn ghi nhận nhưng gắn cờ, không tính là tiền của đơn', async () => {
      paymentRepo.seed({
        paymentMethod: PaymentMethod.COD,
        status: PaymentStatus.COMPLETED,
      });
      const duplicate = liveLink({ status: PaymentStatus.CANCELLED });

      await service.handlePayosWebhook({ data: webhookData() });

      expect(paymentRepo.get(duplicate.id)).toMatchObject({
        status: PaymentStatus.COMPLETED,
        manualReviewRequired: true,
      });
      expect(
        paymentRepo.get(duplicate.id).paymentDetails?.manualReviewReason,
      ).toBe('duplicate_payment');
    });
  });

  describe('đồng bộ và quyền xem', () => {
    it('PAID thì chốt; gọi lại trong 5 giây không hỏi PayOS lần nữa', async () => {
      const payment = liveLink();
      payos.fetchState.mockResolvedValue(linkState('PAID'));

      const result = await service.syncPayment(payment.id, CUSTOMER);
      await service.syncPayment(payment.id, CUSTOMER);

      expect(result.payment.status).toBe(PaymentStatus.COMPLETED);
      expect(result.payment.transactionId).toBe('FT-SYNC');
      expect(payos.fetchState).toHaveBeenCalledTimes(1);
    });

    it('T06: return URL giả mạo không đổi được DB, trạng thái theo PayOS', async () => {
      const payment = liveLink();
      payos.fetchState.mockResolvedValue(linkState('PENDING'));

      const result = await service.syncPayment(payment.id, CUSTOMER);
      expect(result.payment.status).toBe(PaymentStatus.PENDING);
    });

    it('CANCELLED trên PayOS được ghi lại', async () => {
      const payment = liveLink();
      payos.fetchState.mockResolvedValue(linkState('CANCELLED'));

      const result = await service.syncPayment(payment.id, CUSTOMER);
      expect(result.payment.status).toBe(PaymentStatus.CANCELLED);
    });

    it('giao dịch DEMO không gọi PayOS; quá hạn thì ghi expired', async () => {
      const demo = paymentRepo.seed({
        paymentMethod: PaymentMethod.PAYOS,
        mode: PaymentMode.DEMO,
        expiresAt: new Date(Date.now() - 1000),
      });

      const result = await service.syncPayment(demo.id, CUSTOMER);
      expect(result.payment.status).toBe(PaymentStatus.EXPIRED);
      expect(payos.fetchState).not.toHaveBeenCalled();
    });

    it('T12: người lạ bị chặn; thợ của đơn xem được nhưng không đồng bộ được', async () => {
      const payment = liveLink();

      await expect(
        service.getPaymentStatus(payment.id, STRANGER),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        service.getPaymentStatus(payment.id, PROVIDER),
      ).resolves.toMatchObject({ payment: { id: payment.id } });
      await expect(service.syncPayment(payment.id, PROVIDER)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('endpoint DEMO', () => {
    const demoCheckout = (values: Partial<Payment> = {}) =>
      paymentRepo.seed({
        paymentMethod: PaymentMethod.PAYOS,
        mode: PaymentMode.DEMO,
        expiresAt: new Date(Date.now() + 10 * 60_000),
        paymentDetails: { demo: true },
        ...values,
      });

    beforeEach(() => {
      currentMode = PaymentMode.DEMO;
    });

    it('T03: mô phỏng thành công thì completed, không có tiền thật', async () => {
      const payment = demoCheckout();

      const result = await service.simulateDemoResult(
        payment.id,
        CUSTOMER,
        'success',
      );

      expect(result.payment).toMatchObject({
        status: PaymentStatus.COMPLETED,
        mode: PaymentMode.DEMO,
        transactionId: `DEMO-${payment.id}`,
      });
      expect(payos.fetchState).not.toHaveBeenCalled();
    });

    it('mô phỏng thất bại thì failed', async () => {
      const payment = demoCheckout();

      const result = await service.simulateDemoResult(
        payment.id,
        CUSTOMER,
        'failure',
      );
      expect(result.payment.status).toBe(PaymentStatus.FAILED);
    });

    it('T04: không bao giờ sửa được giao dịch PAYOS_LIVE', async () => {
      const live = liveLink();

      await expect(
        service.simulateDemoResult(live.id, CUSTOMER, 'success'),
      ).rejects.toThrow(ConflictException);

      currentMode = PaymentMode.PAYOS_LIVE;
      const demo = demoCheckout();
      await expect(
        service.simulateDemoResult(demo.id, CUSTOMER, 'success'),
      ).rejects.toThrow(ForbiddenException);
      expect(paymentRepo.get(live.id).status).toBe(PaymentStatus.PENDING);
    });

    it('chỉ chủ đơn; phiên hết hạn hoặc chưa mở thì 409', async () => {
      const payment = demoCheckout();
      await expect(
        service.simulateDemoResult(payment.id, STRANGER, 'success'),
      ).rejects.toThrow(ForbiddenException);

      const expired = demoCheckout({
        expiresAt: new Date(Date.now() - 1000),
      });
      await expect(
        service.simulateDemoResult(expired.id, CUSTOMER, 'success'),
      ).rejects.toThrow(ConflictException);

      const intent = demoCheckout({ expiresAt: null });
      await expect(
        service.simulateDemoResult(intent.id, CUSTOMER, 'success'),
      ).rejects.toThrow(ConflictException);
    });
  });

  it('giao dịch chính là khoản đã thu, kể cả khi có giao dịch mới hơn', () => {
    const paid = {
      status: PaymentStatus.COMPLETED,
      manualReviewRequired: false,
    };
    const flagged = {
      status: PaymentStatus.COMPLETED,
      manualReviewRequired: true,
    };
    const newest = {
      status: PaymentStatus.PENDING,
      manualReviewRequired: false,
    };

    expect(pickPrimaryPayment([newest, flagged, paid])).toBe(paid);
    expect(pickPrimaryPayment([newest, flagged])).toBe(flagged);
    expect(pickPrimaryPayment([newest])).toBe(newest);
    expect(pickPrimaryPayment([])).toBeNull();
  });

  describe('syncAmountOnBookingUpdate & cancelOrRefund', () => {
    it('syncAmountOnBookingUpdate cập nhật payment.amount cho giao dịch COD đang pending', async () => {
      const cod = paymentRepo.seed({
        paymentMethod: PaymentMethod.COD,
        amount: 200000,
        status: PaymentStatus.PENDING,
      });

      const updated = await service.syncAmountOnBookingUpdate(
        manager as never,
        BOOKING_ID,
        350000,
      );

      expect(updated?.amount).toBe(350000);
      expect(paymentRepo.get(cod.id).amount).toBe(350000);
      expect(paymentRepo.rows).toHaveLength(1);
    });

    it('syncAmountOnBookingUpdate giữ nguyên giao dịch online đã COMPLETED', async () => {
      const paid = liveLink({
        amount: 200000,
        status: PaymentStatus.COMPLETED,
        paidAt: new Date('2026-11-27T07:05:00Z'),
      });

      const result = await service.syncAmountOnBookingUpdate(
        manager as never,
        BOOKING_ID,
        350000,
      );

      expect(result?.id).toBe(paid.id);
      expect(paymentRepo.get(paid.id).amount).toBe(200000);
      expect(paymentRepo.get(paid.id).status).toBe(PaymentStatus.COMPLETED);
    });

    it('syncAmountOnBookingUpdate hủy link PayOS pending cũ và tạo intent mới theo tổng tiền mới', async () => {
      const oldLink = liveLink({
        amount: 200000,
        status: PaymentStatus.PENDING,
      });

      const result = await service.syncAmountOnBookingUpdate(
        manager as never,
        BOOKING_ID,
        320000,
      );

      expect(paymentRepo.get(oldLink.id).status).toBe(PaymentStatus.CANCELLED);
      expect(
        paymentRepo.get(oldLink.id).paymentDetails?.gatewayCancelPending,
      ).toBe(true);
      expect(result?.id).not.toBe(oldLink.id);
      expect(result?.amount).toBe(320000);
      expect(result?.status).toBe(PaymentStatus.PENDING);
      expect(result?.paymentLinkUrl).toBeNull();
    });

    it('cancelOrRefund chuyển giao dịch đã thu sang REFUNDED, lưu refundNote và đóng refund request đang mở', async () => {
      const paid = liveLink({
        status: PaymentStatus.COMPLETED,
        paidAt: new Date('2026-11-27T07:05:00Z'),
      });
      const openRefund = {
        id: 'refund-1',
        bookingId: BOOKING_ID,
        status: RefundRequestStatus.REQUESTED,
        reviewedBy: null as string | null,
        reviewNote: null as string | null,
        reviewedAt: null as Date | null,
      };
      refundRepo.find.mockResolvedValue([openRefund]);

      const result = await service.cancelOrRefund(
        manager as never,
        BOOKING_ID,
        'Phân xử tranh chấp #RP-1',
        'admin-1',
      );

      expect(result?.status).toBe(PaymentStatus.REFUNDED);
      expect(paymentRepo.get(paid.id)).toMatchObject({
        status: PaymentStatus.REFUNDED,
      });
      expect(paymentRepo.get(paid.id).refundedAt).toBeInstanceOf(Date);
      expect(paymentRepo.get(paid.id).paymentDetails?.refundNote).toBe(
        'Phân xử tranh chấp #RP-1',
      );
      expect(openRefund.status).toBe(RefundRequestStatus.APPROVED_SIMULATED);
      expect(openRefund.reviewedBy).toBe('admin-1');
      expect(refundRepo.save).toHaveBeenCalledWith([openRefund]);
    });

    it('cancelOrRefund hủy giao dịch COD đã thu và xóa paidAt thay vì đánh dấu REFUNDED', async () => {
      const codPaid = paymentRepo.seed({
        paymentMethod: PaymentMethod.COD,
        amount: 250000,
        status: PaymentStatus.COMPLETED,
        paidAt: new Date('2026-12-20T09:00:00Z'),
      });

      const result = await service.cancelOrRefund(
        manager as never,
        BOOKING_ID,
        'Phân xử tranh chấp #RP-2',
        'admin-1',
      );

      expect(result?.status).toBe(PaymentStatus.CANCELLED);
      expect(paymentRepo.get(codPaid.id)).toMatchObject({
        status: PaymentStatus.CANCELLED,
        paidAt: null,
      });
      expect(paymentRepo.get(codPaid.id).refundedAt ?? null).toBeNull();
      expect(
        paymentRepo.get(codPaid.id).paymentDetails?.cancellationReason,
      ).toBe('Phân xử tranh chấp #RP-2');
    });

    it('cancelOrRefund chặn 409 Conflict nếu đơn đã được ghi nhận quyết toán cho thợ', async () => {
      settlementRepo.exists.mockResolvedValue(true);
      liveLink({ status: PaymentStatus.COMPLETED });

      await expect(
        service.cancelOrRefund(
          manager as never,
          BOOKING_ID,
          'Hoàn tiền tranh chấp',
          'admin-1',
        ),
      ).rejects.toThrow(ConflictException);
    });
  });
});

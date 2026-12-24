import { ConflictException, ForbiddenException } from '@nestjs/common';
import { Booking } from 'src/app/booking/entities/booking.entity';
import { BookingStatus } from 'src/shared/types/booking-status.enum';
import { PaymentMethod } from 'src/shared/types/payment-method.enum';
import { PaymentMode } from 'src/shared/types/payment-mode.enum';
import { PaymentStatus } from 'src/shared/types/payment-status.enum';
import { RefundRequestStatus } from 'src/shared/types/refund-request-status.enum';
import { UserRole } from 'src/shared/types/user-role.enum';
import { FindOperator } from 'typeorm';
import { PaymentRefund } from '../entities/payment-refund.entity';
import { Payment } from '../entities/payment.entity';
import { ProviderSettlement } from '../entities/provider-settlement.entity';
import { RefundService } from './refund.service';

const CUSTOMER = { id: 'customer-1', role: UserRole.CUSTOMER };
const STRANGER = { id: 'someone-else', role: UserRole.CUSTOMER };
const ADMIN = { id: 'admin-1', role: UserRole.ADMIN };
const BOOKING_ID = 'booking-1';

type Row = Record<string, unknown> & { id: string };
type Where = Record<string, unknown>;

function matches(row: Row, where: Where = {}): boolean {
  return Object.entries(where).every(([key, condition]) => {
    if (condition instanceof FindOperator && condition.type === 'in') {
      return (condition.value as unknown[]).includes(row[key]);
    }
    return row[key] === condition;
  });
}

/** Repository giả tối giản, đủ cho các truy vấn RefundService dùng */
class FakeRepo<T extends Row> {
  rows: T[] = [];
  private seq = 0;

  constructor(
    private readonly prefix: string,
    private readonly hydrate: (row: T) => T = (row) => row,
  ) {}

  create(values: Partial<T>): T {
    return { ...values } as T;
  }

  save(input: T): Promise<T> {
    if (!input.id) {
      this.seq += 1;
      Object.assign(input, {
        id: `${this.prefix}-${this.seq}`,
        createdAt: new Date(Date.UTC(2026, 11, 1, 0, 0, this.seq)),
      });
    }
    const index = this.rows.findIndex((row) => row.id === input.id);
    if (index >= 0) this.rows[index] = { ...input };
    else this.rows.push({ ...input });
    return Promise.resolve(input);
  }

  find(options: { where?: Where } = {}): Promise<T[]> {
    return Promise.resolve(
      this.rows
        .filter((row) => matches(row, options.where))
        .map((row) => this.hydrate({ ...row })),
    );
  }

  async findOne(options: { where?: Where } = {}): Promise<T | null> {
    const [first] = await this.find(options);
    return first ?? null;
  }

  exists(options: { where?: Where } = {}): Promise<boolean> {
    return Promise.resolve(
      this.rows.some((row) => matches(row, options.where)),
    );
  }
}

describe('RefundService', () => {
  let booking: {
    id: string;
    customerId: string;
    status: BookingStatus;
    bookingCode: string;
  };
  let payments: FakeRepo<Row>;
  let refunds: FakeRepo<Row>;
  let settlements: FakeRepo<Row>;
  let service: RefundService;

  const paidOnline = (values: Partial<Row> = {}) => {
    const row = {
      id: `pay-${payments.rows.length + 1}`,
      bookingId: BOOKING_ID,
      paymentMethod: PaymentMethod.PAYOS,
      mode: PaymentMode.PAYOS_LIVE,
      amount: 200000,
      status: PaymentStatus.COMPLETED,
      manualReviewRequired: false,
      paymentDetails: null,
      createdAt: new Date(Date.UTC(2026, 10, 27, 0, 0, payments.rows.length)),
      ...values,
    };
    payments.rows.push(row);
    return row;
  };

  beforeEach(() => {
    booking = {
      id: BOOKING_ID,
      customerId: CUSTOMER.id,
      status: BookingStatus.COMPLETED,
      bookingCode: 'SV-20261201-AABBCC',
    };
    payments = new FakeRepo<Row>('pay');
    settlements = new FakeRepo<Row>('settle');
    refunds = new FakeRepo<Row>('refund', (row) => ({
      ...row,
      payment: payments.rows.find((p) => p.id === row.paymentId),
      booking: {
        ...booking,
        customer: { id: CUSTOMER.id, name: 'Khách', email: 'k@test' },
      },
    }));
    const bookingRepo = {
      findOne: jest.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(where.id === booking.id ? { ...booking } : null),
      ),
    };
    const manager = {
      // Hàng đợi thông báo ghi bằng SQL, được kiểm ở test e2e
      query: jest.fn().mockResolvedValue([]),
      getRepository: jest.fn((entity: unknown) => {
        if (entity === Booking) return bookingRepo;
        if (entity === Payment) return payments;
        if (entity === PaymentRefund) return refunds;
        if (entity === ProviderSettlement) return settlements;
        throw new Error('Entity không có trong test');
      }),
    };
    const dataSource = {
      transaction: jest.fn((cb: (m: typeof manager) => Promise<unknown>) =>
        cb(manager),
      ),
    };
    service = new RefundService(
      dataSource as never,
      refunds as never,
      payments as never,
      bookingRepo as never,
      settlements as never,
      { setContext: jest.fn(), info: jest.fn(), warn: jest.fn() } as never,
    );
  });

  describe('khách gửi yêu cầu', () => {
    it('đơn hoàn tất có khoản online đã thu: tạo yêu cầu hoàn toàn bộ tiền, không chuyển tiền', async () => {
      paidOnline();

      const view = await service.createRequest(
        BOOKING_ID,
        CUSTOMER,
        'Thợ làm chưa đạt',
      );

      expect(view).toMatchObject({
        status: RefundRequestStatus.REQUESTED,
        amount: 200000,
        isRealTransfer: false,
        paymentMode: PaymentMode.PAYOS_LIVE,
      });
      expect(refunds.rows[0]).toMatchObject({ isRealTransfer: false });
    });

    it('chỉ chủ đơn; đơn còn chạy thì phải hủy trước', async () => {
      paidOnline();
      await expect(
        service.createRequest(BOOKING_ID, STRANGER, 'x'),
      ).rejects.toThrow(ForbiddenException);

      booking.status = BookingStatus.CONFIRMED;
      await expect(
        service.createRequest(BOOKING_ID, CUSTOMER, 'x'),
      ).rejects.toThrow(ConflictException);
    });

    it('đơn tiền mặt (thợ nhận trực tiếp) không hoàn qua hệ thống', async () => {
      paidOnline({ paymentMethod: PaymentMethod.COD });

      await expect(
        service.createRequest(BOOKING_ID, CUSTOMER, 'x'),
      ).rejects.toThrow(ConflictException);
    });

    it('không cho mở hai yêu cầu cùng lúc cho một đơn', async () => {
      paidOnline();
      await service.createRequest(BOOKING_ID, CUSTOMER, 'Lần 1');

      await expect(
        service.createRequest(BOOKING_ID, CUSTOMER, 'Lần 2'),
      ).rejects.toThrow(ConflictException);
    });

    it('đơn bị hủy sau khi trả: hoàn khoản cần admin xử lý trước', async () => {
      booking.status = BookingStatus.CANCELLED;
      paidOnline({ id: 'pay-normal' });
      paidOnline({ id: 'pay-late', manualReviewRequired: true });

      const view = await service.createRequest(
        BOOKING_ID,
        CUSTOMER,
        'Đơn đã hủy',
      );
      expect(view.paymentId).toBe('pay-late');
    });
  });

  describe('admin xét duyệt mô phỏng', () => {
    let refundId: string;

    beforeEach(async () => {
      paidOnline({ id: 'pay-1' });
      refundId = (
        await service.createRequest(BOOKING_ID, CUSTOMER, 'Không hài lòng')
      ).id;
    });

    it('T13: duyệt chỉ đổi trạng thái yêu cầu, payment LIVE vẫn completed (BR10)', async () => {
      const view = await service.approveSimulated(
        refundId,
        ADMIN,
        'Đồng ý hoàn',
      );

      expect(view).toMatchObject({
        status: RefundRequestStatus.APPROVED_SIMULATED,
        reviewNote: 'Đồng ý hoàn',
        isRealTransfer: false,
        paymentMode: PaymentMode.PAYOS_LIVE,
      });
      expect(payments.rows[0]).toMatchObject({
        status: PaymentStatus.COMPLETED,
      });
    });

    it('chỉ duyệt một lần', async () => {
      await service.reject(refundId, ADMIN, 'Không đủ bằng chứng');

      await expect(
        service.approveSimulated(refundId, ADMIN, 'Đổi ý'),
      ).rejects.toThrow(ConflictException);
      expect(refunds.rows[0]).toMatchObject({
        status: RefundRequestStatus.REJECTED,
        reviewNote: 'Không đủ bằng chứng',
        reviewedBy: ADMIN.id,
      });
    });

    it('T14: đơn đã quyết toán thì không duyệt hoàn tiền (ngoài phạm vi demo)', async () => {
      settlements.rows.push({ id: 'settle-1', bookingId: BOOKING_ID });

      await expect(
        service.approveSimulated(refundId, ADMIN, 'Đồng ý'),
      ).rejects.toThrow(ConflictException);
      expect(refunds.rows[0].status).toBe(RefundRequestStatus.REQUESTED);
    });
  });

  it('người lạ không xem được yêu cầu của đơn; admin xem được', async () => {
    paidOnline();
    await service.createRequest(BOOKING_ID, CUSTOMER, 'x');

    await expect(service.listForBooking(BOOKING_ID, STRANGER)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      service.listForBooking(BOOKING_ID, ADMIN),
    ).resolves.toHaveLength(1);
  });
});

import { ConflictException, ForbiddenException } from '@nestjs/common';
import { BookingStatusHistory } from 'src/app/booking/entities/booking-status-history.entity';
import { Booking } from 'src/app/booking/entities/booking.entity';
import { BookingStatus } from 'src/shared/types/booking-status.enum';
import { PaymentMethod } from 'src/shared/types/payment-method.enum';
import { PaymentMode } from 'src/shared/types/payment-mode.enum';
import { PaymentStatus } from 'src/shared/types/payment-status.enum';
import { ProviderSettlementStatus } from 'src/shared/types/provider-settlement-status.enum';
import { RefundRequestStatus } from 'src/shared/types/refund-request-status.enum';
import { UserRole } from 'src/shared/types/user-role.enum';
import { FindOperator } from 'typeorm';
import { PaymentRefund } from '../entities/payment-refund.entity';
import { Payment } from '../entities/payment.entity';
import { ProviderSettlement } from '../entities/provider-settlement.entity';
import { SettlementService } from './settlement.service';

const ADMIN = { id: 'admin-1', role: UserRole.ADMIN };
const PROVIDER = { id: 'provider-user-1', role: UserRole.PROVIDER };
const OTHER_PROVIDER = { id: 'provider-user-2', role: UserRole.PROVIDER };
const BOOKING_ID = 'booking-1';

type Row = Record<string, unknown> & { id: string };
type Where = Record<string, unknown>;

function matches(row: Row, where: Where | Where[] = {}): boolean {
  if (Array.isArray(where)) return where.some((w) => matches(row, w));
  return Object.entries(where).every(([key, condition]) => {
    if (condition instanceof FindOperator && condition.type === 'in') {
      return (condition.value as unknown[]).includes(row[key]);
    }
    return row[key] === condition;
  });
}

class FakeRepo {
  rows: Row[] = [];
  private seq = 0;

  constructor(private readonly hydrate: (row: Row) => Row = (row) => row) {}

  create(values: Partial<Row>): Row {
    return { ...values } as Row;
  }

  save(input: Row): Promise<Row> {
    if (!input.id) {
      this.seq += 1;
      Object.assign(input, { id: `row-${this.seq}`, createdAt: new Date() });
    }
    this.rows.push({ ...input });
    return Promise.resolve(input);
  }

  find(options: { where?: Where } = {}): Promise<Row[]> {
    return Promise.resolve(
      this.rows
        .filter((row) => matches(row, options.where))
        .map((row) => this.hydrate({ ...row })),
    );
  }

  async findOne(options: { where?: Where } = {}): Promise<Row | null> {
    const [first] = await this.find(options);
    return first ?? null;
  }

  exists(options: { where?: Where | Where[] } = {}): Promise<boolean> {
    return Promise.resolve(
      this.rows.some((row) => matches(row, options.where)),
    );
  }
}

describe('SettlementService', () => {
  let booking: {
    id: string;
    status: BookingStatus;
    providerId: string;
    bookingCode: string;
    totalPrice: number;
    commissionRate: number;
    serviceAddressSnapshot: { distanceFee: number };
    inspectionImages: {
      before: unknown[];
      after: unknown[];
      extraMaterials?: Array<{
        name: string;
        quantity: number;
        unitPrice: number;
      }>;
    } | null;
    provider: { id: string; userId: string };
  };
  let payments: FakeRepo;
  let refunds: FakeRepo;
  let settlements: FakeRepo;
  let service: SettlementService;
  let held: boolean;
  let histories: Row[];

  const paid = (values: Partial<Row> = {}) =>
    payments.rows.push({
      id: `pay-${payments.rows.length + 1}`,
      bookingId: BOOKING_ID,
      paymentMethod: PaymentMethod.PAYOS,
      mode: PaymentMode.DEMO,
      amount: 200000,
      status: PaymentStatus.COMPLETED,
      manualReviewRequired: false,
      ...values,
    });

  beforeEach(() => {
    booking = {
      id: BOOKING_ID,
      status: BookingStatus.COMPLETED,
      providerId: 'provider-1',
      bookingCode: 'SV-20261201-AABBCC',
      totalPrice: 200000,
      commissionRate: 10,
      serviceAddressSnapshot: { distanceFee: 0 },
      inspectionImages: null,
      provider: { id: 'provider-1', userId: PROVIDER.id },
    };
    payments = new FakeRepo();
    refunds = new FakeRepo();
    settlements = new FakeRepo((row) => ({
      ...row,
      booking,
      provider: { displayName: 'Thợ Minh' },
      payment: payments.rows.find((p) => p.id === row.paymentId),
      recordedByUser: { name: 'Admin' },
    }));
    const bookingRepo = {
      findOne: jest.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(where.id === booking.id ? { ...booking } : null),
      ),
    };
    held = false;
    histories = [];
    const query = jest.fn((sql: string) =>
      Promise.resolve([
        sql.includes('AS held')
          ? { held }
          : { balance: 0, held: 0, debt: 0, reserved: 0 },
      ]),
    );
    const manager = {
      query,
      getRepository: jest.fn((entity: unknown) => {
        if (entity === Booking) return bookingRepo;
        if (entity === Payment) return payments;
        if (entity === PaymentRefund) return refunds;
        if (entity === ProviderSettlement) return settlements;
        if (entity === BookingStatusHistory) {
          return {
            insert: (row: Row) => Promise.resolve(histories.push(row)),
            save: (row: Row) => Promise.resolve(histories.push(row)),
            create: (row: Row) => row,
          };
        }
        throw new Error('Entity không có trong test');
      }),
    };
    const dataSource = {
      manager,
      transaction: jest.fn((cb: (m: typeof manager) => Promise<unknown>) =>
        cb(manager),
      ),
    };
    service = new SettlementService(
      dataSource as never,
      settlements as never,
      bookingRepo as never,
      payments as never,
      refunds as never,
      { setContext: jest.fn(), info: jest.fn() } as never,
    );
  });

  it('ghi nhận mô phỏng quyết toán có khấu trừ hoa hồng 10% trên tiền công, không chuyển khoản', async () => {
    paid();

    const view = await service.recordSimulated(BOOKING_ID, ADMIN);

    expect(view).toMatchObject({
      grossAmount: 200000,
      commissionRate: 10,
      commissionAmount: 20000,
      netAmount: 180000,
      amount: 180000,
      status: ProviderSettlementStatus.RECORDED_SIMULATED,
      isSimulated: true,
      paymentMode: PaymentMode.DEMO,
    });
    expect(settlements.rows[0]).toMatchObject({
      isSimulated: true,
      recordedBy: ADMIN.id,
      grossAmount: 200000,
      commissionAmount: 20000,
      netAmount: 180000,
    });
  });

  it('S31.5: chỉ tính hoa hồng trên tiền công, loại trừ phí di chuyển và vật tư phát sinh', async () => {
    booking.totalPrice = 630000;
    booking.commissionRate = 10;
    booking.serviceAddressSnapshot = { distanceFee: 30000 };
    booking.inspectionImages = {
      before: [],
      after: [],
      extraMaterials: [{ name: 'Ống đồng', quantity: 1, unitPrice: 100000 }],
    };
    paid({ amount: 630000 });

    const view = await service.recordSimulated(BOOKING_ID, ADMIN);

    expect(view).toMatchObject({
      serviceSubtotal: 500000,
      distanceFee: 30000,
      extraMaterialsTotal: 100000,
      grossAmount: 630000,
      commissionRate: 10,
      commissionAmount: 50000,
      netAmount: 580000,
      amount: 580000,
    });
  });

  it('T15: ghi nhận hai lần chỉ có một bản ghi', async () => {
    paid();
    await service.recordSimulated(BOOKING_ID, ADMIN);

    await expect(service.recordSimulated(BOOKING_ID, ADMIN)).rejects.toThrow(
      ConflictException,
    );
    expect(settlements.rows).toHaveLength(1);
  });

  it('đơn chưa hoàn tất, hoặc chỉ có tiền mặt hay khoản cần admin xử lý thì không quyết toán', async () => {
    paid();
    booking.status = BookingStatus.IN_PROGRESS;
    await expect(service.recordSimulated(BOOKING_ID, ADMIN)).rejects.toThrow(
      ConflictException,
    );

    booking.status = BookingStatus.COMPLETED;
    payments.rows = [];
    paid({ paymentMethod: PaymentMethod.COD });
    paid({ manualReviewRequired: true });
    await expect(service.recordSimulated(BOOKING_ID, ADMIN)).rejects.toThrow(
      ConflictException,
    );
    expect(settlements.rows).toHaveLength(0);
  });

  it('đang có khiếu nại hoặc hồ sơ xác minh thì không quyết toán, gỡ xong thì hệ thống ghi nhận được', async () => {
    paid();
    held = true;
    await expect(service.recordSimulated(BOOKING_ID, ADMIN)).rejects.toThrow(
      ConflictException,
    );
    held = false;
    Object.assign(booking, { settlementDueAt: new Date(Date.now() - 1000) });
    await service.recordSimulated(BOOKING_ID, null);
    expect(settlements.rows[0]).toMatchObject({ recordedBy: null });
    expect(histories[0]).toMatchObject({ actor: 'SYSTEM', changedBy: null });
  });

  it('hệ thống không quyết toán trước hạn 72 giờ', async () => {
    paid();
    Object.assign(booking, { settlementDueAt: new Date(Date.now() + 60_000) });
    await expect(service.recordSimulated(BOOKING_ID, null)).rejects.toThrow(
      ConflictException,
    );
    expect(settlements.rows).toHaveLength(0);
  });

  it('T14: có yêu cầu hoàn tiền đang mở hoặc đã chấp thuận thì không quyết toán (BR11)', async () => {
    paid();
    refunds.rows.push({
      id: 'r1',
      paymentId: 'pay-1',
      bookingId: BOOKING_ID,
      status: RefundRequestStatus.REQUESTED,
    });
    await expect(service.recordSimulated(BOOKING_ID, ADMIN)).rejects.toThrow(
      ConflictException,
    );

    refunds.rows[0].status = RefundRequestStatus.APPROVED_SIMULATED;
    await expect(service.recordSimulated(BOOKING_ID, ADMIN)).rejects.toThrow(
      ConflictException,
    );

    refunds.rows[0].status = RefundRequestStatus.REJECTED;
    await expect(
      service.recordSimulated(BOOKING_ID, ADMIN),
    ).resolves.toMatchObject({
      isSimulated: true,
    });
  });

  describe('thợ xem trạng thái quyết toán', () => {
    it('chỉ thợ của đơn xem được', async () => {
      await expect(
        service.getForProvider(BOOKING_ID, OTHER_PROVIDER),
      ).rejects.toThrow(ForbiddenException);
    });

    it('các trạng thái: chờ admin, bị chặn vì hoàn tiền, tiền mặt, đã ghi nhận (không nói đã chuyển khoản)', async () => {
      paid();
      await expect(
        service.getForProvider(BOOKING_ID, PROVIDER),
      ).resolves.toMatchObject({
        state: 'awaiting_admin',
      });

      refunds.rows.push({
        id: 'r1',
        bookingId: BOOKING_ID,
        status: RefundRequestStatus.REQUESTED,
      });
      await expect(
        service.getForProvider(BOOKING_ID, PROVIDER),
      ).resolves.toMatchObject({
        state: 'refund_blocked',
      });

      refunds.rows = [];
      await service.recordSimulated(BOOKING_ID, ADMIN);
      const recorded = await service.getForProvider(BOOKING_ID, PROVIDER);
      expect(recorded.state).toBe('recorded_simulated');
      expect(recorded.message).toContain('mô phỏng');
      expect(recorded.message).toContain('Chưa có khoản chuyển khoản thật');

      settlements.rows = [];
      payments.rows = [];
      paid({ paymentMethod: PaymentMethod.COD });
      await expect(
        service.getForProvider(BOOKING_ID, PROVIDER),
      ).resolves.toMatchObject({
        state: 'cash_direct',
      });
    });
  });
});

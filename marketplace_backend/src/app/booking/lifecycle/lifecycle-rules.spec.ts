import { BookingStatus } from 'src/shared/types/booking-status.enum';
import { PaymentMethod } from 'src/shared/types/payment-method.enum';
import { PaymentStatus } from 'src/shared/types/payment-status.enum';
import type { Booking } from '../entities/booking.entity';
import {
  describeLifecycle,
  directCash,
  LifecycleViewer,
  moneyState,
  NO_FACTS,
} from './lifecycle-rules';

const pay = (
  paymentMethod: PaymentMethod,
  status: PaymentStatus,
  amount = 100,
  manualReviewRequired = false,
) => ({ paymentMethod, status, amount, manualReviewRequired });
const { COD, PAYOS } = PaymentMethod;
const { COMPLETED, PENDING, PROCESSING } = PaymentStatus;

describe('lifecycle-rules', () => {
  it('phân loại tình trạng tiền, không tính khoản cần xử lý thủ công', () => {
    expect(moneyState([])).toBe('NONE');
    expect(moneyState([pay(COD, PENDING)])).toBe('CASH');
    expect(moneyState([pay(PAYOS, PENDING)])).toBe('UNPAID');
    expect(moneyState([pay(PAYOS, PROCESSING)])).toBe('PARTIAL');
    expect(moneyState([pay(PAYOS, COMPLETED)])).toBe('ONLINE_PAID');
    expect(moneyState([pay(PAYOS, COMPLETED, 100, true)])).toBe('UNPAID');
  });

  it('tiền mặt chỉ là phần khách trả trực tiếp và cần thợ xác nhận', () => {
    const booking = { totalPrice: 150, cashConfirmedAt: null };
    expect(directCash(booking, [pay(PAYOS, COMPLETED)])).toEqual({
      amount: 50,
      status: 'UNCONFIRMED',
    });
    expect(directCash(booking, [pay(COD, PENDING, 150)])).toEqual({
      amount: 150,
      status: 'UNCONFIRMED',
    });
    expect(
      directCash({ ...booking, cashConfirmedAt: new Date() }, [
        pay(PAYOS, COMPLETED),
      ]).status,
    ).toBe('CONFIRMED');
    expect(directCash(booking, [pay(PAYOS, COMPLETED, 150)]).status).toBe(
      'NOT_REQUIRED',
    );
  });

  describe('describeLifecycle', () => {
    const deadline = new Date('2026-11-16T03:00:00Z');
    const describeAt = (
      values: Partial<Booking>,
      viewer: LifecycleViewer,
      now: Date,
      facts = NO_FACTS,
      payments = [pay(PAYOS, COMPLETED)],
    ) =>
      describeLifecycle(
        { totalPrice: 100, inspectionImages: null, ...values } as Booking,
        payments,
        facts,
        viewer,
        now,
      );

    it('đúng thời điểm hạn thì khóa thao tác của bước', () => {
      const booking = {
        status: BookingStatus.PENDING,
        acceptDeadlineAt: deadline,
      };
      const before = new Date(deadline.getTime() - 1);
      expect(describeAt(booking, 'PROVIDER', before).actions).toEqual([
        'CONFIRM',
        'REJECT',
      ]);
      expect(describeAt(booking, 'PROVIDER', deadline)).toMatchObject({
        actions: [],
        overdue: true,
        deadlineAt: '2026-11-16T10:00:00+07:00',
      });
    });

    it('chỉ thợ và Admin thấy bước chờ quyết toán', () => {
      const booking = {
        status: BookingStatus.COMPLETED,
        settlementDueAt: deadline,
      };
      const now = new Date(deadline.getTime() - 1);
      expect(describeAt(booking, 'CUSTOMER', now).step).toBe('DONE');
      expect(describeAt(booking, 'PROVIDER', now).step).toBe(
        'AWAIT_SETTLEMENT',
      );
      expect(describeAt(booking, 'ADMIN', now).actions).toEqual(['SETTLE']);
    });

    it('đang xác minh thì hiện hạn xác minh, không hiện hạn của bước', () => {
      const due = new Date('2026-11-18T03:00:00Z');
      expect(
        describeAt(
          { status: BookingStatus.IN_PROGRESS, evidenceDeadlineAt: deadline },
          'ADMIN',
          new Date('2026-11-17T03:00:00Z'),
          { ...NO_FACTS, holdDueAt: due, holdCodes: ['WORK_CONFLICT'] },
        ),
      ).toMatchObject({
        step: 'VERIFYING',
        waitingFor: 'ADMIN',
        overdue: false,
        deadlineAt: '2026-11-18T10:00:00+07:00',
        actions: ['REVIEW'],
      });
    });
  });
});

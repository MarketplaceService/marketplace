import type { Payment } from 'src/app/payment/entities/payment.entity';
import { BookingStatus } from 'src/shared/types/booking-status.enum';
import { PaymentMethod } from 'src/shared/types/payment-method.enum';
import { PaymentStatus } from 'src/shared/types/payment-status.enum';
import { toVnIsoString } from 'src/shared/utils/vn-time';
import { hasRequiredInspectionPhotos } from '../booking-state-machine';
import type { Booking } from '../entities/booking.entity';

const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const ACCEPT_WORKING_MS = 30 * MINUTE;
export const START_GRACE_MS = 60 * MINUTE;
export const EVIDENCE_MS = 24 * HOUR;
export const ACCEPTANCE_MS = 24 * HOUR;
export const SETTLEMENT_MS = 72 * HOUR;
export const REVIEW_MS = 48 * HOUR;
/** Số lần sửa biên bản còn được gia hạn. Lần kế tiếp mở hồ sơ xác minh, sau đó khóa sửa */
export const MAX_INSPECTION_EDITS = 3;

/** Lý do hệ thống đóng đơn. Chỉ ba mã sau có thể có tiền online cần hoàn */
export const CLOSE_REASONS = {
  PROVIDER_NO_RESPONSE: 'Thợ không phản hồi trong thời hạn nhận đơn',
  CUSTOMER_UNPAID:
    'Khách chưa thanh toán đủ online trước hạn bắt đầu (giờ hẹn + 60 phút)',
  PROVIDER_NO_SHOW:
    'Thợ không bắt đầu công việc trước hạn (giờ hẹn + 60 phút) và không có xác nhận đang làm',
  NO_EVIDENCE:
    'Thiếu ảnh nghiệm thu và không bên nào phản hồi trong 24 giờ sau hạn làm dự kiến',
} as const;
export type SystemCloseCode = keyof typeof CLOSE_REASONS;
/** Admin đóng đơn khi xử lý hồ sơ xác minh: mở yêu cầu hoàn nhưng không tự duyệt */
export const ADMIN_CLOSE_CODE = 'ADMIN_VERIFICATION';

export const CASE_REASONS = {
  WORK_CONFLICT: 'Khách và thợ báo trái ngược nhau về việc thợ có đang làm',
  INSPECTION_STALLING:
    'Biên bản nghiệm thu bị sửa quá số lần cho phép, có dấu hiệu kéo dài thời hạn',
  PAYMENT_UNPAID: 'Công việc đã được báo thực hiện nhưng tiền online chưa đủ',
  PAYMENT_PARTIAL: 'Tiền online về thiếu so với số phải thu',
  PAYMENT_UNKNOWN: 'Chưa đối chiếu được trạng thái giao dịch với PayOS',
  PAYMENT_OVERPAID: 'Tiền online về thừa so với số phải thu',
  PAYMENT_DUPLICATE: 'Đơn có nhiều hơn một khoản thu online',
  LEGACY_REVIEW:
    'Đơn tạo trước khi có thời hạn tự động và thiếu mốc tin cậy, cần Admin rà soát',
  POST_SETTLEMENT:
    'Có khiếu nại hoặc yêu cầu hoàn phát sinh sau khi đã quyết toán, cần đối soát',
} as const;
export type CaseCode = keyof typeof CASE_REASONS;
/** Hệ thống tự gỡ khi điều kiện không còn; Admin không thể bỏ qua khi điều kiện vẫn còn */
export const RECURRING_CASES: readonly CaseCode[] = [
  'PAYMENT_UNPAID',
  'PAYMENT_PARTIAL',
  'PAYMENT_UNKNOWN',
];
/** Hết ý nghĩa khi công việc đã kết thúc */
export const WORK_CASES: readonly CaseCode[] = [
  'WORK_CONFLICT',
  'INSPECTION_STALLING',
  'PAYMENT_UNPAID',
  'PAYMENT_UNKNOWN',
];

type PaymentFacts = Pick<
  Payment,
  'status' | 'paymentMethod' | 'manualReviewRequired' | 'amount'
>;
export type MoneyState = 'NONE' | 'ONLINE_PAID' | 'PARTIAL' | 'CASH' | 'UNPAID';

const isCounted = (p: PaymentFacts) =>
  p.status === PaymentStatus.COMPLETED && !p.manualReviewRequired;

export function moneyState(payments: PaymentFacts[]): MoneyState {
  if (payments.length === 0) return 'NONE';
  const online = payments.filter((p) => p.paymentMethod !== PaymentMethod.COD);
  if (online.some(isCounted)) return 'ONLINE_PAID';
  if (payments.some((p) => p.status === PaymentStatus.PROCESSING)) {
    return 'PARTIAL';
  }
  return payments.some(
    (p) =>
      p.paymentMethod === PaymentMethod.COD &&
      (isCounted(p) || p.status === PaymentStatus.PENDING),
  )
    ? 'CASH'
    : 'UNPAID';
}

/** Tiền đã rõ: đã thu đủ online, hoặc đơn trả trực tiếp cho thợ */
export const isMoneyClear = (state: MoneyState) =>
  state === 'ONLINE_PAID' || state === 'CASH' || state === 'NONE';

export type CashStatus = 'NOT_REQUIRED' | 'CONFIRMED' | 'UNCONFIRMED';

/** Phần khách trả thẳng cho thợ: cả đơn COD, hoặc phụ phí phát sinh sau khi đã trả PayOS */
export function directCash(
  booking: Pick<Booking, 'totalPrice' | 'cashConfirmedAt'>,
  payments: PaymentFacts[],
): { amount: number; status: CashStatus } {
  const total = Math.round(Number(booking.totalPrice));
  const state = moneyState(payments);
  const online = payments
    .filter((p) => p.paymentMethod !== PaymentMethod.COD && isCounted(p))
    .reduce((sum, p) => sum + Math.round(Number(p.amount)), 0);
  const amount =
    state === 'CASH'
      ? total
      : state === 'ONLINE_PAID'
        ? Math.max(0, total - online)
        : 0;
  // Đơn COD cũ đã được ghi nhận thu trước khi có nút xác nhận
  const paidBefore = payments.some(
    (p) => p.paymentMethod === PaymentMethod.COD && isCounted(p),
  );
  return {
    amount,
    status:
      amount === 0
        ? 'NOT_REQUIRED'
        : booking.cashConfirmedAt || (state === 'CASH' && paidBefore)
          ? 'CONFIRMED'
          : 'UNCONFIRMED',
  };
}

const plus = (at: Date, ms: number) => new Date(at.getTime() + ms);

export function markStarted(booking: Booking, startedAt: Date): void {
  const minutes =
    Number(booking.serviceAddressSnapshot?.durationMinutesSnapshot) || 60;
  booking.startedAt = startedAt;
  booking.workDueAt = plus(startedAt, minutes * MINUTE);
  booking.evidenceDeadlineAt = plus(booking.workDueAt, EVIDENCE_MS);
}

export function markCompleted(booking: Booking, completedAt: Date): void {
  booking.completedAt = completedAt;
  booking.settlementDueAt = plus(completedAt, SETTLEMENT_MS);
}

/** Hạn của bước hiện tại. Đúng thời điểm hạn được coi là đã hết hạn */
export function currentDeadline(booking: Booking): Date | null {
  switch (booking.status) {
    case BookingStatus.PENDING:
      return booking.acceptDeadlineAt ?? null;
    case BookingStatus.CONFIRMED:
      return booking.startDeadlineAt ?? null;
    case BookingStatus.IN_PROGRESS:
      return hasRequiredInspectionPhotos(booking.inspectionImages)
        ? (booking.acceptanceDeadlineAt ?? null)
        : (booking.evidenceDeadlineAt ?? null);
    case BookingStatus.COMPLETED:
      return booking.settlementDueAt ?? null;
    default:
      return null;
  }
}

export interface LifecycleFacts {
  /** Khiếu nại và hồ sơ xác minh đang mở */
  holdDueAt: Date | null;
  holdCodes: string[];
  settled: boolean;
  refund: { status: string; dueAt: Date; bySystem: boolean } | null;
}
export const NO_FACTS: LifecycleFacts = {
  holdDueAt: null,
  holdCodes: [],
  settled: false,
  refund: null,
};

export type LifecycleViewer = 'CUSTOMER' | 'PROVIDER' | 'ADMIN';
export type LifecycleAction =
  | 'CONFIRM'
  | 'REJECT'
  | 'CANCEL'
  | 'PAY'
  | 'START'
  | 'REPORT_WORKING'
  | 'REFUTE_WORKING'
  | 'SUBMIT_INSPECTION'
  | 'COMPLETE'
  | 'COMPLETE_WITHOUT_PHOTOS'
  | 'CONFIRM_CASH'
  | 'SETTLE'
  | 'REVIEW';

export interface LifecycleView {
  step: string;
  waitingFor: 'CUSTOMER' | 'PROVIDER' | 'BOTH' | 'ADMIN' | 'SYSTEM' | null;
  title: string;
  deadlineAt: string | null;
  overdue: boolean;
  /** Điều xảy ra khi hết hạn */
  onExpiry: string | null;
  actions: LifecycleAction[];
}

/** Đơn đang chờ ai, tới khi nào, hết hạn thì sao và người xem còn làm được gì */
export function describeLifecycle(
  booking: Booking,
  payments: PaymentFacts[],
  facts: LifecycleFacts,
  viewer: LifecycleViewer,
  now: Date,
): LifecycleView {
  const money = moneyState(payments);
  const cash = directCash(booking, payments);
  const held = facts.holdDueAt !== null;
  const stepDeadline = currentDeadline(booking);
  const stepOpen = held || !stepDeadline || now < stepDeadline;
  const customer: LifecycleAction[] = [];
  const provider: LifecycleAction[] = [];
  const photos = hasRequiredInspectionPhotos(booking.inspectionImages);

  const view = (
    step: string,
    waitingFor: LifecycleView['waitingFor'],
    title: string,
    deadline: Date | null,
    onExpiry: string | null,
  ): LifecycleView => ({
    step,
    waitingFor,
    title,
    deadlineAt: deadline ? toVnIsoString(deadline) : null,
    overdue: deadline !== null && now >= deadline,
    onExpiry,
    actions:
      viewer === 'CUSTOMER'
        ? customer
        : viewer === 'PROVIDER'
          ? provider
          : held || facts.refund?.status === 'requested'
            ? ['REVIEW']
            : booking.status === BookingStatus.COMPLETED &&
                money === 'ONLINE_PAID' &&
                !facts.settled &&
                !facts.refund
              ? ['SETTLE']
              : [],
  });

  if (stepOpen) {
    if (booking.status === BookingStatus.PENDING) {
      if (!held) customer.push('CANCEL');
      provider.push('CONFIRM', 'REJECT');
    }
    if (booking.status === BookingStatus.CONFIRMED) {
      if (!held) {
        customer.push('CANCEL');
        provider.push('CANCEL');
      }
      if (!isMoneyClear(money)) customer.push('PAY');
      else provider.push('START');
      if (!booking.workReportedAt && now >= booking.scheduledStartAt) {
        customer.push('REPORT_WORKING');
      }
      if (booking.workReportedAt && !facts.holdCodes.includes('WORK_CONFLICT'))
        provider.push('REFUTE_WORKING');
    }
    if (booking.status === BookingStatus.IN_PROGRESS) {
      if (!isMoneyClear(money)) customer.push('PAY');
      if (
        !facts.holdCodes.includes('INSPECTION_STALLING') &&
        (booking.inspectionRevision ?? 0) <= MAX_INSPECTION_EDITS + 1
      )
        provider.push('SUBMIT_INSPECTION');
      if (photos) customer.push('COMPLETE');
      else {
        if (booking.workDueAt && now >= booking.workDueAt)
          customer.push('COMPLETE_WITHOUT_PHOTOS');
        if (!facts.holdCodes.includes('WORK_CONFLICT')) {
          (booking.workReportedAt ? provider : customer).push('REFUTE_WORKING');
        }
      }
    }
  }
  if (
    cash.status === 'UNCONFIRMED' &&
    (booking.status === BookingStatus.COMPLETED ||
      (booking.status === BookingStatus.IN_PROGRESS && photos))
  )
    provider.push('CONFIRM_CASH');

  if (held) {
    const late = now >= facts.holdDueAt;
    return view(
      'VERIFYING',
      'ADMIN',
      late ? 'Quá hạn cần xử lý' : 'Đang xác minh hoặc xử lý khiếu nại',
      facts.holdDueAt,
      'Các bước tự động tạm dừng. Quá hạn, hệ thống báo toàn bộ quản trị viên và nhắc lại mỗi 24 giờ tới khi có kết quả.',
    );
  }

  switch (booking.status) {
    case BookingStatus.PENDING:
      return view(
        'AWAIT_ACCEPT',
        'PROVIDER',
        'Chờ thợ nhận đơn',
        stepDeadline,
        'Đơn tự hủy vì thợ không phản hồi, khung giờ được trả lại và khách có thể đặt lại. Thợ được nhận cả ngoài giờ làm việc.',
      );
    case BookingStatus.CONFIRMED:
      return isMoneyClear(money)
        ? view(
            'AWAIT_START',
            'PROVIDER',
            'Chờ thợ bắt đầu công việc',
            stepDeadline,
            'Nếu thợ chưa bắt đầu và khách không báo "Thợ đang làm", đơn tự hủy vì thợ không đến. Tiền online đã thu được tự mở yêu cầu hoàn.',
          )
        : view(
            'AWAIT_PAYMENT',
            'CUSTOMER',
            'Chờ khách thanh toán để thợ bắt đầu',
            stepDeadline,
            'Đơn tự hủy vì khách chưa thanh toán. Tạo link mới không kéo dài hạn này.',
          );
    case BookingStatus.IN_PROGRESS:
      if (photos) {
        return view(
          'AWAIT_ACCEPTANCE',
          'CUSTOMER',
          'Chờ khách nghiệm thu',
          stepDeadline,
          'Đơn tự hoàn tất nếu khách không phản hồi và không có khiếu nại.',
        );
      }
      return booking.workDueAt && now >= booking.workDueAt
        ? view(
            'AWAIT_EVIDENCE',
            'BOTH',
            'Chờ bổ sung ảnh nghiệm thu',
            stepDeadline,
            'Đơn bị đóng vì thiếu bằng chứng, không tính hoàn tất. Tiền online đã thu được tự mở yêu cầu hoàn.',
          )
        : view(
            'WORKING',
            'PROVIDER',
            'Thợ đang thực hiện',
            booking.workDueAt ?? null,
            'Hai bên có thêm 24 giờ để bổ sung ảnh nghiệm thu hoặc xác nhận đã làm xong.',
          );
    case BookingStatus.COMPLETED:
      if (facts.refund?.status === 'requested') break;
      // Quyết toán là việc giữa nền tảng và thợ, khách không cần theo dõi
      if (viewer === 'CUSTOMER') {
        return view('DONE', null, 'Đơn đã hoàn tất', null, null);
      }
      if (facts.settled) {
        return view('SETTLED', null, 'Đã quyết toán (mô phỏng)', null, null);
      }
      if (money === 'ONLINE_PAID' && !facts.refund) {
        return view(
          'AWAIT_SETTLEMENT',
          'ADMIN',
          'Chờ quản trị viên quyết toán',
          stepDeadline,
          'Hệ thống tự ghi nhận quyết toán mô phỏng nếu đơn vẫn đủ điều kiện.',
        );
      }
      return view('DONE', null, 'Đơn đã hoàn tất', null, null);
    default:
      break;
  }

  if (facts.refund?.status === 'requested') {
    const auto =
      facts.refund.bySystem &&
      booking.closeCode != null &&
      booking.closeCode in CLOSE_REASONS;
    const late = now >= facts.refund.dueAt;
    return view(
      'AWAIT_REFUND',
      'ADMIN',
      late ? 'Yêu cầu hoàn quá hạn cần xử lý' : 'Chờ duyệt hoàn tiền',
      facts.refund.dueAt,
      auto
        ? 'Hệ thống tự duyệt hoàn mô phỏng nếu tiền đã thu đủ và không có tranh chấp. Không có chuyển khoản thật.'
        : 'Chuyển quá hạn cần xử lý, báo toàn bộ quản trị viên và nhắc lại mỗi 24 giờ.',
    );
  }
  return view(
    'CLOSED',
    null,
    facts.refund?.status === 'approved_simulated'
      ? 'Đơn đã đóng, đã duyệt hoàn tiền (mô phỏng)'
      : 'Đơn đã đóng',
    null,
    null,
  );
}

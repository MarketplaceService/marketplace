import {
  apiBadRequest,
  apiConflict,
  apiForbidden,
} from 'src/shared/helpers/api-i18n';
import { BookingStatus } from 'src/shared/types/booking-status.enum';
import { BookingInspectionData } from './booking.types';

export type BookingActorRole = 'CUSTOMER' | 'PROVIDER' | 'ADMIN';

interface TransitionRule {
  from: BookingStatus;
  to: BookingStatus;
  allowedActors: BookingActorRole[];
  requireInspectionImages?: boolean;
}

const TERMINAL_STATUSES = new Set<BookingStatus>([
  BookingStatus.CANCELLED,
  BookingStatus.REJECTED,
]);

const TRANSITION_RULES: TransitionRule[] = [
  {
    from: BookingStatus.PENDING,
    to: BookingStatus.CONFIRMED,
    allowedActors: ['PROVIDER'],
  },
  {
    from: BookingStatus.PENDING,
    to: BookingStatus.REJECTED,
    allowedActors: ['PROVIDER'],
  },
  {
    from: BookingStatus.PENDING,
    to: BookingStatus.CANCELLED,
    allowedActors: ['CUSTOMER', 'PROVIDER', 'ADMIN'],
  },
  {
    from: BookingStatus.CONFIRMED,
    to: BookingStatus.IN_PROGRESS,
    allowedActors: ['PROVIDER'],
  },
  {
    from: BookingStatus.CONFIRMED,
    to: BookingStatus.CANCELLED,
    allowedActors: ['CUSTOMER', 'PROVIDER', 'ADMIN'],
  },
  {
    from: BookingStatus.IN_PROGRESS,
    to: BookingStatus.COMPLETED,
    allowedActors: ['CUSTOMER'],
    requireInspectionImages: true,
  },
  // Ngoại lệ duy nhất cho Admin khi phân xử tranh chấp chấp nhận hủy đơn & hoàn tiền (#137 S30.2)
  {
    from: BookingStatus.COMPLETED,
    to: BookingStatus.CANCELLED,
    allowedActors: ['ADMIN'],
  },
];

export function hasRequiredInspectionPhotos(
  inspection?: BookingInspectionData | null,
): boolean {
  return Boolean(
    inspection?.before &&
    inspection.before.length >= 1 &&
    inspection?.after &&
    inspection.after.length >= 1,
  );
}

export function assertBookingTransition(input: {
  currentStatus: BookingStatus;
  targetStatus: BookingStatus;
  actor: BookingActorRole;
  hasInspectionImages?: boolean;
  disputeRefund?: boolean;
  /** Khách tự xác nhận đã làm xong dù thiếu ảnh, hoặc Admin kết luận giữ đơn cho thợ */
  photosWaived?: boolean;
}): void {
  const { currentStatus, targetStatus, actor, hasInspectionImages } = input;

  if (TERMINAL_STATUSES.has(currentStatus)) {
    apiConflict('errors.booking.invalidTransition');
  }

  if (
    currentStatus === BookingStatus.IN_PROGRESS &&
    targetStatus === BookingStatus.CANCELLED
  ) {
    // Bước hết hạn do tác vụ tự động thực hiện, không đi qua hàm này
    if (actor === 'ADMIN' && input.disputeRefund) return;
    apiConflict('errors.booking.cannotCancelInProgress');
  }

  const rule = TRANSITION_RULES.find(
    (item) => item.from === currentStatus && item.to === targetStatus,
  );

  if (!rule) {
    apiConflict('errors.booking.invalidTransition');
  }

  if (!rule.allowedActors.includes(actor)) {
    apiForbidden('errors.booking.forbidden');
  }

  if (
    rule.requireInspectionImages &&
    !hasInspectionImages &&
    !input.photosWaived
  ) {
    apiBadRequest('errors.booking.missingInspectionImages');
  }
}

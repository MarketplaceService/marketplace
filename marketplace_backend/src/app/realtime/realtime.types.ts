import { addDays, todayInVietnam } from 'src/shared/utils/vn-time';

export const REALTIME_NAMESPACE = '/realtime';

export const REALTIME_EVENTS = {
  SLOTS_UPDATED: 'realtime:slots_updated',
  PROVIDER_AVAILABILITY_UPDATED: 'realtime:provider_availability_updated',
  BOOKING_UPDATED: 'realtime:booking_updated',
  PAYMENT_UPDATED: 'realtime:payment_updated',
  WALLET_UPDATED: 'realtime:wallet_updated',
  PROVIDER_APPROVAL_UPDATED: 'realtime:provider_approval_updated',
  REPORT_UPDATED: 'realtime:report_updated',
  REFUND_UPDATED: 'realtime:refund_updated',
  SETTLEMENT_UPDATED: 'realtime:settlement_updated',
  SUBSCRIBE_SLOTS: 'realtime:subscribe_slots',
  UNSUBSCRIBE_SLOTS: 'realtime:unsubscribe_slots',
  ERROR: 'realtime:error',
} as const;

export type RealtimeDomain =
  | 'slots'
  | 'provider_availability'
  | 'booking'
  | 'payment'
  | 'wallet'
  | 'provider_approval'
  | 'report'
  | 'refund'
  | 'settlement';

export interface RealtimeEventEnvelope<
  TDomain extends RealtimeDomain = RealtimeDomain,
> {
  eventId: string;
  domain: TDomain;
  action: string;
  occurredAt: string;
  entityId?: string;
  bookingId?: string;
  providerId?: string;
  dates?: string[];
  allDates?: boolean;
  status?: string;
  targetType?: string;
  isOnline?: boolean;
  manualReviewRequired?: boolean;
  updatedAt?: string;
}

export const realtimeUserRoom = (userId: string) => `rt_user_${userId}`;
export const REALTIME_ADMIN_OPS_ROOM = 'rt_admin_ops';
export const realtimeProviderSlotsRoom = (providerId: string) =>
  `rt_slots_${providerId}`;

const MAX_EXPLICIT_DATES = 31;

/**
 * Quy đổi một khoảng thời gian (UTC instant) sang danh sách ngày YYYY-MM-DD theo giờ Việt Nam.
 * Nếu khoảng vượt quá 31 ngày, trả `allDates: true` để tránh mảng ngày quá dài.
 */
export function vnDatesCoveringRange(
  startAt: Date,
  endAt: Date,
): { dates?: string[]; allDates?: boolean } {
  const effectiveEnd =
    endAt.getTime() > startAt.getTime()
      ? new Date(endAt.getTime() - 1)
      : startAt;
  const startDate = todayInVietnam(startAt);
  const endDate = todayInVietnam(effectiveEnd);

  if (endDate <= startDate) {
    return { dates: [startDate] };
  }

  const dates: string[] = [startDate];
  let cursor = startDate;
  while (cursor < endDate) {
    cursor = addDays(cursor, 1);
    dates.push(cursor);
    if (dates.length > MAX_EXPLICIT_DATES) {
      return { allDates: true };
    }
  }
  return { dates };
}

export enum NotificationType {
  BOOKING = 'BOOKING',
  MESSAGE = 'MESSAGE',
  SYSTEM = 'SYSTEM',
}

export const NOTIFICATION_REFERENCE_TYPES = [
  'BOOKING',
  'CONVERSATION',
  'PROVIDER_PROFILE',
  'REPORT',
] as const;

export type NotificationReferenceType =
  (typeof NOTIFICATION_REFERENCE_TYPES)[number];

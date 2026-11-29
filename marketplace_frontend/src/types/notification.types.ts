export type NotificationType = "BOOKING" | "MESSAGE" | "SYSTEM";

export type NotificationReadStatus = "all" | "unread" | "read";

export type NotificationReferenceType =
  | "BOOKING"
  | "CONVERSATION"
  | "PROVIDER_PROFILE"
  | "REPORT";

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  body: string;
  type: NotificationType;
  referenceType: NotificationReferenceType | null;
  referenceId: string | null;
  readAt: string | null;
  isRead: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationsPageResponse {
  unreadCount: number;
  items: NotificationItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

import type {
  BookingAddressSnapshot,
  BookingInspectionData,
  BookingPaymentSummary,
  BookingStatus,
  BookingStatusHistoryItem,
} from "./booking.types";

export type ReportStatus = "OPEN" | "REVIEWING" | "RESOLVED" | "REJECTED";
export type ReportTargetType = "BOOKING" | "PROVIDER";
export type ReportSortOrder = "NEWEST" | "OLDEST";
export type DisputeResolutionAction =
  | "NONE"
  | "KEEP_FOR_PROVIDER"
  | "REFUND_CUSTOMER";

export const BOOKING_REPORT_REASONS = [
  "Thiết bị tái phát sự cố sau khi sửa chữa",
  "Nhà cung cấp đến trễ hoặc sai lịch hẹn",
  "Chất lượng thực hiện chưa đạt thỏa thuận",
  "Thu phí sai lệch so với giá niêm yết",
  "Thái độ ứng xử chưa phù hợp",
] as const;

export const PROVIDER_REPORT_REASONS = [
  "Thông tin hồ sơ và phạm vi phục vụ chưa chính xác",
  "Đề nghị giao dịch ngoài nền tảng Servigo",
  "Thái độ giao tiếp chưa chuẩn mực",
  "Đăng dịch vụ hoặc giá niêm yết gây hiểu nhầm",
] as const;

export interface CreateReportPayload {
  bookingId?: string;
  reportedProviderId?: string;
  reason: string;
  description: string;
}

/** Response S29.1 / S29.2 dành cho người báo cáo — tuyệt đối không chứa resolutionNote */
export interface ReporterReportItem {
  id: string;
  reportCode: string;
  targetType: ReportTargetType;
  bookingId: string | null;
  reportedProviderId: string | null;
  reason: string;
  description: string | null;
  status: ReportStatus;
  booking: {
    id: string;
    bookingCode: string;
    serviceTitleSnapshot: string;
    status: BookingStatus;
    totalPrice: number;
  } | null;
  provider: {
    id: string;
    displayName: string;
    avatarUrl: string | null;
  } | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  dueAt: string;
  overdue: boolean;
}

export interface MyReportsResponse {
  items: ReporterReportItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ReportStatusCounts {
  all: number;
  open: number;
  reviewing: number;
  resolved: number;
  rejected: number;
}

export interface AdminReportListItem {
  id: string;
  reportCode: string;
  targetType: ReportTargetType;
  bookingId: string | null;
  reportedProviderId: string | null;
  reason: string;
  description: string | null;
  status: ReportStatus;
  resolutionNote: string | null;
  resolvedBy: string | null;
  resolvedByName: string | null;
  resolvedAt: string | null;
  dueAt: string;
  overdue: boolean;
  createdAt: string;
  updatedAt: string;
  reporter: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    role: string;
  };
  provider: {
    id: string;
    displayName: string;
    phone: string | null;
    avatarUrl: string | null;
    verificationStatus: "PENDING" | "APPROVED" | "REJECTED";
    primaryServiceTitle: string | null;
  } | null;
  booking: {
    id: string;
    bookingCode: string;
    serviceTitleSnapshot: string;
    status: BookingStatus;
    totalPrice: number;
    scheduledStartAt: string;
  } | null;
}

export interface AdminReportDetail extends AdminReportListItem {
  bookingDetail: {
    id: string;
    bookingCode: string;
    status: BookingStatus;
    serviceTitleSnapshot: string;
    totalPrice: number;
    scheduledStartAt: string;
    scheduledEndAt: string;
    customerNote: string | null;
    cancelReason: string | null;
    serviceAddressSnapshot: BookingAddressSnapshot;
    inspectionImages: BookingInspectionData | null;
    latestPayment: BookingPaymentSummary | null;
    payments: BookingPaymentSummary[];
    settlementRecorded: boolean;
    statusHistories: BookingStatusHistoryItem[];
  } | null;
}

export interface AdminReportsResponse {
  counts: ReportStatusCounts;
  bookingDisputeCounts: ReportStatusCounts;
  items: AdminReportListItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ResolveReportPayload {
  decision: "RESOLVED" | "REJECTED";
  resolutionNote: string;
  disputeAction?: DisputeResolutionAction;
}

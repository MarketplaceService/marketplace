import type {
  BookingAddressSnapshot,
  BookingCommissionBreakdown,
  BookingPaymentSummary,
  BookingStatus,
  BookingStatusHistoryItem,
  Paginated,
  PaymentMethod,
  PaymentStatus,
} from "./booking.types";

export type AdminKpiPeriod = "today" | "7d" | "30d" | "month" | "year" | "custom";
export type CommissionChartGranularity = "day" | "month" | "year";

export interface AdminPendingTasks {
  pendingProviders: number;
  openReports: number;
  openBookingDisputes: number;
  openProviderReports: number;
  pendingRefunds: number;
  eligibleSettlements: number;
  openCases: number;
  totalPendingTasks: number;
}

export interface AdminKpiResponse {
  period: {
    key: string;
    from: string;
    to: string;
    label: string;
  };
  revenue: {
    totalTransactionValue: number;
    previousPeriodValue: number;
    growthPercent: number;
  };
  bookings: {
    total: number;
    completed: number;
    inProgress: number;
    pending: number;
    cancelled: number;
    completionRate: number;
    avgHandlingMinutes: number;
  };
  providers: {
    activeCount: number;
    onlineCount: number;
    pendingCount: number;
  };
  disputes: {
    openCount: number;
    totalBookingReportsInPeriod: number;
    totalBookingsInPeriod: number;
    disputeRate: number;
  };
  settlements: {
    totalPlatformCommission: number;
    codCommission: number;
    payosCommission: number;
    totalProviderNetSettlement: number;
    totalGrossSettlement: number;
    settledCount: number;
  };
  trend7d: {
    key: string;
    label: string;
    revenue: number;
    bookingCount: number;
  }[];
  trend30d: {
    key: string;
    label: string;
    revenue: number;
    bookingCount: number;
  }[];
  commissionChartGranularity: CommissionChartGranularity;
  commissionChart: {
    key: string;
    label: string;
    commissionAmount: number;
    netSettlementAmount: number;
    settledCount: number;
  }[];
  categoryBreakdown: {
    id: string;
    slug: string;
    name: string;
    bookingCount: number;
    percentage: number;
  }[];
}

export interface AdminBookingListItem {
  id: string;
  bookingCode: string;
  status: BookingStatus;
  serviceTitle: string;
  categoryName: string | null;
  subCategoryName: string | null;
  totalPrice: number;
  commissionRate: number;
  estimatedCommission: number;
  scheduledStartAt: string;
  scheduledEndAt: string;
  createdAt: string;
  customer: {
    id: string;
    name: string;
    phone: string | null;
  };
  provider: {
    id: string;
    displayName: string;
    phone: string | null;
  } | null;
  paymentMethod: PaymentMethod | null;
  paymentStatus: PaymentStatus | null;
  hasDispute: boolean;
  hasOpenDispute: boolean;
}

export interface AdminBookingDetail {
  id: string;
  bookingCode: string;
  status: BookingStatus;
  serviceTitle: string;
  categoryName: string | null;
  subCategoryName: string | null;
  totalPrice: number;
  scheduledStartAt: string;
  scheduledEndAt: string;
  createdAt: string;
  updatedAt: string;
  customerNote: string | null;
  cancelReason: string | null;
  serviceAddressSnapshot: BookingAddressSnapshot;
  customer: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
  };
  provider: {
    id: string;
    userId: string;
    displayName: string;
    phone: string | null;
  } | null;
  commissionBreakdown: BookingCommissionBreakdown;
  latestPayment: BookingPaymentSummary | null;
  payments: BookingPaymentSummary[];
  settlement: {
    id: string;
    grossAmount: number;
    commissionRate: number;
    commissionAmount: number;
    netAmount: number;
    status: string;
    isSimulated: boolean;
    recordedByName: string | null;
    recordedAt: string;
  } | null;
  statusHistories: BookingStatusHistoryItem[];
  reports: {
    id: string;
    reason: string;
    description: string | null;
    status: string;
    resolutionNote: string | null;
    createdAt: string;
    resolvedAt: string | null;
  }[];
}

export type AdminBookingsResponse = Paginated<AdminBookingListItem>;

export interface CommissionPolicyItem {
  id: string;
  rate: number;
  previousRate: number | null;
  reason: string;
  effectiveAt: string;
  publishedAt: string;
  publishedBy: string | null;
  publishedByName: string | null;
  isActive: boolean;
}

export interface CommissionPolicyOverview {
  currentPolicy: CommissionPolicyItem;
  upcomingPolicy: CommissionPolicyItem | null;
  minNoticeDays: number;
}

export interface AdminCommissionHistoryResponse extends CommissionPolicyOverview {
  history: Paginated<CommissionPolicyItem>;
}

export interface PublishCommissionPolicyPayload {
  rate: number;
  effectiveAt: string;
  reason: string;
}

export type BookingCaseFilter = "OPEN" | "OVERDUE" | "RESOLVED";
export type BookingCaseAction = "RESUME" | "CANCEL" | "SWITCH_TO_CASH";

export interface BookingCase {
  id: string;
  bookingId: string;
  bookingCode: string;
  bookingStatus: BookingStatus;
  customerName: string | null;
  providerName: string | null;
  totalPrice: number;
  code: string;
  reason: string;
  status: "OPEN" | "RESOLVED";
  openedAt: string;
  dueAt: string;
  overdue: boolean;
  resolvedAt: string | null;
  resolvedByName: string | null;
  resolution: string | null;
  resolutionNote: string | null;
  actions: BookingCaseAction[];
}

export interface BookingCaseListResponse {
  items: BookingCase[];
  counts: { open: number; overdue: number; resolved: number };
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

import type { PriceUnit } from "./discovery.types";

export type BookingStatus =
  | "PENDING"
  | "CONFIRMED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "REJECTED"
  | "CANCELLED";

export type PaymentMethod =
  | "cod"
  | "bank_transfer"
  | "payos"
  | "vnpay"
  | "momo"
  | "zalopay";

/** Chế độ do server quyết định lúc tạo giao dịch: DEMO không có tiền thật, PAYOS_LIVE là chuyển khoản thật */
export type PaymentMode = "DEMO" | "PAYOS_LIVE";

export type PaymentStatus =
  | "pending"
  | "processing"
  | "completed"
  | "failed"
  | "cancelled"
  | "expired"
  | "refunded";

/** Các trường công khai trong payment_details. Với PayOS là dữ liệu để vẽ QR và hiện thông tin chuyển khoản */
export interface PayosPaymentDetails {
  qrCode?: string;
  bin?: string;
  accountNumber?: string;
  accountName?: string;
  description?: string;
  amountPaid?: number;
  cancellationReason?: string;
  refundNote?: string;
  failureReason?: string;
  /** Lý do khoản tiền thật cần admin xử lý */
  manualReviewReason?:
    | "paid_after_booking_closed"
    | "duplicate_payment"
    | "partial_payment_booking_closed";
}

export interface BookingPaymentSummary {
  id: string;
  bookingId: string;
  paymentMethod: PaymentMethod;
  mode: PaymentMode;
  amount: number;
  currency: string;
  status: PaymentStatus;
  /** Tiền thật đã về nhưng cần admin xử lý (trả sau khi đơn đóng, trả trùng) */
  manualReviewRequired: boolean;
  /** Mã tham chiếu giao dịch ngân hàng */
  transactionId: string | null;
  payosOrderCode: number | null;
  paymentLinkUrl: string | null;
  paymentDetails: PayosPaymentDetails | null;
  expiresAt: string | null;
  paidAt: string | null;
  refundedAt: string | null;
  createdAt: string;
}

export interface PaymentMethodOption {
  method: PaymentMethod;
  enabled: boolean;
  reason: string | null;
}

export interface PaymentMethodsResponse {
  /** Chế độ của giao dịch mới, do server quyết định */
  mode: PaymentMode;
  methods: PaymentMethodOption[];
}

export interface PaymentStatusResponse {
  payment: BookingPaymentSummary;
  booking: { id: string; bookingCode: string; status: BookingStatus };
}

export interface BookingAddressSnapshot {
  addressId: string;
  fullName: string;
  phone: string;
  addressLine1: string;
  addressLine2: string | null;
  ward: string;
  district: string | null;
  city: string;
  postalCode: string | null;
  latitude: number;
  longitude: number;
  distanceKm: number;
  distanceFee: number;
  basePriceSnapshot: number;
  priceUnitSnapshot: PriceUnit;
  durationMinutesSnapshot: number;
}

export interface InspectionPhoto {
  url: string;
  caption?: string;
  capturedAt: string;
}

export interface TechnicalSpecItem {
  label: string;
  value: string;
  status?: string;
}

export interface ExtraMaterialItem {
  name: string;
  quantity: number;
  unitPrice: number;
  reason: string;
}

export interface BookingInspectionData {
  initial?: InspectionPhoto[];
  before?: InspectionPhoto[];
  after?: InspectionPhoto[];
  technicalSpecs?: TechnicalSpecItem[];
  extraMaterials?: ExtraMaterialItem[];
  fieldNote?: string;
  submittedAt?: string;
}

export interface BookingPriceBreakdown {
  basePrice: number;
  priceUnit: PriceUnit;
  durationMinutes: number;
  serviceSubtotal: number;
  distanceKm: number;
  distanceFee: number;
  isFreeShipping: boolean;
  totalPrice: number;
}

export interface BookingPreviewPayload {
  serviceId: string;
  addressId: string;
  scheduledStartAt: string;
}

export interface BookingPreviewResponse {
  /** Thợ phải nhận trước mốc này nếu đặt ngay bây giờ */
  acceptDeadlineAt: string | null;
  codAvailable: boolean;
  canBook: boolean;
  unavailableReason: string | null;
  isSelfBooking: boolean;
  providerIsOnline: boolean;
  inServiceArea: boolean;
  slotStatus: "AVAILABLE" | "HELD" | "BOOKED" | "UNAVAILABLE";
  scheduledStartAt: string;
  scheduledEndAt: string;
  service: {
    id: string;
    title: string;
    basePrice: number;
    priceUnit: PriceUnit;
    durationMinutes: number;
    categoryName: string | null;
  };
  provider: {
    id: string;
    displayName: string;
    avatarUrl: string | null;
    isOnline: boolean;
    areaName: string | null;
    radiusKm: number | null;
  };
  address: {
    id: string;
    fullName: string;
    phone: string;
    addressLine1: string;
    addressLine2: string | null;
    ward: string;
    district: string | null;
    city: string;
    postalCode: string | null;
    latitude: number;
    longitude: number;
  };
  pricing: BookingPriceBreakdown;
}

export interface CreateBookingPayload extends BookingPreviewPayload {
  customerNote?: string;
  initialImages?: InspectionPhoto[];
  paymentMethod?: PaymentMethod;
}

export interface BookingCommissionBreakdown {
  cod?: {available: number; remaining: number; missing: number};
  serviceSubtotal: number;
  distanceFee: number;
  extraMaterialsTotal: number;
  commissionRate: number;
  estimatedCommission: number;
  estimatedNetIncome: number;
}

export interface BookingLifecycle {
  step: string;
  /** Bên cần phản hồi; null khi đơn không còn chờ ai */
  waitingFor: "CUSTOMER" | "PROVIDER" | "BOTH" | "ADMIN" | "SYSTEM" | null;
  title: string;
  deadlineAt: string | null;
  overdue: boolean;
  /** Điều hệ thống sẽ làm khi hết hạn */
  onExpiry: string | null;
  /** Thao tác người xem được phép làm lúc này */
  actions: (
    | "CONFIRM"
    | "REJECT"
    | "CANCEL"
    | "PAY"
    | "START"
    | "REPORT_WORKING"
    | "REFUTE_WORKING"
    | "SUBMIT_INSPECTION"
    | "COMPLETE"
    | "COMPLETE_WITHOUT_PHOTOS"
    | "CONFIRM_CASH"
    | "SETTLE"
    | "REVIEW"
  )[];
}

export type CashStatus = "NOT_REQUIRED" | "CONFIRMED" | "UNCONFIRMED";

/** Khoản khách trả thẳng cho thợ: đơn tiền mặt hoặc phụ phí sau khi đã trả PayOS */
export interface DirectCash {
  amount: number;
  status: CashStatus;
  confirmedAt: string | null;
}

export interface BookingSummaryItem {
  lifecycle: BookingLifecycle;
  directCash: DirectCash;
  /** Mã lý do hệ thống hoặc quản trị viên đóng đơn; null nếu do các bên tự hủy */
  closeCode: string | null;
  id: string;
  bookingCode: string;
  status: BookingStatus;
  scheduledStartAt: string;
  scheduledEndAt: string;
  totalPrice: number;
  commissionBreakdown?: BookingCommissionBreakdown;
  serviceTitleSnapshot: string;
  addressSummary: {
    fullName: string;
    phone: string;
    addressLine1: string;
    ward: string;
    district: string | null;
    city: string;
    distanceKm: number;
    distanceFee: number;
    basePriceSnapshot: number;
    priceUnitSnapshot: PriceUnit;
    durationMinutesSnapshot: number;
  };
  hasInspectionReport: boolean;
  inspectionSubmittedAt: string | null;
  hasReview?: boolean;
  service: {
    id: string;
    title: string;
    categoryName: string | null;
  };
  provider: {
    id: string;
    userId: string;
    displayName: string;
    phone: string | null;
    avatarUrl: string | null;
    isOnline: boolean;
  } | null;
  customer: {
    id: string;
    name: string;
    phone: string | null;
    avatarUrl: string | null;
  };
  latestPayment: BookingPaymentSummary | null;
  createdAt: string;
  updatedAt: string;
}

export interface BookingStatusHistoryItem {
  id: string;
  oldStatus: BookingStatus | null;
  newStatus: BookingStatus;
  changedBy: string | null;
  changedByName: string | null;
  actor?: "USER" | "SYSTEM";
  event?: string | null;
  deadlineAt?: string | null;
  reason: string | null;
  createdAt: string;
}

export interface BookingReviewItem {
  id: string;
  bookingId: string;
  rating: number;
  priceMatched: boolean;
  comment: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface CreateReviewPayload {
  rating: number;
  priceMatched: boolean;
  comment?: string;
}

export type UpdateReviewPayload = CreateReviewPayload;

export interface BookingDetail extends BookingSummaryItem {
  codAvailable?: boolean;
  customerNote: string | null;
  cancelReason: string | null;
  cancelledBy: string | null;
  cancelledByUser: {
    id: string;
    name: string;
    role: string;
  } | null;
  serviceAddressSnapshot: BookingAddressSnapshot;
  inspectionImages: BookingInspectionData | null;
  hasRequiredInspection: boolean;
  canReview: boolean;
  review: BookingReviewItem | null;
  payments: BookingPaymentSummary[];
  statusHistories: BookingStatusHistoryItem[];
}

/** GET /bookings/my/revision: chuỗi đổi khi đơn, thanh toán, hoàn tiền hay quyết toán của tôi thay đổi */
export interface BookingRevision {
  revision: string;
}

export type CustomerBookingTab =
  | "all"
  | "pending"
  | "active"
  | "completed"
  | "cancelled"
  | "unreviewed";

export interface MyBookingsResponse {
  counts: Record<CustomerBookingTab, number>;
  items: BookingSummaryItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export type ProviderBookingTab =
  | "all"
  | "today"
  | "pending"
  | "confirmed"
  | "in_progress"
  | "active"
  | "completed"
  | "cancelled";

export interface ProviderBookingsResponse {
  counts: {
    all: number;
    today: number;
    pending: number;
    confirmed: number;
    inProgress: number;
    active: number;
    completed: number;
    cancelled: number;
  };
  /** Hạn nhận gần nhất trong các đơn đang chờ */
  nextAcceptDeadlineAt: string | null;
  items: BookingSummaryItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface SubmitInspectionPayload {
  before: InspectionPhoto[];
  after: InspectionPhoto[];
  technicalSpecs?: TechnicalSpecItem[];
  extraMaterials?: ExtraMaterialItem[];
  fieldNote?: string;
}

export interface ProviderWalletTransaction {
  id: string;
  bookingCode: string;
  serviceTitle: string;
  customerName: string;
  scheduledStartAt: string;
  completedAt: string;
  totalPrice: number;
  serviceSubtotal: number;
  distanceFee: number;
  extraMaterialsTotal: number;
  commissionRate: number;
  commissionAmount: number;
  netAmount: number;
  settlementStatus:
    | "RECORDED_SIMULATED"
    | "PENDING"
    | "CASH_DIRECT"
    | "REFUND_BLOCKED"
    | "UNDER_REVIEW";
  settlementDueAt: string | null;
  cashStatus: CashStatus;
  paymentMethod: PaymentMethod | null;
  paymentStatus: PaymentStatus | null;
  latestPayment: BookingPaymentSummary | null;
}

export interface ProviderWalletResponse {
  month: string;
  summary: {
    completedThisMonth: number;
    completedCommissionThisMonth: number;
    completedNetThisMonth: number;
    /** Tiền mặt thợ chưa xác nhận đã thu, không nằm trong thực nhận */
    unconfirmedCashThisMonth: number;
    completedCountThisMonth: number;
    inProgressRevenue: number;
    inProgressCount: number;
    totalLifetimeRevenue: number;
    totalLifetimeCommission: number;
    totalLifetimeNetRevenue: number;
    totalCompletedCount: number;
  };
  monthlyChart: {
    month: string;
    label: string;
    revenue: number;
    completedCount: number;
  }[];
  transactions: {
    items: ProviderWalletTransaction[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

/** Hoàn tiền chỉ là quyết định mô phỏng: approved_simulated không có nghĩa là đã chuyển tiền */
export type RefundRequestStatus = "requested" | "rejected" | "approved_simulated";

export interface RefundRequest {
  id: string;
  bookingId: string;
  paymentId: string;
  amount: number;
  reason: string;
  status: RefundRequestStatus;
  dueAt: string;
  overdue: boolean;
  /** Hệ thống tự mở vì đơn đã đóng mà có tiền online */
  requestedBySystem: boolean;
  autoApproved: boolean;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  /** Luôn false: hệ thống không chuyển tiền hoàn thật */
  isRealTransfer: false;
  paymentMode: PaymentMode;
  paymentMethod: PaymentMethod;
}

export interface AdminRefundRequest extends RefundRequest {
  booking: { id: string; bookingCode: string; status: BookingStatus };
  customer: { id: string; name: string; email: string | null } | null;
  provider: { id: string; displayName: string } | null;
  payment: {
    transactionId: string | null;
    paidAt: string | null;
    manualReviewRequired: boolean;
    manualReviewReason: string | null;
  };
  settlementRecorded: boolean;
  reviewedByName: string | null;
}

export interface ManualReviewPayment {
  paymentId: string;
  bookingId: string;
  bookingCode: string;
  bookingStatus: BookingStatus;
  customerName: string | null;
  amount: number;
  mode: PaymentMode;
  status: PaymentStatus;
  paidAt: string | null;
  reason: string | null;
  refundStatus: RefundRequestStatus | null;
}

export type AdminRefundFilter = "all" | RefundRequestStatus;

export interface AdminRefundListResponse {
  items: AdminRefundRequest[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts: Record<AdminRefundFilter, number>;
  manualReviewPayments: ManualReviewPayment[];
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface EligibleSettlement {
  bookingId: string;
  bookingCode: string;
  providerId: string;
  providerName: string | null;
  customerName: string | null;
  serviceTitle: string;
  completedAt: string;
  /** Quá mốc này hệ thống tự ghi nhận */
  settlementDueAt: string | null;
  paymentId: string;
  /** Tiền quyết toán cho Thợ sau khi trừ hoa hồng sàn */
  amount: number;
  grossAmount: number;
  onlinePaidAmount: number;
  directCashAmount: number;
  serviceSubtotal: number;
  distanceFee: number;
  extraMaterialsTotal: number;
  commissionRate: number;
  commissionAmount: number;
  netAmount: number;
  paymentMode: PaymentMode;
  paidAt: string | null;
}

export interface ProviderSettlement {
  id: string;
  bookingId: string;
  bookingCode: string;
  providerId: string;
  providerName: string | null;
  paymentId: string;
  amount: number;
  grossAmount: number;
  commissionRate: number;
  commissionAmount: number;
  netAmount: number;
  serviceSubtotal: number;
  distanceFee: number;
  extraMaterialsTotal: number;
  directCashAmount: number;
  paymentMode: PaymentMode;
  status: "recorded_simulated";
  /** Luôn true: chỉ là ghi nhận, không có tiền nào được chuyển cho thợ */
  isSimulated: true;
  recordedBy: "ADMIN" | "SYSTEM";
  recordedByName: string | null;
  recordedAt: string;
}

export type ProviderSettlementState =
  | "recorded_simulated"
  | "awaiting_admin"
  | "refund_blocked"
  | "under_review"
  | "not_completed"
  | "cash_direct"
  | "not_applicable";

export interface ProviderSettlementInfo {
  state: ProviderSettlementState;
  dueAt: string | null;
  settlement: ProviderSettlement | null;
  message: string;
}

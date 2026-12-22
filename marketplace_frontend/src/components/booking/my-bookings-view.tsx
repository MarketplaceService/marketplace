"use client";

import { LifecycleLine } from "@/components/booking/booking-lifecycle";
import {
  BookingStatusBadge,
  PaymentStatusBadge,
} from "@/components/booking/booking-status-badge";
import { ReportStatusBadge } from "@/components/report/report-status-badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCurrentUser } from "@/hooks/use-auth";
import { useCancelBooking, useMyBookings } from "@/hooks/use-bookings";
import { useCreateConversation } from "@/hooks/use-chat";
import { useCreateReport, useMyReports } from "@/hooks/use-reports";
import { isCashUnconfirmed } from "@/lib/payment";
import { formatVnd } from "@/lib/travel-fee";
import { cn } from "@/lib/utils";
import { formatVnDateTime } from "@/lib/vn-time";
import type {
  BookingSummaryItem,
  CustomerBookingTab,
} from "@/types/booking.types";
import { BOOKING_REPORT_REASONS } from "@/types/report.types";
import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Eye,
  Flag,
  HelpCircle,
  Loader2,
  MapPin,
  MessageSquare,
  Phone,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Star,
  User,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

const TABS: { key: CustomerBookingTab; label: string }[] = [
  { key: "all", label: "Tất cả" },
  { key: "pending", label: "Chờ xác nhận" },
  { key: "active", label: "Đang thực hiện" },
  { key: "completed", label: "Hoàn thành" },
  { key: "cancelled", label: "Đã hủy / Từ chối" },
  { key: "unreviewed", label: "Chưa đánh giá" },
];

const OTHER_REASON_VALUE = "__OTHER__";

export function MyBookingsView() {
  const router = useRouter();
  const { data: currentUser } = useCurrentUser();
  const isProvider = currentUser?.role === "provider";

  const [tab, setTab] = useState<CustomerBookingTab>("all");
  const [page, setPage] = useState(1);
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(
    null,
  );
  const [cancelTarget, setCancelTarget] = useState<BookingSummaryItem | null>(
    null,
  );
  const [cancelReason, setCancelReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);

  // State biểu mẫu gửi báo cáo / khiếu nại (S29.1)
  const [selectedReason, setSelectedReason] = useState<string>(
    BOOKING_REPORT_REASONS[0],
  );
  const [customReason, setCustomReason] = useState("");
  const [reportDescription, setReportDescription] = useState("");
  const [reportFormError, setReportFormError] = useState<string | null>(null);

  const activeTab: CustomerBookingTab =
    isProvider && tab === "unreviewed" ? "all" : tab;
  const visibleTabs = isProvider
    ? TABS.filter((item) => item.key !== "unreviewed")
    : TABS;

  const { data, isLoading, isError, refetch } = useMyBookings({
    tab: activeTab,
    page,
    limit: 10,
  });
  const {
    data: reportsData,
    isLoading: isLoadingReports,
    isError: isReportsError,
    refetch: refetchReports,
  } = useMyReports({ page: 1, limit: 20 });

  const { mutate: cancelBooking, isPending: isCancelling } = useCancelBooking();
  const { mutate: openConversation, isPending: isOpeningChat } =
    useCreateConversation();
  const { mutate: createReport, isPending: isSubmittingReport } =
    useCreateReport();

  const counts = data?.counts;
  const items = data?.items ?? [];
  const totalPages = data?.totalPages ?? 1;

  const hasUnsavedReportDraft = Boolean(
    reportDescription.trim() || customReason.trim(),
  );
  // Nếu khách đang nhập báo cáo cho một đơn cụ thể và đơn đó vừa đổi trạng thái rời khỏi tab lọc,
  // không tự nhảy sang items[0] để tránh nộp nhầm cho đơn khác.
  const selectedBooking = selectedBookingId
    ? (items.find((item) => item.id === selectedBookingId) ??
      (hasUnsavedReportDraft ? null : (items[0] ?? null)))
    : (items[0] ?? null);

  const myReports = reportsData?.items ?? [];
  const myReportsTotal = reportsData?.total ?? myReports.length;

  const handleChangeTab = (nextTab: CustomerBookingTab) => {
    setTab(nextTab);
    setPage(1);
    setSelectedBookingId(null);
  };

  const openCancelDialog = (booking: BookingSummaryItem) => {
    setCancelTarget(booking);
    setCancelReason("");
    setReasonError(null);
  };

  const handleConfirmCancel = () => {
    if (!cancelTarget) return;
    const trimmed = cancelReason.trim();
    if (!trimmed) {
      setReasonError("Vui lòng nhập lý do hủy đơn đặt lịch");
      return;
    }

    cancelBooking(
      { id: cancelTarget.id, reason: trimmed },
      {
        onSuccess: () => {
          setCancelTarget(null);
          setCancelReason("");
          setReasonError(null);
        },
      },
    );
  };

  const handleSubmitReport = (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedBooking) return;

    const reasonText =
      selectedReason === OTHER_REASON_VALUE
        ? customReason.trim()
        : selectedReason.trim();
    const descText = reportDescription.trim();

    if (!reasonText) {
      setReportFormError("Vui lòng chọn hoặc nhập lý do báo cáo");
      return;
    }
    if (!descText) {
      setReportFormError("Vui lòng nhập mô tả chi tiết sự cố trước khi gửi");
      return;
    }

    setReportFormError(null);
    createReport(
      {
        bookingId: selectedBooking.id,
        ...(selectedBooking.provider?.id
          ? { reportedProviderId: selectedBooking.provider.id }
          : {}),
        reason: reasonText,
        description: descText,
      },
      {
        onSuccess: () => {
          setReportDescription("");
          setCustomReason("");
          setSelectedReason(BOOKING_REPORT_REASONS[0]);
        },
      },
    );
  };

  const selectedCanCancel =
    selectedBooking?.status === "PENDING" ||
    selectedBooking?.status === "CONFIRMED";
  const selectedReadyForAcceptance =
    selectedBooking?.status === "IN_PROGRESS" &&
    selectedBooking.hasInspectionReport;
  const selectedNeedsReview =
    !isProvider &&
    selectedBooking?.status === "COMPLETED" &&
    selectedBooking.hasReview === false;

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-8 space-y-6">
      {/* Breadcrumb & Tiêu đề chính (screen13) */}
      <div className="space-y-4 border-b border-border pb-6">
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-2 text-xs text-muted-foreground"
        >
          <Link href="/" className="hover:text-primary transition-colors">
            Trang chủ
          </Link>
          <span>/</span>
          <Link
            href="/account"
            className="hover:text-primary transition-colors"
          >
            Tài khoản
          </Link>
          <span>/</span>
          <span className="font-medium text-foreground">
            Quản lý đơn đặt lịch &amp; Khiếu nại
          </span>
        </nav>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="font-serif text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
              Quản lý đơn đặt lịch &amp; Khiếu nại
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
              Theo dõi trạng thái lịch hẹn, đối chiếu ảnh nghiệm thu Before/After và gửi báo cáo sự cố trực tiếp đến ban quản trị Servigo.
            </p>
          </div>
          <Link
            href="/map"
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition-colors self-start lg:self-auto"
          >
            <Search className="size-4" />
            Tìm thợ đặt lịch mới
          </Link>
        </div>

        {/* Bộ lọc tab trạng thái */}
        <div
          role="tablist"
          aria-label="Lọc đơn đặt lịch theo trạng thái"
          className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-muted/60 p-1.5"
        >
          {visibleTabs.map((item) => {
            const isActive = activeTab === item.key;
            const count = counts ? counts[item.key] : undefined;
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleChangeTab(item.key)}
                className={cn(
                  "inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none",
                  isActive
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:bg-card hover:text-foreground",
                )}
              >
                <span>{item.label}</span>
                {count !== undefined && (
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums",
                      isActive
                        ? "bg-primary-foreground/20 text-primary-foreground"
                        : "bg-card text-muted-foreground",
                    )}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Bố cục 2 cột Master-Detail (5 cột Trái : 7 cột Phải) theo screen13 */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        {/* CỘT TRÁI (5 cột): DANH SÁCH THẺ ĐƠN ĐẶT LỊCH */}
        <section
          aria-label="Danh sách đơn đặt lịch"
          className="lg:col-span-5 space-y-4"
        >
          <div className="flex items-center justify-between px-1 text-xs font-medium text-muted-foreground">
            <span>DANH SÁCH ĐƠN ĐẶT LỊCH</span>
            <span className="tabular-nums">
              Hiển thị {items.length} đơn đặt lịch
            </span>
          </div>

          {isLoading ? (
            <div className="space-y-3.5">
              {Array.from({ length: 3 }, (_, idx) => (
                <div
                  key={idx}
                  className="h-36 animate-pulse rounded-2xl border border-border bg-card"
                />
              ))}
            </div>
          ) : isError ? (
            <div className="rounded-2xl border border-destructive/30 bg-card p-8 text-center space-y-3">
              <p className="text-sm font-medium text-destructive">
                Không tải được danh sách đơn đặt lịch.
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => void refetch()}
                className="min-h-[44px]"
              >
                <RefreshCw className="size-4" />
                Thử lại
              </Button>
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card p-8 text-center space-y-4">
              <ClipboardList className="mx-auto size-10 text-muted-foreground" />
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-foreground">
                  {activeTab === "unreviewed"
                    ? "Không còn đơn nào chưa đánh giá"
                    : "Chưa có đơn đặt lịch nào trong mục này"}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {activeTab === "unreviewed"
                    ? "Tất cả các đơn hoàn thành của bạn đều đã được đánh giá."
                    : "Khám phá các thợ uy tín quanh khu vực của bạn để đặt lịch sửa chữa nhanh chóng."}
                </p>
              </div>
              <Link
                href="/map"
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 transition-colors"
              >
                Tìm thợ ngay
              </Link>
            </div>
          ) : (
            <div className="space-y-3.5">
              {items.map((booking) => {
                const isSelected = selectedBooking?.id === booking.id;
                const readyForAcceptance =
                  booking.status === "IN_PROGRESS" &&
                  booking.hasInspectionReport;
                const needsReview =
                  !isProvider &&
                  booking.status === "COMPLETED" &&
                  booking.hasReview === false;

                return (
                  <article
                    key={booking.id}
                    onClick={() => setSelectedBookingId(booking.id)}
                    className={cn(
                      "rounded-2xl bg-card p-4 sm:p-5 shadow-xs transition-all cursor-pointer border-2",
                      isSelected
                        ? "border-primary shadow-sm ring-1 ring-primary/15"
                        : "border-border hover:border-muted-foreground/40",
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                      <span
                        className={cn(
                          "font-mono text-xs font-bold",
                          isSelected ? "text-primary" : "text-foreground",
                        )}
                      >
                        #{booking.bookingCode}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <BookingStatusBadge status={booking.status} />
                        {booking.latestPayment && (
                          <PaymentStatusBadge
                            status={booking.latestPayment.status}
                            cashUnconfirmed={isCashUnconfirmed(booking)}
                          />
                        )}
                      </div>
                    </div>

                    <div className="pt-3 space-y-2">
                      <h3 className="text-sm sm:text-[15px] font-semibold text-foreground leading-snug line-clamp-1">
                        {booking.serviceTitleSnapshot}
                      </h3>

                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <User className="size-3.5 shrink-0" />
                        <span className="truncate">
                          Nhà cung cấp:{" "}
                          <strong className="font-medium text-foreground">
                            {booking.provider?.displayName ?? "Nhà cung cấp"}
                          </strong>
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                        <span className="flex items-center gap-1.5 text-muted-foreground">
                          <CalendarClock className="size-3.5 shrink-0 text-primary" />
                          <span>{formatVnDateTime(booking.scheduledStartAt)}</span>
                        </span>
                        <span className="font-bold text-primary tabular-nums">
                          {formatVnd(booking.totalPrice)}
                        </span>
                      </div>

                      <LifecycleLine lifecycle={booking.lifecycle} />

                      {(readyForAcceptance || needsReview) && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {readyForAcceptance && (
                            <span className="inline-flex items-center rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                              Đã có ảnh nghiệm thu
                            </span>
                          )}
                          {needsReview && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                              <Star className="size-3 fill-amber-500 text-amber-500" />
                              Chưa đánh giá
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Phân trang danh sách đơn */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-2.5">
              <p className="text-xs text-muted-foreground tabular-nums">
                Trang <strong className="text-foreground">{page}</strong> /{" "}
                {totalPages}
              </p>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="h-9"
                >
                  <ChevronLeft className="size-4" />
                  Trước
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="h-9"
                >
                  Sau
                  <ChevronRight className="size-4" />
                </Button>
              </div>
            </div>
          )}

          {/* Hộp ghi chú hỗ trợ khách hàng */}
          <div className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/50 p-3.5 text-xs text-muted-foreground">
            <HelpCircle className="mt-0.5 size-4 shrink-0 text-primary" />
            <span className="leading-relaxed">
              Nếu có sự cố phát sinh trong quá trình thực hiện dịch vụ hoặc sai lệch báo giá, bạn có thể gửi báo cáo khiếu nại ở cột bên phải để ban quản trị đối soát.
            </span>
          </div>
        </section>

        {/* CỘT PHẢI (7 cột): CHI TIẾT ĐƠN, LỊCH SỬ KHIẾU NẠI & FORM BÁO CÁO */}
        <section
          aria-label="Chi tiết đơn và khiếu nại"
          className="lg:col-span-7 space-y-6"
        >
          {/* PHẦN 1: TÓM TẮT CHI TIẾT ĐƠN ĐANG CHỌN */}
          {selectedBooking && (
            <div className="rounded-2xl border border-border bg-card p-6 sm:p-7 shadow-xs">
              <div className="flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Chi tiết đơn đặt lịch
                    </span>
                    <span className="text-border">•</span>
                    <span className="font-mono text-sm font-bold text-primary">
                      #{selectedBooking.bookingCode}
                    </span>
                  </div>
                  <h2 className="font-serif text-xl sm:text-2xl font-bold leading-snug text-foreground">
                    {selectedBooking.serviceTitleSnapshot}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 self-start sm:self-auto">
                  <BookingStatusBadge status={selectedBooking.status} />
                  {selectedBooking.latestPayment && (
                    <PaymentStatusBadge
                      status={selectedBooking.latestPayment.status}
                      cashUnconfirmed={isCashUnconfirmed(selectedBooking)}
                    />
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 border-b border-border py-5 text-sm sm:grid-cols-2">
                <div className="space-y-2">
                  <div className="text-xs font-medium text-muted-foreground">
                    NHÀ CUNG CẤP THỰC HIỆN
                  </div>
                  <div className="flex items-center gap-3">
                    <Avatar className="size-10 border border-border shrink-0">
                      <AvatarImage
                        src={selectedBooking.provider?.avatarUrl ?? undefined}
                        alt={selectedBooking.provider?.displayName ?? "Thợ"}
                      />
                      <AvatarFallback className="bg-primary/10 text-xs font-bold text-primary">
                        {(
                          selectedBooking.provider?.displayName?.charAt(0) ||
                          "T"
                        ).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-foreground">
                        {selectedBooking.provider?.displayName ??
                          "Nhà cung cấp"}
                      </p>
                      <p className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Phone className="size-3 shrink-0" />
                        <span className="font-mono">
                          {selectedBooking.provider?.phone || "Chưa cập nhật"}
                        </span>
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-medium text-muted-foreground">
                    THỜI GIAN &amp; CHI PHÍ
                  </div>
                  <div>
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <CalendarClock className="size-3.5 shrink-0 text-primary" />
                      <span>
                        {formatVnDateTime(selectedBooking.scheduledStartAt)}
                      </span>
                    </p>
                    <p className="mt-1 text-lg font-bold text-primary tabular-nums">
                      {formatVnd(selectedBooking.totalPrice)}
                    </p>
                  </div>
                </div>

                <div className="space-y-1 pt-1 sm:col-span-2">
                  <div className="text-xs font-medium text-muted-foreground">
                    ĐỊA CHỈ THỰC HIỆN DỊCH VỤ
                  </div>
                  <p className="flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
                    <MapPin className="mt-0.5 size-4 shrink-0 text-primary" />
                    <span>
                      {selectedBooking.addressSummary.addressLine1},{" "}
                      {selectedBooking.addressSummary.ward}
                      {selectedBooking.addressSummary.district
                        ? `, ${selectedBooking.addressSummary.district}`
                        : ""}
                      , {selectedBooking.addressSummary.city}
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-5">
                <Link
                  href={`/bookings/${selectedBooking.id}`}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-xs transition hover:bg-primary/90"
                >
                  <Eye className="size-4" />
                  <span>
                    {selectedReadyForAcceptance
                      ? "Nghiệm thu & Hoàn tất"
                      : "Xem tiến trình & ảnh nghiệm thu"}
                  </span>
                </Link>

                <Button
                  type="button"
                  variant="outline"
                  disabled={isOpeningChat}
                  onClick={() =>
                    openConversation(
                      { bookingId: selectedBooking.id },
                      {
                        onSuccess: (conv) => {
                          router.push(`/messages?conversationId=${conv.id}`);
                        },
                      },
                    )
                  }
                  className="min-h-[42px] rounded-xl text-xs font-semibold"
                >
                  {isOpeningChat ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <MessageSquare className="size-4 text-primary" />
                  )}
                  <span>Nhắn tin với Nhà cung cấp</span>
                </Button>

                {selectedNeedsReview && (
                  <Link
                    href={`/bookings/${selectedBooking.id}#review-section`}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-amber-500 px-4 text-xs font-semibold text-white transition hover:bg-amber-600"
                  >
                    <Star className="size-4 fill-current" />
                    <span>Đánh giá ngay</span>
                  </Link>
                )}

                {selectedCanCancel && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => openCancelDialog(selectedBooking)}
                    className="min-h-[42px] rounded-xl border-destructive/30 text-xs font-semibold text-destructive hover:bg-destructive/10 hover:text-destructive"
                  >
                    <XCircle className="size-4" />
                    <span>Hủy đơn đặt lịch</span>
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* PHẦN 2: LỊCH SỬ KHIẾU NẠI CỦA TÔI (S29.2 — KHÔNG CÓ GHI CHÚ NỘI BỘ ADMIN) */}
          <div
            id="my-reports"
            className="rounded-2xl border border-border bg-card p-6 sm:p-7 shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
              <div>
                <h3 className="font-serif text-lg font-bold text-foreground">
                  Lịch sử khiếu nại của tôi
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Theo dõi tiến trình tiếp nhận và kết quả xử lý từ ban quản trị Servigo.
                </p>
              </div>
              <span className="rounded-full border border-primary/20 bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary tabular-nums">
                {myReportsTotal} khiếu nại
              </span>
            </div>

            {isLoadingReports ? (
              <div className="space-y-3 pt-4">
                {[1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-20 animate-pulse rounded-xl bg-muted"
                  />
                ))}
              </div>
            ) : isReportsError ? (
              <div className="py-6 text-center space-y-2">
                <p className="text-xs text-destructive">
                  Không tải được lịch sử khiếu nại.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void refetchReports()}
                >
                  <RefreshCw className="size-3.5" />
                  Thử lại
                </Button>
              </div>
            ) : myReports.length === 0 ? (
              <div className="py-6 text-center text-xs text-muted-foreground">
                Bạn chưa gửi báo cáo khiếu nại nào.
              </div>
            ) : (
              <div className="divide-y divide-border pt-2">
                {myReports.map((rep) => (
                  <div key={rep.id} className="space-y-2 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-foreground">
                          #{rep.reportCode}
                        </span>
                        {rep.booking && (
                          <>
                            <span className="text-muted-foreground">•</span>
                            <span className="text-muted-foreground">
                              Đơn{" "}
                              <Link
                                href={`/bookings/${rep.booking.id}`}
                                className="font-mono font-semibold text-primary hover:underline"
                              >
                                #{rep.booking.bookingCode}
                              </Link>
                            </span>
                          </>
                        )}
                        {rep.provider && (
                          <>
                            <span className="text-muted-foreground">•</span>
                            <span className="text-muted-foreground">
                              NCC:{" "}
                              <strong className="font-medium text-foreground">
                                {rep.provider.displayName}
                              </strong>
                            </span>
                          </>
                        )}
                      </div>
                      <ReportStatusBadge
                        status={rep.status}
                        audience="customer"
                      />
                    </div>

                    <p className="text-xs font-semibold text-foreground">
                      {rep.reason}
                    </p>
                    {rep.description && (
                      <p className="text-xs leading-relaxed text-muted-foreground whitespace-pre-line">
                        {rep.description}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                      <span>Ngày gửi: {formatVnDateTime(rep.createdAt)}</span>
                      {rep.resolvedAt && (
                        <span>
                          • Cập nhật kết quả: {formatVnDateTime(rep.resolvedAt)}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* PHẦN 3: BIỂU MẪU GỬI BÁO CÁO / KHIẾU NẠI SỰ CỐ MỚI (S29.1) */}
          <div
            id="report-form"
            className="rounded-2xl border border-border bg-card p-6 sm:p-7 shadow-xs"
          >
            <div className="border-b border-border pb-4">
              <div className="mb-1 flex items-center gap-2">
                <Flag className="size-4 text-primary" />
                <h3 className="font-serif text-lg font-bold text-foreground">
                  Gửi báo cáo sự cố / Khiếu nại dịch vụ mới
                </h3>
              </div>
              {selectedBooking ? (
                <p className="text-xs text-muted-foreground">
                  Báo cáo này sẽ được tự động liên kết với mã đơn{" "}
                  <strong className="font-mono text-primary">
                    #{selectedBooking.bookingCode}
                  </strong>{" "}
                  và Nhà cung cấp{" "}
                  <strong className="text-foreground">
                    {selectedBooking.provider?.displayName ?? "Nhà cung cấp"}
                  </strong>
                  .
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Chọn một đơn đặt lịch ở cột bên trái để gửi báo cáo khiếu nại gắn với đơn đó.
                </p>
              )}
            </div>

            {selectedBooking ? (
              <form
                onSubmit={handleSubmitReport}
                className="space-y-5 pt-5"
              >
                <div className="space-y-2">
                  <Label
                    htmlFor="booking-report-reason"
                    className="text-xs font-bold uppercase tracking-wide"
                  >
                    1. Lý do báo cáo / khiếu nại{" "}
                    <span className="text-destructive">*</span>
                  </Label>
                  <select
                    id="booking-report-reason"
                    value={selectedReason}
                    onChange={(e) => {
                      setSelectedReason(e.target.value);
                      if (reportFormError) setReportFormError(null);
                    }}
                    className="w-full h-11 rounded-xl border border-input bg-background px-3.5 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none cursor-pointer"
                  >
                    {BOOKING_REPORT_REASONS.map((reason) => (
                      <option key={reason} value={reason}>
                        {reason}
                      </option>
                    ))}
                    <option value={OTHER_REASON_VALUE}>Lý do khác...</option>
                  </select>
                </div>

                {selectedReason === OTHER_REASON_VALUE && (
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="booking-report-custom-reason"
                      className="text-xs font-semibold"
                    >
                      Nhập lý do cụ thể{" "}
                      <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="booking-report-custom-reason"
                      value={customReason}
                      maxLength={200}
                      onChange={(e) => {
                        setCustomReason(e.target.value);
                        if (reportFormError) setReportFormError(null);
                      }}
                      placeholder="Nhập lý do khiếu nại..."
                      className="h-11"
                    />
                  </div>
                )}

                <div className="space-y-2">
                  <Label
                    htmlFor="booking-report-description"
                    className="text-xs font-bold uppercase tracking-wide"
                  >
                    2. Mô tả chi tiết sự cố{" "}
                    <span className="text-destructive">*</span>
                  </Label>
                  <textarea
                    id="booking-report-description"
                    rows={4}
                    maxLength={2000}
                    value={reportDescription}
                    onChange={(e) => {
                      setReportDescription(e.target.value);
                      if (reportFormError) setReportFormError(null);
                    }}
                    placeholder="Vui lòng miêu tả cụ thể hiện tượng: thời điểm phát hiện, biểu hiện lỗi, thỏa thuận chưa thực hiện..."
                    className={cn(
                      "w-full rounded-xl border bg-background p-3 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none resize-none",
                      reportFormError ? "border-destructive" : "border-input",
                    )}
                  />
                </div>

                <div className="flex items-start gap-2 rounded-xl border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
                  <span>
                    Ảnh hiện trạng ban đầu và ảnh nghiệm thu Trước/Sau của đơn{" "}
                    <strong className="font-mono text-foreground">
                      #{selectedBooking.bookingCode}
                    </strong>{" "}
                    sẽ tự động được gắn vào hồ sơ đối soát để quản trị viên thẩm định.
                  </span>
                </div>

                {reportFormError && (
                  <p className="text-xs font-medium text-destructive">
                    {reportFormError}
                  </p>
                )}

                <div className="space-y-2.5 pt-1">
                  <Button
                    type="submit"
                    size="lg"
                    disabled={isSubmittingReport}
                    className="w-full min-h-[48px] rounded-xl text-sm font-semibold gap-2"
                  >
                    {isSubmittingReport ? (
                      <>
                        <Loader2 className="size-4 animate-spin" />
                        Đang gửi báo cáo...
                      </>
                    ) : (
                      <>
                        <Send className="size-4" />
                        Gửi báo cáo sự cố
                      </>
                    )}
                  </Button>
                  <p className="text-center text-xs text-muted-foreground">
                    Ban quản trị Servigo sẽ tiếp nhận và liên hệ xác minh trong vòng 24 giờ làm việc.
                  </p>
                </div>
              </form>
            ) : (
              <div className="py-8 text-center text-xs text-muted-foreground">
                Hiện không có đơn đặt lịch nào trong bộ lọc này để tạo khiếu nại.
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Dialog hủy đơn */}
      <Dialog
        open={Boolean(cancelTarget)}
        onOpenChange={(open) => {
          if (!open && !isCancelling) setCancelTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Hủy đơn đặt lịch #{cancelTarget?.bookingCode}
            </DialogTitle>
            <DialogDescription>
              Khung giờ của thợ sẽ được mở lại ngay sau khi hủy. Vui lòng cho biết lý do hủy đơn.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-2">
            <Label htmlFor="cancel-booking-reason">Lý do hủy đơn *</Label>
            <textarea
              id="cancel-booking-reason"
              rows={3}
              maxLength={500}
              value={cancelReason}
              onChange={(e) => {
                setCancelReason(e.target.value);
                if (reasonError) setReasonError(null);
              }}
              placeholder="Ví dụ: Thay đổi lịch trình cá nhân, đặt nhầm thời gian..."
              className={cn(
                "w-full rounded-xl border bg-background px-3 py-2 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none",
                reasonError ? "border-destructive" : "border-input",
              )}
            />
            {reasonError && (
              <p className="text-xs font-medium text-destructive">
                {reasonError}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isCancelling}
              onClick={() => setCancelTarget(null)}
              className="min-h-[44px]"
            >
              Đóng
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isCancelling}
              onClick={handleConfirmCancel}
              className="min-h-[44px]"
            >
              {isCancelling ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Đang hủy...
                </>
              ) : (
                "Xác nhận hủy đơn"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}

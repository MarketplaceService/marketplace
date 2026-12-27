"use client";

import { LifecycleLine } from "@/components/booking/booking-lifecycle";
import { StatusLabel } from "@/components/ui/status-label";
import {
  BookingStatusBadge,
  PaymentStatusBadge,
} from "@/components/booking/booking-status-badge";
import { ReportFormDialog } from "@/components/report/report-form-dialog";
import { MyReportsPanel } from "@/components/report/my-reports-panel";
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
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCurrentUser } from "@/hooks/use-auth";
import { useCancelBooking, useMyBookings } from "@/hooks/use-bookings";
import { useCreateConversation } from "@/hooks/use-chat";
import { formatBookingAddress } from "@/lib/booking-address";
import { MY_REPORTS_HASH, selectBookingsTab } from "@/lib/booking-tabs";
import { isCashUnconfirmed } from "@/lib/payment";
import { formatVnd } from "@/lib/travel-fee";
import { cn } from "@/lib/utils";
import { formatVnDateTime } from "@/lib/vn-time";
import type {
  BookingSummaryItem,
  CustomerBookingTab,
} from "@/types/booking.types";
import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Flag,
  Loader2,
  MapPin,
  MessageSquare,
  Phone,
  RefreshCw,
  Search,
  Star,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";

const STATUS_FILTERS: { key: CustomerBookingTab; label: string }[] = [
  { key: "all", label: "Tất cả" },
  { key: "pending", label: "Chờ xác nhận" },
  { key: "active", label: "Đang thực hiện" },
  { key: "completed", label: "Hoàn thành" },
  { key: "cancelled", label: "Đã hủy / Từ chối" },
  { key: "unreviewed", label: "Chưa đánh giá" },
];

function subscribeToHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

export function MyBookingsView() {
  const showReports = useSyncExternalStore(
    subscribeToHash,
    () => window.location.hash === MY_REPORTS_HASH,
    () => false,
  );

  return (
    <main id="my-reports" className="mx-auto w-full max-w-7xl scroll-mt-16 px-4 py-6 sm:px-6 sm:py-8">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Đơn hàng và khiếu nại
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Theo dõi trạng thái, chi phí, biên bản nghiệm thu và lịch sử yêu cầu hỗ trợ.
          </p>
        </div>
        {!showReports && (
          <Link
            href="/map"
            className="inline-flex h-10 items-center gap-2 rounded-md border border-border bg-card px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted"
          >
            <Search className="size-4 text-muted-foreground" />
            Tìm thợ
          </Link>
        )}
      </div>
      <Tabs
        value={showReports ? "reports" : "orders"}
        onValueChange={(value) => selectBookingsTab(value === "reports" ? "reports" : "orders")}
        className="gap-5"
      >
        <div className="border-b border-border">
          <TabsList variant="line" aria-label="Đơn hàng và khiếu nại" className="gap-4 p-0 group-data-horizontal/tabs:h-11">
            <TabsTrigger value="orders" className="flex-none px-1 text-sm font-semibold after:bg-primary sm:text-base">
              Đơn hàng
            </TabsTrigger>
            <TabsTrigger value="reports" className="flex-none px-1 text-sm font-semibold after:bg-primary sm:text-base">
              Lịch sử khiếu nại
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="orders" keepMounted>
          <BookingList />
        </TabsContent>
        <TabsContent value="reports">
          <MyReportsPanel />
        </TabsContent>
      </Tabs>
    </main>
  );
}

function BookingList() {
  const router = useRouter();
  const { data: currentUser } = useCurrentUser();
  const isProvider = currentUser?.role === "provider";

  const [status, setStatus] = useState<CustomerBookingTab>("all");
  const [page, setPage] = useState(1);
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(
    null,
  );
  const [cancelTarget, setCancelTarget] = useState<BookingSummaryItem | null>(
    null,
  );
  const [cancelReason, setCancelReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);

  const [reportTarget, setReportTarget] = useState<BookingSummaryItem | null>(null);

  const activeTab: CustomerBookingTab =
    isProvider && status === "unreviewed" ? "all" : status;
  const statusFilters = isProvider
    ? STATUS_FILTERS.filter((item) => item.key !== "unreviewed")
    : STATUS_FILTERS;

  const { data, isLoading, isError, refetch } = useMyBookings({
    tab: activeTab,
    page,
    limit: 10,
  });

  const { mutate: cancelBooking, isPending: isCancelling } = useCancelBooking();
  const { mutate: openConversation, isPending: isOpeningChat } =
    useCreateConversation();

  const counts = data?.counts;
  const items = data?.items ?? [];
  const totalPages = data?.totalPages ?? 1;

  // Nếu khách đang mở hộp thoại khiếu nại cho một đơn cụ thể và đơn đó vừa rời khỏi tab lọc,
  // không tự nhảy sang items[0] để tránh thao tác nhầm cho đơn khác.
  const selectedBooking = selectedBookingId
    ? (items.find((item) => item.id === selectedBookingId) ??
      (reportTarget ? null : (items[0] ?? null)))
    : (items[0] ?? null);

  const handleChangeStatus = (nextTab: CustomerBookingTab) => {
    setStatus(nextTab);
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

  const selectedCanCancel =
    selectedBooking?.lifecycle.actions.includes("CANCEL") ?? false;
  const selectedReadyForAcceptance =
    selectedBooking?.status === "IN_PROGRESS" &&
    selectedBooking.hasInspectionReport;
  const selectedNeedsReview =
    !isProvider &&
    selectedBooking?.status === "COMPLETED" &&
    selectedBooking.hasReview === false;

  return (
    <div className="space-y-5">
      <div
        role="group"
        aria-label="Lọc đơn đặt lịch theo trạng thái"
        className="flex flex-nowrap items-center gap-1.5 overflow-x-auto rounded-md border border-border bg-muted/70 p-1 sm:flex-wrap"
      >
        {statusFilters.map((item) => {
          const isActive = activeTab === item.key;
          const count = counts ? counts[item.key] : undefined;
          return (
            <button
              key={item.key}
              type="button"
              aria-pressed={isActive}
              onClick={() => handleChangeStatus(item.key)}
              className={cn(
                "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-primary",
                isActive
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-card hover:text-foreground",
              )}
            >
              <span>{item.label}</span>
              {count !== undefined && (
                <span
                  className={cn(
                    "rounded px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums",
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

      {/* Bố cục 2 cột Master-Detail (5 cột Trái : 7 cột Phải) */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* CỘT TRÁI (5 cột): DANH SÁCH THẺ ĐƠN ĐẶT LỊCH */}
        <section
          aria-label="Danh sách đơn đặt lịch"
          className="space-y-3 lg:col-span-5"
        >
          {isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }, (_, idx) => (
                <div
                  key={idx}
                  className="h-36 animate-pulse rounded-[10px] border border-border bg-card"
                />
              ))}
            </div>
          ) : isError ? (
            <div className="space-y-3 rounded-[10px] border border-destructive/30 bg-card p-8 text-center">
              <p className="text-sm font-medium text-destructive">
                Không tải được danh sách đơn đặt lịch.
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => void refetch()}
                className="h-10 rounded-md"
              >
                <RefreshCw className="size-4" />
                Thử lại
              </Button>
            </div>
          ) : items.length === 0 ? (
            <div className="space-y-4 rounded-[10px] border border-dashed border-border bg-card p-8 text-center">
              <ClipboardList className="mx-auto size-9 text-muted-foreground" />
              <div className="space-y-1">
                <h2 className="font-serif text-lg font-semibold text-foreground">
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
                className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
              >
                Tìm thợ ngay
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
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
                      "min-w-0 cursor-pointer wrap-anywhere rounded-[10px] border p-4 transition-colors",
                      isSelected
                        ? "border-primary bg-accent/30"
                        : "border-border bg-card hover:border-primary/40",
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                      <span
                        className={cn(
                          "font-mono text-xs font-semibold tabular-nums",
                          isSelected ? "text-primary" : "text-foreground",
                        )}
                      >
                        #{booking.bookingCode}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <BookingStatusBadge status={booking.status} />
                        {booking.latestPayment && (
                          <PaymentStatusBadge
                            status={booking.latestPayment.status}
                            cashUnconfirmed={isCashUnconfirmed(booking)}
                          />
                        )}
                      </div>
                    </div>

                    <div className="mt-2.5 space-y-1.5">
                      <h3 className="text-base font-semibold leading-snug text-foreground">
                        {booking.serviceTitleSnapshot}
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Thợ: {booking.provider?.displayName ?? "Chưa có thông tin"}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-sm">
                        <time
                          dateTime={booking.scheduledStartAt}
                          className="font-mono text-xs text-muted-foreground tabular-nums"
                        >
                          {formatVnDateTime(booking.scheduledStartAt)}
                        </time>
                        <span className="font-mono font-semibold text-foreground tabular-nums">
                          {formatVnd(booking.totalPrice)}
                        </span>
                      </div>

                      <LifecycleLine lifecycle={booking.lifecycle} />

                      {(readyForAcceptance || needsReview) && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {readyForAcceptance && (
                            <StatusLabel tone="attention">Đã có ảnh nghiệm thu</StatusLabel>
                          )}
                          {needsReview && (
                            <StatusLabel tone="attention">Chưa đánh giá</StatusLabel>
                          )}
                        </div>
                      )}

                      <div className="flex justify-end pt-1.5 lg:hidden">
                        <Link
                          href={`/bookings/${booking.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                        >
                          Xem chi tiết
                          <ChevronRight className="size-3.5" />
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Phân trang danh sách đơn */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between rounded-[10px] border border-border bg-card px-4 py-2.5">
              <p className="text-xs text-muted-foreground">
                Trang <strong className="font-mono text-foreground tabular-nums">{page}</strong> /{" "}
                <span className="font-mono tabular-nums">{totalPages}</span>
              </p>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="h-9 rounded-md"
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
                  className="h-9 rounded-md"
                >
                  Sau
                  <ChevronRight className="size-4" />
                </Button>
              </div>
            </div>
          )}
        </section>

        <section
          aria-label="Chi tiết đơn"
          className="space-y-6 lg:sticky lg:top-20 lg:col-span-7"
        >
          {/* TÓM TẮT CHI TIẾT ĐƠN ĐANG CHỌN */}
          {selectedBooking && (
            <div className="rounded-[10px] border border-border bg-card p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4 wrap-anywhere">
                <div className="min-w-0 space-y-1.5">
                  <p className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
                    Đơn #{selectedBooking.bookingCode}
                  </p>
                  <h2 className="font-serif text-xl font-semibold leading-snug text-foreground sm:text-2xl">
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
                    Thợ phụ trách
                  </div>
                  <div className="flex items-center gap-3">
                    <Avatar className="size-10 shrink-0 rounded-md border border-border">
                      <AvatarImage
                        src={selectedBooking.provider?.avatarUrl ?? undefined}
                        alt={selectedBooking.provider?.displayName ?? "Thợ"}
                        className="rounded-md object-cover"
                      />
                      <AvatarFallback className="rounded-md bg-muted text-xs font-semibold text-foreground">
                        {(
                          selectedBooking.provider?.displayName?.charAt(0) ||
                          "T"
                        ).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-foreground">
                        {selectedBooking.provider?.displayName ??
                          "Thợ"}
                      </p>
                      <p className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Phone className="size-3 shrink-0" />
                        <span className="font-mono tabular-nums">
                          {selectedBooking.provider?.phone || "Chưa cập nhật"}
                        </span>
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-medium text-muted-foreground">
                    Giờ hẹn và tổng chi phí
                  </div>
                  <div>
                    <p className="flex items-center gap-2 font-mono text-sm text-foreground tabular-nums">
                      <CalendarClock className="size-4 shrink-0 text-muted-foreground" />
                      <span>
                        {formatVnDateTime(selectedBooking.scheduledStartAt)}
                      </span>
                    </p>
                    <p className="mt-1 font-mono text-xl font-semibold text-primary tabular-nums">
                      {formatVnd(selectedBooking.totalPrice)}
                    </p>
                  </div>
                </div>

                <div className="space-y-1 pt-1 sm:col-span-2">
                  <div className="text-xs font-medium text-muted-foreground">
                    Địa chỉ
                  </div>
                  <p className="flex items-start gap-2 text-sm leading-relaxed wrap-anywhere text-foreground">
                    <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <span>{formatBookingAddress(selectedBooking.addressSummary)}</span>
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-5">
                {selectedNeedsReview ? (
                  <Link
                    href={`/bookings/${selectedBooking.id}#review-section`}
                    className="inline-flex h-10 items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                  >
                    <Star className="size-4 fill-current" />
                    <span>Đánh giá ngay</span>
                  </Link>
                ) : (
                  <Link
                    href={`/bookings/${selectedBooking.id}`}
                    className="inline-flex h-10 items-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                  >
                    <span>
                      {selectedReadyForAcceptance
                        ? "Nghiệm thu và hoàn tất"
                        : "Chi tiết đơn"}
                    </span>
                  </Link>
                )}

                {selectedNeedsReview && (
                  <Link
                    href={`/bookings/${selectedBooking.id}`}
                    className="inline-flex h-10 items-center rounded-md border border-border bg-card px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                  >
                    Chi tiết đơn
                  </Link>
                )}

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
                  className="h-10 rounded-md text-sm font-medium"
                >
                  {isOpeningChat ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <MessageSquare className="size-4 text-muted-foreground" />
                  )}
                  <span>Nhắn tin với thợ</span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setReportTarget(selectedBooking)}
                  className="h-10 rounded-md text-sm font-medium"
                >
                  <Flag className="size-4 text-muted-foreground" />
                  Gửi khiếu nại
                </Button>

                {selectedCanCancel && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => openCancelDialog(selectedBooking)}
                    className="h-10 rounded-md text-sm font-medium text-destructive hover:bg-destructive-subtle hover:text-destructive"
                  >
                    <XCircle className="size-4" />
                    <span>Hủy đơn đặt lịch</span>
                  </Button>
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      {reportTarget && (
        <ReportFormDialog
          open
          onOpenChange={(open) => {
            if (!open) setReportTarget(null);
          }}
          bookingId={reportTarget.id}
          bookingCode={reportTarget.bookingCode}
          reportedProviderId={reportTarget.provider?.id}
          providerName={reportTarget.provider?.displayName}
        />
      )}

      {/* Dialog hủy đơn */}
      <Dialog
        open={Boolean(cancelTarget)}
        onOpenChange={(open) => {
          if (!open && !isCancelling) setCancelTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-lg font-semibold">
              Hủy đơn đặt lịch <span className="font-mono">#{cancelTarget?.bookingCode}</span>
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
                "w-full rounded-md border bg-background px-3 py-2 text-sm text-foreground focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary/20",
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
              className="h-10 rounded-md"
            >
              Đóng
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isCancelling}
              onClick={handleConfirmCancel}
              className="h-10 rounded-md"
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
    </div>
  );
}

"use client";

import { CodAvailability } from "@/components/booking/cod-availability";

import { LifecycleLine } from "@/components/booking/booking-lifecycle";
import {
  BookingStatusBadge,
  PaymentStatusBadge,
} from "@/components/booking/booking-status-badge";
import { ProviderRadarCard } from "@/components/providers/provider-radar-card";
import { ProviderReviewsCard } from "@/components/providers/provider-reviews-card";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-time-picker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useCancelBooking } from "@/hooks/use-bookings";
import {
  useMyProviderProfile,
  useProviderRadar,
  useProviderReviews,
} from "@/hooks/use-provider";
import {
  useConfirmBooking,
  useProviderBookings,
  useRejectBooking,
  useStartBooking,
} from "@/hooks/use-provider-bookings";
import { formatBookingAddress } from "@/lib/booking-address";
import { isCashUnconfirmed } from "@/lib/payment";
import { formatVnd } from "@/lib/travel-fee";
import { cn } from "@/lib/utils";
import { formatVnDateTime } from "@/lib/vn-time";
import type {
  BookingSummaryItem,
  ProviderBookingTab,
} from "@/types/booking.types";
import {
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Eye,
  Loader2,
  MapPin,
  Phone,
  Play,
  RefreshCw,
  X,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

type ProviderViewTab = ProviderBookingTab | "reviews";

const TABS: { key: ProviderBookingTab; label: string; countKey: keyof NonNullable<ReturnType<typeof useProviderBookings>["data"]>["counts"] }[] = [
  { key: "all", label: "Tất cả", countKey: "all" },
  { key: "pending", label: "Chờ xác nhận", countKey: "pending" },
  { key: "confirmed", label: "Đã xác nhận", countKey: "confirmed" },
  { key: "in_progress", label: "Đang làm", countKey: "inProgress" },
  { key: "today", label: "Hôm nay", countKey: "today" },
  { key: "completed", label: "Hoàn thành", countKey: "completed" },
  { key: "cancelled", label: "Đã hủy / Từ chối", countKey: "cancelled" },
];

export function ProviderBookingsView() {
  const [tab, setTab] = useState<ProviderViewTab>("all");
  const [dateFilter, setDateFilter] = useState("");
  const [page, setPage] = useState(1);
  const [reviewsPage, setReviewsPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [reasonModal, setReasonModal] = useState<{
    mode: "reject" | "cancel";
    booking: BookingSummaryItem;
  } | null>(null);
  const [reasonText, setReasonText] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);

  const isReviewsTab = tab === "reviews";

  const { data, isLoading, isError, refetch } = useProviderBookings({
    tab: isReviewsTab ? "all" : tab,
    date: dateFilter || undefined,
    page,
    limit: 10,
  });

  const { data: myProfile, isLoading: myProfileLoading } = useMyProviderProfile();
  const providerId = myProfile?.profile?.id ?? "";
  const { data: radar, isLoading: radarLoading } = useProviderRadar(providerId);
  const { data: reviewsData, isLoading: reviewsLoading } = useProviderReviews(
    isReviewsTab ? providerId : "",
    { page: reviewsPage, limit: 10 },
  );

  const { mutate: confirmBooking, isPending: isConfirming } = useConfirmBooking();
  const { mutate: rejectBooking, isPending: isRejecting } = useRejectBooking();
  const { mutate: startBooking, isPending: isStarting } = useStartBooking();
  const { mutate: cancelBooking, isPending: isCancelling } = useCancelBooking();

  const isReasonSubmitting = isRejecting || isCancelling;

  const handleConfirm = (id: string) => {
    setBusyId(id);
    confirmBooking(id, { onSettled: () => setBusyId(null) });
  };

  const handleStart = (id: string) => {
    setBusyId(id);
    startBooking(id, { onSettled: () => setBusyId(null) });
  };

  const openReasonModal = (
    mode: "reject" | "cancel",
    booking: BookingSummaryItem,
  ) => {
    setReasonModal({ mode, booking });
    setReasonText("");
    setReasonError(null);
  };

  const handleReasonSubmit = () => {
    if (!reasonModal) return;
    const trimmed = reasonText.trim();
    if (!trimmed) {
      setReasonError("Vui lòng nhập lý do thực hiện thao tác này");
      return;
    }

    const onSuccess = () => {
      setReasonModal(null);
      setReasonText("");
      setReasonError(null);
    };

    if (reasonModal.mode === "reject") {
      rejectBooking({ id: reasonModal.booking.id, reason: trimmed }, { onSuccess });
    } else {
      cancelBooking({ id: reasonModal.booking.id, reason: trimmed }, { onSuccess });
    }
  };

  const items = data?.items ?? [];
  const counts = data?.counts;
  const totalPages = data?.totalPages ?? 1;

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Đơn đặt lịch
          </h1>
        </div>

        {!isReviewsTab && (
          <div className="flex items-center gap-2">
            <Label htmlFor="provider-booking-date" className="whitespace-nowrap text-xs text-muted-foreground">
              Lọc ngày:
            </Label>
            <DatePicker
              id="provider-booking-date"
              value={dateFilter}
              placeholder="Chọn ngày"
              onChange={(value) => {
                setDateFilter(value);
                setPage(1);
              }}
              className="h-10 w-44"
            />
            {dateFilter && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => {
                  setDateFilter("");
                  setPage(1);
                }}
                aria-label="Xóa lọc ngày"
                className="size-10 rounded-md"
              >
                <X className="size-4" />
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Tabs lọc */}
      <div
        role="tablist"
        aria-label="Bộ lọc trạng thái đơn đặt lịch"
        className="flex flex-nowrap items-center gap-1 overflow-x-auto rounded-md border border-border bg-muted/70 p-1 sm:flex-wrap"
      >
        {TABS.map((item) => {
          const isActive = tab === item.key;
          const count = counts ? counts[item.countKey] : undefined;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => {
                setTab(item.key);
                setPage(1);
              }}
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
                    "rounded px-1.5 py-0.5 font-mono text-[11px] font-medium leading-none tabular-nums",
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
        <button
          type="button"
          role="tab"
          aria-selected={isReviewsTab}
          onClick={() => {
            setTab("reviews");
            setReviewsPage(1);
          }}
          className={cn(
            "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-primary",
            isReviewsTab
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:bg-card hover:text-foreground",
          )}
        >
          <span>Đánh giá của khách hàng</span>
          {radar?.reviewCount !== undefined && (
            <span
              className={cn(
                "rounded px-1.5 py-0.5 font-mono text-[11px] font-medium leading-none tabular-nums",
                isReviewsTab
                  ? "bg-primary-foreground/20 text-primary-foreground"
                  : "bg-card text-muted-foreground",
              )}
            >
              {radar.reviewCount}
            </span>
          )}
        </button>
      </div>

      {/* Nội dung tab Đánh giá hoặc Danh sách đơn */}
      {isReviewsTab ? (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <section className="lg:col-span-5">
            <ProviderRadarCard
              radar={radar}
              isLoading={myProfileLoading || radarLoading}
            />
          </section>
          <section className="lg:col-span-7">
            <ProviderReviewsCard
              data={reviewsData}
              isLoading={myProfileLoading || reviewsLoading}
              page={reviewsPage}
              onPageChange={setReviewsPage}
              getBookingDetailHref={(review) =>
                review.bookingId
                  ? `/provider/bookings/${review.bookingId}`
                  : null
              }
            />
          </section>
        </div>
      ) : isLoading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }, (_, i) => (
            <div
              key={i}
              className="h-44 animate-pulse rounded-[10px] border border-border bg-card"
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
        <div className="space-y-3 rounded-[10px] border border-dashed border-border bg-card p-10 text-center">
          <ClipboardList className="mx-auto size-9 text-muted-foreground" />
          <div className="space-y-1">
            <h2 className="font-serif text-lg font-semibold text-foreground">
              Không tìm thấy đơn đặt lịch nào
            </h2>
            <p className="text-sm text-muted-foreground">
              Thử chuyển sang tab khác hoặc xóa bộ lọc ngày để xem thêm đơn.
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((booking) => {
            const isRowConfirming = busyId === booking.id && isConfirming;
            const isRowStarting = busyId === booking.id && isStarting;
            const canCancel = booking.lifecycle.actions.includes("CANCEL");

            return (
              <article
                key={booking.id}
                className="wrap-anywhere space-y-4 rounded-[10px] border border-border bg-card p-5 sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                  <div className="min-w-0 grow basis-56 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <span className="font-mono text-xs font-semibold text-muted-foreground tabular-nums">
                        #{booking.bookingCode}
                      </span>
                      <BookingStatusBadge status={booking.status} />
                      {booking.latestPayment && (
                        <PaymentStatusBadge
                          status={booking.latestPayment.status}
                          cashUnconfirmed={isCashUnconfirmed(booking)}
                        />
                      )}
                    </div>
                    <h2 className="font-serif text-lg font-semibold text-foreground">
                      {booking.serviceTitleSnapshot}
                    </h2>
                  </div>

                  <div className="text-left sm:text-right">
                    <p className="text-xs text-muted-foreground">Tổng tiền đơn</p>
                    <p className="font-mono text-xl font-semibold text-foreground tabular-nums">
                      {formatVnd(booking.totalPrice)}
                    </p>
                    {booking.commissionBreakdown && (
                      <p className="mt-1 font-mono text-sm font-medium text-primary tabular-nums">
                        Dự kiến nhận:{" "}
                        {formatVnd(booking.commissionBreakdown.estimatedNetIncome)}
                      </p>
                    )}
                  </div>
                </div>

                <LifecycleLine lifecycle={booking.lifecycle} className="text-sm" />
                <CodAvailability fee={booking.commissionBreakdown} />
                {booking.commissionBreakdown && (
                  <div className="flex flex-wrap gap-x-6 gap-y-1.5 text-sm text-muted-foreground">
                    <span>
                      Tiền công:{" "}
                      <strong className="font-mono text-foreground tabular-nums">
                        {formatVnd(booking.commissionBreakdown.serviceSubtotal)}
                      </strong>
                    </span>
                    <span>
                      Phụ phí di chuyển &amp; vật tư:{" "}
                      <strong className="font-mono text-foreground tabular-nums">
                        {formatVnd(
                          booking.commissionBreakdown.distanceFee +
                            booking.commissionBreakdown.extraMaterialsTotal,
                        )}
                      </strong>
                    </span>
                    <span>
                      Hoa hồng (<span className="font-mono tabular-nums">{booking.commissionBreakdown.commissionRate}%</span>):{" "}
                      <strong className="font-mono text-destructive tabular-nums">
                        -{formatVnd(booking.commissionBreakdown.estimatedCommission)}
                      </strong>
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <p className="text-xs text-muted-foreground">Khách</p>
                    <p className="font-semibold text-foreground">
                      {booking.customer.name}
                    </p>
                    <p className="flex items-center gap-2 font-mono text-sm text-muted-foreground tabular-nums">
                      <Phone className="size-3.5" />
                      {booking.addressSummary.phone}
                    </p>
                  </div>

                  <div className="space-y-1.5 text-muted-foreground">
                    <p className="flex items-center gap-2 font-mono font-medium text-foreground tabular-nums">
                      <CalendarClock className="size-4 shrink-0 text-muted-foreground" />
                      {formatVnDateTime(booking.scheduledStartAt)}
                    </p>
                    <p className="flex items-start gap-2 leading-relaxed">
                      <MapPin className="mt-1 size-4 shrink-0" />
                      <span>
                        {formatBookingAddress(booking.addressSummary)}
                        <span className="whitespace-nowrap font-mono tabular-nums"> — {booking.addressSummary.distanceKm} km</span>
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
                  <Link
                    href={`/provider/bookings/${booking.id}`}
                    className="inline-flex h-10 items-center gap-1.5 rounded-md border border-border bg-card px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                  >
                    <Eye className="size-4 text-muted-foreground" />
                    Chi tiết
                  </Link>

                  {booking.status === "PENDING" && (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => openReasonModal("reject", booking)}
                        className="h-10 rounded-md border-destructive/40 text-destructive hover:bg-destructive-subtle hover:text-destructive"
                      >
                        Từ chối
                      </Button>
                      <Button
                        type="button"
                        disabled={isRowConfirming || !!booking.commissionBreakdown?.cod?.missing}
                        onClick={() => handleConfirm(booking.id)}
                        className="h-10 rounded-md"
                      >
                        {isRowConfirming ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <CheckCircle2 className="size-4" />
                        )}
                        Nhận đơn
                      </Button>
                    </>
                  )}

                  {booking.status === "CONFIRMED" && (
                    <>
                      {canCancel && (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => openReasonModal("cancel", booking)}
                          className="h-10 rounded-md border-destructive/40 text-destructive hover:bg-destructive-subtle hover:text-destructive"
                        >
                          Hủy đơn
                        </Button>
                      )}
                      <Button
                        type="button"
                        disabled={isRowStarting || !booking.lifecycle.actions.includes("START")}
                        onClick={() => handleStart(booking.id)}
                        className="h-10 rounded-md"
                      >
                        {isRowStarting ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <Play className="size-4" />
                        )}
                        Bắt đầu làm
                      </Button>
                    </>
                  )}

                  {booking.status === "IN_PROGRESS" && (
                    <Link
                      href={`/provider/inspections/${booking.id}`}
                      className="inline-flex h-10 items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                    >
                      <ClipboardCheck className="size-4" />
                      {booking.hasInspectionReport
                        ? "Sửa biên bản nghiệm thu"
                        : "Nộp biên bản nghiệm thu"}
                    </Link>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {!isReviewsTab && totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-border pt-4">
          <p className="text-sm text-muted-foreground">
            Trang <strong className="font-mono text-foreground tabular-nums">{page}</strong> / <span className="font-mono tabular-nums">{totalPages}</span>
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="h-10 rounded-md"
            >
              <ChevronLeft className="size-4" />
              Trước
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="h-10 rounded-md"
            >
              Sau
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
      )}

      <Dialog
        open={Boolean(reasonModal)}
        onOpenChange={(open) => {
          if (!open && !isReasonSubmitting) setReasonModal(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-lg font-semibold">
              {reasonModal?.mode === "reject"
                ? `Từ chối đơn #${reasonModal.booking.bookingCode}`
                : `Hủy đơn #${reasonModal?.booking.bookingCode}`}
            </DialogTitle>
            <DialogDescription>
              Vui lòng nhập lý do rõ ràng để khách hàng nắm được và giải phóng khung giờ hẹn.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="provider-booking-reason">Lý do *</Label>
            <textarea
              id="provider-booking-reason"
              rows={3}
              maxLength={500}
              value={reasonText}
              onChange={(e) => {
                setReasonText(e.target.value);
                if (reasonError) setReasonError(null);
              }}
              placeholder="Nhập lý do cụ thể..."
              className={cn(
                "w-full rounded-md border bg-background px-3 py-2 text-sm text-foreground focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary/20",
                reasonError ? "border-destructive" : "border-input",
              )}
            />
            {reasonError && (
              <p className="text-xs font-medium text-destructive">{reasonError}</p>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isReasonSubmitting}
              onClick={() => setReasonModal(null)}
              className="h-10 rounded-md"
            >
              Đóng
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isReasonSubmitting}
              onClick={handleReasonSubmit}
              className="h-10 rounded-md"
            >
              {isReasonSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Đang xử lý...
                </>
              ) : reasonModal?.mode === "reject" ? (
                "Xác nhận từ chối"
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

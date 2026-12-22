"use client";

import { CodAvailability } from "@/components/booking/cod-availability";

import { BookingStatusBadge } from "@/components/booking/booking-status-badge";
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
import { useMyProviderProfile } from "@/hooks/use-provider";
import {
  useConfirmBooking,
  useProviderBookings,
  useProviderWallet,
  useRejectBooking,
  useStartBooking,
} from "@/hooks/use-provider-bookings";
import { formatBookingAddress } from "@/lib/booking-address";
import { formatVnd } from "@/lib/travel-fee";
import { cn } from "@/lib/utils";
import { formatVnDateTime } from "@/lib/vn-time";
import type { BookingSummaryItem } from "@/types/booking.types";
import {
  ArrowRight,
  ClipboardCheck,
  Loader2,
  Play,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

function AppointmentSummary({ item, today = false }: { item: BookingSummaryItem; today?: boolean }) {
  return (
    <div className="space-y-3 wrap-anywhere">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="min-w-0 basis-48 grow text-base font-semibold leading-snug">
          <Link href={`/provider/bookings/${item.id}`} className="hover:underline">
            {item.serviceTitleSnapshot}
          </Link>
        </h3>
        <span className="text-base font-semibold tabular-nums">{formatVnd(item.totalPrice)}</span>
      </div>
      <div className="space-y-2 text-sm leading-relaxed">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <time dateTime={item.scheduledStartAt} className="font-medium tabular-nums">
            {formatVnDateTime(item.scheduledStartAt)}
          </time>
          {today && <BookingStatusBadge status={item.status} />}
        </div>
        <p className="text-muted-foreground">
          {formatBookingAddress(item.addressSummary)}
          {!today && <span className="whitespace-nowrap"> · {item.addressSummary.distanceKm} km</span>}
        </p>
        <p>
          <span className="text-muted-foreground">Khách</span> {item.customer.name}
          {today && item.addressSummary.phone && (
            <span className="text-muted-foreground"> · {item.addressSummary.phone}</span>
          )}
        </p>
      </div>
    </div>
  );
}

export function ProviderDashboardView() {
  const { data: myProfile } = useMyProviderProfile();
  const isApproved = myProfile?.status === "APPROVED";

  const {
    data: pendingData,
    isLoading: pendingLoading,
    isError: pendingError,
    refetch: refetchPending,
  } = useProviderBookings({ tab: "pending", page: 1, limit: 10 }, isApproved);

  const {
    data: todayData,
    isLoading: todayLoading,
    isError: todayError,
    refetch: refetchToday,
  } = useProviderBookings({ tab: "today", page: 1, limit: 10 }, isApproved);

  const { data: walletData, isLoading: walletLoading } = useProviderWallet({
    page: 1,
    limit: 5,
  });

  const { mutate: confirmBooking, isPending: isConfirming } = useConfirmBooking();
  const { mutate: rejectBooking, isPending: isRejecting } = useRejectBooking();
  const { mutate: startBooking, isPending: isStarting } = useStartBooking();

  const [activeActionId, setActiveActionId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<BookingSummaryItem | null>(
    null,
  );
  const [rejectReason, setRejectReason] = useState("");
  const [rejectError, setRejectError] = useState<string | null>(null);

  const pendingItems = pendingData?.items ?? [];
  const todayItems = todayData?.items ?? [];
  const counts = pendingData?.counts ?? todayData?.counts;

  const handleConfirm = (id: string) => {
    setActiveActionId(id);
    confirmBooking(id, {
      onSettled: () => setActiveActionId(null),
    });
  };

  const handleStart = (id: string) => {
    setActiveActionId(id);
    startBooking(id, {
      onSettled: () => setActiveActionId(null),
    });
  };

  const handleRejectSubmit = () => {
    if (!rejectTarget) return;
    const trimmed = rejectReason.trim();
    if (!trimmed) {
      setRejectError("Vui lòng nhập lý do từ chối đơn");
      return;
    }

    rejectBooking(
      { id: rejectTarget.id, reason: trimmed },
      {
        onSuccess: () => {
          setRejectTarget(null);
          setRejectReason("");
          setRejectError(null);
        },
      },
    );
  };

  return (
    <div className="max-w-7xl w-full mx-auto px-4 sm:px-8 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold sm:text-3xl">Tổng quan</h1>
        <Link
          href="/provider/bookings"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-medium hover:bg-muted"
        >
          Tất cả đơn
          <ArrowRight className="size-4" />
        </Link>
      </div>

      {/* 3 KPI Cards có phân cấp trọng tâm */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
        <div className="min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5 md:col-span-5 flex flex-col gap-2">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-sm font-medium">
              Đơn chờ xác nhận
            </span>
          </div>
          <div>
            {pendingLoading ? (
              <div className="h-9 w-24 animate-pulse rounded bg-muted" />
            ) : (
              <div className="text-2xl font-semibold tabular-nums">
                {counts?.pending ?? 0} đơn
              </div>
            )}
          </div>
        </div>

        <div className="min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5 md:col-span-3 flex flex-col gap-2">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-sm font-medium">
              Lịch hẹn hôm nay
            </span>
          </div>
          <div>
            {todayLoading ? (
              <div className="h-8 w-20 animate-pulse rounded bg-muted" />
            ) : (
              <div className="text-2xl font-semibold tabular-nums">
                {counts?.today ?? 0} ca
              </div>
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              {counts?.inProgress ?? 0} đang thực hiện
            </p>
          </div>
        </div>

        <Link
          href="/provider/wallet"
          className="min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5 md:col-span-4 flex flex-col gap-2 hover:border-primary/40 transition-colors"
        >
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-sm font-medium">
              Doanh thu tháng này
            </span>
          </div>
          <div>
            {walletLoading ? (
              <div className="h-8 w-36 animate-pulse rounded bg-muted" />
            ) : (
              <div className="text-2xl font-semibold tabular-nums wrap-anywhere">
                {formatVnd(walletData?.summary.completedThisMonth ?? 0)}
              </div>
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              {walletData?.summary.completedCountThisMonth ?? 0} đơn đã nghiệm thu
            </p>
          </div>
        </Link>
      </div>

      {/* 2 khối công việc chính */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Khối 1: Yêu cầu mới */}
        <section className="min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5 space-y-4 lg:col-span-6">
          <h2 className="text-lg font-semibold">Yêu cầu chờ xác nhận</h2>

          {pendingLoading ? (
            <div className="space-y-3">
              <div className="h-28 animate-pulse rounded-xl bg-muted" />
              <div className="h-28 animate-pulse rounded-xl bg-muted" />
            </div>
          ) : pendingError ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 flex items-center justify-between gap-3">
              <p className="text-sm text-destructive">
                Không tải được yêu cầu đặt lịch mới.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void refetchPending()}
              >
                <RefreshCw className="size-3.5" />
                Thử lại
              </Button>
            </div>
          ) : pendingItems.length === 0 ? (
            <p className="border-t pt-5 text-sm text-muted-foreground">Không có đơn chờ xác nhận</p>
          ) : (
            <div className="space-y-5">
              {pendingItems.map((item) => {
                const isRowBusy = activeActionId === item.id && isConfirming;
                return (
                  <article key={item.id} className="space-y-4 border-t pt-5">
                    <AppointmentSummary item={item} />
                    <CodAvailability fee={item.commissionBreakdown} summary />
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/provider/bookings/${item.id}`}
                        className="mr-auto inline-flex min-h-11 items-center text-sm font-medium hover:underline"
                      >
                        Chi tiết
                      </Link>
                      <Button
                        type="button"
                        variant="destructive"
                        disabled={isRowBusy}
                        onClick={() => {
                          setRejectTarget(item);
                          setRejectReason("");
                          setRejectError(null);
                        }}
                        className="min-h-[44px]"
                      >
                        Từ chối
                      </Button>
                      <Button
                        type="button"
                        disabled={isRowBusy || !!item.commissionBreakdown?.cod?.missing}
                        onClick={() => handleConfirm(item.id)}
                        className="min-h-[44px]"
                      >
                        {isRowBusy && <Loader2 className="size-4 animate-spin" />}
                        Nhận đơn
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Khối 2: Lịch hôm nay */}
        <section className="min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5 space-y-4 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Lịch hôm nay</h2>
            <Link
              href="/provider/inspections"
              className="text-sm font-medium text-primary hover:underline"
            >
              Chờ nghiệm thu
            </Link>
          </div>

          {todayLoading ? (
            <div className="space-y-3">
              <div className="h-28 animate-pulse rounded-xl bg-muted" />
              <div className="h-28 animate-pulse rounded-xl bg-muted" />
            </div>
          ) : todayError ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 flex items-center justify-between gap-3">
              <p className="text-sm text-destructive">
                Không tải được lịch làm việc hôm nay.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void refetchToday()}
              >
                <RefreshCw className="size-3.5" />
                Thử lại
              </Button>
            </div>
          ) : todayItems.length === 0 ? (
            <p className="border-t pt-5 text-sm text-muted-foreground">Hôm nay chưa có lịch hẹn</p>
          ) : (
            <div className="space-y-5">
              {todayItems.map((item) => {
                const isRowBusy = activeActionId === item.id && isStarting;
                return (
                  <article key={item.id} className="space-y-4 border-t pt-5">
                    <AppointmentSummary item={item} today />
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/provider/bookings/${item.id}`}
                        className="mr-auto inline-flex min-h-11 items-center text-sm font-medium hover:underline"
                      >
                        Chi tiết
                      </Link>

                      {item.status === "CONFIRMED" && (
                        <Button
                          type="button"
                          disabled={isRowBusy}
                          onClick={() => handleStart(item.id)}
                          className="min-h-[44px]"
                        >
                          {isRowBusy ? (
                            <Loader2 className="size-4 animate-spin" />
                          ) : (
                            <Play className="size-4" />
                          )}
                          Bắt đầu làm
                        </Button>
                      )}

                      {item.status === "IN_PROGRESS" && (
                        <Link
                          href={`/provider/inspections/${item.id}`}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 transition-colors"
                        >
                          <ClipboardCheck className="size-4" />
                          {item.hasInspectionReport
                            ? "Sửa biên bản nghiệm thu"
                            : "Biên bản nghiệm thu"}
                        </Link>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Dialog từ chối đơn */}
      <Dialog
        open={Boolean(rejectTarget)}
        onOpenChange={(open) => {
          if (!open && !isRejecting) setRejectTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Từ chối đơn #{rejectTarget?.bookingCode}
            </DialogTitle>
            <DialogDescription>
              Khung giờ sẽ tự động mở lại ngay sau khi bạn từ chối. Vui lòng nhập lý do rõ ràng cho khách hàng.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="dashboard-reject-reason">Lý do từ chối *</Label>
            <textarea
              id="dashboard-reject-reason"
              rows={3}
              maxLength={500}
              value={rejectReason}
              onChange={(e) => {
                setRejectReason(e.target.value);
                if (rejectError) setRejectError(null);
              }}
              placeholder="Ví dụ: Đã có lịch sửa chữa đột xuất ngoài khu vực vào khung giờ này..."
              className={cn(
                "w-full rounded-xl border bg-background px-3 py-2 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none",
                rejectError ? "border-destructive" : "border-input",
              )}
            />
            {rejectError && (
              <p className="text-xs font-medium text-destructive">{rejectError}</p>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isRejecting}
              onClick={() => setRejectTarget(null)}
              className="min-h-[44px]"
            >
              Đóng
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isRejecting}
              onClick={handleRejectSubmit}
              className="min-h-[44px]"
            >
              {isRejecting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Đang từ chối...
                </>
              ) : (
                "Xác nhận từ chối"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

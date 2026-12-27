"use client";

import { LifecycleLine } from "@/components/booking/booking-lifecycle";
import { StatusLabel } from "@/components/ui/status-label";
import { Button } from "@/components/ui/button";
import { useProviderBookings } from "@/hooks/use-provider-bookings";
import { formatVnd } from "@/lib/travel-fee";
import { formatVnDateTime } from "@/lib/vn-time";
import {
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  MapPin,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";

export function InspectionListView() {
  const { data, isLoading, isError, refetch } = useProviderBookings({
    tab: "in_progress",
    page: 1,
    limit: 50,
  });

  const items = data?.items ?? [];

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Nghiệm thu công việc
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Tải ảnh trước và sau khi làm để gửi biên bản cho khách.
          </p>
        </div>
        <Link
          href="/provider/bookings"
          className="text-sm font-medium text-primary hover:underline"
        >
          Xem toàn bộ đơn hàng
        </Link>
      </div>

      {isLoading ? (
        <div className="space-y-4">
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
            Không tải được danh sách công việc đang thực hiện.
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
          <CheckCircle2 className="mx-auto size-9 text-primary" />
          <div className="space-y-1">
            <h2 className="font-serif text-lg font-semibold text-foreground">
              Hiện chưa có công việc nào đang thực hiện
            </h2>
            <p className="text-sm text-muted-foreground">
              Hãy vào mục Đơn đặt lịch và bấm &quot;Bắt đầu làm&quot; với đơn đã xác nhận khi bạn có mặt tại nhà khách.
            </p>
          </div>
          <Link
            href="/provider/bookings"
            className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Đi tới Đơn đặt lịch
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((booking) => (
            <article
              key={booking.id}
              className="flex flex-col gap-4 rounded-[10px] border border-border bg-card p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6"
            >
              <div className="min-w-0 wrap-anywhere space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-muted-foreground tabular-nums">
                    #{booking.bookingCode}
                  </span>
                  <StatusLabel tone="attention">
                    {booking.hasInspectionReport ? "Đã gửi — Chờ khách duyệt" : "Chưa nộp biên bản"}
                  </StatusLabel>
                </div>

                <h2 className="font-serif text-lg font-semibold text-foreground">
                  {booking.serviceTitleSnapshot}
                </h2>
                <LifecycleLine lifecycle={booking.lifecycle} />

                <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
                  <span>
                    Khách:{" "}
                    <strong className="text-foreground">
                      {booking.customer.name}
                    </strong>
                  </span>
                  <span className="flex items-center gap-1 font-mono tabular-nums">
                    <CalendarClock className="size-4 shrink-0" />
                    {formatVnDateTime(booking.scheduledStartAt)}
                  </span>
                  <span className="flex items-center gap-1">
                    <MapPin className="size-4 shrink-0" />
                    {booking.addressSummary.ward}, {booking.addressSummary.city}
                  </span>
                </div>
              </div>

              <div className="flex shrink-0 flex-col gap-2 sm:items-end">
                <span className="font-mono text-lg font-semibold text-foreground tabular-nums">
                  {formatVnd(booking.totalPrice)}
                </span>
                <Link
                  href={`/provider/inspections/${booking.id}`}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  <ClipboardCheck className="size-4" />
                  {booking.hasInspectionReport
                    ? "Cập nhật biên bản"
                    : "Lập biên bản nghiệm thu"}
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

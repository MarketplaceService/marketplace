"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { invalidateBookingData } from "@/hooks/use-booking-live-sync";
import { useCompleteBooking, useConfirmCash, useReportWork } from "@/hooks/use-bookings";
import { formatVnd } from "@/lib/travel-fee";
import { cn } from "@/lib/utils";
import { formatVnDateTime } from "@/lib/vn-time";
import type { BookingDetail, BookingLifecycle } from "@/types/booking.types";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Hourglass, Loader2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

const MINUTE = 60_000;
/** setTimeout chỉ nhận tối đa khoảng 24,8 ngày; mốc xa hơn chờ lần tải sau */
const MAX_TIMER_MS = 24 * 60 * MINUTE;

const WAITING_LABELS: Record<NonNullable<BookingLifecycle["waitingFor"]>, string> = {
  CUSTOMER: "Khách",
  PROVIDER: "Thợ",
  BOTH: "Khách và thợ",
  ADMIN: "Quản trị viên",
  SYSTEM: "Hệ thống",
};

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

function remainingText(deadline: string, now: number): string {
  const minutes = Math.ceil((new Date(deadline).getTime() - now) / MINUTE);
  if (minutes <= 0) return "đã tới hạn";
  if (minutes < 60) return `còn ${minutes} phút`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) {
    return `còn ${hours} giờ${minutes % 60 ? ` ${minutes % 60} phút` : ""}`;
  }
  return `còn ${Math.floor(hours / 24)} ngày`;
}

/** Hạn theo giờ Việt Nam kèm thời gian còn lại */
export function DeadlineText({ value }: { value: string }) {
  const now = useNow();
  return (
    <span className="tabular-nums">
      {formatVnDateTime(value)} ({remainingText(value, now)})
    </span>
  );
}

/** Trên danh sách: đang chờ ai, tới khi nào, hết hạn thì sao. Hiện hẳn ra vì điện thoại không rê chuột được */
export function LifecycleLine({
  lifecycle,
  className,
}: {
  lifecycle: BookingLifecycle | undefined;
  className?: string;
}) {
  if (!lifecycle || !lifecycle.waitingFor) return null;
  return (
    <div
      className={cn(
        "flex items-start gap-1.5 text-xs",
        lifecycle.overdue ? "font-medium text-destructive" : "text-muted-foreground",
        className,
      )}
    >
      <Hourglass className="mt-0.5 size-3.5 shrink-0" />
      <div className="min-w-0 space-y-0.5">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="font-medium text-foreground">{lifecycle.title}</span>
          <span>Đang chờ: {WAITING_LABELS[lifecycle.waitingFor]}</span>
          {lifecycle.deadlineAt && (
            <span>
              Hạn <DeadlineText value={lifecycle.deadlineAt} />
            </span>
          )}
        </p>
        {lifecycle.onExpiry && (
          <p className="font-normal text-muted-foreground">Khi hết hạn: {lifecycle.onExpiry}</p>
        )}
      </div>
    </div>
  );
}

/** Tới mốc thời gian thì tải lại đơn: các bước đổi theo giờ mà dữ liệu đơn không đổi */
export function useRefreshAt(marks: (string | null)[]) {
  const queryClient = useQueryClient();
  const key = marks.join("|");
  useEffect(() => {
    const timers = key
      .split("|")
      .filter(Boolean)
      .map((mark) => new Date(mark).getTime() - Date.now())
      .filter((delay) => delay > 0 && delay < MAX_TIMER_MS)
      .map((delay) =>
        window.setTimeout(() => void invalidateBookingData(queryClient), delay + 1_000),
      );
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [key, queryClient]);
}

type ConfirmMode = "complete" | "cash" | "refute";

/** Khung đầu trang chi tiết: bước hiện tại, hạn, điều xảy ra khi hết hạn và các xác nhận theo thời hạn */
export function BookingLifecyclePanel({
  booking,
  isCustomer,
  isAdmin,
}: {
  booking: BookingDetail;
  isCustomer: boolean;
  isAdmin: boolean;
}) {
  const { lifecycle, directCash } = booking;
  const [mode, setMode] = useState<ConfirmMode | null>(null);
  const report = useReportWork();
  const complete = useCompleteBooking();
  const cash = useConfirmCash();
  useRefreshAt([lifecycle.deadlineAt, booking.scheduledStartAt]);

  const can = (action: BookingLifecycle["actions"][number]) =>
    lifecycle.actions.includes(action);
  const busy = report.isPending || complete.isPending || cash.isPending;
  const close = { onSuccess: () => setMode(null) };
  const cashOpen = directCash.status === "UNCONFIRMED" && booking.status === "COMPLETED";

  const dialogs: Record<
    ConfirmMode,
    { title: string; body: string; confirm: string; run: () => void }
  > = {
    complete: {
      title: "Xác nhận đã làm xong dù chưa có ảnh",
      body: `Thợ chưa nộp đủ ảnh Trước/Sau. Nếu xác nhận, đơn hoàn tất với tổng tiền ${formatVnd(booking.totalPrice)} và bạn sẽ không có ảnh nghiệm thu để đối chiếu khi khiếu nại. Lịch sử đơn ghi rõ bạn đã xác nhận.`,
      confirm: "Xác nhận đã làm xong",
      run: () =>
        complete.mutate(
          {
            id: booking.id,
            expectedTotal: booking.totalPrice,
            acknowledgeMissingPhotos: true,
          },
          close,
        ),
    },
    cash: {
      title: "Xác nhận đã thu đủ tiền",
      body: `Bạn xác nhận khách đã trả trực tiếp đủ ${formatVnd(directCash.amount)}. Hệ thống lưu người, thời điểm và số tiền xác nhận.`,
      confirm: "Đã thu đủ tiền",
      run: () => cash.mutate({ id: booking.id, amount: directCash.amount }, close),
    },
    refute: {
      title: isCustomer ? "Báo thợ không làm việc" : "Báo không thực hiện công việc",
      body: "Hai bên đang báo khác nhau. Đơn tạm dừng các bước tự động và chuyển quản trị viên xác minh trong 48 giờ.",
      confirm: "Gửi xác minh",
      run: () => report.mutate({ id: booking.id, working: false }, close),
    },
  };
  const dialog = mode ? dialogs[mode] : null;

  // Đơn đã có kết quả và không còn việc gì: thanh tiến trình phía trên đã đủ
  if (!lifecycle.waitingFor && lifecycle.actions.length === 0 && !cashOpen) return null;

  return (
    <section
      aria-label="Bước hiện tại của đơn"
      className={cn(
        "space-y-3 rounded-[10px] border p-5",
        lifecycle.overdue
          ? "border-destructive/35 bg-destructive-subtle/40"
          : "border-border bg-card",
      )}
    >
      <div className="space-y-1.5">
        <h2 className="flex items-start gap-2 font-serif text-base font-semibold text-foreground">
          <Hourglass className="mt-0.5 size-4 shrink-0 text-primary" />
          {lifecycle.title}
        </h2>
        {lifecycle.waitingFor && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-muted-foreground">
            <span>
              Đang chờ:{" "}
              <strong className="text-foreground">{WAITING_LABELS[lifecycle.waitingFor]}</strong>
            </span>
            {lifecycle.deadlineAt && (
              <span>
                Hạn:{" "}
                <strong className="font-mono text-foreground tabular-nums">
                  <DeadlineText value={lifecycle.deadlineAt} />
                </strong>
              </span>
            )}
          </p>
        )}
        {lifecycle.onExpiry && (
          <p className="text-sm text-muted-foreground">Khi hết hạn: {lifecycle.onExpiry}</p>
        )}
      </div>

      {cashOpen && (
        <p className="flex items-start gap-2 rounded-md bg-warning-subtle px-3 py-2 text-sm font-medium text-warning">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>
            Tiền mặt chưa được xác nhận:{" "}
            <span className="font-mono tabular-nums">{formatVnd(directCash.amount)}</span>
          </span>
        </p>
      )}

      <div className="flex flex-wrap gap-2 empty:hidden">
        {can("REPORT_WORKING") && (
          <Button
            type="button"
            disabled={busy}
            onClick={() => report.mutate({ id: booking.id, working: true })}
            className="min-h-[44px]"
          >
            {report.isPending && <Loader2 className="size-4 animate-spin" />}
            Thợ đang làm
          </Button>
        )}
        {can("COMPLETE_WITHOUT_PHOTOS") && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => setMode("complete")}
            className="min-h-[44px]"
          >
            Đã làm xong dù chưa có ảnh
          </Button>
        )}
        {can("CONFIRM_CASH") && (
          <Button
            type="button"
            disabled={busy}
            onClick={() => setMode("cash")}
            className="min-h-[44px]"
          >
            Đã thu đủ tiền ({formatVnd(directCash.amount)})
          </Button>
        )}
        {can("REFUTE_WORKING") && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => setMode("refute")}
            className="min-h-[44px] text-destructive hover:text-destructive"
          >
            {isCustomer ? "Thợ không làm việc" : "Tôi không thực hiện công việc này"}
          </Button>
        )}
        {isAdmin && lifecycle.step === "VERIFYING" && (
          <>
            <AdminLink href="/admin/cases">Hồ sơ xác minh</AdminLink>
            <AdminLink href="/admin/disputes">Khiếu nại</AdminLink>
          </>
        )}
        {isAdmin && lifecycle.step === "AWAIT_REFUND" && (
          <AdminLink href="/admin/refunds">Xét duyệt hoàn tiền</AdminLink>
        )}
        {isAdmin && can("SETTLE") && (
          <AdminLink href="/admin/settlements">Quyết toán cho thợ</AdminLink>
        )}
      </div>

      <Dialog
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setMode(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-lg">{dialog?.title}</DialogTitle>
            <DialogDescription>{dialog?.body}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setMode(null)}
              className="min-h-[44px]"
            >
              Đóng
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={() => dialog?.run()}
              className="min-h-[44px]"
            >
              {busy && <Loader2 className="size-4 animate-spin" />}
              {dialog?.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function AdminLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-[44px] items-center rounded-lg border border-border bg-background px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted"
    >
      {children}
    </Link>
  );
}

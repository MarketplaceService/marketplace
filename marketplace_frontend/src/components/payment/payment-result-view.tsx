"use client";

import { StatusLabel, type StatusTone } from "@/components/ui/status-label";
import { Button } from "@/components/ui/button";
import {
  usePaymentMethods,
  usePaymentStatus,
  useRetryPayment,
  useSyncPayment,
} from "@/hooks/use-payment";
import { canRetryPayment, isPaymentPending } from "@/lib/payment";
import { useRealtimeConnectionStatus } from "@/lib/realtime/realtime-socket";
import { formatVnd } from "@/lib/travel-fee";
import { formatVnDateTime } from "@/lib/vn-time";
import { Banknote, Loader2, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

// Khách vừa từ PayOS quay về: giữ bước xác minh với cổng thanh toán (phòng khi webhook đến chậm/không tới máy local).
// Khi socket `/realtime` đã kết nối thì giãn nhịp xác minh để tránh hỏi dày.
const AUTO_SYNC_INTERVAL_CONNECTED_MS = 15_000;
const AUTO_SYNC_INTERVAL_OFFLINE_MS = 6_000;
const AUTO_SYNC_WINDOW_MS = 2 * 60_000;

function ResultCard({
  tone,
  badge,
  title,
  children,
}: {
  tone: StatusTone;
  badge: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-xl px-4 py-12 sm:px-6">
      <div className="wrap-anywhere space-y-5 rounded-[10px] border border-border bg-card p-6 text-center sm:p-8">
        <div className="space-y-2.5">
          <div className="flex justify-center">
            <StatusLabel tone={tone} className="text-xs font-medium">
              {badge}
            </StatusLabel>
          </div>
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            {title}
          </h1>
        </div>
        {children}
      </div>
    </main>
  );
}

/**
 * Trang PayOS chuyển khách về sau khi trả tiền hoặc bấm hủy (return URL và cancel URL).
 * Tham số trên URL không có chữ ký nên chỉ dùng để hiện tạm; kết quả thật lấy từ endpoint đồng bộ.
 */
export function PaymentResultView({
  paymentId,
  cancelledHint,
}: {
  paymentId: string;
  cancelledHint: boolean;
}) {
  const router = useRouter();
  const isRealtimeConnected = useRealtimeConnectionStatus();
  const { data, isLoading, isError } = usePaymentStatus(paymentId, { poll: true });
  const {
    mutate: syncSilently,
    isPending: isFirstSyncPending,
    isIdle: isFirstSyncIdle,
  } = useSyncPayment({ silent: true });
  const { mutate: syncNow, isPending: isSyncing } = useSyncPayment();
  const { mutate: retry, isPending: isRetrying, variables } = useRetryPayment();
  const syncedForRef = useRef<string | null>(null);

  const bookingStatus = data?.booking.status;
  const canRetry = data ? canRetryPayment(data.payment, data.booking.status) : false;
  const { data: methods } = usePaymentMethods({ enabled: canRetry });
  const payosEnabled =
    methods?.methods.some((item) => item.method === "payos" && item.enabled) ?? false;

  useEffect(() => {
    if (syncedForRef.current === paymentId) return;
    syncedForRef.current = paymentId;
    syncSilently(paymentId);
  }, [paymentId, syncSilently]);

  // Polling GET chỉ đọc database; khi webhook chưa kịp tới, lệnh sync xác minh trực tiếp với cổng PayOS.
  // Dừng ngay khi socket hoặc sync xác nhận thanh toán không còn pending.
  const shouldAutoSync =
    Boolean(data) && isPaymentPending(data?.payment.status) && !cancelledHint;
  const syncIntervalMs = isRealtimeConnected
    ? AUTO_SYNC_INTERVAL_CONNECTED_MS
    : AUTO_SYNC_INTERVAL_OFFLINE_MS;
  useEffect(() => {
    if (!shouldAutoSync) return;
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      if (Date.now() - startedAt > AUTO_SYNC_WINDOW_MS) {
        window.clearInterval(timer);
        return;
      }
      syncSilently(paymentId);
    }, syncIntervalMs);
    return () => window.clearInterval(timer);
  }, [shouldAutoSync, paymentId, syncSilently, syncIntervalMs]);

  if (isError) {
    return (
      <ResultCard
        tone="attention"
        badge="Cần kiểm tra"
        title="Không tìm thấy giao dịch"
      >
        <p className="text-sm text-muted-foreground">
          Giao dịch không tồn tại hoặc không thuộc tài khoản của bạn.
        </p>
        <Link
          href="/bookings"
          className="inline-flex h-10 items-center rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
        >
          Về danh sách đơn
        </Link>
      </ResultCard>
    );
  }

  if (isLoading || !data) {
    return (
      <ResultCard
        tone="neutral"
        badge="Đang đối chiếu"
        title="Đang kiểm tra kết quả thanh toán"
      >
        <p className="text-sm text-muted-foreground">Đang đối chiếu giao dịch…</p>
      </ResultCard>
    );
  }

  const { payment, booking } = data;
  const bookingHref = `/bookings/${booking.id}`;
  const firstSyncDone = !isFirstSyncIdle && !isFirstSyncPending;

  const backToBooking = (
    <Link
      href={bookingHref}
      className="inline-flex h-10 items-center rounded-md border border-border bg-card px-5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
    >
      Về trang đơn <span className="ml-1 font-mono tabular-nums">{booking.bookingCode}</span>
    </Link>
  );

  if (payment.status === "completed") {
    return (
      <ResultCard
        tone="success"
        badge="Thành công"
        title="Thanh toán thành công"
      >
        <dl className="divide-y divide-border border-y border-border text-left text-sm">
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-muted-foreground">Mã đơn</dt>
            <dd className="font-mono font-semibold text-foreground tabular-nums">#{booking.bookingCode}</dd>
          </div>
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-muted-foreground">Số tiền thanh toán</dt>
            <dd className="font-mono text-base font-semibold text-primary tabular-nums">{formatVnd(payment.amount)}</dd>
          </div>
          {payment.paidAt && (
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-muted-foreground">Thời gian</dt>
              <dd className="font-mono text-foreground tabular-nums">{formatVnDateTime(payment.paidAt)}</dd>
            </div>
          )}
          {payment.transactionId && (
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-muted-foreground">Mã giao dịch</dt>
              <dd className="break-all font-mono text-xs text-foreground">{payment.transactionId}</dd>
            </div>
          )}
        </dl>
        <Link
          href={bookingHref}
          className="inline-flex h-10 items-center rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
        >
          Xem đơn đặt lịch
        </Link>
      </ResultCard>
    );
  }

  if (payment.status === "refunded") {
    return (
      <ResultCard
        tone="success"
        badge="Hoàn tiền"
        title="Đã ghi nhận hoàn tiền"
      >
        <p className="text-sm text-muted-foreground">
          Đơn đã kết thúc hoặc đã được thanh toán bằng giao dịch khác. Servigo sẽ chuyển lại{" "}
          <span className="font-mono font-semibold text-foreground tabular-nums">{formatVnd(payment.amount)}</span> cho bạn bằng chuyển khoản thủ công.
        </p>
        {backToBooking}
      </ResultCard>
    );
  }

  // Khách quay về từ nút Hủy của PayOS (cancel=true): coi là đã hủy dù PayOS chưa kịp báo, để
  // khách thanh toán lại hoặc đổi phương thức thay vì chờ mãi. Tham số này chỉ đổi phần hiển thị
  const showCancelled =
    payment.status === "cancelled" ||
    (cancelledHint && isPaymentPending(payment.status));

  if (isPaymentPending(payment.status) && !showCancelled) {
    return (
      <ResultCard
        tone="neutral"
        badge="Đang xử lý"
        title={
          payment.status === "processing"
            ? "Ngân hàng đang xử lý giao dịch"
            : "Đang xác nhận thanh toán"
        }
      >
        <p className="text-sm text-muted-foreground">
          Trang tự cập nhật khi PayOS báo đã nhận tiền. Nếu bạn đã chuyển khoản mà lâu chưa thấy cập
          nhật, bấm kiểm tra lại.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button
            type="button"
            disabled={isSyncing}
            onClick={() => syncNow(payment.id)}
            className="h-10 rounded-md"
          >
            {isSyncing ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <RefreshCw className="size-4" />
            )}
            Kiểm tra lại
          </Button>
          {backToBooking}
        </div>
      </ResultCard>
    );
  }

  const title = showCancelled
    ? "Bạn đã hủy thanh toán"
    : payment.status === "expired"
      ? "Link thanh toán đã hết hạn"
      : "Thanh toán chưa hoàn tất";

  return (
    <ResultCard
      tone={showCancelled ? "neutral" : "error"}
      badge={showCancelled ? "Đã hủy" : payment.status === "expired" ? "Hết hạn" : "Chưa hoàn tất"}
      title={title}
    >
      <p className="text-sm text-muted-foreground">
        {canRetry
          ? "Đơn đặt lịch vẫn được giữ. Bạn có thể thanh toán lại qua PayOS hoặc đổi sang trả tiền mặt khi nghiệm thu."
          : bookingStatus === "CANCELLED" || bookingStatus === "REJECTED"
            ? "Đơn đặt lịch đã kết thúc nên không cần thanh toán nữa."
            : "Bạn có thể xem lại đơn đặt lịch để biết bước tiếp theo."}
      </p>
      {cancelledHint && !firstSyncDone && (
        <p className="text-xs text-muted-foreground">Đang xác nhận với PayOS...</p>
      )}
      <div className="flex flex-wrap justify-center gap-2">
        {canRetry && payosEnabled && (
          <Button
            type="button"
            disabled={isRetrying}
            onClick={() =>
              retry({ bookingId: booking.id, method: "payos", redirect: true })
            }
            className="h-10 rounded-md"
          >
            {isRetrying && variables?.method === "payos" ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <RefreshCw className="size-4" />
            )}
            Thanh toán lại
          </Button>
        )}
        {canRetry && (
          <Button
            type="button"
            variant={payosEnabled ? "outline" : "default"}
            disabled={isRetrying}
            onClick={() =>
              retry(
                { bookingId: booking.id, method: "cod" },
                { onSuccess: () => router.push(bookingHref) },
              )
            }
            className="h-10 rounded-md"
          >
            {isRetrying && variables?.method === "cod" ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Banknote className="size-4" />
            )}
            Đổi sang tiền mặt
          </Button>
        )}
        {backToBooking}
      </div>
    </ResultCard>
  );
}

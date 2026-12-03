"use client";

import { PaymentRetryButtons } from "@/components/booking/payos-payment-panel";
import { Button } from "@/components/ui/button";
import { usePaymentStatus, useSimulateDemoPayment } from "@/hooks/use-payment";
import { formatVnd } from "@/lib/travel-fee";
import type { BookingPaymentSummary } from "@/types/booking.types";
import { CheckCircle2, FlaskConical, Loader2, Timer, XCircle } from "lucide-react";
import { useEffect, useState } from "react";

function formatRemaining(ms: number) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

/**
 * Phiên thanh toán ở chế độ DEMO: không có QR ngân hàng và không có tiền thật.
 * Kết quả chỉ được ghi qua endpoint /demo/payments của backend.
 */
export function DemoPaymentPanel({
  bookingId,
  payment,
}: {
  bookingId: string;
  payment: BookingPaymentSummary;
}) {
  const { data } = usePaymentStatus(payment.id);
  const current = data?.payment ?? payment;
  const { mutate: simulate, isPending, variables } = useSimulateDemoPayment();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const expiresAtMs = current.expiresAt ? new Date(current.expiresAt).getTime() : null;
  const remainingMs = expiresAtMs === null ? null : expiresAtMs - now;

  if (remainingMs !== null && remainingMs <= 0) {
    return (
      <div className="space-y-3 rounded-xl border border-border bg-muted/40 p-4">
        <p className="text-sm text-foreground">
          Phiên thanh toán mô phỏng đã hết hạn. Hãy mở phiên mới hoặc đổi sang tiền mặt.
        </p>
        <PaymentRetryButtons
          bookingId={bookingId}
          offerPayos
          offerCod
          payosLabel="Mở phiên mô phỏng mới"
        />
      </div>
    );
  }

  const isBusy = isPending && variables?.paymentId === current.id;

  return (
    <div className="space-y-4 rounded-xl border border-violet-300/70 bg-violet-50 p-4 dark:border-violet-700/60 dark:bg-violet-950/30">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <FlaskConical className="size-4 text-violet-700 dark:text-violet-300" />
          Thanh toán mô phỏng
        </span>
        {remainingMs !== null && (
          <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-0.5 font-mono text-xs font-semibold text-violet-900 dark:bg-violet-900/50 dark:text-violet-200">
            <Timer className="size-3.5" />
            {formatRemaining(remainingMs)}
          </span>
        )}
      </div>

      <p className="rounded-lg border border-violet-300/70 bg-background/70 px-3 py-2 text-xs font-semibold text-violet-900 dark:border-violet-700/60 dark:text-violet-200">
        DEMO · Không sử dụng tiền thật. Không có QR ngân hàng và không có khoản tiền nào được chuyển.
      </p>

      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="text-muted-foreground">Số tiền mô phỏng</span>
        <span className="font-semibold text-foreground">{formatVnd(current.amount)}</span>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          disabled={isPending}
          onClick={() => simulate({ paymentId: current.id, outcome: "success" })}
          className="min-h-[40px]"
        >
          {isBusy && variables?.outcome === "success" ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <CheckCircle2 className="size-4" />
          )}
          Mô phỏng thanh toán thành công
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={isPending}
          onClick={() => simulate({ paymentId: current.id, outcome: "failure" })}
          className="min-h-[40px]"
        >
          {isBusy && variables?.outcome === "failure" ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <XCircle className="size-4" />
          )}
          Mô phỏng thất bại
        </Button>
      </div>

      <PaymentRetryButtons bookingId={bookingId} offerPayos={false} offerCod />
    </div>
  );
}

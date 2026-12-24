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
import { Label } from "@/components/ui/label";
import { useBookingRefunds, useCreateRefundRequest } from "@/hooks/use-refunds";
import { formatVnd } from "@/lib/travel-fee";
import { cn } from "@/lib/utils";
import { formatVnDateTime } from "@/lib/vn-time";
import type { BookingDetail, RefundRequest } from "@/types/booking.types";
import { Clock, Loader2, ShieldAlert, Undo2, XCircle } from "lucide-react";
import { useState } from "react";

const REFUNDABLE_STATUSES = ["COMPLETED", "CANCELLED", "REJECTED"];

/** Thông điệp sau khi admin duyệt: hoàn tiền chỉ là ghi nhận trong hệ thống */
export function refundApprovedMessage(refund: Pick<RefundRequest, "paymentMode">): string {
  return refund.paymentMode === "DEMO"
    ? "Đã xử lý hoàn tiền (mô phỏng)."
    : "Đã chấp thuận yêu cầu hoàn tiền trong hệ thống — chưa chuyển khoản hoàn tiền thực tế.";
}

function RefundStatusLine({ refund }: { refund: RefundRequest }) {
  if (refund.status === "requested") {
    return (
      <p className="flex items-start gap-2 text-sm text-amber-900 dark:text-amber-200">
        <Clock className="mt-0.5 size-4 shrink-0" />
        {refund.requestedBySystem ? "Hệ thống đã mở" : "Đang chờ admin xét duyệt"} yêu cầu hoàn{" "}
        {formatVnd(refund.amount)}. Hạn xử lý {formatVnDateTime(refund.dueAt)}.
        {refund.overdue ? " Đã quá hạn, toàn bộ quản trị viên được nhắc mỗi 24 giờ." : ""}
      </p>
    );
  }
  if (refund.status === "rejected") {
    return (
      <p className="flex items-start gap-2 text-sm text-destructive">
        <XCircle className="mt-0.5 size-4 shrink-0" />
        <span>
          Admin đã từ chối yêu cầu hoàn tiền
          {refund.reviewNote ? `: ${refund.reviewNote}` : "."}
        </span>
      </p>
    );
  }
  return (
    <p className="flex items-start gap-2 text-sm text-emerald-900 dark:text-emerald-200">
      <Undo2 className="mt-0.5 size-4 shrink-0" />
      <span>
        {refundApprovedMessage(refund)}
        {refund.reviewNote ? ` Ghi chú: ${refund.reviewNote}` : ""}
      </span>
    </p>
  );
}

/**
 * Yêu cầu hoàn tiền của khách (S34.6), hiện khi đơn đã hoàn tất hoặc đã hủy mà có khoản online đã thu.
 * Đơn tiền mặt không có thẻ này vì khách trả thẳng cho thợ.
 */
export function RefundRequestCard({ booking }: { booking: BookingDetail }) {
  const paidOnline = booking.payments.filter(
    (payment) => payment.paymentMethod === "payos" && payment.status === "completed",
  );
  // Khách trả thiếu rồi đơn đóng: hệ thống đã tự mở yêu cầu hoàn cho phần đã nhận
  const paidPartly = booking.payments.some(
    (payment) => payment.paymentMethod === "payos" && payment.status === "processing",
  );
  const eligible =
    REFUNDABLE_STATUSES.includes(booking.status) && (paidOnline.length > 0 || paidPartly);
  const { data: refunds = [], isLoading } = useBookingRefunds(booking.id, eligible);
  const { mutate: createRequest, isPending } = useCreateRefundRequest();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (!eligible) return null;

  const latest = refunds[0] ?? null;
  if (paidOnline.length === 0 && !isLoading && !latest) return null;
  const approvedPaymentIds = new Set(
    refunds.filter((r) => r.status === "approved_simulated").map((r) => r.paymentId),
  );
  const hasOpenRequest = refunds.some((r) => r.status === "requested");
  const canRequest =
    !hasOpenRequest && paidOnline.some((payment) => !approvedPaymentIds.has(payment.id));
  const isDemo = paidOnline.length > 0 && paidOnline.every((payment) => payment.mode === "DEMO");

  const submit = () => {
    const trimmed = reason.trim();
    if (!trimmed) {
      setError("Vui lòng nhập lý do yêu cầu hoàn tiền");
      return;
    }
    createRequest(
      { bookingId: booking.id, reason: trimmed },
      {
        onSuccess: () => {
          setOpen(false);
          setReason("");
        },
      },
    );
  };

  return (
    <section className="rounded-2xl border border-border bg-card p-6 shadow-xs space-y-3">
      <div className="flex items-center gap-2">
        <Undo2 className="size-4 text-primary" />
        <h2 className="text-base font-semibold text-foreground">Hoàn tiền</h2>
      </div>

      {isLoading ? (
        <div className="h-10 animate-pulse rounded-xl bg-muted" />
      ) : latest ? (
        <div className="space-y-1.5 rounded-xl border border-border bg-muted/40 p-3">
          <RefundStatusLine refund={latest} />
          <p className="text-xs text-muted-foreground">
            Gửi lúc {formatVnDateTime(latest.createdAt)} · Lý do: {latest.reason}
          </p>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          {booking.status === "COMPLETED"
            ? "Nếu dịch vụ không đạt như cam kết, bạn có thể yêu cầu hoàn lại toàn bộ số tiền đã thanh toán online."
            : "Đơn đã kết thúc sau khi bạn thanh toán online. Hủy đơn không tự hoàn tiền, hãy gửi yêu cầu để admin xét duyệt."}
        </p>
      )}

      <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
        <span>
          Hoàn tiền trong hệ thống là quy trình mô phỏng: admin chấp thuận hay từ chối, nhưng không
          có tiền nào được chuyển tự động qua ngân hàng.
        </span>
      </p>

      {canRequest && (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setError(null);
            setOpen(true);
          }}
          className="w-full min-h-[44px] rounded-xl"
        >
          Gửi yêu cầu hoàn tiền
        </Button>
      )}

      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next && !isPending) setOpen(false);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Yêu cầu hoàn tiền đơn #{booking.bookingCode}</DialogTitle>
            <DialogDescription>
              Yêu cầu hoàn toàn bộ {formatVnd(paidOnline[0]?.amount ?? booking.totalPrice)}
              {isDemo ? " (giao dịch mô phỏng)" : " đã thanh toán qua PayOS"}. Admin sẽ xem ảnh
              nghiệm thu, ghi chú của đơn rồi quyết định.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="refund-reason">Lý do yêu cầu hoàn tiền *</Label>
            <textarea
              id="refund-reason"
              rows={4}
              maxLength={1000}
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                if (error) setError(null);
              }}
              placeholder="Mô tả vấn đề bạn gặp phải..."
              className={cn(
                "w-full rounded-xl border bg-background px-3 py-2 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none",
                error ? "border-destructive" : "border-input",
              )}
            />
            {error && <p className="text-xs font-medium text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => setOpen(false)}
              className="min-h-[44px]"
            >
              Đóng
            </Button>
            <Button
              type="button"
              disabled={isPending}
              onClick={submit}
              className="min-h-[44px]"
            >
              {isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              Gửi yêu cầu
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

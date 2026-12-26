"use client";

import { StatusLabel } from "@/components/ui/status-label";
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
import { Loader2, ShieldAlert, Undo2 } from "lucide-react";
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
      <StatusLabel tone={refund.overdue ? "error" : "attention"} className="text-sm wrap-anywhere">
        <span>
          {refund.requestedBySystem ? "Hệ thống đã mở" : "Đang chờ admin xét duyệt"} yêu cầu hoàn{" "}
          <span className="font-mono tabular-nums">{formatVnd(refund.amount)}</span>. Hạn xử lý{" "}
          <span className="font-mono tabular-nums">{formatVnDateTime(refund.dueAt)}</span>.
          {refund.overdue ? " Đã quá hạn, toàn bộ quản trị viên được nhắc mỗi 24 giờ." : ""}
        </span>
      </StatusLabel>
    );
  }
  if (refund.status === "rejected") {
    return (
      <StatusLabel tone="neutral" className="text-sm wrap-anywhere">
        <span>
          Admin đã từ chối yêu cầu hoàn tiền
          {refund.reviewNote ? `: ${refund.reviewNote}` : "."}
        </span>
      </StatusLabel>
    );
  }
  return (
    <StatusLabel tone="success" className="text-sm wrap-anywhere">
      <span>
        {refundApprovedMessage(refund)}
        {refund.reviewNote ? ` Ghi chú: ${refund.reviewNote}` : ""}
      </span>
    </StatusLabel>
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
    <section className="space-y-3 rounded-[10px] border border-border bg-card p-5">
      <div className="flex items-center gap-2">
        <Undo2 className="size-4 text-muted-foreground" />
        <h2 className="font-serif text-base font-semibold text-foreground">Hoàn tiền</h2>
      </div>

      {isLoading ? (
        <div className="h-10 animate-pulse rounded-md bg-muted" />
      ) : latest ? (
        <div className="space-y-1.5 rounded-md bg-muted/55 p-3">
          <RefundStatusLine refund={latest} />
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <span>
              Gửi lúc <span className="font-mono tabular-nums">{formatVnDateTime(latest.createdAt)}</span>
            </span>
            <span>— Lý do: {latest.reason}</span>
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
          className="h-10 w-full rounded-md"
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
            <DialogTitle className="font-serif text-lg font-semibold">
              Yêu cầu hoàn tiền đơn <span className="font-mono">#{booking.bookingCode}</span>
            </DialogTitle>
            <DialogDescription>
              Yêu cầu hoàn toàn bộ{" "}
              <span className="font-mono font-semibold text-foreground tabular-nums">
                {formatVnd(paidOnline[0]?.amount ?? booking.totalPrice)}
              </span>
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
                "w-full rounded-md border bg-background px-3 py-2 text-sm text-foreground focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary/20",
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
              className="h-10 rounded-md"
            >
              Đóng
            </Button>
            <Button
              type="button"
              disabled={isPending}
              onClick={submit}
              className="h-10 rounded-md"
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

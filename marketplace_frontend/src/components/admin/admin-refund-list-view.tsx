"use client";

import { BookingStatusBadge } from "@/components/booking/booking-status-badge";
import { PaymentModeBadge } from "@/components/booking/booking-payment-card";
import { refundApprovedMessage } from "@/components/booking/refund-request-card";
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
import { useAdminRefunds, useReviewRefund } from "@/hooks/use-refunds";
import { formatVnd } from "@/lib/travel-fee";
import { cn } from "@/lib/utils";
import { formatVnDateTime } from "@/lib/vn-time";
import type {
  AdminRefundFilter,
  AdminRefundRequest,
  ManualReviewPayment,
} from "@/types/booking.types";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { adminBookingHref } from "@/lib/admin-booking-link";
import Link from "next/link";
import { useState } from "react";

const FILTERS: { value: AdminRefundFilter; label: string }[] = [
  { value: "requested", label: "Chờ duyệt" },
  { value: "approved_simulated", label: "Đã chấp thuận (mô phỏng)" },
  { value: "rejected", label: "Đã từ chối" },
  { value: "all", label: "Tất cả" },
];

const MANUAL_REVIEW_LABELS: Record<string, string> = {
  paid_after_booking_closed: "Tiền về sau khi đơn đã đóng",
  duplicate_payment: "Khách trả trùng",
  partial_payment_booking_closed: "Tiền về một phần trước khi đơn bị hủy",
};

const REFUND_STATUS_LABELS: Record<string, string> = {
  requested: "Đang chờ duyệt",
  approved_simulated: "Đã chấp thuận (mô phỏng)",
  rejected: "Đã từ chối",
};

function LiveBadge() {
  return (
    <span className="inline-flex items-center rounded-full border border-amber-300/70 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-300">
      PayOS thật
    </span>
  );
}

function ReviewDialog({
  target,
  isStale,
  onClose,
}: {
  target: { refund: AdminRefundRequest; decision: "approve" | "reject" } | null;
  isStale: boolean;
  onClose: () => void;
}) {
  const { mutate: review, isPending } = useReviewRefund();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const refund = target?.refund;
  const isApprove = target?.decision === "approve";

  const submit = () => {
    if (!target) return;
    const trimmed = note.trim();
    if (!trimmed) {
      setError("Vui lòng nhập lý do xét duyệt");
      return;
    }
    review(
      { id: target.refund.id, decision: target.decision, note: trimmed },
      {
        onSuccess: () => {
          setNote("");
          onClose();
        },
      },
    );
  };

  return (
    <Dialog
      open={Boolean(target)}
      onOpenChange={(open) => {
        if (!open && !isPending) onClose();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {isApprove ? "Chấp thuận hoàn tiền (mô phỏng)" : "Từ chối yêu cầu hoàn tiền"}
          </DialogTitle>
          <DialogDescription>
            Đơn #{refund?.booking.bookingCode} · {formatVnd(refund?.amount ?? 0)}
          </DialogDescription>
        </DialogHeader>
        {isApprove && refund && (
          <p
            className={cn(
              "flex items-start gap-2 rounded-xl border p-3 text-xs leading-relaxed",
              refund.paymentMode === "DEMO"
                ? "border-violet-300/70 bg-violet-50 text-violet-900 dark:border-violet-700/60 dark:bg-violet-950/30 dark:text-violet-200"
                : "border-amber-300/70 bg-amber-50 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200",
            )}
          >
            <ShieldAlert className="mt-0.5 size-4 shrink-0" />
            {refund.paymentMode === "DEMO"
              ? "Giao dịch DEMO: chấp thuận ghi nhận hoàn tiền mô phỏng, không có tiền thật."
              : "Giao dịch PayOS thật: chấp thuận chỉ là quyết định trong hệ thống. Không có tiền nào được chuyển qua ngân hàng hay PayOS; khoản thanh toán vẫn giữ trạng thái đã thu."}
          </p>
        )}
        {isStale && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-amber-400/70 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <ShieldAlert className="mt-0.5 size-4 shrink-0" />
            Yêu cầu hoàn tiền này vừa được xử lý hoặc đơn đã được quyết toán ở nơi khác, nên thao tác này không còn hiệu lực.
          </p>
        )}
        <div className="space-y-2 py-2">
          <Label htmlFor="refund-review-note">Lý do xét duyệt *</Label>
          <textarea
            id="refund-review-note"
            rows={3}
            maxLength={1000}
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
              if (error) setError(null);
            }}
            placeholder="Ghi rõ căn cứ quyết định..."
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
            onClick={onClose}
            className="min-h-[44px]"
          >
            Đóng
          </Button>
          <Button
            type="button"
            variant={isApprove ? "default" : "destructive"}
            disabled={isPending || isStale}
            onClick={submit}
            className="min-h-[44px]"
          >
            {isPending && <Loader2 className="size-4 animate-spin" />}
            {isApprove ? "Chấp thuận (mô phỏng)" : "Từ chối"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RefundCard({
  refund,
  onReview,
}: {
  refund: AdminRefundRequest;
  onReview: (decision: "approve" | "reject") => void;
}) {
  return (
    <li className="rounded-xl border border-border bg-card p-5 shadow-2xs space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={adminBookingHref(refund.booking.id, "refunds")}
            className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
          >
            #{refund.booking.bookingCode}
            <ExternalLink className="size-3.5" />
          </Link>
          <BookingStatusBadge status={refund.booking.status} />
          {refund.paymentMode === "DEMO" ? (
            <PaymentModeBadge mode="DEMO" />
          ) : (
            <LiveBadge />
          )}
        </div>
        <span className="text-lg font-bold text-foreground">{formatVnd(refund.amount)}</span>
      </div>

      <dl className="grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
        <div className="flex gap-1">
          <dt className="text-muted-foreground">Khách:</dt>
          <dd className="font-medium text-foreground">
            {refund.customer?.name ?? "—"}
            {refund.customer?.email ? ` · ${refund.customer.email}` : ""}
          </dd>
        </div>
        <div className="flex gap-1">
          <dt className="text-muted-foreground">Thợ:</dt>
          <dd className="font-medium text-foreground">{refund.provider?.displayName ?? "—"}</dd>
        </div>
        <div className="flex gap-1">
          <dt className="text-muted-foreground">Đã trả lúc:</dt>
          <dd className="text-foreground">
            {refund.payment.paidAt ? formatVnDateTime(refund.payment.paidAt) : "—"}
          </dd>
        </div>
        <div className="flex gap-1 min-w-0">
          <dt className="text-muted-foreground">Mã giao dịch:</dt>
          <dd className="font-mono text-foreground break-all">
            {refund.payment.transactionId ?? "—"}
          </dd>
        </div>
      </dl>

      <blockquote className="rounded-lg border-l-4 border-primary/40 bg-muted/50 px-3 py-2 text-sm text-foreground">
        {refund.reason}
        <span className="mt-1 block text-xs text-muted-foreground">
          {refund.requestedBySystem ? "Hệ thống mở" : "Khách gửi"} lúc{" "}
          {formatVnDateTime(refund.createdAt)}
          {refund.status === "requested" && (
            <span className={cn(refund.overdue && "font-semibold text-destructive")}>
              {" "}· {refund.overdue ? "Quá hạn cần xử lý từ" : "Hạn xử lý"}{" "}
              {formatVnDateTime(refund.dueAt)}
            </span>
          )}
        </span>
      </blockquote>

      {refund.payment.manualReviewRequired && (
        <p className="flex items-start gap-2 text-xs font-medium text-amber-800 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
          Khoản cần xử lý thủ công:{" "}
          {MANUAL_REVIEW_LABELS[refund.payment.manualReviewReason ?? ""] ?? "ngoài luồng thông thường"}
        </p>
      )}

      {refund.status === "requested" ? (
        <div className="space-y-2">
          {refund.settlementRecorded && (
            <p className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-2 text-xs text-destructive">
              <ShieldAlert className="mt-0.5 size-3.5 shrink-0" />
              Đơn đã được ghi nhận quyết toán cho thợ. Hoàn tiền sau quyết toán nằm ngoài phạm vi
              demo nên không duyệt được; chỉ có thể từ chối hoặc xử lý riêng.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={refund.settlementRecorded}
              onClick={() => onReview("approve")}
              className="min-h-[40px]"
            >
              <CheckCircle2 className="size-4" />
              Chấp thuận (mô phỏng)
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onReview("reject")}
              className="min-h-[40px] text-destructive hover:text-destructive"
            >
              <XCircle className="size-4" />
              Từ chối
            </Button>
          </div>
        </div>
      ) : (
        <div
          className={cn(
            "rounded-lg border p-3 text-xs leading-relaxed",
            refund.status === "approved_simulated"
              ? "border-emerald-300/70 bg-emerald-50 text-emerald-900 dark:border-emerald-700/60 dark:bg-emerald-950/40 dark:text-emerald-200"
              : "border-border bg-muted/50 text-foreground",
          )}
        >
          <p className="font-semibold">
            {refund.status === "approved_simulated"
              ? refundApprovedMessage(refund)
              : "Đã từ chối yêu cầu hoàn tiền."}
          </p>
          <p className="mt-1">
            {refund.reviewNote}
            {refund.reviewedByName ? ` — ${refund.reviewedByName}` : ""}
            {refund.reviewedAt ? ` · ${formatVnDateTime(refund.reviewedAt)}` : ""}
          </p>
        </div>
      )}
    </li>
  );
}

function ManualReviewList({ items }: { items: ManualReviewPayment[] }) {
  if (items.length === 0) return null;
  return (
    <section className="mt-8 space-y-3">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Khoản thu cần xử lý thủ công</h2>
        <p className="text-xs text-muted-foreground">
          Tiền đã về nhưng không khớp nghiệp vụ (đơn đã đóng, khách trả trùng). Hệ thống không tự mở
          lại đơn và không tự hoàn tiền; admin liên hệ khách hoặc xét yêu cầu hoàn tiền nếu có.
        </p>
      </div>
      <ul className="divide-y divide-border rounded-xl border border-border bg-card">
        {items.map((item) => (
          <li
            key={item.paymentId}
            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
          >
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={adminBookingHref(item.bookingId, "refunds")}
                  className="font-semibold text-primary hover:underline"
                >
                  #{item.bookingCode}
                </Link>
                <BookingStatusBadge status={item.bookingStatus} />
                {item.mode === "DEMO" ? <PaymentModeBadge mode="DEMO" /> : <LiveBadge />}
              </div>
              <p className="text-xs text-muted-foreground">
                {item.customerName ?? "Khách"} ·{" "}
                {MANUAL_REVIEW_LABELS[item.reason ?? ""] ?? "Ngoài luồng thông thường"}
                {item.paidAt ? ` · ${formatVnDateTime(item.paidAt)}` : ""}
              </p>
            </div>
            <div className="text-right">
              <p className="font-bold text-foreground">{formatVnd(item.amount)}</p>
              <p className="text-xs text-muted-foreground">
                {item.refundStatus
                  ? REFUND_STATUS_LABELS[item.refundStatus]
                  : "Chưa có yêu cầu hoàn tiền"}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Trang admin xét yêu cầu hoàn tiền (S34.6). Mọi quyết định chỉ là ghi nhận mô phỏng */
export function AdminRefundListView() {
  const [filter, setFilter] = useState<AdminRefundFilter>("requested");
  const [page, setPage] = useState(1);
  const [reviewTarget, setReviewTarget] = useState<{
    refund: AdminRefundRequest;
    decision: "approve" | "reject";
  } | null>(null);

  const { data, isLoading, isError, refetch } = useAdminRefunds({
    status: filter,
    page,
    limit: 10,
  });
  const items = data?.items ?? [];
  const totalPages = data?.totalPages ?? 1;

  return (
    <main className="max-w-5xl w-full mx-auto px-4 sm:px-8 py-8">
      <div className="mb-6">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-foreground tracking-tight">
          Yêu cầu hoàn tiền
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Xem bằng chứng trong trang đơn (ảnh nghiệm thu, ghi chú), rồi chấp thuận hoặc từ chối kèm lý
          do.
        </p>
      </div>

      <p className="mb-6 flex items-start gap-2 rounded-xl border border-amber-300/70 bg-amber-50 p-4 text-sm leading-relaxed text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
        <ShieldAlert className="mt-0.5 size-5 shrink-0" />
        <span>
          Hoàn tiền là <strong>quy trình mô phỏng</strong>: hệ thống không gọi ngân hàng hay PayOS
          Payout. Với giao dịch PayOS thật, chấp thuận chỉ ghi nhận quyết định, chưa có tiền nào được
          hoàn qua ngân hàng.
        </span>
      </p>

      <div className="mb-5 flex flex-wrap gap-2" role="tablist" aria-label="Lọc yêu cầu hoàn tiền">
        {FILTERS.map((item) => {
          const active = filter === item.value;
          const count = data?.counts?.[item.value];
          return (
            <button
              key={item.value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setFilter(item.value);
                setPage(1);
              }}
              className={cn(
                "min-h-[40px] rounded-full border px-4 text-sm font-medium transition-colors",
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-foreground hover:bg-muted",
              )}
            >
              {item.label}
              {count !== undefined ? ` (${count})` : ""}
            </button>
          );
        })}
      </div>

      {isLoading ? (
        <div className="space-y-3">
          <div className="h-40 animate-pulse rounded-xl bg-muted" />
          <div className="h-40 animate-pulse rounded-xl bg-muted" />
        </div>
      ) : isError ? (
        <div className="rounded-xl border border-border bg-card p-6 text-center space-y-3">
          <p className="text-sm text-muted-foreground">Không tải được danh sách yêu cầu hoàn tiền.</p>
          <Button type="button" variant="outline" onClick={() => void refetch()}>
            Thử lại
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">
          Không có yêu cầu hoàn tiền nào ở mục này.
        </div>
      ) : (
        <ul className="space-y-4">
          {items.map((refund) => (
            <RefundCard
              key={refund.id}
              refund={refund}
              onReview={(decision) => setReviewTarget({ refund, decision })}
            />
          ))}
        </ul>
      )}

      {totalPages > 1 && (
        <div className="mt-5 flex items-center justify-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            aria-label="Trang trước"
          >
            <ChevronLeft className="size-4" />
          </Button>
          <span className="text-sm text-muted-foreground">
            Trang {page}/{totalPages}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            aria-label="Trang sau"
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
      )}

      <ManualReviewList items={data?.manualReviewPayments ?? []} />

      <ReviewDialog
        target={reviewTarget}
        isStale={Boolean(
          reviewTarget &&
            (() => {
              const live = items.find((item) => item.id === reviewTarget.refund.id);
              if (!live) return filter === "requested";
              if (live.status !== "requested") return true;
              if (reviewTarget.decision === "approve" && live.settlementRecorded) return true;
              return false;
            })(),
        )}
        onClose={() => setReviewTarget(null)}
      />
    </main>
  );
}

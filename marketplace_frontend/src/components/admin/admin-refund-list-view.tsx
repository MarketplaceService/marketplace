"use client";

import { StatusLabel } from "@/components/ui/status-label";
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
  { value: "approved_simulated", label: "Đã chấp thuận" },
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
  approved_simulated: "Đã chấp thuận",
  rejected: "Đã từ chối",
};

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
          <DialogTitle className="font-serif text-lg">
            {isApprove ? "Chấp thuận hoàn tiền" : "Từ chối yêu cầu hoàn tiền"}
          </DialogTitle>
          <DialogDescription>
            <span className="font-mono tabular-nums">Đơn #{refund?.booking.bookingCode}</span>
            <span className="ml-2 font-mono font-semibold text-foreground tabular-nums">
              {formatVnd(refund?.amount ?? 0)}
            </span>
          </DialogDescription>
        </DialogHeader>
        {isApprove && refund && (
          <p className="rounded-md bg-muted/55 p-3 text-xs leading-relaxed text-muted-foreground">
            Xác nhận chấp thuận yêu cầu hoàn tiền này và ghi nhận quyết định trên hệ thống.
          </p>
        )}
        {isStale && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning-subtle p-3 text-xs leading-relaxed text-warning"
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
            placeholder="Ghi rõ căn cứ quyết định…"
            className={cn(
              "w-full rounded-md border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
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
            className="min-h-10 rounded-md"
          >
            Đóng
          </Button>
          <Button
            type="button"
            variant={isApprove ? "default" : "destructive"}
            disabled={isPending || isStale}
            onClick={submit}
            className="min-h-10 rounded-md"
          >
            {isPending && <Loader2 className="size-4 animate-spin" />}
            {isApprove ? "Chấp thuận" : "Từ chối"}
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
    <li className="space-y-3 rounded-[10px] border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={adminBookingHref(refund.booking.id, "refunds")}
            className="inline-flex items-center gap-1 rounded-md font-mono text-sm font-semibold text-primary tabular-nums hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            #{refund.booking.bookingCode}
            <ExternalLink className="size-3.5" />
          </Link>
          <BookingStatusBadge status={refund.booking.status} />
        </div>
        <span className="font-mono text-lg font-semibold text-primary tabular-nums">
          {formatVnd(refund.amount)}
        </span>
      </div>

      <dl className="grid gap-x-6 gap-y-1.5 text-xs sm:grid-cols-2">
        <div className="flex flex-wrap gap-x-1.5">
          <dt className="text-muted-foreground">Khách:</dt>
          <dd className="min-w-0 font-medium text-foreground">
            <span>{refund.customer?.name ?? "—"}</span>
            {refund.customer?.email && (
              <span className="block text-muted-foreground break-all sm:inline sm:pl-2">
                {refund.customer.email}
              </span>
            )}
          </dd>
        </div>
        <div className="flex gap-1.5">
          <dt className="text-muted-foreground">Thợ:</dt>
          <dd className="font-medium text-foreground">{refund.provider?.displayName ?? "—"}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt className="text-muted-foreground">Đã trả lúc:</dt>
          <dd className="font-mono text-foreground tabular-nums">
            {refund.payment.paidAt ? formatVnDateTime(refund.payment.paidAt) : "—"}
          </dd>
        </div>
        <div className="flex min-w-0 gap-1.5">
          <dt className="text-muted-foreground">Mã giao dịch:</dt>
          <dd className="font-mono break-all text-foreground">
            {refund.payment.transactionId ?? "—"}
          </dd>
        </div>
      </dl>

      <blockquote className="rounded-md border-l-2 border-primary/50 bg-muted/55 px-3.5 py-2.5 text-sm text-foreground">
        {refund.reason}
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-xs text-muted-foreground tabular-nums">
          <span>
            {refund.requestedBySystem ? "Hệ thống mở" : "Khách gửi"} lúc{" "}
            {formatVnDateTime(refund.createdAt)}
          </span>
          {refund.status === "requested" && (
            <span className={cn(refund.overdue && "font-semibold text-destructive")}>
              {refund.overdue ? "Quá hạn cần xử lý từ" : "Hạn xử lý"}{" "}
              {formatVnDateTime(refund.dueAt)}
            </span>
          )}
        </span>
      </blockquote>

      {refund.payment.manualReviewRequired && (
        <p className="flex items-start gap-2 rounded-md bg-warning-subtle px-3 py-2 text-xs font-medium text-warning">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
          <span>
            Khoản cần xử lý thủ công:{" "}
            {MANUAL_REVIEW_LABELS[refund.payment.manualReviewReason ?? ""] ?? "ngoài luồng thông thường"}
          </span>
        </p>
      )}

      {refund.status === "requested" ? (
        <div className="space-y-2">
          {refund.settlementRecorded && (
            <p className="flex items-start gap-2 rounded-md bg-destructive-subtle px-3 py-2 text-xs text-destructive">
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
              className="min-h-10 rounded-md"
            >
              <CheckCircle2 className="size-4" />
              Chấp thuận
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onReview("reject")}
              className="min-h-10 rounded-md border-destructive/40 text-destructive hover:bg-destructive-subtle hover:text-destructive"
            >
              <XCircle className="size-4" />
              Từ chối
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2 border-t border-border pt-3 text-sm wrap-anywhere">
          <StatusLabel tone={refund.status === "approved_simulated" ? "success" : "neutral"}>
            {refund.status === "approved_simulated" ? "Đã chấp thuận yêu cầu hoàn tiền" : "Đã từ chối yêu cầu hoàn tiền"}
          </StatusLabel>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-muted-foreground">
            <span className="text-foreground">
              {refund.reviewNote}
              {refund.reviewedByName ? ` — ${refund.reviewedByName}` : ""}
            </span>
            {refund.reviewedAt && (
              <span className="font-mono text-xs tabular-nums">
                {formatVnDateTime(refund.reviewedAt)}
              </span>
            )}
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
        <h2 className="font-serif text-lg font-semibold text-foreground">
          Khoản thu cần xử lý thủ công
        </h2>
        <p className="text-xs text-muted-foreground">
          Tiền đã về nhưng không khớp nghiệp vụ (đơn đã đóng, khách trả trùng). Hệ thống không tự mở
          lại đơn và không tự hoàn tiền; admin liên hệ khách hoặc xét yêu cầu hoàn tiền nếu có.
        </p>
      </div>
      <ul className="divide-y divide-border rounded-[10px] border border-border bg-card">
        {items.map((item) => (
          <li
            key={item.paymentId}
            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-sm"
          >
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={adminBookingHref(item.bookingId, "refunds")}
                  className="rounded-md font-mono font-semibold text-primary tabular-nums hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  #{item.bookingCode}
                </Link>
                <BookingStatusBadge status={item.bookingStatus} />
              </div>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                <span>{item.customerName ?? "Khách"}</span>
                <span>{MANUAL_REVIEW_LABELS[item.reason ?? ""] ?? "Ngoài luồng thông thường"}</span>
                {item.paidAt && (
                  <span className="font-mono tabular-nums">
                    {formatVnDateTime(item.paidAt)}
                  </span>
                )}
              </p>
            </div>
            <div className="text-right">
              <p className="font-mono font-semibold text-foreground tabular-nums">
                {formatVnd(item.amount)}
              </p>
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
    <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-8 sm:py-8">
      <div className="mb-6 space-y-1">
        <h1 className="font-serif text-2xl font-semibold text-foreground sm:text-3xl">
          Yêu cầu hoàn tiền
        </h1>
        <p className="text-sm text-muted-foreground">
          Xem bằng chứng trong trang đơn (ảnh nghiệm thu, ghi chú), rồi chấp thuận hoặc từ chối kèm lý
          do.
        </p>
      </div>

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
                "min-h-9 cursor-pointer rounded-md border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-foreground hover:bg-muted",
              )}
            >
              {item.label}
              {count !== undefined && (
                <span className="ml-1 font-mono tabular-nums">({count})</span>
              )}
            </button>
          );
        })}
      </div>

      {isLoading ? (
        <div className="space-y-3">
          <div className="h-40 animate-pulse rounded-[10px] bg-muted" />
          <div className="h-40 animate-pulse rounded-[10px] bg-muted" />
        </div>
      ) : isError ? (
        <div className="space-y-3 rounded-[10px] border border-destructive/30 bg-destructive-subtle/40 p-6 text-center">
          <p className="text-sm text-destructive">Không tải được danh sách yêu cầu hoàn tiền.</p>
          <Button type="button" variant="outline" onClick={() => void refetch()}>
            Thử lại
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-[10px] border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">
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
          <span className="font-mono text-sm text-muted-foreground tabular-nums">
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

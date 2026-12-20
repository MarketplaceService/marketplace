"use client";

import { Button } from "@/components/ui/button";
import {
  useCreateBookingReview,
  useUpdateBookingReview,
} from "@/hooks/use-bookings";
import { cn } from "@/lib/utils";
import { formatVnDateTime } from "@/lib/vn-time";
import type { BookingDetail } from "@/types/booking.types";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Loader2,
  Pencil,
  Send,
  ShieldCheck,
  Star,
  X,
} from "lucide-react";
import { useRef, useState } from "react";

const MAX_COMMENT_LENGTH = 2000;

const RATING_LABELS: Record<number, string> = {
  1: "1 sao — Rất không hài lòng",
  2: "2 sao — Chưa hài lòng",
  3: "3 sao — Bình thường",
  4: "4 sao — Hài lòng",
  5: "5 sao — Rất hài lòng",
};

const QUICK_COMMENTS = [
  "Đúng giờ hẹn",
  "Làm việc sạch sẽ",
  "Chi phí đúng niêm yết",
  "Tư vấn nhiệt tình",
] as const;

function hasQuickComment(text: string, snippet: string): boolean {
  return text.trim().toLowerCase().includes(snippet.toLowerCase());
}

export function BookingReviewSection({
  booking,
  providerDisplayName,
  isCustomerOwner = false,
  isProviderView = false,
}: {
  booking: BookingDetail;
  providerDisplayName?: string;
  isCustomerOwner?: boolean;
  isProviderView?: boolean;
}) {
  const { mutate: submitReview, isPending: isCreating } =
    useCreateBookingReview();
  const { mutate: updateReview, isPending: isUpdating } =
    useUpdateBookingReview();
  const isPending = isCreating || isUpdating;

  const [isEditing, setIsEditing] = useState(false);
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [priceMatched, setPriceMatched] = useState<boolean | null>(null);
  const [comment, setComment] = useState<string>("");
  const [formError, setFormError] = useState<string | null>(null);
  const commentInputRef = useRef<HTMLTextAreaElement>(null);

  if (booking.status !== "COMPLETED") {
    return null;
  }

  const canCreate = !isProviderView && booking.canReview && !booking.review;
  const canEdit = !isProviderView && isCustomerOwner && Boolean(booking.review);

  // Không hiển thị gì nếu không có đánh giá và không có quyền gửi (ví dụ nhà cung cấp / admin)
  if (!booking.review && !canCreate) {
    return null;
  }

  const showForm = (!booking.review && canCreate) || (isEditing && canEdit);
  const displayRating = hoverRating ?? rating;

  const handleStartEdit = () => {
    if (!booking.review || !canEdit) return;
    setRating(booking.review.rating);
    setHoverRating(null);
    setPriceMatched(booking.review.priceMatched);
    setComment(booking.review.comment ?? "");
    setFormError(null);
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setHoverRating(null);
    setFormError(null);
    setIsEditing(false);
  };

  const handleAddQuickComment = (snippet: string) => {
    setComment((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return snippet;
      if (hasQuickComment(trimmed, snippet)) return prev;
      const base = trimmed.replace(/,\s*$/, "");
      const next = `${base}, ${snippet}`;
      if (next.length > MAX_COMMENT_LENGTH) return prev;
      return next;
    });

    requestAnimationFrame(() => {
      commentInputRef.current?.focus();
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (priceMatched === null) {
      setFormError(
        "Vui lòng xác nhận chi phí thực tế có đúng giá niêm yết không.",
      );
      return;
    }

    const trimmedComment = comment.trim();
    if (trimmedComment.length > MAX_COMMENT_LENGTH) {
      setFormError(
        `Nhận xét tối đa ${MAX_COMMENT_LENGTH.toLocaleString("vi-VN")} ký tự.`,
      );
      return;
    }
    setFormError(null);

    const payload = {
      rating,
      priceMatched,
      comment: trimmedComment || undefined,
    };

    if (isEditing && canEdit) {
      updateReview(
        { bookingId: booking.id, payload },
        { onSuccess: () => setIsEditing(false) },
      );
      return;
    }

    submitReview({ bookingId: booking.id, payload });
  };

  const isEdited = Boolean(
    booking.review?.updatedAt &&
      booking.review.updatedAt !== booking.review.createdAt,
  );

  return (
    <section
      id="review-section"
      tabIndex={-1}
      className="scroll-mt-24 rounded-2xl border border-border bg-card p-5 sm:p-6 shadow-xs space-y-5 focus:outline-none"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Star
              className="size-5 shrink-0 fill-amber-500 text-amber-500"
              aria-hidden="true"
            />
            <h2 className="font-serif text-xl font-semibold tracking-tight text-foreground">
              {isEditing
                ? "Chỉnh sửa đánh giá dịch vụ"
                : "Đánh giá chất lượng dịch vụ"}
            </h2>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Mỗi đơn hàng có một đánh giá khách quan; khách hàng có thể cập nhật
            lại đánh giá nếu trải nghiệm thay đổi.
          </p>
        </div>

        {canEdit && !isEditing && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleStartEdit}
            className="h-9 shrink-0 gap-1.5 rounded-xl text-xs font-semibold"
          >
            <Pencil className="size-3.5" />
            Chỉnh sửa
          </Button>
        )}
      </div>

      {!showForm && booking.review ? (
        <div className="space-y-3">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 text-xs text-emerald-950 dark:border-emerald-800/70 dark:bg-emerald-950/30 dark:text-emerald-100 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  {isCustomerOwner
                    ? "Bạn đã hoàn thành đánh giá cho đơn hàng này"
                    : "Khách hàng đã hoàn thành đánh giá cho đơn hàng này"}
                </span>
              </div>
              <span className="text-[11px] text-emerald-700 dark:text-emerald-400">
                {formatVnDateTime(booking.review.createdAt)}
                {isEdited && booking.review.updatedAt
                  ? ` (Đã sửa ${formatVnDateTime(booking.review.updatedAt)})`
                  : ""}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 py-0.5">
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <Star
                    key={star}
                    className={cn(
                      "size-4",
                      star <= booking.review!.rating
                        ? "fill-amber-500 text-amber-500"
                        : "text-muted-foreground/30",
                    )}
                  />
                ))}
                <span className="ml-1.5 text-xs font-bold text-foreground">
                  {booking.review.rating}/5 sao
                </span>
              </div>

              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                  booking.review.priceMatched
                    ? "border-emerald-300 bg-white/80 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                    : "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
                )}
              >
                <ShieldCheck className="size-3.5 shrink-0" />
                {booking.review.priceMatched
                  ? "Đúng giá niêm yết"
                  : "Có chênh lệch chi phí"}
              </span>
            </div>

            {booking.review.comment && (
              <p className="rounded-lg border border-emerald-200/80 bg-white/85 p-3 text-sm leading-relaxed text-foreground italic whitespace-pre-wrap break-words [overflow-wrap:anywhere] dark:border-emerald-800/60 dark:bg-background/60">
                “{booking.review.comment}”
              </p>
            )}
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* 1–5 ngôi sao & nhãn mức độ hài lòng */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Mức độ hài lòng của bạn
            </label>
            <div
              className="flex flex-wrap items-center gap-1.5"
              onMouseLeave={() => setHoverRating(null)}
            >
              {[1, 2, 3, 4, 5].map((value) => {
                const active = value <= displayRating;
                return (
                  <button
                    key={value}
                    type="button"
                    disabled={isPending}
                    onClick={() => setRating(value)}
                    onMouseEnter={() => setHoverRating(value)}
                    aria-label={`${value} sao`}
                    aria-pressed={value === rating}
                    className="cursor-pointer rounded-lg p-1 transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Star
                      className={cn(
                        "size-7 transition-colors",
                        active
                          ? "fill-amber-500 text-amber-500"
                          : "text-slate-300 dark:text-muted-foreground/35",
                      )}
                    />
                  </button>
                );
              })}
              <span className="ml-2 text-sm font-bold text-foreground">
                {RATING_LABELS[displayRating]}
              </span>
            </div>
          </div>

          {/* Minh bạch giá niêm yết (priceMatched) */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Chi phí thực tế có đúng với giá niêm yết không? *
            </label>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  setPriceMatched(true);
                  if (formError) setFormError(null);
                }}
                aria-pressed={priceMatched === true}
                className={cn(
                  "flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border p-3 text-left text-xs font-semibold transition-all",
                  priceMatched === true
                    ? "border-primary bg-primary/10 text-primary ring-2 ring-primary/20"
                    : "border-border bg-background text-foreground hover:bg-muted/60",
                )}
              >
                <CheckCircle2 className="size-4 shrink-0" />
                <span>Đúng giá niêm yết</span>
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  setPriceMatched(false);
                  if (formError) setFormError(null);
                }}
                aria-pressed={priceMatched === false}
                className={cn(
                  "flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border p-3 text-left text-xs font-semibold transition-all",
                  priceMatched === false
                    ? "border-amber-500 bg-amber-50 text-amber-900 ring-2 ring-amber-500/20 dark:bg-amber-950/40 dark:text-amber-200"
                    : "border-border bg-background text-foreground hover:bg-muted/60",
                )}
              >
                <AlertCircle className="size-4 shrink-0" />
                <span>Có chênh lệch / phát sinh</span>
              </button>
            </div>
            {formError && (
              <p className="text-xs font-medium text-destructive">{formError}</p>
            )}
          </div>

          {/* Gợi ý nhận xét nhanh */}
          <div className="space-y-1.5">
            <span className="block text-xs text-muted-foreground">
              Gợi ý nhận xét nhanh:
            </span>
            <div className="flex flex-wrap gap-2">
              {QUICK_COMMENTS.map((snippet) => {
                const selected = hasQuickComment(comment, snippet);
                return (
                  <button
                    key={snippet}
                    type="button"
                    disabled={isPending}
                    aria-pressed={selected}
                    onClick={() => handleAddQuickComment(snippet)}
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-60",
                      selected
                        ? "border-primary/40 bg-primary/10 text-primary"
                        : "border-border bg-muted/60 text-foreground hover:border-primary/40 hover:bg-primary/10 hover:text-primary",
                    )}
                  >
                    {selected ? (
                      <Check className="size-3 shrink-0" />
                    ) : (
                      <span>+</span>
                    )}
                    <span>{snippet}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Ô nhận xét 3 dòng rộng hết thẻ */}
          <div className="space-y-1.5">
            <textarea
              ref={commentInputRef}
              rows={3}
              maxLength={MAX_COMMENT_LENGTH}
              disabled={isPending}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={`Chia sẻ thêm cảm nhận của bạn về chất lượng phục vụ của ${providerDisplayName || "nhà cung cấp"}...`}
              className="w-full min-w-0 resize-y rounded-xl border border-input bg-muted/40 p-3 text-sm leading-relaxed text-foreground transition placeholder:text-muted-foreground focus:border-primary focus:bg-background focus:ring-2 focus:ring-primary/20 focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>Nhận xét không bắt buộc</span>
              <span className="tabular-nums">
                {comment.length.toLocaleString("vi-VN")}/
                {MAX_COMMENT_LENGTH.toLocaleString("vi-VN")} ký tự
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5">
            {isEditing && (
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={handleCancelEdit}
                className="min-h-[44px] rounded-xl px-4 font-semibold"
              >
                <X className="size-4" />
                Hủy
              </Button>
            )}
            <Button
              type="submit"
              disabled={isPending}
              className="min-h-[44px] rounded-xl px-6 font-semibold"
            >
              {isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Đang lưu...
                </>
              ) : (
                <>
                  <Send className="size-4" />
                  {isEditing ? "Lưu thay đổi" : "Gửi đánh giá"}
                </>
              )}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}

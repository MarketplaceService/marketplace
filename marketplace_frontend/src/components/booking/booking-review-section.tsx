"use client";

import { StatusLabel } from "@/components/ui/status-label";
import { Button } from "@/components/ui/button";
import {
  useCreateBookingReview,
  useUpdateBookingReview,
} from "@/hooks/use-bookings";
import { cn } from "@/lib/utils";
import { formatVnDateTime } from "@/lib/vn-time";
import type { BookingDetail } from "@/types/booking.types";
import { Loader2, Star } from "lucide-react";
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
      className="scroll-mt-24 space-y-4 rounded-[10px] border border-border bg-card p-5 focus-visible:outline-1 focus-visible:outline-border sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <h2 className="font-serif text-lg font-semibold text-foreground sm:text-xl">
          {isEditing ? "Chỉnh sửa đánh giá" : "Đánh giá dịch vụ"}
        </h2>
        {canEdit && !isEditing && (
          <Button type="button" variant="outline" onClick={handleStartEdit} className="h-9 rounded-md">
            Chỉnh sửa
          </Button>
        )}
      </div>

      {!showForm && booking.review ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <StatusLabel tone="success">
              {isCustomerOwner ? "Đã đánh giá" : "Khách đã đánh giá"}
            </StatusLabel>
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              {formatVnDateTime(booking.review.createdAt)}
              {isEdited && booking.review.updatedAt
                ? ` — Đã sửa ${formatVnDateTime(booking.review.updatedAt)}`
                : ""}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((star) => (
                <Star
                  key={star}
                  aria-hidden="true"
                  className={cn(
                    "size-4",
                    star <= booking.review!.rating
                      ? "fill-tertiary text-tertiary"
                      : "text-border",
                  )}
                />
              ))}
              <span className="ml-1 font-mono font-semibold text-foreground tabular-nums">{booking.review.rating}/5</span>
            </div>
            <span className="text-muted-foreground">
              {booking.review.priceMatched ? "Đúng giá niêm yết" : "Có chênh lệch chi phí"}
            </span>
          </div>
          {booking.review.comment && (
            <p className="wrap-anywhere whitespace-pre-wrap text-sm leading-relaxed text-foreground">
              {booking.review.comment}
            </p>
          )}
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* 1–5 ngôi sao & nhãn mức độ hài lòng */}
          <div className="space-y-2">
            <label className="block text-sm font-medium text-foreground">
              Mức độ hài lòng
            </label>
            <div
              className="flex flex-wrap items-center gap-1"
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
                    className="cursor-pointer rounded-md p-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Star
                      className={cn(
                        "size-7 transition-colors",
                        active
                          ? "fill-tertiary text-tertiary"
                          : "text-border",
                      )}
                    />
                  </button>
                );
              })}
              <span className="ml-2 text-sm font-semibold text-foreground">
                {RATING_LABELS[displayRating]}
              </span>
            </div>
          </div>

          {/* Minh bạch giá niêm yết (priceMatched) */}
          <div className="space-y-2">
            <label className="block text-sm font-medium text-foreground">
              Chi phí thực tế so với giá niêm yết *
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
                  "flex min-h-10 cursor-pointer items-center rounded-md border p-3 text-left text-sm font-medium transition-colors",
                  priceMatched === true
                    ? "border-primary bg-accent/40 text-primary"
                    : "border-border bg-background text-foreground hover:bg-muted/60",
                )}
              >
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
                  "flex min-h-10 cursor-pointer items-center rounded-md border p-3 text-left text-sm font-medium transition-colors",
                  priceMatched === false
                    ? "border-primary bg-accent/40 text-primary"
                    : "border-border bg-background text-foreground hover:bg-muted/60",
                )}
              >
                <span>Có chênh lệch / phát sinh</span>
              </button>
            </div>
            {formError && (
              <p role="alert" className="text-xs font-medium text-destructive">{formError}</p>
            )}
          </div>

          {/* Gợi ý nhận xét nhanh */}
          <div className="space-y-1.5">
            <span className="block text-xs text-muted-foreground">
              Gợi ý nhận xét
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
                      "inline-flex cursor-pointer items-center gap-1 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                      selected
                        ? "border-primary bg-accent/40 font-semibold text-primary"
                        : "border-border bg-card text-foreground hover:bg-muted",
                    )}
                  >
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
              aria-label="Nhận xét"
              placeholder={`Nhận xét về ${providerDisplayName || "thợ"}`}
              className="w-full min-w-0 resize-y rounded-md border border-input bg-background p-3 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary/20"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>Nhận xét không bắt buộc</span>
              <span className="font-mono tabular-nums">
                {comment.length.toLocaleString("vi-VN")}/
                {MAX_COMMENT_LENGTH.toLocaleString("vi-VN")} ký tự
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {isEditing && (
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={handleCancelEdit}
                className="h-10 rounded-md px-4 font-medium"
              >
                Hủy
              </Button>
            )}
            <Button
              type="submit"
              disabled={isPending}
              className="h-10 rounded-md px-5 font-semibold"
            >
              {isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Đang lưu...
                </>
              ) : (
                <>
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

"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { formatVnDateTime } from "@/lib/vn-time";
import type {
  ProviderReviewItem,
  ProviderReviewsResponse,
} from "@/services/provider.services";
import { ChevronLeft, ChevronRight, Eye, MessageSquareText, Star } from "lucide-react";
import Link from "next/link";

export function ProviderReviewsCard({
  data,
  isLoading,
  page,
  onPageChange,
  getBookingDetailHref,
}: {
  data?: ProviderReviewsResponse;
  isLoading?: boolean;
  page: number;
  onPageChange: (nextPage: number) => void;
  getBookingDetailHref?: (review: ProviderReviewItem) => string | null;
}) {
  if (isLoading) {
    return (
      <div className="space-y-4 rounded-[10px] border border-border bg-card p-5">
        <div className="h-6 w-52 animate-pulse rounded-md bg-muted" />
        {[1, 2].map((i) => (
          <div key={i} className="space-y-2 border-t border-border pt-4">
            <div className="h-4 w-40 animate-pulse rounded-md bg-muted" />
            <div className="h-12 animate-pulse rounded-md bg-muted" />
          </div>
        ))}
      </div>
    );
  }

  const items = data?.items ?? [];
  const reviewCount = data?.reviewCount ?? 0;
  const totalPages = data?.totalPages ?? 1;

  return (
    <div className="space-y-5 rounded-[10px] border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
        <div>
          <h2 className="font-serif text-lg font-semibold text-foreground">
            Đánh giá từ khách hàng
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Đối chiếu hình ảnh thực tế khi nghiệm thu
          </p>
        </div>
        <span className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
          {reviewCount} đánh giá
        </span>
      </div>

      {items.length === 0 ? (
        <div className="space-y-2 rounded-[10px] border border-dashed border-border px-4 py-8 text-center">
          <MessageSquareText className="mx-auto size-7 text-muted-foreground" />
          <p className="text-sm font-semibold text-foreground">
            Chưa có đánh giá nào
          </p>
          <p className="text-xs text-muted-foreground">
            Thợ chưa có nhận xét từ đơn hoàn thành. Hãy là người đầu tiên trải nghiệm và đánh giá!
          </p>
        </div>
      ) : (
        <div className="divide-y divide-border">
          {items.map((review) => {
            const beforePhoto = review.inspectionImages?.before?.[0];
            const afterPhoto = review.inspectionImages?.after?.[0];
            const detailHref = getBookingDetailHref?.(review) ?? null;
            return (
              <article key={review.id} className="space-y-3 py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Avatar className="size-9 rounded-md border border-border">
                      {review.customer.avatarUrl && (
                        <AvatarImage
                          src={review.customer.avatarUrl}
                          alt={review.customer.name}
                          className="rounded-md object-cover"
                        />
                      )}
                      <AvatarFallback className="rounded-md bg-muted text-xs font-semibold text-foreground">
                        {review.customer.name.charAt(0).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <div className="flex flex-wrap items-center gap-x-2 text-sm font-semibold text-foreground">
                        <span>{review.customer.name}</span>
                        {review.customer.ward && (
                          <span className="text-xs font-normal text-muted-foreground">
                            — {review.customer.ward}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center gap-0.5">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            className={cn(
                              "size-3.5",
                              star <= review.rating
                                ? "fill-tertiary text-tertiary"
                                : "text-border",
                            )}
                          />
                        ))}
                        <span className="ml-1.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                          {formatVnDateTime(review.createdAt)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-medium text-foreground">{review.serviceTitle}</span>
                    <span className={review.priceMatched ? "rounded-md bg-success-subtle px-2 py-0.5 font-medium text-success" : "rounded-md bg-warning-subtle px-2 py-0.5 font-medium text-warning"}>
                      {review.priceMatched ? "Đúng giá" : "Chênh lệch giá"}
                    </span>
                  </div>
                </div>

                {review.comment && (
                  <p className="wrap-anywhere text-sm leading-relaxed text-foreground">
                    {review.comment}
                  </p>
                )}

                {(beforePhoto || afterPhoto) && (
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    {beforePhoto && (
                      <a
                        href={beforePhoto.url}
                        target="_blank"
                        rel="noreferrer"
                        className="group relative block overflow-hidden rounded-md border border-border bg-muted"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={beforePhoto.url}
                          alt="Ảnh trước khi sửa"
                          className="h-24 w-full object-cover transition-opacity duration-150 group-hover:opacity-90"
                        />
                        <span className="absolute bottom-1.5 left-1.5 rounded-md bg-band/85 px-2 py-0.5 text-[11px] font-medium text-band-foreground">
                          Trước khi sửa
                        </span>
                      </a>
                    )}
                    {afterPhoto && (
                      <a
                        href={afterPhoto.url}
                        target="_blank"
                        rel="noreferrer"
                        className="group relative block overflow-hidden rounded-md border border-border bg-muted"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={afterPhoto.url}
                          alt="Ảnh sau khi sửa"
                          className="h-24 w-full object-cover transition-opacity duration-150 group-hover:opacity-90"
                        />
                        <span className="absolute bottom-1.5 left-1.5 rounded-md bg-primary px-2 py-0.5 text-[11px] font-medium text-primary-foreground">
                          Sau khi sửa
                        </span>
                      </a>
                    )}
                  </div>
                )}

                {detailHref && (
                  <div className="flex justify-end pt-1">
                    <Link
                      href={detailHref}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                    >
                      <Eye className="size-3.5" />
                      Chi tiết
                    </Link>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-border pt-3">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(Math.max(1, page - 1))}
            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="size-3.5" />
            Trước
          </button>
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            Trang {page} / {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onPageChange(Math.min(totalPages, page + 1))}
            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
          >
            Sau
            <ChevronRight className="size-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

"use client";

import { useServiceDetail } from "@/hooks/use-discovery";
import type { ServiceDetailItem } from "@/types/discovery.types";
import {
  ArrowRight,
  Clock,
  Info,
  ShieldCheck,
  Star,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar";

interface ServiceDetailDialogProps {
  serviceId: string | null;
  open: boolean;
  onClose: () => void;
  fallbackService?: ServiceDetailItem | null;
  hideBookingAction?: boolean;
}

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("vi-VN").format(amount) + "đ";
}

function getPriceUnitLabel(unit: string): string {
  switch (unit) {
    case "FIXED":
      return "Cố định";
    case "HOURLY":
      return "Theo giờ";
    case "FROM":
      return "Giá từ";
    default:
      return unit;
  }
}

export function ServiceDetailDialog({
  serviceId,
  open,
  onClose,
  fallbackService = null,
  hideBookingAction = false,
}: ServiceDetailDialogProps) {
  const { data: service, isLoading, isError } = useServiceDetail(
    open && !fallbackService ? serviceId : null,
  );
  const activeService = fallbackService ?? service;
  const showLoading = !fallbackService && isLoading;
  const showError = !fallbackService && (isError || !service);

  // Đóng modal khi nhấn phím Escape
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  // Khóa scroll khi mở modal
  useEffect(() => {
    if (open) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-band/60 backdrop-blur-xs transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="flex min-h-full items-center justify-center p-4">
        <div className="relative z-10 max-h-[90dvh] w-full max-w-xl space-y-5 overflow-y-auto rounded-xl border border-border bg-card p-5 text-left sm:p-6 animate-in fade-in zoom-in-95 duration-150">
          {/* Header Modal */}
          <div className="flex items-start justify-between border-b border-border pb-3">
            <div className="flex-1 pr-3">
              {showLoading ? (
                <div className="space-y-2">
                  <div className="h-4 w-24 animate-pulse rounded-md bg-muted" />
                  <div className="h-6 w-3/4 animate-pulse rounded-md bg-muted" />
                </div>
              ) : (
                <>
                  <span className="mb-1.5 inline-block rounded-md bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground">
                    {activeService?.category?.name || "Dịch vụ dân sinh"}
                  </span>
                  <h3 className="font-serif text-xl font-semibold text-foreground">
                    {activeService?.title || "Chi tiết dịch vụ"}
                  </h3>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              title="Đóng modal"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {showLoading ? (
            <div className="space-y-4 py-2">
              <div className="flex items-center gap-3.5 py-2">
                <div className="h-11 w-11 shrink-0 animate-pulse rounded-md bg-muted" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-32 animate-pulse rounded-md bg-muted" />
                  <div className="h-3 w-48 animate-pulse rounded-md bg-muted" />
                </div>
              </div>
              <div className="space-y-2 border-t border-border pt-4">
                <div className="h-3 w-28 animate-pulse rounded-md bg-muted" />
                <div className="h-4 w-full animate-pulse rounded-md bg-muted" />
                <div className="h-4 w-5/6 animate-pulse rounded-md bg-muted" />
              </div>
              <div className="h-16 animate-pulse rounded-md bg-muted/60" />
            </div>
          ) : showError || !activeService ? (
            <div className="space-y-3 py-8 text-center">
              <p className="text-sm font-medium text-destructive">
                Không thể tải thông tin dịch vụ. Vui lòng thử lại sau.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded-md border border-border bg-background px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
              >
                Đóng
              </button>
            </div>
          ) : (
            <>
              {/* Thông tin Nhà cung cấp phụ trách */}
              <div className="flex flex-wrap items-center justify-between gap-3 sm:flex-nowrap">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <Avatar className="size-11 shrink-0 rounded-md border border-border">
                    <AvatarImage
                      src={activeService.provider?.avatar ?? undefined}
                      alt={activeService.provider?.displayName}
                      className="rounded-md object-cover"
                    />
                    <AvatarFallback className="rounded-md bg-accent font-semibold text-accent-foreground">
                      {activeService.provider?.displayName?.charAt(0) || "T"}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-foreground">
                        {activeService.provider?.displayName}
                      </span>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 text-xs ${
                          activeService.provider?.reviewCount > 0
                            ? "font-mono font-semibold text-foreground tabular-nums"
                            : "font-medium text-muted-foreground"
                        }`}
                      >
                        <Star
                          className={`h-3.5 w-3.5 ${
                            activeService.provider?.reviewCount > 0
                              ? "fill-tertiary text-tertiary"
                              : "text-muted-foreground/70"
                          }`}
                        />
                        <span>
                          {activeService.provider?.reviewCount > 0
                            ? `${activeService.provider.ratingAverage.toFixed(1)} (${activeService.provider.reviewCount})`
                            : "Chưa có đánh giá"}
                        </span>
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-success-subtle px-2 py-0.5 text-[11px] font-medium text-success">
                        <ShieldCheck className="h-3 w-3" />
                        Đã xác minh
                      </span>
                    </div>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-xs text-muted-foreground">
                      <span>
                        <span className="font-mono tabular-nums">{activeService.provider?.experienceYears || 0}</span> năm kinh nghiệm
                      </span>
                      {activeService.provider?.serviceAreas?.[0]?.areaName && (
                        <>
                          <span className="h-3 w-px bg-border" aria-hidden="true" />
                          <span className="truncate">{activeService.provider.serviceAreas[0].areaName}</span>
                        </>
                      )}
                    </p>
                  </div>
                </div>
                {!hideBookingAction && activeService.provider?.id && (
                  <Link
                    href={`/providers/${activeService.provider.id}?serviceId=${activeService.id}`}
                    onClick={onClose}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                  >
                    <span>Xem hồ sơ</span>
                  </Link>
                )}
              </div>

              {/* Mô tả công việc chi tiết */}
              <div className="space-y-1.5 border-t border-border pt-4">
                <h4 className="text-sm font-semibold text-foreground">
                  Mô tả công việc chi tiết
                </h4>
                <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                  {activeService.description ||
                    "Nhà cung cấp chưa cập nhật mô tả chi tiết cho dịch vụ này."}
                </p>
              </div>

              {/* Tóm tắt 3 thông số chi phí căn cột */}
              <div className="grid grid-cols-2 gap-4 border-t border-border pt-4 sm:grid-cols-3">
                <div className="space-y-0.5">
                  <span className="text-xs text-muted-foreground">
                    Giá cơ bản
                  </span>
                  <p className="font-mono text-base font-semibold text-primary tabular-nums">
                    {formatCurrency(activeService.basePrice)}
                  </p>
                </div>
                <div className="space-y-0.5">
                  <span className="text-xs text-muted-foreground">
                    Hình thức tính giá
                  </span>
                  <p className="text-sm font-semibold text-foreground">
                    {getPriceUnitLabel(activeService.priceUnit)}
                  </p>
                </div>
                <div className="col-span-2 space-y-0.5 sm:col-span-1">
                  <span className="text-xs text-muted-foreground">
                    Thời lượng ước tính
                  </span>
                  <p className="flex items-center gap-1 font-mono text-sm font-semibold text-foreground tabular-nums">
                    <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                    <span>{activeService.durationMinutes} phút</span>
                  </p>
                </div>
              </div>

              {/* Quy chuẩn phụ phí di chuyển S18.2 (khối phẳng không viền card) */}
              <div className="space-y-1.5 border-t border-border pt-4 text-xs text-muted-foreground">
                <div className="flex items-center gap-1.5 font-semibold text-foreground">
                  <Info className="h-4 w-4 shrink-0 text-primary" />
                  <span>Quy tắc phụ phí di chuyển</span>
                </div>
                <ul className="space-y-1 pl-5.5 text-foreground/85">
                  <li className="list-disc">
                    Cự ly ≤ <span className="font-mono tabular-nums">3</span> km: <strong className="font-semibold text-success">Miễn phí (0đ)</strong>.
                  </li>
                  <li className="list-disc">
                    Cự ly &gt; <span className="font-mono tabular-nums">3</span> km: <strong className="font-mono font-semibold text-foreground tabular-nums">+5.000đ/km</strong> cho phần vượt, cộng trực tiếp khi xác nhận đặt lịch.
                  </li>
                </ul>
              </div>

              {/* Nút hành động Modal */}
              <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="cursor-pointer rounded-md border border-border bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                >
                  Đóng
                </button>
                {!hideBookingAction && (
                  <Link
                    href={`/providers/${activeService.provider?.id}?serviceId=${activeService.id}`}
                    onClick={onClose}
                    className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                  >
                    <span>Chọn khung giờ đặt lịch</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

"use client";

import { cn } from "@/lib/utils";
import type { ReportStatus } from "@/types/report.types";

const ADMIN_LABELS: Record<ReportStatus, string> = {
  OPEN: "Mới tiếp nhận",
  REVIEWING: "Đang xem xét",
  RESOLVED: "Đã giải quyết",
  REJECTED: "Từ chối",
};

const CUSTOMER_LABELS: Record<ReportStatus, string> = {
  OPEN: "Đang chờ xử lý",
  REVIEWING: "Đang xem xét",
  RESOLVED: "Đã giải quyết",
  REJECTED: "Đã từ chối",
};

const STATUS_STYLES: Record<ReportStatus, string> = {
  OPEN: "border-red-200 bg-red-50 text-destructive dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300",
  REVIEWING:
    "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300",
  RESOLVED:
    "border-emerald-200 bg-emerald-50 text-primary dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300",
  REJECTED:
    "border-border bg-muted text-muted-foreground",
};

export function ReportStatusBadge({
  status,
  audience = "admin",
  className,
}: {
  status: ReportStatus;
  audience?: "customer" | "admin";
  className?: string;
}) {
  const label =
    audience === "customer" ? CUSTOMER_LABELS[status] : ADMIN_LABELS[status];
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap",
        STATUS_STYLES[status],
        className,
      )}
    >
      {label}
    </span>
  );
}

"use client";

import { StatusLabel, type StatusTone } from "@/components/ui/status-label";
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

const STATUS_TONES: Record<ReportStatus, StatusTone> = {
  OPEN: "attention",
  REVIEWING: "neutral",
  RESOLVED: "success",
  REJECTED: "neutral",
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
    <StatusLabel tone={STATUS_TONES[status]} className={className}>
      {label}
    </StatusLabel>
  );
}

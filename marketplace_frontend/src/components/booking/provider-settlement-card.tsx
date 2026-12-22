"use client";

import { useProviderSettlement } from "@/hooks/use-settlements";
import { formatVnd } from "@/lib/travel-fee";
import { cn } from "@/lib/utils";
import { formatVnDateTime } from "@/lib/vn-time";
import type { BookingDetail } from "@/types/booking.types";
import { ClipboardCheck } from "lucide-react";

/** Thợ xem trạng thái quyết toán (mô phỏng) của đơn mình nhận. Không bao giờ hiện là đã chuyển khoản */
export function ProviderSettlementCard({ booking }: { booking: BookingDetail }) {
  const enabled = booking.status === "COMPLETED";
  const { data, isLoading } = useProviderSettlement(booking.id, enabled);

  if (!enabled) return null;

  const recorded = data?.state === "recorded_simulated" ? data.settlement : null;

  return (
    <section className="rounded-2xl border border-border bg-card p-6 shadow-xs space-y-3">
      <div className="flex items-center gap-2">
        <ClipboardCheck className="size-4 text-primary" />
        <h2 className="text-base font-semibold text-foreground">Quyết toán</h2>
      </div>
      {isLoading || !data ? (
        <div className="h-10 animate-pulse rounded-xl bg-muted" />
      ) : (
        <div
          className={cn(
            "space-y-1 rounded-xl border p-3 text-sm",
            recorded
              ? "border-emerald-300/70 bg-emerald-50 text-emerald-900 dark:border-emerald-700/60 dark:bg-emerald-950/40 dark:text-emerald-200"
              : "border-border bg-muted/40 text-foreground",
          )}
        >
          <p>{data.message}</p>
          {data.dueAt && !recorded && (
            <p className="text-xs">
              Hệ thống tự ghi nhận lúc {formatVnDateTime(data.dueAt)} nếu đơn vẫn đủ điều kiện.
            </p>
          )}
          {recorded && (
            <p className="text-xs">
              Số tiền ghi nhận {formatVnd(recorded.amount)} · lúc {formatVnDateTime(recorded.recordedAt)} ·{" "}
              {recorded.recordedBy === "SYSTEM" ? "Hệ thống tự ghi nhận" : "Quản trị viên ghi nhận"}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

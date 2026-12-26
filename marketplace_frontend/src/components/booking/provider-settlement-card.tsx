"use client";

import { StatusLabel } from "@/components/ui/status-label";
import { useProviderSettlement } from "@/hooks/use-settlements";
import { formatVnd } from "@/lib/travel-fee";
import { formatVnDateTime } from "@/lib/vn-time";
import type { BookingDetail } from "@/types/booking.types";


/** Thợ xem trạng thái quyết toán (mô phỏng) của đơn mình nhận. Không bao giờ hiện là đã chuyển khoản */
export function ProviderSettlementCard({ booking }: { booking: BookingDetail }) {
  const enabled = booking.status === "COMPLETED";
  const { data, isLoading } = useProviderSettlement(booking.id, enabled);

  if (!enabled) return null;

  const recorded = data?.state === "recorded_simulated" ? data.settlement : null;

  return (
    <section className="min-w-0 space-y-3 rounded-[10px] border border-border bg-card p-5">
      <div className="flex items-center gap-2">
        <h2 className="font-serif text-base font-semibold text-foreground">Quyết toán</h2>
      </div>
      {isLoading || !data ? (
        <div className="h-10 animate-pulse rounded-md bg-muted" />
      ) : (
        <div className="space-y-2">
          <StatusLabel
            tone={recorded ? "success" : "neutral"}
            className="px-3 py-2 text-sm leading-relaxed"
          >
            {data.message}
          </StatusLabel>
          {data.dueAt && !recorded && (
            <p className="text-xs text-muted-foreground">
              Hệ thống tự ghi nhận lúc{" "}
              <span className="font-mono text-foreground tabular-nums">
                {formatVnDateTime(data.dueAt)}
              </span>{" "}
              nếu đơn vẫn đủ điều kiện.
            </p>
          )}
          {recorded && (
            <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              <span>
                Số tiền ghi nhận{" "}
                <span className="font-mono font-medium text-foreground tabular-nums">
                  {formatVnd(recorded.amount)}
                </span>
              </span>
              <span>
                lúc{" "}
                <span className="font-mono tabular-nums">
                  {formatVnDateTime(recorded.recordedAt)}
                </span>
              </span>
              <span>
                ({recorded.recordedBy === "SYSTEM" ? "Hệ thống tự ghi nhận" : "Quản trị viên ghi nhận"})
              </span>
            </p>
          )}
        </div>
      )}
    </section>
  );
}

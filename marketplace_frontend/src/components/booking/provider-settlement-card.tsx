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
    <section className="rounded-xl border border-border bg-card p-4 sm:p-6 space-y-3">
      <div className="flex items-center gap-2">
        <h2 className="text-base font-semibold text-foreground">Quyết toán</h2>
      </div>
      {isLoading || !data ? (
        <div className="h-10 animate-pulse rounded-xl bg-muted" />
      ) : (
        <div className="space-y-2">
          <StatusLabel tone={recorded ? "success" : "neutral"} className="text-sm">
            {data.message}
          </StatusLabel>
          {recorded && (
            <p className="text-xs">
              Số tiền ghi nhận {formatVnd(recorded.amount)} · lúc {formatVnDateTime(recorded.recordedAt)}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

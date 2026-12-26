import Link from "next/link";
import type { BookingCommissionBreakdown } from "@/types/booking.types";
import { formatVnd } from "@/lib/travel-fee";

export function CodAvailability({
  fee,
  summary = false,
}: {
  fee?: BookingCommissionBreakdown;
  summary?: boolean;
}) {
  if (!fee?.cod) return null;
  const { available, remaining, missing } = fee.cod;
  return (
    <div className="space-y-1 rounded-md bg-muted/60 p-3 text-xs">
      {summary && (
        <p className="flex flex-wrap gap-x-2">
          <span>
            Hoa hồng <span className="font-mono font-medium text-foreground tabular-nums">{formatVnd(fee.estimatedCommission)}</span>
          </span>
          <span>
            — Dự kiến nhận <span className="font-mono font-medium text-foreground tabular-nums">{formatVnd(fee.estimatedNetIncome)}</span>
          </span>
        </p>
      )}
      <p className="flex flex-wrap gap-x-2">
        <span>
          Ví khả dụng <strong className="font-mono tabular-nums">{formatVnd(available)}</strong>
        </span>
        <span>
          — Hạn mức còn <strong className="font-mono tabular-nums">{formatVnd(remaining)}</strong>
        </span>
      </p>
      {missing > 0 ? (
        <p className="text-destructive">
          Thiếu <span className="font-mono font-semibold tabular-nums">{formatVnd(missing)}</span> để nhận đơn.{" "}
          <Link className="underline" href="/provider/wallet">
            Xem ví và trả nợ
          </Link>{" "}
          hoặc nhận đơn PayOS để tích lũy.
        </p>
      ) : (
        <p>
          Giữ <span className="font-mono font-medium tabular-nums">{formatVnd(Math.min(available, fee.estimatedCommission))}</span> từ ví và{" "}
          <span className="font-mono font-medium tabular-nums">{formatVnd(Math.max(0, fee.estimatedCommission - available))}</span> hạn mức khi nhận đơn.
        </p>
      )}
    </div>
  );
}

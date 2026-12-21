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
    <div className="space-y-1 rounded-lg bg-muted/60 p-3 text-xs">
      {summary && (
        <p>
          Hoa hồng {formatVnd(fee.estimatedCommission)} · Dự kiến nhận{" "}
          {formatVnd(fee.estimatedNetIncome)}
        </p>
      )}
      <p>
        Ví khả dụng <strong>{formatVnd(available)}</strong> · Hạn mức còn{" "}
        <strong>{formatVnd(remaining)}</strong>
      </p>
      {missing > 0 ? (
        <p className="text-destructive">
          Thiếu {formatVnd(missing)} để nhận đơn.{" "}
          <Link className="underline" href="/provider/wallet">
            Xem ví và trả nợ
          </Link>{" "}
          hoặc nhận đơn PayOS để tích lũy.
        </p>
      ) : (
        <p>
          Giữ {formatVnd(Math.min(available, fee.estimatedCommission))} từ ví và{" "}
          {formatVnd(Math.max(0, fee.estimatedCommission - available))} hạn mức khi nhận đơn.
        </p>
      )}
    </div>
  );
}

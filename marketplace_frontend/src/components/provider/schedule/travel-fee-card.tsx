import {
  calculateTravelFee,
  formatVnd,
  FREE_TRAVEL_KM,
  TRAVEL_FEE_PER_KM,
} from "@/lib/travel-fee";
import { Truck } from "lucide-react";
import { formatKm } from "./service-area-card";

const EXAMPLE_DISTANCE_KM = 5;

export function TravelFeeCard({ radiusKm }: { radiusKm: number }) {
  const feeAtRadius = calculateTravelFee(radiusKm);

  return (
    <section className="rounded-[10px] border border-border bg-card p-5 sm:p-6">
      <h2 className="flex items-center gap-2 font-serif text-lg font-semibold text-foreground">
        <Truck className="size-4 text-muted-foreground" />
        Quy tắc tính phí di chuyển tự động
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Áp dụng thống nhất toàn sàn Servigo để hỗ trợ chi phí đi lại, tự động tính vào hóa đơn khi
        khách đặt lịch.
      </p>

      {/* Cột bên phải khá hẹp nên số tiền nằm dòng riêng để không bị ngắt giữa chừng */}
      <ol className="mt-4 divide-y divide-border border-t border-border text-sm">
        <li className="py-3">
          <span className="flex items-center gap-2 text-foreground">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-muted font-mono text-xs font-semibold text-foreground tabular-nums">
              1
            </span>
            Khoảng cách từ <span className="font-mono tabular-nums">{FREE_TRAVEL_KM}.0</span> km trở xuống
          </span>
          <p className="mt-1 pl-8 font-mono font-semibold text-success tabular-nums">0 đ (Miễn phí di chuyển)</p>
        </li>
        <li className="py-3">
          <span className="flex items-center gap-2 text-foreground">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-muted font-mono text-xs font-semibold text-foreground tabular-nums">
              2
            </span>
            Từ km thứ <span className="font-mono tabular-nums">{FREE_TRAVEL_KM + 1}</span> trở đi (&gt; <span className="font-mono tabular-nums">{FREE_TRAVEL_KM}.0</span> km)
          </span>
          <p className="mt-1 pl-8 font-mono font-semibold text-primary tabular-nums">
            +{formatVnd(TRAVEL_FEE_PER_KM)} / km vượt
          </p>
        </li>
      </ol>

      <div className="mt-3 space-y-2 rounded-md bg-muted/55 p-3.5 text-sm">
        <p className="flex items-start justify-between gap-3">
          <span className="text-muted-foreground">
            Ví dụ: khách cách <strong className="font-mono tabular-nums">{EXAMPLE_DISTANCE_KM}.0 km</strong> (vượt{" "}
            <span className="font-mono tabular-nums">{EXAMPLE_DISTANCE_KM - FREE_TRAVEL_KM}.0</span> km)
          </span>
          <span className="shrink-0 whitespace-nowrap font-mono font-semibold text-foreground tabular-nums">
            +{formatVnd(calculateTravelFee(EXAMPLE_DISTANCE_KM))}
          </span>
        </p>
        <p className="flex items-start justify-between gap-3">
          <span className="text-muted-foreground">
            Tại bán kính tối đa hiện tại (<strong className="font-mono tabular-nums">{formatKm(radiusKm)} km</strong>):
          </span>
          <span
            className={`shrink-0 whitespace-nowrap font-mono font-semibold tabular-nums ${feeAtRadius === 0 ? "text-success" : "text-primary"}`}
          >
            {feeAtRadius === 0 ? "Miễn phí" : `+${formatVnd(feeAtRadius)}`}
          </span>
        </p>
      </div>
    </section>
  );
}

"use client";

import { formatVnd } from "@/lib/travel-fee";
import { cn } from "@/lib/utils";
import type {
  PaymentMethod,
  PaymentMethodsResponse,
} from "@/types/booking.types";
import { Banknote, FlaskConical, QrCode, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export interface BookingPaymentMethodSlotProps {
  value: PaymentMethod;
  onChange: (method: PaymentMethod) => void;
  /** Kết quả GET /payments/methods. undefined khi đang tải */
  data: PaymentMethodsResponse | undefined;
  isLoading?: boolean;
  totalPrice?: number;
  codAvailable?: boolean;
}

const WALLET_METHODS: PaymentMethod[] = ["vnpay", "momo", "zalopay"];

function methodCards(isDemo: boolean): {
  method: Extract<PaymentMethod, "payos" | "cod">;
  title: string;
  description: string;
  icon: LucideIcon;
}[] {
  return [
    isDemo
      ? {
          method: "payos",
          title: "Thanh toán online (mô phỏng)",
          description: "Chế độ DEMO: không dùng tiền thật",
          icon: FlaskConical,
        }
      : {
          method: "payos",
          title: "Chuyển khoản VietQR (PayOS)",
          description: "Trả trước sau khi thợ nhận đơn, bằng app ngân hàng",
          icon: QrCode,
        },
    {
      method: "cod",
      title: "Tiền mặt khi nghiệm thu",
      description: "Trả trực tiếp cho thợ sau khi hoàn tất",
      icon: Banknote,
    },
  ];
}

/** Bộ chọn phương thức thanh toán trên trang checkout (screen12). Tiền chỉ được thu sau khi thợ nhận đơn */
export function BookingPaymentMethodSlot({
  value,
  onChange,
  data,
  isLoading,
  totalPrice,
  codAvailable = true,
}: BookingPaymentMethodSlotProps) {
  const options = data?.methods;
  const isDemo = data?.mode === "DEMO";
  const optionOf = (method: PaymentMethod) =>
    options?.find((item) => item.method === method);
  const walletsComingSoon = WALLET_METHODS.every(
    (method) => !optionOf(method)?.enabled,
  );

  return (
    <div className="space-y-3">
      <span
        id="booking-payment-method-label"
        className="block text-xs font-semibold tracking-wide text-muted-foreground"
      >
        Chọn phương thức thanh toán
      </span>

      {isLoading || !options ? (
        <div className="space-y-2">
          <div className="h-16 animate-pulse rounded-xl bg-muted" />
          <div className="h-16 animate-pulse rounded-xl bg-muted" />
        </div>
      ) : (
        <div
          role="radiogroup"
          aria-labelledby="booking-payment-method-label"
          className="space-y-2"
        >
          {methodCards(isDemo).map(({ method, title, description, icon: Icon }) => {
            const option = optionOf(method);
            const enabled = !!option?.enabled && (method !== "cod" || codAvailable);
            const selected = enabled && value === method;
            return (
              <label
                key={method}
                className={cn(
                  "flex min-h-[56px] items-center gap-3 rounded-lg border p-3 transition-colors focus-within:ring-2 focus-within:ring-ring",
                  enabled ? "cursor-pointer" : "cursor-not-allowed opacity-60",
                  selected
                    ? "border-primary bg-card"
                    : "border-border",
                  enabled && !selected && "hover:bg-muted/50",
                )}
              >
                <input
                  type="radio"
                  name="booking-payment-method"
                  value={method}
                  checked={selected}
                  disabled={!enabled}
                  onChange={() => onChange(method)}
                  className="size-4 shrink-0 accent-primary"
                />
                <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-foreground">
                    {title}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {enabled ? description : (option?.reason ?? "Chưa khả dụng")}
                  </span>
                </span>
              </label>
            );
          })}

          {walletsComingSoon && (
            <div className="flex min-h-[56px] items-center gap-3 rounded-xl border border-dashed border-border p-3 opacity-60">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/40 text-muted-foreground">
                <Wallet className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-foreground">
                  Ví điện tử VNPAY / MoMo / ZaloPay
                </span>
                <span className="block text-xs text-muted-foreground">
                  Sắp ra mắt
                </span>
              </span>
            </div>
          )}
        </div>
      )}

      {!isLoading && options && (
        <p className="text-sm leading-relaxed text-muted-foreground">
          {value === "payos" ? (
            <>
              <strong className="text-foreground">Thanh toán sau khi thợ nhận đơn.</strong>{" "}
              Thợ chỉ có thể bắt đầu khi bạn đã thanh toán.{" "}
              {isDemo
                ? "Đây là giao dịch mô phỏng, không dùng tiền thật."
                : "Đây là giao dịch chuyển khoản thật qua PayOS, link có hiệu lực 15 phút."}
            </>
          ) : (
            <>
              Bạn trả{" "}
              <strong className="text-foreground">
                {totalPrice !== undefined ? formatVnd(totalPrice) : "số tiền của đơn"}
              </strong>{" "}
              tiền mặt cho thợ sau khi đối chiếu ảnh trước và sau khi sửa, rồi xác nhận nghiệm thu.
            </>
          )}
        </p>
      )}
    </div>
  );
}

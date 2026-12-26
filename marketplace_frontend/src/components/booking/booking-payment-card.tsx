"use client";

import { checkoutDraftKey, useCancelBooking } from "@/hooks/use-bookings";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { PaymentStatusBadge } from "@/components/booking/booking-status-badge";
import { DemoPaymentPanel } from "@/components/booking/demo-payment-panel";
import {
  PaymentRetryButtons,
  PayosPaymentPanel,
} from "@/components/booking/payos-payment-panel";
import { Button } from "@/components/ui/button";
import { usePaymentMethods, useRetryPayment } from "@/hooks/use-payment";
import {
  getPaymentMethodLabel,
  hasCheckout,
  isBookingPayable,
  isCountedPaid,
  isPaymentLinkExpired,
  isPaymentPending,
  isCashUnconfirmed,
} from "@/lib/payment";
import { FREE_TRAVEL_KM, formatVnd } from "@/lib/travel-fee";
import { formatVnDateTime } from "@/lib/vn-time";
import type {
  BookingDetail,
  BookingPaymentSummary,
  PaymentMode,
} from "@/types/booking.types";
import { ChevronDown, CreditCard, Loader2 } from "lucide-react";

const NOTE_BOX = "space-y-1 border-t border-border pt-3 text-sm leading-relaxed wrap-anywhere";
const INFO_BOX = "space-y-3 border-t border-border pt-3";

const MANUAL_REVIEW_TEXT: Record<string, string> = {
  paid_after_booking_closed: "sau khi đơn đã đóng",
  duplicate_payment: "thêm một lần dù đơn đã được thanh toán",
  partial_payment_booking_closed: "một phần trước khi đơn bị hủy",
};

export function PaymentModeBadge({ mode }: { mode: PaymentMode }) {
  if (mode !== "DEMO") return null;
  return <span className="text-xs font-medium text-muted-foreground">Mô phỏng</span>;
}

function PaidNote({ payment }: { payment: BookingPaymentSummary }) {
  const isDemo = payment.mode === "DEMO";
  return (
    <div className={NOTE_BOX}>
      <p className="flex items-center gap-1.5 text-sm font-semibold">
        {isDemo ? "Đã thanh toán (mô phỏng)" : "Đã thanh toán"}
        {payment.paidAt ? ` lúc ${formatVnDateTime(payment.paidAt)}` : ""}
      </p>
      {payment.transactionId && (
        <p className="font-mono break-all">Mã giao dịch: {payment.transactionId}</p>
      )}
      {isDemo && <p>Không chuyển tiền thật.</p>}
    </div>
  );
}

function ManualReviewNote({ payment }: { payment: BookingPaymentSummary }) {
  const reason = payment.paymentDetails?.manualReviewReason;
  return (
    <div className={NOTE_BOX}>
      <span>
        Servigo đã nhận{" "}
        {formatVnd(
          payment.status === "processing"
            ? (payment.paymentDetails?.amountPaid ?? 0)
            : payment.amount,
        )}
        {payment.mode === "DEMO" ? " (mô phỏng)" : ""}{" "}
        {(reason && MANUAL_REVIEW_TEXT[reason]) ?? "ngoài luồng thông thường"}. Khoản này đang chờ
        Admin xử lý thủ công, đơn không được mở lại.
      </span>
    </div>
  );
}

function RefundedPaymentNote({ payment }: { payment: BookingPaymentSummary }) {
  const refundNote = payment.paymentDetails?.refundNote;
  return (
    <div className={NOTE_BOX}>
      <p className="flex items-start gap-2 font-semibold">
        <span>
          Khoản thanh toán {formatVnd(payment.amount)} đã được ghi nhận hoàn tiền
          {payment.mode === "DEMO" ? " (mô phỏng)" : " trong hệ thống"}
          {payment.refundedAt ? ` lúc ${formatVnDateTime(payment.refundedAt)}` : ""}.
        </span>
      </p>
      {typeof refundNote === "string" && refundNote.trim() && (
        <p className="pl-6 text-xs opacity-90">Ghi chú: {refundNote}</p>
      )}
    </div>
  );
}

function PaymentNote({ payment }: { payment: BookingPaymentSummary }) {
  const details = payment.paymentDetails;
  const text =
    details?.failureReason ??
    details?.cancellationReason ??
    (payment.status === "expired" ? "Hết hạn thanh toán" : null);
  return text ? <p className="text-xs text-muted-foreground">{text}</p> : null;
}

/** Lịch sử các lần thanh toán của đơn: thanh toán lại, đổi phương thức, phiên hết hạn */
function PaymentHistory({ payments }: { payments: BookingPaymentSummary[] }) {
  if (payments.length < 2) return null;
  const ordered = [...payments].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
  return (
    <details className="group border-t border-border pt-2">
      <summary className="flex min-h-[40px] cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium text-foreground">
        <span>
          Lịch sử giao dịch (<span className="font-mono tabular-nums">{payments.length}</span>)
        </span>
        <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      <ol className="divide-y divide-border pt-1">
        {ordered.map((item) => (
          <li key={item.id} className="space-y-1 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                {getPaymentMethodLabel(item.paymentMethod, item.mode)}
                <PaymentModeBadge mode={item.mode} />
              </span>
              <PaymentStatusBadge status={item.status} />
            </div>
            <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              <span className="font-mono font-medium text-foreground tabular-nums">{formatVnd(item.amount)}</span>
              <span>— tạo lúc <span className="font-mono tabular-nums">{formatVnDateTime(item.createdAt)}</span></span>
              {item.paidAt && (
                <span>— trả lúc <span className="font-mono tabular-nums">{formatVnDateTime(item.paidAt)}</span></span>
              )}
            </p>
            <PaymentNote payment={item} />
          </li>
        ))}
      </ol>
    </details>
  );
}

/** Nút mở phiên thanh toán online lần đầu sau khi thợ nhận đơn */
function StartOnlinePayment({
  bookingId,
  serverMode,
  onlineEnabled,
  onlineReason,
}: {
  bookingId: string;
  serverMode: PaymentMode | undefined;
  onlineEnabled: boolean;
  onlineReason: string | null;
}) {
  const { mutate: pay, isPending, variables } = useRetryPayment();
  const isDemo = serverMode === "DEMO";

  return (
    <div className="space-y-3 border-t border-border pt-3">
      <p className="text-sm text-foreground">
        Thợ đã nhận đơn. Thanh toán ngay để thợ bắt đầu làm.
      </p>
      {onlineEnabled ? (
        <>
          {isDemo ? (
            <p className="flex items-start gap-1.5 text-xs font-medium text-muted-foreground">
              Máy chủ chạy chế độ DEMO: không sử dụng tiền thật.
            </p>
          ) : (
            <p className="flex items-start gap-1.5 rounded-md bg-warning-subtle/60 px-3 py-2 text-xs font-medium text-warning">
              Giao dịch chuyển khoản thật qua PayOS: tiền được trừ khỏi tài khoản ngân hàng của bạn.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={isPending}
              onClick={() => pay({ bookingId, method: "payos", redirect: false })}
              className="h-10 rounded-md"
            >
              {isPending && variables?.method === "payos" ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <CreditCard className="size-4" />
              )}
              {isDemo ? "Thanh toán mô phỏng" : "Thanh toán qua PayOS"}
            </Button>
            <PaymentRetryButtons bookingId={bookingId} offerPayos={false} offerCod />
          </div>
        </>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            Thanh toán online chưa khả dụng{onlineReason ? `: ${onlineReason}` : ""}.
          </p>
          <PaymentRetryButtons bookingId={bookingId} offerPayos={false} offerCod />
        </>
      )}
    </div>
  );
}

/**
 * Bảng kê giá và trạng thái thanh toán của đơn (screen4).
 * canManagePayment: người xem là khách của đơn, được thanh toán, thanh toán lại hoặc đổi phương thức.
 * Tiền chỉ được thu sau khi thợ nhận đơn và trước khi thợ bắt đầu làm (với đơn trả trước).
 */
export function BookingPaymentCard({
  booking,
  canManagePayment,
}: {
  booking: BookingDetail;
  canManagePayment: boolean;
}) {
  const changeMethod = useRetryPayment();
  const cancel = useCancelBooking();
  const router = useRouter();
  const client = useQueryClient();
  const snapshot = booking.serviceAddressSnapshot;
  const basePrice = Number(snapshot?.basePriceSnapshot ?? booking.totalPrice ?? 0);
  const durationMinutes = Number(snapshot?.durationMinutesSnapshot ?? 60);
  const distanceKm = Number(snapshot?.distanceKm ?? 0);
  const distanceFee = Number(snapshot?.distanceFee ?? 0);
  const serviceSubtotal =
    snapshot?.priceUnitSnapshot === "HOURLY"
      ? Math.round(basePrice * (durationMinutes / 60))
      : basePrice;
  const extraMaterialsTotal = Math.round(
    (booking.inspectionImages?.extraMaterials ?? []).reduce(
      (sum, item) => sum + Number(item.quantity) * Number(item.unitPrice),
      0,
    ),
  );

  const payment = booking.latestPayment;
  const paidOnlineAmount =
    payment && isCountedPaid(payment) && payment.paymentMethod !== "cod"
      ? Math.round(Number(payment.amount))
      : null;
  const extraBalanceDue =
    paidOnlineAmount !== null && booking.totalPrice > paidOnlineAmount
      ? Math.round(booking.totalPrice - paidOnlineAmount)
      : 0;
  // Quá hạn bắt đầu thì không nhận thanh toán nữa, trừ khi đơn đang được xác minh
  const startOverdue =
    booking.status === "CONFIRMED" &&
    booking.lifecycle.overdue &&
    booking.lifecycle.step !== "VERIFYING";
  const payable = isBookingPayable(booking.status) && !startOverdue;
  const { directCash } = booking;
  const cashText =
    directCash.status === "CONFIRMED"
      ? `Thợ đã xác nhận thu ${formatVnd(directCash.amount)}${directCash.confirmedAt ? ` lúc ${formatVnDateTime(directCash.confirmedAt)}` : ""}.`
      : isCashUnconfirmed(booking)
        ? `Tiền mặt chưa được xác nhận: thợ chưa xác nhận đã thu ${formatVnd(directCash.amount)}.`
        : null;
  const canAct = canManagePayment && payable;
  const { data: methodsData } = usePaymentMethods({
    enabled: canAct || (canManagePayment && booking.codAvailable === false),
  });
  const serverMode = methodsData?.mode;
  const onlineOption = methodsData?.methods.find((item) => item.method === "payos");
  const onlineEnabled = onlineOption?.enabled ?? false;
  const onlineLabel =
    serverMode === "DEMO" ? "Mở phiên mô phỏng mới" : "Tạo link thanh toán mới";

  const renderCustomerState = (current: BookingPaymentSummary) => {
    if (current.manualReviewRequired) return <ManualReviewNote payment={current} />;
    if (current.paymentMethod === "cod" && booking.status === "COMPLETED" && cashText) return null;
    if (isCountedPaid(current)) return <PaidNote payment={current} />;
    if (current.status === "refunded") return <RefundedPaymentNote payment={current} />;

    const isOnline = current.paymentMethod === "payos";

    if (booking.status === "PENDING") {
      if (!isOnline && booking.codAvailable === false) {
        const busy = changeMethod.isPending || cancel.isPending;
        const changeProvider = () => {
          if (!window.confirm(
            "Hủy đơn đang chờ và tìm Thợ khác? Địa chỉ, ảnh và ghi chú sẽ được giữ lại khi đặt lại.",
          )) return;
          cancel.mutate(
            { id: booking.id, reason: "Đổi Thợ để thanh toán trực tiếp" },
            {
              onSuccess: () => {
                client.setQueryData(checkoutDraftKey(booking.customer.id), {
                  addressId: snapshot.addressId,
                  customerNote: booking.customerNote ?? "",
                  initialImages: booking.inspectionImages?.initial ?? [],
                  startAt: booking.scheduledStartAt,
                });
                router.push("/");
              },
            },
          );
        };
        return (
          <div className={INFO_BOX}>
            <p>Thanh toán trực tiếp hiện không khả dụng cho đơn này. Vui lòng chọn lại để tiếp tục.</p>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={!onlineEnabled || busy}
                onClick={() => changeMethod.mutate({
                  bookingId: booking.id, method: "payos", preferenceOnly: true,
                })}
              >
                Chọn PayOS
              </Button>
              <Button variant="outline" disabled={busy} onClick={changeProvider}>Đổi Thợ</Button>
            </div>
          </div>
        );
      }
      return (
        <div className={INFO_BOX}>
          <p className="text-sm text-foreground">
            {isOnline ? (
              <>
                Bạn sẽ thanh toán online sau khi thợ nhận đơn. Thợ chỉ bắt đầu làm khi đơn đã được
                thanh toán.
              </>
            ) : (
              <>
                Trả <strong>{formatVnd(current.amount)}</strong> tiền mặt cho thợ sau khi nghiệm
                thu đạt yêu cầu.
              </>
            )}
          </p>
          <p className="text-xs text-muted-foreground">
            Bạn có thể đổi phương thức sau khi thợ nhận đơn.
          </p>
        </div>
      );
    }

    if (!payable) {
      return (
        <div className={INFO_BOX}>
          <p className="text-sm text-foreground">
            {startOverdue
              ? "Đã quá hạn bắt đầu nên không thể thanh toán nữa. Hệ thống đang cập nhật kết quả của đơn."
              : isOnline
              ? "Đơn đã kết thúc khi chưa thanh toán online. Không có khoản tiền nào bị trừ."
              : "Đơn đã kết thúc, không phát sinh thanh toán tiền mặt."}
          </p>
        </div>
      );
    }

    if (isOnline) {
      if (current.status === "pending" && !hasCheckout(current)) {
        return (
          <StartOnlinePayment
            bookingId={booking.id}
            serverMode={serverMode}
            onlineEnabled={onlineEnabled}
            onlineReason={onlineOption?.reason ?? null}
          />
        );
      }

      const sessionUsable =
        isPaymentPending(current.status) &&
        (current.status === "processing" || !isPaymentLinkExpired(current));

      if (sessionUsable && current.mode === "DEMO") {
        return <DemoPaymentPanel key={current.id} bookingId={booking.id} payment={current} />;
      }
      if (sessionUsable && current.paymentLinkUrl) {
        return (
          <PayosPaymentPanel
            key={current.id}
            bookingId={booking.id}
            payment={current}
            payosEnabled={onlineEnabled}
          />
        );
      }

      return (
        <div className={INFO_BOX}>
          <p className="text-sm text-foreground">
            {current.status === "failed"
              ? "Thanh toán chưa thành công."
              : current.status === "cancelled"
                ? "Lần thanh toán này đã hủy, không có khoản tiền nào bị trừ."
                : current.status === "pending"
                  ? "Đang chờ PayOS xác nhận link thanh toán."
                  : "Phiên thanh toán đã hết hạn."}
          </p>
          <PaymentNote payment={current} />
          <PaymentRetryButtons
            bookingId={booking.id}
            offerPayos={onlineEnabled}
            offerCod
            payosLabel={onlineLabel}
          />
        </div>
      );
    }

    if (current.status === "pending") {
      return (
        <div className={INFO_BOX}>
          <p className="text-sm text-foreground">
            Trả <strong>{formatVnd(current.amount)}</strong> tiền mặt cho thợ sau khi nghiệm thu
            đạt yêu cầu.
          </p>
          {onlineEnabled && (
            <PaymentRetryButtons
              bookingId={booking.id}
              offerPayos
              offerCod={false}
              payosLabel={serverMode === "DEMO" ? "Trả trước online (mô phỏng)" : "Trả trước qua PayOS"}
            />
          )}
        </div>
      );
    }

    return (
      <div className={INFO_BOX}>
        <p className="text-sm text-foreground">Giao dịch tiền mặt đã hủy.</p>
        <PaymentRetryButtons
          bookingId={booking.id}
          offerPayos={onlineEnabled}
          offerCod
          payosLabel={serverMode === "DEMO" ? "Thanh toán mô phỏng" : "Thanh toán qua PayOS"}
        />
      </div>
    );
  };

  // Thợ và admin chỉ thấy trạng thái, không thấy QR hay nút thanh toán
  const renderObserverState = (current: BookingPaymentSummary) => {
    if (current.manualReviewRequired) return <ManualReviewNote payment={current} />;
    if (current.paymentMethod === "cod" && booking.status === "COMPLETED" && cashText) return null;
    if (isCountedPaid(current)) return <PaidNote payment={current} />;
    if (current.status === "refunded") return <RefundedPaymentNote payment={current} />;

    let text: string;
    if (current.paymentMethod === "cod") {
      text =
        current.status === "pending"
          ? "Khách trả tiền mặt khi nghiệm thu."
          : "Giao dịch tiền mặt đã hủy.";
    } else if (booking.status === "PENDING") {
      text = "Khách chọn thanh toán online, sẽ trả sau khi thợ nhận đơn.";
    } else if (payable) {
      text =
        current.status === "processing"
          ? "Ngân hàng đang xử lý giao dịch của khách."
          : "Khách chưa thanh toán online. Thợ chỉ bắt đầu làm khi đơn đã được thanh toán.";
    } else {
      text = "Đơn đã kết thúc khi khách chưa thanh toán.";
    }

    return <p className={NOTE_BOX}>{text}</p>;
  };

  return (
    <section className="min-w-0 space-y-4 rounded-[10px] border border-border bg-card p-5">
      {/* Cột phải của trang thợ hẹp: nhãn xuống dòng thay vì bóp tiêu đề */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-serif text-base font-semibold text-foreground">Chi tiết thanh toán</h2>
        {payment ? (
          <span className="flex flex-wrap items-center gap-1.5">
            <PaymentModeBadge mode={payment.mode} />
            <PaymentStatusBadge
              status={payment.status}
              cashUnconfirmed={payment.paymentMethod === "cod" && isCashUnconfirmed(booking)}
            />
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">
            Thanh toán khi nghiệm thu
          </span>
        )}
      </div>

      <div className="space-y-2.5 text-sm">
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground">
            Giá dịch vụ (<span className="font-mono tabular-nums">{durationMinutes}</span> phút)
          </span>
          <span className="font-mono font-medium text-foreground tabular-nums">
            {formatVnd(serviceSubtotal)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground">
            Phí di chuyển (<span className="font-mono tabular-nums">{distanceKm} km</span>, miễn phí ≤ <span className="font-mono tabular-nums">{FREE_TRAVEL_KM}</span> km)
          </span>
          <span className="shrink-0 font-mono font-medium text-foreground tabular-nums">
            {distanceFee === 0 ? "Miễn phí" : formatVnd(distanceFee)}
          </span>
        </div>

        {extraMaterialsTotal > 0 && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">Vật tư phát sinh</span>
            <span className="font-mono font-medium text-foreground tabular-nums">
              +{formatVnd(extraMaterialsTotal)}
            </span>
          </div>
        )}

        {payment && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">Phương thức thanh toán</span>
            <span className="text-right font-medium text-foreground">
              {getPaymentMethodLabel(payment.paymentMethod, payment.mode)}
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-border pt-2.5">
          <span className="font-semibold text-foreground">Tổng thanh toán</span>
          <span className="font-mono text-xl font-semibold text-primary tabular-nums">
            {formatVnd(booking.totalPrice)}
          </span>
        </div>

        {extraBalanceDue > 0 && paidOnlineAmount !== null && (
          <div className="space-y-2 border-t border-border pt-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span>Đã thanh toán online trước</span>
              <span className="font-mono font-semibold tabular-nums">
                {formatVnd(paidOnlineAmount)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 font-semibold">
              <span>Phụ phí vật tư trả trực tiếp cho thợ</span>
              <span className="font-mono tabular-nums">{formatVnd(extraBalanceDue)}</span>
            </div>
          </div>
        )}
      </div>

      {cashText && <p className={NOTE_BOX}>{cashText}</p>}

      {payment &&
        (canManagePayment
          ? renderCustomerState(payment)
          : renderObserverState(payment))}

      <PaymentHistory payments={booking.payments} />

      <p className="flex items-start gap-2 text-xs text-muted-foreground leading-relaxed">
        <span>
          Giá dịch vụ và phí di chuyển được chốt khi đặt lịch. Vật tư phát sinh chỉ được cộng khi thợ kê khai trong biên bản và khách xác nhận.
        </span>
      </p>
    </section>
  );
}

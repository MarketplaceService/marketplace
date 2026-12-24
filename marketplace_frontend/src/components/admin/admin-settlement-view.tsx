"use client";

import { PaymentModeBadge } from "@/components/booking/booking-payment-card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  useEligibleSettlements,
  useRecordSettlement,
  useRecordedSettlements,
} from "@/hooks/use-settlements";
import { formatVnd } from "@/lib/travel-fee";
import { cn } from "@/lib/utils";
import { formatVnDateTime } from "@/lib/vn-time";
import type { EligibleSettlement, PaymentMode, ProviderSettlement } from "@/types/booking.types";
import {
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ExternalLink,
  Loader2,
  ShieldAlert,
} from "lucide-react";
import { adminBookingHref } from "@/lib/admin-booking-link";
import Link from "next/link";
import { useState } from "react";

type Tab = "eligible" | "recorded";

function ModeTag({ mode }: { mode: PaymentMode }) {
  return mode === "DEMO" ? (
    <PaymentModeBadge mode="DEMO" />
  ) : (
    <span className="inline-flex items-center rounded-full border border-amber-300/70 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-300">
      PayOS thật
    </span>
  );
}

function Pager({
  page,
  totalPages,
  onChange,
}: {
  page: number;
  totalPages: number;
  onChange: (next: number) => void;
}) {
  if (totalPages <= 1) return null;
  return (
    <div className="mt-5 flex items-center justify-center gap-3">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
        aria-label="Trang trước"
      >
        <ChevronLeft className="size-4" />
      </Button>
      <span className="text-sm text-muted-foreground">
        Trang {page}/{totalPages}
      </span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={page >= totalPages}
        onClick={() => onChange(page + 1)}
        aria-label="Trang sau"
      >
        <ChevronRight className="size-4" />
      </Button>
    </div>
  );
}

function SettlementCard({
  item,
  children,
}: {
  item: EligibleSettlement | ProviderSettlement;
  children?: React.ReactNode;
}) {
  const recorded = "recordedAt" in item;
  const costs = [
    ["Tiền công", formatVnd(item.serviceSubtotal)],
    ["Phí di chuyển", formatVnd(item.distanceFee)],
    ["Vật tư", formatVnd(item.extraMaterialsTotal)],
  ];
  const payments = [
    ["Đã trả online", formatVnd(recorded ? item.grossAmount : item.onlinePaidAmount)],
    ["Khách trả trực tiếp", formatVnd(item.directCashAmount)],
    [
      `Hoa hồng (${item.commissionRate}%)`,
      formatVnd(item.commissionAmount ? -item.commissionAmount : 0),
    ],
  ];

  return (
    <li className="@container min-w-0 rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={adminBookingHref(item.bookingId, "settlements")}
          className="inline-flex min-w-0 items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
        >
          <span className="[overflow-wrap:anywhere]">#{item.bookingCode}</span>
          <ExternalLink className="size-3.5 shrink-0" />
        </Link>
        <ModeTag mode={item.paymentMode} />
      </div>
      {!recorded && (
        <h2 className="mt-2 text-base font-semibold wrap-anywhere">{item.serviceTitle}</h2>
      )}
      <p className="mt-1.5 text-sm text-muted-foreground wrap-anywhere">
        Thợ {item.providerName ?? "—"} ·{" "}
        {recorded
          ? `Ghi nhận bởi ${item.recordedByName ?? "admin"} lúc ${formatVnDateTime(item.recordedAt)}`
          : `Khách ${item.customerName ?? "—"} · Hoàn tất ${formatVnDateTime(item.completedAt)}`}
      </p>
      {!recorded && item.settlementDueAt && (
        <p className="mt-1 text-sm text-muted-foreground">
          Hệ thống tự ghi nhận lúc {formatVnDateTime(item.settlementDueAt)} nếu bạn chưa xử lý.
        </p>
      )}
      <div className="my-5 grid gap-3 text-sm @min-[34rem]:grid-cols-2 @min-[34rem]:gap-10">
        {[costs, payments].map((group) => (
          <dl key={group[0][0]} className="min-w-0 space-y-3">
            {group.map(([label, value]) => (
              <div
                key={label}
                className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1"
              >
                <dt className="text-muted-foreground">{label}</dt>
                <dd
                  className={cn(
                    "ml-auto font-semibold tabular-nums",
                    value.startsWith("-") && "text-destructive",
                  )}
                >
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        ))}
      </div>
      <div className="flex flex-col gap-4 border-t pt-4 @min-[34rem]:flex-row @min-[34rem]:items-center @min-[34rem]:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">
            {recorded ? "Thực nhận quyết toán (mô phỏng)" : "Quyết toán cho Thợ"}
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-primary">
            {formatVnd(item.netAmount)}
          </p>
        </div>
        {children ?? (
          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-success">
            <ClipboardCheck className="size-4" /> Đã ghi nhận
          </span>
        )}
      </div>
    </li>
  );
}

function EligibleList() {
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<EligibleSettlement | null>(null);
  const { data, isLoading } = useEligibleSettlements({ page, limit: 10 });
  const { mutate: record, isPending } = useRecordSettlement();
  const items = data?.items ?? [];
  const isTargetNoLongerEligible =
    Boolean(target) &&
    !isLoading &&
    !items.some((item) => item.bookingId === target?.bookingId);

  if (isLoading) {
    return <div className="h-40 animate-pulse rounded-xl bg-muted" />;
  }
  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">
        Chưa có đơn nào đủ điều kiện quyết toán.
      </div>
    );
  }

  return (
    <>
      <ul className="space-y-4">
        {items.map((item) => (
          <SettlementCard key={item.bookingId} item={item}>
            <Button
              type="button"
              size="sm"
              onClick={() => setTarget(item)}
              className="h-auto min-h-11 w-full whitespace-normal px-4 py-2 text-sm @min-[34rem]:w-auto"
            >
              <ClipboardCheck className="size-4" />
              Ghi nhận quyết toán (mô phỏng)
            </Button>
          </SettlementCard>
        ))}
      </ul>
      <Pager page={page} totalPages={data?.totalPages ?? 1} onChange={setPage} />

      <Dialog
        open={Boolean(target)}
        onOpenChange={(open) => {
          if (!open && !isPending) setTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Ghi nhận quyết toán đơn #{target?.bookingCode}</DialogTitle>
            <DialogDescription>
              Chi tiết khấu trừ hoa hồng cho Thợ {target?.providerName ?? "—"} trước khi xác nhận quyết toán mô phỏng.
            </DialogDescription>
          </DialogHeader>
          {target && (
            <div className="space-y-2 rounded-xl border border-border bg-muted/40 p-3.5 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Tiền công dịch vụ (tính hoa hồng)</span>
                <span className="font-semibold text-foreground">{formatVnd(target.serviceSubtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Phí di chuyển (miễn hoa hồng)</span>
                <span className="font-semibold text-foreground">{formatVnd(target.distanceFee)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Vật tư phát sinh (miễn hoa hồng)</span>
                <span className="font-semibold text-foreground">{formatVnd(target.extraMaterialsTotal)}</span>
              </div>
              <div className="flex justify-between border-t border-border pt-2">
                <span className="text-muted-foreground">Khách đã thanh toán online</span>
                <span className="font-semibold text-foreground">{formatVnd(target.onlinePaidAmount)}</span>
              </div>
              {target.directCashAmount > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Khách trả trực tiếp cho Thợ (không cộng quyết toán)</span>
                  <span className="font-semibold text-foreground">{formatVnd(target.directCashAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-destructive">
                <span>Hoa hồng sàn ({target.commissionRate}% trên tiền công)</span>
                <span className="font-semibold">-{formatVnd(target.commissionAmount)}</span>
              </div>
              <div className="flex justify-between border-t border-border pt-2 text-sm font-bold text-primary">
                <span>Số tiền quyết toán cho Thợ</span>
                <span>{formatVnd(target.netAmount)}</span>
              </div>
            </div>
          )}
          <p className="flex items-start gap-2 rounded-xl border border-amber-300/70 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
            <ShieldAlert className="mt-0.5 size-4 shrink-0" />
            Đây chỉ là ghi nhận mô phỏng trong hệ thống: không có chuyển khoản nào tới thợ, và mỗi đơn
            chỉ ghi nhận được một lần.
          </p>
          {isTargetNoLongerEligible && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs leading-relaxed text-destructive"
            >
              <ShieldAlert className="mt-0.5 size-4 shrink-0" />
              Đơn này không còn đủ điều kiện quyết toán (đã được Admin khác ghi nhận hoặc phát sinh yêu cầu hoàn tiền).
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => setTarget(null)}
              className="min-h-[44px]"
            >
              Đóng
            </Button>
            <Button
              type="button"
              disabled={isPending || isTargetNoLongerEligible}
              onClick={() => {
                if (!target || isTargetNoLongerEligible) return;
                record(target.bookingId, { onSuccess: () => setTarget(null) });
              }}
              className="min-h-[44px]"
            >
              {isPending && <Loader2 className="size-4 animate-spin" />}
              Ghi nhận
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function RecordedList() {
  const [page, setPage] = useState(1);
  const { data, isLoading } = useRecordedSettlements({ page, limit: 10 });
  const items = data?.items ?? [];

  if (isLoading) {
    return <div className="h-40 animate-pulse rounded-xl bg-muted" />;
  }
  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">
        Chưa ghi nhận quyết toán nào.
      </div>
    );
  }

  return (
    <>
      <ul className="space-y-4">
        {items.map((item) => (
          <SettlementCard key={item.id} item={item} />
        ))}
      </ul>
      <Pager page={page} totalPages={data?.totalPages ?? 1} onChange={setPage} />
    </>
  );
}

/** Trang admin ghi nhận quyết toán cho thợ (S34.7). Chỉ mô phỏng, không chuyển khoản */
export function AdminSettlementView() {
  const [tab, setTab] = useState<Tab>("eligible");

  return (
    <main className="max-w-5xl w-full mx-auto px-4 sm:px-8 py-8">
      <div className="mb-6">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-foreground tracking-tight">
          Quyết toán cho thợ
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Đơn đủ điều kiện: đã hoàn tất, đã thanh toán online, không có khiếu nại, hồ sơ xác minh hay
          yêu cầu hoàn tiền đang mở, và chưa quyết toán. Sau 72 giờ kể từ lúc hoàn tất, hệ thống tự
          ghi nhận nếu đơn vẫn đủ điều kiện. Đơn tiền mặt không quyết toán qua
          hệ thống vì thợ đã nhận tiền trực tiếp.
        </p>
      </div>

      <p className="mb-6 flex items-start gap-2 rounded-xl border border-amber-300/70 bg-amber-50 p-4 text-sm leading-relaxed text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
        <ShieldAlert className="mt-0.5 size-5 shrink-0" />
        <span>
          Quyết toán là <strong>ghi nhận mô phỏng</strong>: không gọi PayOS Payout và không có tiền
          nào được chuyển cho thợ.
        </span>
      </p>

      <div className="mb-5 flex flex-wrap gap-2" role="tablist" aria-label="Quyết toán">
        {(
          [
            { value: "eligible", label: "Đủ điều kiện" },
            { value: "recorded", label: "Đã ghi nhận" },
          ] as const
        ).map((item) => (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={tab === item.value}
            onClick={() => setTab(item.value)}
            className={cn(
              "min-h-[40px] rounded-full border px-4 text-sm font-medium transition-colors",
              tab === item.value
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-foreground hover:bg-muted",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "eligible" ? <EligibleList /> : <RecordedList />}
    </main>
  );
}

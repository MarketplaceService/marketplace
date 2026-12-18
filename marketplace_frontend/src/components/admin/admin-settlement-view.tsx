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
import type { EligibleSettlement, PaymentMode } from "@/types/booking.types";
import {
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ExternalLink,
  Loader2,
  ShieldAlert,
} from "lucide-react";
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

function EligibleList() {
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<EligibleSettlement | null>(null);
  const { data, isLoading } = useEligibleSettlements({ page, limit: 10 });
  const { mutate: record, isPending } = useRecordSettlement();
  const items = data?.items ?? [];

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
      <ul className="space-y-3">
        {items.map((item) => (
          <li
            key={item.bookingId}
            className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-5 shadow-2xs"
          >
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/bookings/${item.bookingId}`}
                  className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
                >
                  #{item.bookingCode}
                  <ExternalLink className="size-3.5" />
                </Link>
                <ModeTag mode={item.paymentMode} />
              </div>
              <p className="text-sm text-foreground">{item.serviceTitle}</p>
              <p className="text-xs text-muted-foreground">
                Thợ {item.providerName ?? "—"} · Khách {item.customerName ?? "—"} · Hoàn tất{" "}
                {formatVnDateTime(item.completedAt)}
              </p>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span>Tiền công: <strong className="text-foreground">{formatVnd(item.serviceSubtotal)}</strong></span>
                <span>Phí di chuyển: <strong className="text-foreground">{formatVnd(item.distanceFee)}</strong></span>
                <span>Vật tư: <strong className="text-foreground">{formatVnd(item.extraMaterialsTotal)}</strong></span>
                <span>Đã trả online: <strong className="text-foreground">{formatVnd(item.onlinePaidAmount)}</strong></span>
                {item.directCashAmount > 0 && (
                  <span>Khách trả trực tiếp: <strong className="text-foreground">{formatVnd(item.directCashAmount)}</strong></span>
                )}
                <span className="text-primary">
                  Hoa hồng ({item.commissionRate}%): <strong>-{formatVnd(item.commissionAmount)}</strong>
                </span>
              </div>
            </div>
            <div className="flex flex-col items-end gap-2">
              <div className="text-right">
                <span className="block text-[11px] text-muted-foreground">Quyết toán cho Thợ</span>
                <span className="text-lg font-bold text-foreground">{formatVnd(item.netAmount)}</span>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => setTarget(item)}
                className="min-h-[40px]"
              >
                <ClipboardCheck className="size-4" />
                Ghi nhận quyết toán (mô phỏng)
              </Button>
            </div>
          </li>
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
              disabled={isPending}
              onClick={() => {
                if (!target) return;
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
      <ul className="divide-y divide-border rounded-xl border border-border bg-card">
        {items.map((item) => (
          <li
            key={item.id}
            className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm"
          >
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/bookings/${item.bookingId}`}
                  className="font-semibold text-primary hover:underline"
                >
                  #{item.bookingCode}
                </Link>
                <ModeTag mode={item.paymentMode} />
              </div>
              <p className="text-xs text-muted-foreground">
                Thợ {item.providerName ?? "—"} · Ghi nhận bởi {item.recordedByName ?? "admin"} lúc{" "}
                {formatVnDateTime(item.recordedAt)}
              </p>
              <p className="text-xs text-muted-foreground">
                Thu online: <strong className="text-foreground">{formatVnd(item.grossAmount)}</strong> ·{" "}
                Hoa hồng ({item.commissionRate}%):{" "}
                <strong className="text-primary">-{formatVnd(item.commissionAmount)}</strong>
                {item.directCashAmount > 0 && (
                  <>
                    {" "}· Trực tiếp: <strong className="text-foreground">{formatVnd(item.directCashAmount)}</strong>
                  </>
                )}
              </p>
            </div>
            <div className="text-right">
              <p className="font-bold text-foreground">{formatVnd(item.netAmount)}</p>
              <p className="text-xs text-muted-foreground">Thực nhận quyết toán (mô phỏng)</p>
            </div>
          </li>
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
          Đơn đủ điều kiện: đã hoàn tất (khách đã nghiệm thu), đã thanh toán online, không có yêu cầu
          hoàn tiền đang mở hoặc đã chấp thuận, và chưa quyết toán. Đơn tiền mặt không quyết toán qua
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

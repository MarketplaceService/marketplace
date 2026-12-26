"use client";

import { StatusLabel } from "@/components/ui/status-label";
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
import type { EligibleSettlement, ProviderSettlement } from "@/types/booking.types";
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
      <span className="font-mono text-sm text-muted-foreground tabular-nums">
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
    <li className="@container min-w-0 rounded-[10px] border border-border bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={adminBookingHref(item.bookingId, "settlements")}
          className="inline-flex min-w-0 items-center gap-1.5 rounded-md font-mono text-sm font-semibold text-primary tabular-nums hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="[overflow-wrap:anywhere]">#{item.bookingCode}</span>
          <ExternalLink className="size-3.5 shrink-0" />
        </Link>
      </div>
      {!recorded && (
        <h2 className="mt-2 font-serif text-base font-semibold text-foreground wrap-anywhere">
          {item.serviceTitle}
        </h2>
      )}
      <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-muted-foreground wrap-anywhere">
        <span>Thợ {item.providerName ?? "—"}</span>
        {recorded ? (
          <span>
            Ghi nhận bởi {item.recordedByName ?? "admin"} lúc{" "}
            <span className="font-mono text-xs tabular-nums">
              {formatVnDateTime(item.recordedAt)}
            </span>
          </span>
        ) : (
          <>
            <span>Khách {item.customerName ?? "—"}</span>
            <span>
              Hoàn tất{" "}
              <span className="font-mono text-xs tabular-nums">
                {formatVnDateTime(item.completedAt)}
              </span>
            </span>
          </>
        )}
      </p>
      {!recorded && item.settlementDueAt && (
        <p className="mt-1 text-xs text-muted-foreground">
          Hệ thống tự ghi nhận lúc{" "}
          <span className="font-mono text-foreground tabular-nums">
            {formatVnDateTime(item.settlementDueAt)}
          </span>{" "}
          nếu bạn chưa xử lý.
        </p>
      )}
      <div className="my-5 grid gap-3 text-sm @min-[34rem]:grid-cols-2 @min-[34rem]:gap-10">
        {[costs, payments].map((group) => (
          <dl key={group[0][0]} className="min-w-0 space-y-2.5">
            {group.map(([label, value]) => (
              <div
                key={label}
                className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1"
              >
                <dt className="text-muted-foreground">{label}</dt>
                <dd
                  className={cn(
                    "ml-auto font-mono font-semibold tabular-nums",
                    value.startsWith("-") ? "text-destructive" : "text-foreground",
                  )}
                >
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        ))}
      </div>
      <div className="flex flex-col gap-4 border-t border-border pt-4 @min-[34rem]:flex-row @min-[34rem]:items-center @min-[34rem]:justify-between">
        <div>
          <p className="text-xs text-muted-foreground">
            {recorded ? "Thực nhận quyết toán" : "Quyết toán cho thợ"}
          </p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-primary">
            {formatVnd(item.netAmount)}
          </p>
        </div>
        {children ?? (
          <StatusLabel tone="success" className="gap-1.5 px-2.5 py-1 text-xs font-medium">
            <ClipboardCheck className="size-3.5" />
            <span>Đã ghi nhận</span>
          </StatusLabel>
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
    return <div className="h-40 animate-pulse rounded-[10px] bg-muted" />;
  }
  if (items.length === 0) {
    return (
      <div className="rounded-[10px] border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">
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
              className="h-auto min-h-10 w-full rounded-md px-4 py-2 text-sm whitespace-normal @min-[34rem]:w-auto"
            >
              <ClipboardCheck className="size-4" />
              Ghi nhận quyết toán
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
            <DialogTitle className="font-serif text-lg">
              Ghi nhận quyết toán đơn{" "}
              <span className="font-mono tabular-nums">#{target?.bookingCode}</span>
            </DialogTitle>
            <DialogDescription>
              Chi tiết khấu trừ hoa hồng cho Thợ {target?.providerName ?? "—"} trước khi xác nhận quyết toán.
            </DialogDescription>
          </DialogHeader>
          {target && (
            <div className="space-y-2 rounded-md bg-muted/55 p-3.5 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Tiền công dịch vụ (tính hoa hồng)</span>
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  {formatVnd(target.serviceSubtotal)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Phí di chuyển (miễn hoa hồng)</span>
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  {formatVnd(target.distanceFee)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Vật tư phát sinh (miễn hoa hồng)</span>
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  {formatVnd(target.extraMaterialsTotal)}
                </span>
              </div>
              <div className="flex justify-between gap-2 border-t border-border pt-2">
                <span className="text-muted-foreground">Khách đã thanh toán online</span>
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  {formatVnd(target.onlinePaidAmount)}
                </span>
              </div>
              {target.directCashAmount > 0 && (
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Khách trả trực tiếp cho thợ (không cộng quyết toán)</span>
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    {formatVnd(target.directCashAmount)}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-2 text-destructive">
                <span>Hoa hồng sàn ({target.commissionRate}% trên tiền công)</span>
                <span className="font-mono font-semibold tabular-nums">
                  -{formatVnd(target.commissionAmount)}
                </span>
              </div>
              <div className="flex justify-between gap-2 border-t border-border pt-2 text-sm font-semibold text-primary">
                <span>Số tiền quyết toán cho thợ</span>
                <span className="font-mono tabular-nums">{formatVnd(target.netAmount)}</span>
              </div>
            </div>
          )}
          <p className="rounded-md bg-muted/55 p-3 text-xs leading-relaxed text-muted-foreground">
            Ghi nhận sổ cái quyết toán cho thợ trên hệ thống; mỗi đơn chỉ ghi nhận một lần.
          </p>
          {isTargetNoLongerEligible && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive-subtle/60 p-3 text-xs leading-relaxed text-destructive"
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
              className="min-h-10 rounded-md"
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
              className="min-h-10 rounded-md"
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
    return <div className="h-40 animate-pulse rounded-[10px] bg-muted" />;
  }
  if (items.length === 0) {
    return (
      <div className="rounded-[10px] border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">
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
    <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-8 sm:py-8">
      <div className="mb-6 space-y-1">
        <h1 className="font-serif text-2xl font-semibold text-foreground sm:text-3xl">
          Quyết toán cho thợ
        </h1>
        <p className="text-sm text-muted-foreground">
          Đơn đủ điều kiện: đã hoàn tất, đã thanh toán online, không có khiếu nại, hồ sơ xác minh hay
          yêu cầu hoàn tiền đang mở, và chưa quyết toán. Sau 72 giờ kể từ lúc hoàn tất, hệ thống tự
          ghi nhận nếu đơn vẫn đủ điều kiện. Đơn tiền mặt không quyết toán qua
          hệ thống vì thợ đã nhận tiền trực tiếp.
        </p>
      </div>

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
              "min-h-9 cursor-pointer rounded-md border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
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

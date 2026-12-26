"use client";

import { DeadlineText } from "@/components/booking/booking-lifecycle";
import { BookingStatusBadge } from "@/components/booking/booking-status-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useBookingCases, useResolveCase } from "@/hooks/use-booking-cases";
import { formatVnd } from "@/lib/travel-fee";
import { cn } from "@/lib/utils";
import { formatVnDateTime } from "@/lib/vn-time";
import type { BookingCase, BookingCaseAction, BookingCaseFilter } from "@/types/admin.types";
import { ExternalLink, Loader2 } from "lucide-react";
import { adminBookingHref } from "@/lib/admin-booking-link";
import Link from "next/link";
import { useState } from "react";

const ACTIONS: Record<BookingCaseAction, { label: string; body: string }> = {
  RESUME: {
    label: "Cho đơn chạy tiếp",
    body: "Gỡ tạm dừng và áp ngay các mốc cũ. Nếu mốc đã qua, đơn có thể tự hoàn tất, tự đóng hoặc tự quyết toán ngay sau khi xác nhận. Đơn cũ thiếu mốc được đặt hạn mới tính từ bây giờ.",
  },
  CANCEL: {
    label: "Đóng đơn",
    body: "Đơn chuyển sang Đã hủy, trả lịch và khoản giữ hoa hồng. Tiền online đã nhận được mở yêu cầu hoàn để bạn xét duyệt riêng. Đơn đã đóng không mở lại được.",
  },
  SWITCH_TO_CASH: {
    label: "Chuyển sang trả trực tiếp",
    body: "Dùng khi hai bên đồng ý trả tiền mặt cho thợ. Link PayOS chưa trả bị hủy và ví thợ giữ hoa hồng như đơn tiền mặt.",
  },
};

const RESOLUTION_LABELS: Record<string, string> = {
  AUTO: "Tự gỡ khi điều kiện không còn",
  RESUME: "Cho chạy tiếp",
  CANCEL: "Đã đóng đơn",
  SWITCH_TO_CASH: "Chuyển trả trực tiếp",
};

const TABS: { value: BookingCaseFilter; label: string; count: "open" | "overdue" | "resolved" }[] = [
  { value: "OPEN", label: "Đang mở", count: "open" },
  { value: "OVERDUE", label: "Quá hạn cần xử lý", count: "overdue" },
  { value: "RESOLVED", label: "Đã xử lý", count: "resolved" },
];

export function AdminCasesView() {
  const [status, setStatus] = useState<BookingCaseFilter>("OPEN");
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<{ item: BookingCase; action: BookingCaseAction } | null>(
    null,
  );
  const { data, isLoading, isError, refetch } = useBookingCases({ status, page });
  const items = data?.items ?? [];

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-8 sm:py-8">
      <div className="mb-6 space-y-1">
        <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          Xác minh đơn
        </h1>
        <p className="text-sm text-muted-foreground">
          Các đơn có lời báo trái ngược, tiền chưa rõ hoặc thiếu mốc thời gian. Mọi bước tự động của
          đơn tạm dừng tới khi hồ sơ được xử lý. Khiếu nại của khách nằm ở mục{" "}
          <Link href="/admin/disputes" className="font-medium text-primary hover:underline">
            Xử lý tranh chấp
          </Link>
          .
        </p>
      </div>

      <div className="mb-5 flex flex-wrap gap-2" role="tablist" aria-label="Hồ sơ xác minh">
        {TABS.map((tab) => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={status === tab.value}
            onClick={() => {
              setStatus(tab.value);
              setPage(1);
            }}
            className={cn(
              "min-h-9 cursor-pointer rounded-md border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              status === tab.value
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-foreground hover:bg-muted",
            )}
          >
            {tab.label}
            {data && (
              <span className="ml-1 font-mono tabular-nums">({data.counts[tab.count]})</span>
            )}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="h-40 animate-pulse rounded-[10px] bg-muted" />
      ) : isError ? (
        <div className="space-y-3 rounded-[10px] border border-destructive/30 bg-destructive-subtle/40 p-8 text-center">
          <p className="text-sm text-destructive">Không tải được hồ sơ xác minh.</p>
          <Button type="button" variant="outline" onClick={() => void refetch()}>
            Thử lại
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-[10px] border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">
          Không có hồ sơ nào trong mục này.
        </div>
      ) : (
        <ul className="space-y-4">
          {items.map((item) => (
            <CaseCard
              key={item.id}
              item={item}
              onAction={(action) => setTarget({ item, action })}
            />
          ))}
        </ul>
      )}

      {data && data.totalPages > 1 && (
        <div className="mt-5 flex items-center justify-center gap-3">
          <Button
            type="button"
            variant="outline"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Trước
          </Button>
          <span className="font-mono text-sm text-muted-foreground tabular-nums">
            Trang {page}/{data.totalPages}
          </span>
          <Button
            type="button"
            variant="outline"
            disabled={page >= data.totalPages}
            onClick={() => setPage(page + 1)}
          >
            Sau
          </Button>
        </div>
      )}

      {target && (
        <ResolveDialog
          key={target.item.id + target.action}
          {...target}
          onClose={() => setTarget(null)}
        />
      )}
    </main>
  );
}

function CaseCard({
  item,
  onAction,
}: {
  item: BookingCase;
  onAction: (action: BookingCaseAction) => void;
}) {
  return (
    <li
      className={cn(
        "space-y-3 rounded-[10px] border bg-card p-5",
        item.overdue ? "border-destructive/40" : "border-border",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={adminBookingHref(item.bookingId, "cases")}
            className="inline-flex items-center gap-1 rounded-md font-mono text-sm font-semibold text-primary tabular-nums hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            #{item.bookingCode}
            <ExternalLink className="size-3.5" />
          </Link>
          <BookingStatusBadge status={item.bookingStatus} />
        </div>
        <span className="font-mono font-semibold tabular-nums text-foreground">
          {formatVnd(item.totalPrice)}
        </span>
      </div>
      <p className="text-sm font-medium text-foreground">{item.reason}</p>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-muted-foreground">
        <span>Khách {item.customerName ?? "—"}</span>
        <span>Thợ {item.providerName ?? "—"}</span>
        <span>
          Mở lúc{" "}
          <span className="font-mono text-xs tabular-nums">
            {formatVnDateTime(item.openedAt)}
          </span>
        </span>
      </p>
      {item.status === "OPEN" ? (
        <>
          <p
            className={cn(
              "text-sm",
              item.overdue ? "font-semibold text-destructive" : "text-muted-foreground",
            )}
          >
            {item.overdue ? "Quá hạn cần xử lý từ " : "Hạn xử lý: "}
            {item.overdue ? (
              <span className="font-mono tabular-nums">{formatVnDateTime(item.dueAt)}</span>
            ) : (
              <DeadlineText value={item.dueAt} />
            )}
          </p>
          {!item.actions.includes("RESUME") && (
            <p className="text-sm text-muted-foreground">
              Chưa thể cho đơn chạy tiếp vì tiền online vẫn chưa rõ. Hồ sơ tự gỡ khi tiền về đủ.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {item.actions.map((action) => (
              <Button
                key={action}
                type="button"
                variant="outline"
                onClick={() => onAction(action)}
                className={cn(
                  "min-h-10 rounded-md",
                  action === "CANCEL" &&
                    "border-destructive/40 text-destructive hover:bg-destructive-subtle hover:text-destructive",
                )}
              >
                {ACTIONS[action].label}
              </Button>
            ))}
          </div>
        </>
      ) : (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-muted-foreground">
          <span className="font-medium text-foreground">
            {RESOLUTION_LABELS[item.resolution ?? ""] ?? "Đã xử lý"}
          </span>
          <span>{item.resolvedByName ?? "—"}</span>
          {item.resolvedAt && (
            <span className="font-mono text-xs tabular-nums">
              {formatVnDateTime(item.resolvedAt)}
            </span>
          )}
          {item.resolutionNote && <span>— {item.resolutionNote}</span>}
        </p>
      )}
    </li>
  );
}

function ResolveDialog({
  item,
  action,
  onClose,
}: {
  item: BookingCase;
  action: BookingCaseAction;
  onClose: () => void;
}) {
  const [note, setNote] = useState("");
  const { mutate, isPending } = useResolveCase();
  const meta = ACTIONS[action];

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !isPending) onClose();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-lg">
            {meta.label}: <span className="font-mono tabular-nums">#{item.bookingCode}</span>
          </DialogTitle>
          <DialogDescription>{meta.body}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2 py-2">
          <Label htmlFor="case-note">Căn cứ xử lý (nội bộ) *</Label>
          <textarea
            id="case-note"
            rows={4}
            maxLength={1000}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={onClose}
            className="min-h-10 rounded-md"
          >
            Quay lại
          </Button>
          <Button
            type="button"
            variant={action === "CANCEL" ? "destructive" : "default"}
            disabled={isPending || !note.trim()}
            onClick={() =>
              mutate({ id: item.id, action, note: note.trim() }, { onSuccess: onClose })
            }
            className="min-h-10 rounded-md"
          >
            {isPending && <Loader2 className="size-4 animate-spin" />}
            {meta.label}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

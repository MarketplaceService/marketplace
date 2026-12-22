"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WalletMonthPicker } from "./wallet-month-picker";
import { cn } from "@/lib/utils";
import {
  ArrowDownToLine,
  CircleDollarSign,
  RefreshCw,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  CircleCheck,
  WalletCards,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { mutationErrorToast } from "@/lib/api/api-error";
import { redirectToPayos } from "@/lib/payment";
import { useRealtimeConnectionStatus } from "@/lib/realtime/realtime-socket";
import { formatVnd } from "@/lib/travel-fee";
import { formatVnDateTime } from "@/lib/vn-time";
import { entryNames, walletServices, type Wallet } from "@/services/wallet.services";

function WalletOverview({
  wallet: w,
  refresh,
  withdraw,
  repay,
}: {
  wallet: Wallet;
  refresh: ReactNode;
  withdraw?: ReactNode;
  repay?: ReactNode;
}) {
  const used = w.limit - w.remaining;
  return (
    <div className="grid min-w-0 gap-5 @min-[34rem]:grid-cols-2 @min-[34rem]:gap-0">
      <div className="flex min-w-0 flex-col items-start gap-2 @min-[34rem]:pr-6">
        <div className="flex min-h-8 items-center gap-2 text-sm font-semibold">
          <WalletCards className="size-4 text-primary" /> Số dư ví {refresh}
        </div>
        <p className="text-3xl font-bold text-primary tabular-nums wrap-anywhere">
          {formatVnd(w.available)}
        </p>
        {w.held > 0 && (
          <div className="space-y-1 text-sm text-muted-foreground">
            <p>
              Đang tạm giữ{" "}
              <strong className="font-medium text-foreground">{formatVnd(w.held)}</strong>
            </p>
            <p>Tổng tiền {formatVnd(w.balance)}</p>
          </div>
        )}
        {withdraw && <div className="mt-auto pt-3">{withdraw}</div>}
      </div>
      <div className="flex min-w-0 flex-col items-start gap-2 border-t pt-5 @min-[34rem]:border-t-0 @min-[34rem]:border-l @min-[34rem]:pt-0 @min-[34rem]:pl-6">
        <p className="flex min-h-8 items-center gap-2 text-sm font-semibold">
          <CircleDollarSign className="size-4 text-primary" /> Nợ hoa hồng
        </p>
        <p className="text-3xl font-bold tabular-nums">{formatVnd(w.debt)}</p>
        <progress
          aria-label="Hạn mức đã sử dụng"
          value={used}
          max={w.limit}
          aria-valuetext={`Đã dùng ${formatVnd(used)} trên ${formatVnd(w.limit)}`}
          className="mt-1 h-2 w-full overflow-hidden rounded-full bg-muted accent-primary [&::-webkit-progress-bar]:bg-muted dark:[&::-webkit-progress-bar]:bg-slate-600 [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-primary"
        />
        <div className="flex w-full flex-wrap justify-between gap-x-2 gap-y-1 text-sm">
          <span className={w.remaining === 0 ? "font-semibold text-destructive" : "font-medium"}>
            Còn {formatVnd(w.remaining)} hạn mức
          </span>
          <span className="text-muted-foreground">Tối đa {formatVnd(w.limit)}</span>
        </div>
        {w.reserved > 0 && (
          <p className="text-xs text-muted-foreground">
            Đang tạm giữ {formatVnd(w.reserved)} hạn mức
          </p>
        )}
        {repay && <div className="mt-auto pt-3">{repay}</div>}
        {!w.debt && !w.reserved && (
          <p className="flex items-center gap-1.5 text-sm text-success">
            <CircleCheck className="size-4" />
            Không có khoản nợ nào
          </p>
        )}
      </div>
    </div>
  );
}

function WalletActions({ wallet, refresh }: { wallet: Wallet; refresh: ReactNode }) {
  const client = useQueryClient();
  const [form, setForm] = useState<{
    action: "withdrawals" | "repayments";
    requestId: string;
  } | null>(null);
  const [input, setInput] = useState("");
  const amount = Number(input);
  const withdrawing = form?.action === "withdrawals";
  const max = withdrawing ? wallet.available : wallet.debt;
  const pending = wallet.requests.find((r) => r.status === "pending");
  const { mutate, isPending } = useMutation({
    mutationFn: walletServices.submit,
    onError: mutationErrorToast("Không thể thực hiện giao dịch ví"),
    onSuccess: (row, request) => {
      setForm(null);
      if (!row) toast.success("Đã rút tiền mô phỏng");
      else if (row.status === "paid") toast.success(`Đã trả nợ ${formatVnd(row.applied)}`);
      else if (row.status === "review") toast.warning("Khoản thanh toán cần được đối soát");
      else if (row.status === "closed") toast.info("Yêu cầu trả nợ đã đóng");
      else if (request.action === "repayments" && row.checkoutUrl) redirectToPayos(row.checkoutUrl);
      else if (request.action === "sync") toast.info("Đang chờ PayOS xác nhận");
    },
    onSettled: async () => {
      await Promise.all(
        [["provider", "wallet"], ["provider", "bookings"], ["bookings"]].map((queryKey) =>
          client.invalidateQueries({ queryKey }),
        ),
      );
    },
  });
  const checked = useRef(false);
  useEffect(() => {
    if (checked.current || !pending) return;
    if (new URLSearchParams(window.location.search).get("repayment") === pending.id) {
      checked.current = true;
      mutate({ action: "sync", id: pending.id });
    }
  }, [mutate, pending]);

  function open(action: "withdrawals" | "repayments") {
    setInput("");
    setForm({ action, requestId: crypto.randomUUID() });
  }
  return (
    <>
      <WalletOverview
        wallet={wallet}
        refresh={refresh}
        withdraw={
          <Button
            size="lg"
            className="min-h-10 px-4"
            disabled={!wallet.available || isPending}
            onClick={() => open("withdrawals")}
          >
            <ArrowDownToLine /> Rút tiền
          </Button>
        }
        repay={
          wallet.debt > 0 && (
            <Button
              size="lg"
              variant="outline"
              className="min-h-10 px-4"
              disabled={!wallet.debt || !!pending || isPending}
              onClick={() => open("repayments")}
            >
              <CircleDollarSign /> Trả nợ qua PayOS
            </Button>
          )
        }
      />
      {pending && (
        <div className="rounded-xl bg-muted p-4 text-sm space-y-3">
          <p>
            Chờ trả nợ <strong>{formatVnd(pending.amount)}</strong> · Hết hạn{" "}
            {formatVnDateTime(pending.expiresAt)}
          </p>
          <div className="flex flex-wrap gap-2">
            {pending.mode === "DEMO" && wallet.mode === "DEMO" ? (
              <>
                <Button
                  className="h-auto min-h-10 whitespace-normal py-2"
                  disabled={isPending || pending.amount > wallet.debt}
                  onClick={() => mutate({ action: "demo", id: pending.id, outcome: "success" })}
                >
                  Mô phỏng thanh toán thành công
                </Button>
                <Button
                  variant="outline"
                  disabled={isPending}
                  onClick={() => mutate({ action: "demo", id: pending.id, outcome: "cancel" })}
                >
                  Hủy mô phỏng
                </Button>
              </>
            ) : (
              pending.checkoutUrl &&
              pending.amount <= wallet.debt && (
                <Button disabled={isPending} onClick={() => redirectToPayos(pending.checkoutUrl)}>
                  Mở PayOS
                </Button>
              )
            )}
            <Button
              variant="outline"
              disabled={isPending}
              onClick={() => mutate({ action: "sync", id: pending.id })}
            >
              <RefreshCw />
              Kiểm tra giao dịch
            </Button>
          </div>
          {pending.amount > wallet.debt && <p>Dư nợ đã giảm. Không chuyển tiền theo yêu cầu cũ.</p>}
        </div>
      )}
      <Dialog
        open={!!form}
        onOpenChange={(v) => {
          if (!v && !isPending) setForm(null);
        }}
      >
        <DialogContent>
          <DialogTitle>{withdrawing ? "Rút tiền mô phỏng" : "Trả nợ hoa hồng"}</DialogTitle>
          <DialogDescription>
            {withdrawing
              ? "Trừ ngay số tiền trong ví sau khi xác nhận. Không chuyển tiền thật."
              : wallet.mode === "DEMO"
                ? "Mô phỏng trả nợ qua PayOS. Không chuyển tiền thật."
                : "Bạn sẽ chuyển tiền thật qua PayOS. Chỉ giảm nợ sau khi xác nhận thanh toán."}
          </DialogDescription>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (form && !isPending && Number.isSafeInteger(amount) && amount > 0 && amount <= max)
                mutate({ ...form, amount });
            }}
          >
            <label className="block space-y-2 text-sm font-medium">
              Số tiền (đ)
              <Input
                required
                inputMode="numeric"
                pattern="[0-9]+"
                value={input}
                disabled={isPending}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Nhập số tiền"
              />
            </label>
            <div className="flex items-center justify-between text-sm">
              <span>Tối đa {formatVnd(max)}</span>
              <Button type="button" variant="link" onClick={() => setInput(String(max))}>
                Toàn bộ
              </Button>
            </div>
            <Button
              type="submit"
              className="w-full"
              size="lg"
              disabled={isPending || !Number.isSafeInteger(amount) || amount <= 0 || amount > max}
            >
              {withdrawing ? "Xác nhận rút" : "Tiếp tục trả nợ"} {amount > 0 && formatVnd(amount)}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function HistoryPagination({
  page,
  total,
  pageSize,
  onChange,
  loading,
}: {
  page: number;
  total: number;
  pageSize: number;
  onChange: (page: number) => void;
  loading: boolean;
}) {
  const last = Math.ceil(total / pageSize);
  if (last <= 1) return null;
  const center = Math.max(2, Math.min(page, last - 1));
  const pages =
    last <= 5
      ? Array.from({ length: last }, (_, i) => i + 1)
      : [...new Set([1, center - 1, center, center + 1, last])];
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
      <span className="text-xs text-muted-foreground" aria-live="polite">
        Hiển thị {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} / {total} giao dịch
      </span>
      <nav
        aria-label="Phân trang lịch sử giao dịch"
        className="flex flex-wrap items-center gap-0.5 sm:gap-1"
      >
        <Button
          size="icon"
          variant="outline"
          aria-label="Trang trước"
          disabled={loading || page === 1}
          onClick={() => onChange(page - 1)}
        >
          <ChevronLeft />
        </Button>
        {pages.map((n, index) => (
          <Fragment key={n}>
            {index > 0 && n - pages[index - 1] > 1 && (
              <span aria-hidden className="px-0.5 text-muted-foreground">
                …
              </span>
            )}
            <Button
              size="icon"
              variant={n === page ? "default" : "ghost"}
              aria-current={n === page ? "page" : undefined}
              aria-label={`Trang ${n}`}
              disabled={loading}
              onClick={() => onChange(n)}
              className="min-w-7 w-auto px-1.5 sm:min-w-8"
            >
              {n}
            </Button>
          </Fragment>
        ))}
        <Button
          size="icon"
          variant="outline"
          aria-label="Trang sau"
          disabled={loading || page === last}
          onClick={() => onChange(page + 1)}
        >
          <ChevronRight />
        </Button>
      </nav>
    </div>
  );
}

export function WalletLedger({ providerId, income }: { providerId?: string; income?: ReactNode }) {
  const [expanded, setExpanded] = useState(true);
  const client = useQueryClient();
  const isRealtimeConnected = useRealtimeConnectionStatus();
  const [filters, update] = useState({ kind: "", month: "", bookingCode: "", page: 1 });
  const {
    data: w,
    isLoading,
    refetch,
    isFetching,
    isPlaceholderData,
  } = useQuery({
    queryKey: providerId
      ? ["admin", "wallet", providerId, filters]
      : ["provider", "wallet", "ledger", filters],
    queryFn: () =>
      walletServices.details(providerId, {
        page: filters.page,
        month: filters.month || undefined,
        kind: filters.kind || undefined,
        bookingCode: filters.bookingCode || undefined,
      }),
    staleTime: 0,
    placeholderData: keepPreviousData,
    refetchInterval: (query) =>
      !isRealtimeConnected &&
      query.state.data?.requests.some((r) => r.status === "pending")
        ? 10000
        : false,
  });
  if (isLoading) return <div className="h-44 animate-pulse rounded-2xl bg-muted" />;
  if (!w)
    return (
      <Button variant="outline" onClick={() => void refetch()}>
        Chưa tải được ví · Thử lại
      </Button>
    );
  const refresh = (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Tải lại ví"
      disabled={isFetching}
      onClick={() => {
        void refetch();
        if (providerId) void client.invalidateQueries({ queryKey: ["admin", "wallets"] });
      }}
    >
      <RefreshCw className={isFetching ? "animate-spin" : ""} />
    </Button>
  );
  const history = (
    <section className="@container min-w-0 rounded-2xl border bg-card p-4 shadow-xs sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Lịch sử giao dịch</h2>
        <Button
          variant="ghost"
          className="gap-1 text-sm text-primary"
          aria-expanded={expanded}
          aria-controls="wallet-transactions"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? (
            <>
              Thu gọn <ChevronUp />
            </>
          ) : (
            <>
              Mở rộng <ChevronDown />
            </>
          )}
        </Button>
      </div>
      <div id="wallet-transactions" hidden={!expanded} aria-busy={isFetching}>
        <div className="mt-4 mb-2 grid gap-2 @min-[24rem]:grid-cols-2 @min-[36rem]:grid-cols-[minmax(0,1fr)_12rem_13rem]">
          <label className="relative @min-[24rem]:col-span-2 @min-[36rem]:col-span-1">
            <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
            <Input
              aria-label="Mã đơn"
              maxLength={60}
              className="h-10 pl-9"
              placeholder="Tìm mã đơn"
              value={filters.bookingCode}
              onChange={(e) => update({ ...filters, page: 1, bookingCode: e.target.value })}
            />
          </label>
          <WalletMonthPicker
            value={filters.month}
            onChange={(month) => update({ ...filters, page: 1, month })}
          />
          <select
            aria-label="Loại giao dịch"
            className="h-10 min-w-0 rounded-lg border border-input bg-card px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring"
            value={filters.kind}
            onChange={(e) => update({ ...filters, page: 1, kind: e.target.value })}
          >
            <option value="">Tất cả giao dịch</option>
            {Object.entries(entryNames).map(([key, text]) => (
              <option key={key} value={key}>
                {text}
              </option>
            ))}
          </select>
        </div>
        <div
          className={cn("divide-y text-sm transition-opacity", isPlaceholderData && "opacity-50")}
        >
          {!w.entries.length && (
            <div role="status" className="py-8 text-center text-muted-foreground">
              {isFetching
                ? "Đang tải giao dịch…"
                : filters.kind || filters.bookingCode || filters.month
                  ? "Không tìm thấy giao dịch phù hợp với bộ lọc."
                  : "Chưa có giao dịch nào trong ví."}
            </div>
          )}
          {w.entries.map((row) => {
            const delta = row.after.balance - row.before.balance;
            return (
              <details key={row.id} className="group py-1">
                <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg py-2 hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
                      <span className="font-medium">{entryNames[row.kind]}</span>
                      <span
                        className={cn(
                          "ml-auto text-right font-semibold tabular-nums",
                          delta > 0 && "text-success",
                          delta < 0 && "text-destructive",
                        )}
                      >
                        {delta > 0 ? "+" : ""}
                        {formatVnd(delta || row.amount)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground wrap-anywhere">
                      {formatVnDateTime(row.createdAt)} {row.bookingCode && ` · ${row.bookingCode}`}{" "}
                      <span className="block @min-[30rem]:inline">
                        <span className="hidden @min-[30rem]:inline">· </span>
                        {row.after.debt !== row.before.debt
                          ? `Nợ ${formatVnd(row.before.debt)} → ${formatVnd(row.after.debt)}`
                          : delta
                            ? "Đã ghi sổ"
                            : "Không đổi số dư"}
                      </span>
                    </p>
                  </div>
                </summary>
                <div className="mt-3 grid gap-2 rounded-lg bg-muted/60 p-3 text-xs @min-[32rem]:grid-cols-2">
                  <span>Giá trị giao dịch {formatVnd(row.amount)}</span>
                  <span>Hoa hồng COD thực thu {formatVnd(row.codCollected)}</span>
                  <span>
                    Số dư {formatVnd(row.before.balance)} → {formatVnd(row.after.balance)}
                  </span>
                  <span>
                    Tạm giữ {formatVnd(row.before.held)} → {formatVnd(row.after.held)}
                  </span>
                  <span>
                    Nợ {formatVnd(row.before.debt)} → {formatVnd(row.after.debt)}
                  </span>
                  <span>
                    Giữ hạn mức {formatVnd(row.before.reserved)} → {formatVnd(row.after.reserved)}
                  </span>
                </div>
              </details>
            );
          })}
        </div>
        <HistoryPagination
          page={filters.page}
          total={w.total}
          pageSize={w.pageSize}
          loading={isPlaceholderData}
          onChange={(page) => update({ ...filters, page })}
        />
      </div>
    </section>
  );
  return (
    <div className="min-w-0 space-y-5">
      <section className="@container min-w-0 space-y-4 rounded-2xl border bg-card p-5 shadow-xs sm:p-6">
        {providerId ? (
          <WalletOverview wallet={w} refresh={refresh} />
        ) : (
          <WalletActions wallet={w} refresh={refresh} />
        )}
        {w.requests
          .filter((r) => r.status === "review")
          .map((r) => (
            <p key={r.id} className="text-sm wrap-anywhere text-amber-700 dark:text-amber-300">
              Cần đối soát giao dịch {r.id} · Đã nhận {formatVnd(r.received)}, trừ nợ{" "}
              {formatVnd(r.applied)}.
            </p>
          ))}
        {w.holds.length > 0 && (
          <details className="space-y-3 rounded-xl bg-muted/60 px-4 py-3">
            <summary className="cursor-pointer text-sm font-medium">
              Khoản đang giữ theo đơn ({w.holds.length})
            </summary>
            {w.holds.map((h) => (
              <div className="flex flex-wrap justify-between gap-1 text-sm" key={h.bookingId}>
                <strong>{h.bookingCode}</strong>
                <span>
                  Ví {formatVnd(h.cash)} · Hạn mức {formatVnd(h.credit)}
                </span>
              </div>
            ))}
          </details>
        )}
      </section>
      {income ? (
        <Tabs defaultValue="history" className="gap-4">
          <TabsList
            aria-label="Nội dung ví"
            variant="line"
            className="w-full justify-start gap-2 sm:gap-5 group-data-horizontal/tabs:h-11"
          >
            <TabsTrigger
              value="history"
              className="h-auto min-h-11 whitespace-normal text-xs font-semibold after:bottom-0! after:bg-primary sm:flex-none sm:text-sm"
            >
              Lịch sử giao dịch
            </TabsTrigger>
            <TabsTrigger
              value="income"
              className="h-auto min-h-11 whitespace-normal text-xs font-semibold after:bottom-0! after:bg-primary sm:flex-none sm:text-sm"
            >
              Thống kê thu nhập
            </TabsTrigger>
          </TabsList>
          <TabsContent value="history" keepMounted>
            {history}
          </TabsContent>
          <TabsContent value="income" keepMounted>
            {income}
          </TabsContent>
        </Tabs>
      ) : (
        history
      )}
    </div>
  );
}

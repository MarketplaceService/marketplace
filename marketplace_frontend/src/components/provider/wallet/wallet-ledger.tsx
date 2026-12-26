"use client";

import { StatusLabel } from "@/components/ui/status-label";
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
          Số dư ví {refresh}
        </div>
        <p className="wrap-anywhere font-mono text-3xl font-semibold text-primary tabular-nums">
          {formatVnd(w.available)}
        </p>
        {w.held > 0 && (
          <div className="space-y-1 text-sm text-muted-foreground">
            <p>
              Đang tạm giữ{" "}
              <strong className="font-mono font-medium text-foreground tabular-nums">{formatVnd(w.held)}</strong>
            </p>
            <p>Tổng tiền <span className="font-mono tabular-nums">{formatVnd(w.balance)}</span></p>
          </div>
        )}
        {withdraw && <div className="mt-auto pt-3">{withdraw}</div>}
      </div>
      <div className="flex min-w-0 flex-col items-start gap-2 border-t border-border pt-5 @min-[34rem]:border-t-0 @min-[34rem]:border-l @min-[34rem]:pt-0 @min-[34rem]:pl-6">
        <p className="flex min-h-8 items-center gap-2 text-sm font-semibold">
          Nợ hoa hồng
        </p>
        <p className="wrap-anywhere font-mono text-3xl font-semibold text-foreground tabular-nums">{formatVnd(w.debt)}</p>
        <progress
          aria-label="Hạn mức đã sử dụng"
          value={used}
          max={w.limit}
          aria-valuetext={`Đã dùng ${formatVnd(used)} trên ${formatVnd(w.limit)}`}
          className="mt-1 h-2 w-full overflow-hidden rounded-md bg-muted accent-primary [&::-webkit-progress-bar]:bg-muted dark:[&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:rounded-md [&::-webkit-progress-value]:bg-primary"
        />
        <div className="flex w-full flex-wrap justify-between gap-x-2 gap-y-1 text-sm">
          <span className={cn("font-mono tabular-nums", w.remaining === 0 ? "font-semibold text-destructive" : "font-medium")}>
            Còn {formatVnd(w.remaining)} hạn mức
          </span>
          <span className="font-mono text-muted-foreground tabular-nums">Tối đa {formatVnd(w.limit)}</span>
        </div>
        {w.reserved > 0 && (
          <p className="text-xs text-muted-foreground">
            Đang tạm giữ <span className="font-mono tabular-nums">{formatVnd(w.reserved)}</span> hạn mức
          </p>
        )}
        {repay && <div className="mt-auto pt-3">{repay}</div>}
        {!w.debt && !w.reserved && (
          <StatusLabel tone="success" className="text-sm">Không có nợ</StatusLabel>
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
        <div className="space-y-3 rounded-md bg-muted/60 p-4 text-sm">
          <p className="flex flex-wrap items-center gap-x-2">
            <span>
              Chờ trả nợ <strong className="font-mono tabular-nums">{formatVnd(pending.amount)}</strong>
            </span>
            <span>
              — Hết hạn <span className="font-mono tabular-nums">{formatVnDateTime(pending.expiresAt)}</span>
            </span>
          </p>
          <div className="flex flex-wrap gap-2">
            {pending.mode === "DEMO" && wallet.mode === "DEMO" ? (
              <>
                <Button
                  className="h-auto min-h-10 whitespace-normal rounded-md py-2"
                  disabled={isPending || pending.amount > wallet.debt}
                  onClick={() => mutate({ action: "demo", id: pending.id, outcome: "success" })}
                >
                  Mô phỏng thanh toán thành công
                </Button>
                <Button
                  variant="outline"
                  className="rounded-md"
                  disabled={isPending}
                  onClick={() => mutate({ action: "demo", id: pending.id, outcome: "cancel" })}
                >
                  Hủy mô phỏng
                </Button>
              </>
            ) : (
              pending.checkoutUrl &&
              pending.amount <= wallet.debt && (
                <Button className="rounded-md" disabled={isPending} onClick={() => redirectToPayos(pending.checkoutUrl)}>
                  Mở PayOS
                </Button>
              )
            )}
            <Button
              variant="outline"
              className="rounded-md"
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
          <DialogTitle className="font-serif text-lg font-semibold">
            {withdrawing ? "Rút tiền mô phỏng" : "Trả nợ hoa hồng"}
          </DialogTitle>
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
                className="rounded-md font-mono tabular-nums"
              />
            </label>
            <div className="flex items-center justify-between text-sm">
              <span>Tối đa <span className="font-mono tabular-nums">{formatVnd(max)}</span></span>
              <Button type="button" variant="link" onClick={() => setInput(String(max))}>
                Toàn bộ
              </Button>
            </div>
            <Button
              type="submit"
              className="w-full rounded-md"
              size="lg"
              disabled={isPending || !Number.isSafeInteger(amount) || amount <= 0 || amount > max}
            >
              {withdrawing ? "Xác nhận rút" : "Tiếp tục trả nợ"} {amount > 0 && <span className="font-mono tabular-nums">{formatVnd(amount)}</span>}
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
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
      <span className="text-xs text-muted-foreground" aria-live="polite">
        Hiển thị <span className="font-mono tabular-nums">{(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} / {total}</span> giao dịch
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
  if (isLoading) return <div className="h-44 animate-pulse rounded-[10px] bg-muted" />;
  if (!w)
    return (
      <Button variant="outline" className="rounded-md" onClick={() => void refetch()}>
        Chưa tải được ví — Thử lại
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
    <section className="@container min-w-0 rounded-[10px] border border-border bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-serif text-base font-semibold text-foreground">Lịch sử giao dịch</h2>
        <Button
          variant="ghost"
          className="gap-1 rounded-md text-sm text-primary"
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
            <Search className="absolute top-3 left-3 size-4 text-muted-foreground" />
            <Input
              aria-label="Mã đơn"
              maxLength={60}
              className="h-10 rounded-md pl-9 font-mono"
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
            className="h-10 min-w-0 rounded-md border border-input bg-card px-2.5 text-sm text-foreground focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary/20"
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
          className={cn("divide-y divide-border text-sm transition-opacity", isPlaceholderData && "opacity-50")}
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
                <summary className="flex cursor-pointer list-none items-center gap-2 rounded-md py-2 hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-primary/20 [&::-webkit-details-marker]:hidden">
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
                      <span className="font-medium text-foreground">{entryNames[row.kind]}</span>
                      <span
                        className={cn(
                          "ml-auto text-right font-mono font-semibold tabular-nums",
                          delta > 0 && "text-success",
                          delta < 0 && "text-destructive",
                        )}
                      >
                        {delta > 0 ? "+" : ""}
                        {formatVnd(delta || row.amount)}
                      </span>
                    </div>
                    <p className="mt-1 wrap-anywhere text-xs leading-relaxed text-muted-foreground">
                      <span className="font-mono tabular-nums">{formatVnDateTime(row.createdAt)}</span>
                      {row.bookingCode && (
                        <>
                          {" "}— <span className="font-mono">{row.bookingCode}</span>
                        </>
                      )}{" "}
                      <span className="block @min-[30rem]:inline">
                        <span className="hidden @min-[30rem]:inline">— </span>
                        {row.after.debt !== row.before.debt
                          ? <span className="font-mono tabular-nums">Nợ {formatVnd(row.before.debt)} → {formatVnd(row.after.debt)}</span>
                          : delta
                            ? "Đã ghi sổ"
                            : "Không đổi số dư"}
                      </span>
                    </p>
                  </div>
                </summary>
                <div className="mt-2 grid gap-2 rounded-md bg-muted/55 p-3 font-mono text-xs tabular-nums @min-[32rem]:grid-cols-2">
                  <span><span className="font-sans text-muted-foreground">Giá trị giao dịch</span> {formatVnd(row.amount)}</span>
                  <span><span className="font-sans text-muted-foreground">Hoa hồng COD thực thu</span> {formatVnd(row.codCollected)}</span>
                  <span>
                    <span className="font-sans text-muted-foreground">Số dư</span> {formatVnd(row.before.balance)} → {formatVnd(row.after.balance)}
                  </span>
                  <span>
                    <span className="font-sans text-muted-foreground">Tạm giữ</span> {formatVnd(row.before.held)} → {formatVnd(row.after.held)}
                  </span>
                  <span>
                    <span className="font-sans text-muted-foreground">Nợ</span> {formatVnd(row.before.debt)} → {formatVnd(row.after.debt)}
                  </span>
                  <span>
                    <span className="font-sans text-muted-foreground">Giữ hạn mức</span> {formatVnd(row.before.reserved)} → {formatVnd(row.after.reserved)}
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
      <section className="@container min-w-0 space-y-4 rounded-[10px] border border-border bg-card p-5 sm:p-6">
        {providerId ? (
          <WalletOverview wallet={w} refresh={refresh} />
        ) : (
          <WalletActions wallet={w} refresh={refresh} />
        )}
        {w.requests
          .filter((r) => r.status === "review")
          .map((r) => (
            <p key={r.id} className="wrap-anywhere rounded-md bg-warning-subtle/60 px-3 py-2 text-sm text-warning">
              Cần đối soát giao dịch <span className="font-mono">{r.id}</span> — Đã nhận <span className="font-mono tabular-nums">{formatVnd(r.received)}</span>, trừ nợ{" "}
              <span className="font-mono tabular-nums">{formatVnd(r.applied)}</span>.
            </p>
          ))}
        {w.holds.length > 0 && (
          <details className="space-y-3 rounded-md bg-muted/55 px-4 py-3">
            <summary className="cursor-pointer text-sm font-medium">
              Khoản đang giữ theo đơn (<span className="font-mono tabular-nums">{w.holds.length}</span>)
            </summary>
            {w.holds.map((h) => (
              <div className="flex flex-wrap justify-between gap-2 text-sm" key={h.bookingId}>
                <strong className="font-mono">{h.bookingCode}</strong>
                <span className="flex flex-wrap gap-x-2 font-mono tabular-nums">
                  <span>Ví {formatVnd(h.cash)}</span>
                  <span>— Hạn mức {formatVnd(h.credit)}</span>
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

"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { WalletLedger } from "@/components/provider/wallet/wallet-ledger";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { walletServices } from "@/services/wallet.services";
import { formatVnd } from "@/lib/travel-fee";

export default function AdminWalletPage() {
  const [params, setParams] = useState({ search: "", debt: false, page: 1 });
  const [selected, setSelected] = useState<{ id: string; name: string } | null>(null);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin", "wallets", params],
    queryFn: () => walletServices.directory(params),
    staleTime: 0,
  });
  const activeRow =
    (selected ? data?.providers.find((p) => p.id === selected.id) : undefined) ??
    (!selected ? data?.providers[0] : undefined);
  const active = activeRow ?? selected;
  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-8 sm:py-8">
      <header className="space-y-1">
        <h1 className="font-serif text-2xl font-semibold text-foreground sm:text-3xl">
          Đối soát ví thợ
        </h1>
        <p className="text-sm text-muted-foreground">
          Tổng hợp từ khi vận hành. Hoa hồng thực thu đã trừ hoàn phí, loại trừ dư nợ và tiền đang
          giữ.
        </p>
      </header>
      {data && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {(
            [
              ["Hoa hồng COD đã thu", data.totals.cod, "text-primary"],
              ["Hoa hồng PayOS", data.totals.payos, "text-primary"],
              ["Đã quyết toán cho thợ", data.totals.settled, "text-foreground"],
              [
                "Dư nợ chưa thu",
                data.totals.debt,
                data.totals.debt > 0 ? "text-destructive" : "text-foreground",
              ],
            ] as const
          ).map(([label, value, colorClass]) => (
            <div className="space-y-1 rounded-[10px] border border-border bg-card p-4" key={label}>
              <p className="text-xs font-medium text-muted-foreground">{label}</p>
              <p className={`font-mono text-xl font-semibold tabular-nums wrap-anywhere ${colorClass}`}>
                {formatVnd(value)}
              </p>
            </div>
          ))}
        </div>
      )}
      <div className="grid items-start gap-4 xl:grid-cols-[290px_minmax(0,1fr)]">
        <section className="space-y-3 rounded-[10px] border border-border bg-card p-4">
          <Input
            aria-label="Tìm Thợ hoặc mã đơn"
            placeholder="Tên thợ hoặc mã đơn"
            value={params.search}
            maxLength={150}
            onChange={(e) => setParams({ ...params, page: 1, search: e.target.value })}
          />
          <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={params.debt}
              onChange={(e) => setParams({ ...params, page: 1, debt: e.target.checked })}
              className="size-4 rounded accent-primary"
            />
            Chỉ thợ còn nợ
          </label>
          {isLoading && (
            <div className="space-y-2" aria-label="Đang tải danh sách ví">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-14 animate-pulse rounded-md bg-muted" />
              ))}
            </div>
          )}
          {isError && (
            <div className="space-y-2 rounded-md bg-destructive-subtle/50 p-3 text-center">
              <p className="text-xs text-destructive">Chưa tải được danh sách ví.</p>
              <Button variant="outline" size="sm" onClick={() => void refetch()}>
                Thử lại
              </Button>
            </div>
          )}
          {data && !active && (
            <p className="text-sm text-muted-foreground">Không tìm thấy ví phù hợp.</p>
          )}
          <div className="max-h-72 space-y-1 overflow-y-auto xl:max-h-[65dvh]">
            {data?.providers.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={active?.id === p.id}
                onClick={() => setSelected({ id: p.id, name: p.name })}
                className="block w-full cursor-pointer rounded-md border border-transparent p-3 text-left text-sm transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-primary/40 aria-pressed:bg-accent/60"
              >
                <strong className="font-semibold text-foreground">{p.name}</strong>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-2 font-mono text-xs tabular-nums">
                  <span className="text-muted-foreground">Ví {formatVnd(p.balance)}</span>
                  <span className={p.debt > 0 ? "font-medium text-destructive" : "text-muted-foreground"}>
                    Nợ {formatVnd(p.debt)}
                  </span>
                </div>
              </button>
            ))}
          </div>
          {(params.page > 1 || data?.hasNext) && (
            <div className="flex justify-between gap-2 border-t border-border pt-3">
              <Button
                variant="outline"
                size="sm"
                disabled={params.page === 1}
                onClick={() => setParams({ ...params, page: params.page - 1 })}
              >
                Trước
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!data?.hasNext}
                onClick={() => setParams({ ...params, page: params.page + 1 })}
              >
                Sau
              </Button>
            </div>
          )}
        </section>
        {active && (
          <div className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-serif text-lg font-semibold text-foreground">
                {active.name}
              </h2>
              {activeRow && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs tabular-nums">
                  <span className="text-muted-foreground">
                    Số dư ví: <strong className="text-foreground">{formatVnd(activeRow.balance)}</strong>
                  </span>
                  <span className={activeRow.debt > 0 ? "font-medium text-destructive" : "text-muted-foreground"}>
                    Dư nợ: {formatVnd(activeRow.debt)}
                  </span>
                </div>
              )}
            </div>
            <WalletLedger key={active.id} providerId={active.id} />
          </div>
        )}
      </div>
    </main>
  );
}

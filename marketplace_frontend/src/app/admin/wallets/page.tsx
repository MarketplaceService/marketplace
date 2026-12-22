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
  const active =
    (selected
      ? (data?.providers.find((p) => p.id === selected.id) ?? selected)
      : null) ?? data?.providers[0];
  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 p-4 sm:p-8">
      <header>
        <h1 className="text-2xl font-bold">Đối soát ví Thợ</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Tổng hợp từ khi vận hành. Hoa hồng thực thu đã trừ hoàn phí, loại trừ dư nợ và tiền đang
          giữ.
        </p>
      </header>
      {data && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {(
            [
              ["Hoa hồng COD đã thu", data.totals.cod],
              ["Hoa hồng PayOS", data.totals.payos],
              ["Đã quyết toán cho Thợ", data.totals.settled],
              ["Dư nợ chưa thu", data.totals.debt],
            ] as const
          ).map(([label, value]) => (
            <div className="space-y-1 rounded-xl border bg-card p-4" key={label}>
              <p className="text-sm text-muted-foreground">{label}</p>
              <p className="text-xl font-semibold tabular-nums">{formatVnd(value)}</p>
            </div>
          ))}
        </div>
      )}
      <div className="grid items-start gap-4 xl:grid-cols-[280px_1fr]">
        <section className="space-y-3 rounded-xl border bg-card p-4">
          <Input
            aria-label="Tìm Thợ hoặc mã đơn"
            placeholder="Tên Thợ hoặc mã đơn"
            value={params.search}
            maxLength={150}
            onChange={(e) => setParams({ ...params, page: 1, search: e.target.value })}
          />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={params.debt}
              onChange={(e) => setParams({ ...params, page: 1, debt: e.target.checked })}
            />
            Chỉ Thợ còn nợ
          </label>
          {isLoading && <p>Đang tải…</p>}
          {isError && (
            <Button variant="outline" onClick={() => void refetch()}>
              Chưa tải được ví · Thử lại
            </Button>
          )}
          {data && !active && <p className="text-sm text-muted-foreground">Không tìm thấy ví.</p>}
          <div className="max-h-72 space-y-1 overflow-y-auto xl:max-h-[65vh]">
            {data?.providers.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={active?.id === p.id}
                onClick={() => setSelected({ id: p.id, name: p.name })}
                className="block w-full rounded-lg border border-transparent p-3 text-left text-sm hover:bg-muted aria-pressed:border-primary/40 aria-pressed:bg-primary/5"
              >
                <strong>{p.name}</strong>
                <p className="mt-1 text-xs text-muted-foreground">
                  Ví {formatVnd(p.balance)} · Nợ {formatVnd(p.debt)}
                </p>
              </button>
            ))}
          </div>
          {(params.page > 1 || data?.hasNext) && (
            <div className="flex justify-between">
              <Button
                variant="outline"
                disabled={params.page === 1}
                onClick={() => setParams({ ...params, page: params.page - 1 })}
              >
                Trước
              </Button>
              <Button
                variant="outline"
                disabled={!data?.hasNext}
                onClick={() => setParams({ ...params, page: params.page + 1 })}
              >
                Sau
              </Button>
            </div>
          )}
        </section>
        {active && (
          <div className="min-w-0 space-y-2">
            <h2 className="text-lg font-semibold">{active.name}</h2>
            <WalletLedger key={active.id} providerId={active.id} />
          </div>
        )}
      </div>
    </main>
  );
}

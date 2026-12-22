"use client";

import { WalletLedger } from "./wallet-ledger";
import { PaymentStatusBadge } from "@/components/booking/booking-status-badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useProviderCommissionPolicy } from "@/hooks/use-commission";
import { useProviderWallet } from "@/hooks/use-provider-bookings";
import { getPaymentMethodLabel } from "@/lib/payment";
import { formatVnd } from "@/lib/travel-fee";
import { cn } from "@/lib/utils";
import { formatVnDateTime, todayInVietnam } from "@/lib/vn-time";
import { bookingServices } from "@/services/booking.services";
import type { PaymentMethod, ProviderWalletTransaction } from "@/types/booking.types";
import {
  ChevronLeft,
  ChevronRight,
  Info,
  Download,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

function getRecentMonths(count: number): { value: string; label: string }[] {
  const current = todayInVietnam().slice(0, 7);
  const [yStr, mStr] = current.split("-");
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const list: { value: string; label: string }[] = [];

  for (let i = 0; i < count; i += 1) {
    const d = new Date(Date.UTC(year, monthIdx - i, 1));
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    list.push({
      value: `${y}-${m}`,
      label: `Tháng ${m}/${y}`,
    });
  }
  return list;
}

const PAYMENT_FILTERS: { value: PaymentMethod | null; label: string }[] = [
  { value: null, label: "Tất cả" },
  { value: "cod", label: "Tiền mặt" },
  { value: "payos", label: "PayOS" },
];

/** Trạng thái quyết toán của đơn PayOS; đơn tiền mặt không có quyết toán */
function SettlementNote({ tx }: { tx: ProviderWalletTransaction }) {
  if (tx.settlementStatus === "CASH_DIRECT") return null;
  const text = {
    RECORDED_SIMULATED: "Đã quyết toán (mô phỏng)",
    REFUND_BLOCKED: "Tạm dừng quyết toán vì hoàn tiền",
    UNDER_REVIEW: "Tạm dừng quyết toán để xác minh",
    PENDING: tx.settlementDueAt
      ? `Chờ quyết toán, chậm nhất ${formatVnDateTime(tx.settlementDueAt)}`
      : "Chờ quyết toán",
  }[tx.settlementStatus];
  return <span className="basis-full text-xs text-muted-foreground">{text}</span>;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function ProviderWalletView() {
  const { data: policy, isLoading, refetch } = useProviderCommissionPolicy();
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-8 sm:py-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
          Ví &amp; Thu nhập
        </h1>
        <Dialog>
          <DialogTrigger
            render={
              <Button
                variant="link"
                className="h-auto max-w-full flex-wrap justify-start px-0 text-sm"
              />
            }
          >
            <Info /> Xem chính sách hoa hồng
            {policy?.upcomingPolicy && (
              <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
                Sắp thay đổi · {policy.upcomingPolicy.rate}%
              </span>
            )}
          </DialogTrigger>
          <DialogContent className="max-h-[85dvh] overflow-y-auto p-6 sm:max-w-md">
            <DialogTitle className="pr-6 text-lg font-bold">Chính sách hoa hồng</DialogTitle>
            <DialogDescription>
              Tỷ lệ được chốt khi khách đặt đơn và áp dụng cho cả PayOS lẫn thanh toán trực tiếp
              trên đơn mới.
            </DialogDescription>
            {isLoading ? (
              <p>Đang tải chính sách…</p>
            ) : !policy ? (
              <Button variant="outline" onClick={() => void refetch()}>
                Chưa tải được chính sách · Thử lại
              </Button>
            ) : (
              <>
                {[policy.currentPolicy, policy.upcomingPolicy].map(
                  (item) =>
                    item && (
                      <section
                        key={item.id}
                        className="space-y-1.5 rounded-xl border bg-muted/40 p-4"
                      >
                        <div className="flex items-center justify-between gap-3 font-semibold">
                          <h2>{item.isActive ? "Mức hiện hành" : "Mức sắp áp dụng"}</h2>
                          <strong className="text-xl text-primary">{item.rate}%</strong>
                        </div>
                        <p>Hiệu lực từ {formatVnDateTime(item.effectiveAt)}</p>
                        <p className="text-muted-foreground wrap-anywhere">
                          Lý do thay đổi · {item.reason}
                        </p>
                      </section>
                    ),
                )}
                <p>
                  Hoa hồng = tiền công dịch vụ × tỷ lệ đã chốt, làm tròn đến đồng. Phí di chuyển và
                  vật tư được miễn hoa hồng.
                </p>
                <p className="text-muted-foreground">
                  Mọi thay đổi tỷ lệ được thông báo trước ít nhất {policy.minNoticeDays} ngày. Tiền
                  quyết toán PayOS tự động trả nợ trước khi phần còn lại có thể rút. Tiền khách trả
                  trực tiếp không vào ví.
                </p>
              </>
            )}
          </DialogContent>
        </Dialog>
      </header>
      <WalletLedger income={<IncomeStatistics />} />
    </div>
  );
}

function IncomeStatistics() {
  const monthOptions = useMemo(() => getRecentMonths(12), []);
  const [selectedMonth, setSelectedMonth] = useState(
    () => monthOptions[0]?.value ?? todayInVietnam().slice(0, 7),
  );
  const [page, setPage] = useState(1);
  const [isExporting, setIsExporting] = useState(false);
  // Lọc bảng sao kê theo phương thức của giao dịch đã trả; tổng kết tháng không đổi
  const [paymentFilter, setPaymentFilter] = useState<PaymentMethod | null>(null);

  const { data, isLoading, isError, refetch } = useProviderWallet({
    month: selectedMonth,
    page,
    limit: 10,
    paymentMethod: paymentFilter ?? undefined,
  });

  const handleExportCsv = async () => {
    setIsExporting(true);
    try {
      const firstPage = await bookingServices.getProviderWallet({
        month: selectedMonth,
        page: 1,
        limit: 50,
        paymentMethod: paymentFilter ?? undefined,
      });

      const rows = [...firstPage.transactions.items];
      for (let p = 2; p <= firstPage.transactions.totalPages; p += 1) {
        const nextPage = await bookingServices.getProviderWallet({
          month: selectedMonth,
          page: p,
          limit: 50,
          paymentMethod: paymentFilter ?? undefined,
        });
        rows.push(...nextPage.transactions.items);
      }

      if (rows.length === 0) {
        toast.info(`Không có giao dịch đã hoàn thành trong ${label.toLowerCase()}`);
        return;
      }

      const headers = [
        "Mã đơn",
        "Dịch vụ",
        "Khách hàng",
        "Thời gian hẹn",
        "Hoàn tất lúc",
        "Tiền công (VND)",
        "Phí di chuyển (VND)",
        "Vật tư phát sinh (VND)",
        "Tổng doanh thu gốc (VND)",
        "Tỷ lệ hoa hồng (%)",
        "Hoa hồng nền tảng (VND)",
        "Thu nhập sau khấu trừ (VND)",
        "Thanh toán",
        "Tiền mặt",
      ];

      const csvLines = [
        headers.map(escapeCsvCell).join(","),
        ...rows.map((tx) =>
          [
            tx.bookingCode,
            tx.serviceTitle,
            tx.customerName,
            formatVnDateTime(tx.scheduledStartAt),
            formatVnDateTime(tx.completedAt),
            tx.serviceSubtotal,
            tx.distanceFee,
            tx.extraMaterialsTotal,
            tx.totalPrice,
            tx.commissionRate,
            tx.commissionAmount,
            tx.netAmount,
            tx.paymentMethod
              ? getPaymentMethodLabel(tx.paymentMethod, tx.latestPayment?.mode)
              : "Hoàn tất nghiệm thu",
            tx.cashStatus === "UNCONFIRMED"
              ? "Chưa được xác nhận"
              : tx.cashStatus === "CONFIRMED"
                ? "Thợ đã xác nhận"
                : "",
          ]
            .map(escapeCsvCell)
            .join(","),
        ),
      ];

      const blob = new Blob(["\uFEFF" + csvLines.join("\r\n")], {
        type: "text/csv;charset=utf-8;",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `sao-ke-servigo-${selectedMonth}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      toast.success(`Đã xuất sao kê tháng ${selectedMonth}`);
    } catch {
      toast.error("Không thể xuất file sao kê CSV lúc này");
    } finally {
      setIsExporting(false);
    }
  };

  const chart = data?.monthlyChart ?? [];
  const maxRevenue = Math.max(1, ...chart.map((item) => item.revenue));
  const transactions = data?.transactions.items ?? [];
  const totalPages = data?.transactions.totalPages ?? 1;

  const label =
    monthOptions.find((option) => option.value === selectedMonth)?.label ?? selectedMonth;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <select
          aria-label="Chọn tháng xem sao kê"
          value={selectedMonth}
          onChange={(e) => {
            setSelectedMonth(e.target.value);
            setPage(1);
          }}
          className="h-11 max-sm:grow rounded-xl border border-input bg-card px-3.5 text-sm font-medium text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
        >
          {monthOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <Button
          type="button"
          variant="outline"
          disabled={isExporting || isLoading}
          onClick={() => void handleExportCsv()}
          className="min-h-11 px-4 max-sm:grow"
        >
          {isExporting ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Download className="size-4" />
          )}
          Xuất sao kê CSV
        </Button>
      </div>
      {isLoading ? (
        <div className="h-64 animate-pulse rounded-2xl bg-muted" />
      ) : isError || !data ? (
        <div className="rounded-2xl border border-destructive/30 bg-card p-8 text-center space-y-3">
          <p className="text-sm font-medium text-destructive">
            Không tải được dữ liệu ví thu nhập.
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => void refetch()}
            className="min-h-[44px]"
          >
            <RefreshCw className="size-4" />
            Thử lại
          </Button>
        </div>
      ) : (
        <>
          <section className="space-y-2 rounded-2xl border border-primary/20 bg-primary/5 p-5 sm:p-6">
            <h2 className="text-sm font-semibold">Thu nhập {label.toLowerCase()}</h2>
            <p className="text-3xl font-bold tabular-nums text-primary">
              {formatVnd(data.summary.completedNetThisMonth)}
            </p>
            <p className="text-sm text-muted-foreground">
              {data.summary.completedCountThisMonth} đơn hoàn thành · Đã trừ{" "}
              {formatVnd(data.summary.completedCommissionThisMonth)} hoa hồng
            </p>
            {data.summary.unconfirmedCashThisMonth > 0 && (
              <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
                Chưa tính {formatVnd(data.summary.unconfirmedCashThisMonth)} tiền mặt chưa được xác nhận.
                Mở đơn và bấm &quot;Đã thu đủ tiền&quot; nếu bạn đã nhận.
              </p>
            )}
          </section>

          {/* Biểu đồ cột 6 tháng gần nhất (SVG/Tailwind thuần) */}
          <section className="rounded-2xl border border-border bg-card p-4 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-foreground">
                  Doanh thu trước hoa hồng trong 6 tháng gần nhất
                </h2>
                <p className="text-xs text-muted-foreground">
                  Chọn tháng để xem thu nhập sau khi trừ hoa hồng và chi tiết theo từng đơn.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-6 gap-1 sm:gap-4 items-end h-56 pt-8 pb-2 border-b border-border">
              {chart.map((bar) => {
                const heightPct =
                  bar.revenue > 0 ? Math.max(8, Math.round((bar.revenue / maxRevenue) * 100)) : 3;
                const isSelectedMonth = bar.month === selectedMonth;
                return (
                  <div
                    key={bar.month}
                    tabIndex={0}
                    className="group relative flex min-w-0 h-full flex-col items-center justify-end gap-2 focus:outline-none"
                  >
                    {/* Tooltip khi hover/focus */}
                    <div className="pointer-events-none absolute -top-8 group-first:left-0 group-last:right-0 z-10 hidden whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white shadow-md group-hover:block group-focus:block">
                      {formatVnd(bar.revenue)} ({bar.completedCount} đơn)
                    </div>

                    <span className="hidden lg:block text-[11px] font-semibold text-muted-foreground">
                      {bar.revenue > 0 ? formatVnd(bar.revenue) : "0 đ"}
                    </span>

                    <div
                      className={cn(
                        "w-full max-w-[52px] rounded-t-xl transition-all duration-200",
                        bar.revenue === 0
                          ? "bg-muted"
                          : isSelectedMonth
                            ? "bg-primary shadow-xs"
                            : "bg-primary/65 group-hover:bg-primary",
                      )}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-6 gap-1 sm:gap-4 text-center">
              {chart.map((bar) => (
                <button
                  key={bar.month}
                  type="button"
                  onClick={() => {
                    setSelectedMonth(bar.month);
                    setPage(1);
                  }}
                  className={cn(
                    "cursor-pointer rounded-lg py-1 text-xs font-semibold transition-colors",
                    bar.month === selectedMonth
                      ? "bg-primary/10 text-primary"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span className="sm:hidden">
                    {bar.month.slice(5)}/{bar.month.slice(2, 4)}
                  </span>
                  <span className="hidden sm:inline">{bar.label}</span>
                </button>
              ))}
            </div>
          </section>

          {/* Bảng sao kê giao dịch */}
          <section className="rounded-2xl border border-border bg-card shadow-xs overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-4 sm:p-6">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="size-5 text-primary" />
                <h2 className="text-base font-semibold text-foreground sm:text-lg">
                  Chi tiết thu nhập · {label}
                </h2>
              </div>
              <span className="text-xs text-muted-foreground">
                Tổng {data.transactions.total} đơn hoàn thành
              </span>
            </div>

            <div
              role="group"
              aria-label="Lọc theo phương thức thanh toán"
              className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3 sm:px-6"
            >
              <span className="mr-1 text-xs font-semibold text-muted-foreground">Thanh toán:</span>
              {PAYMENT_FILTERS.map((filter) => {
                const active = paymentFilter === filter.value;
                return (
                  <button
                    key={filter.label}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setPaymentFilter(filter.value);
                      setPage(1);
                    }}
                    className={cn(
                      "min-h-[32px] cursor-pointer rounded-lg px-3 text-xs font-semibold transition-colors",
                      active
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    {filter.label}
                  </button>
                );
              })}
            </div>

            {transactions.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-semibold text-foreground">
                  {paymentFilter
                    ? `Không có đơn trả bằng ${getPaymentMethodLabel(paymentFilter).toLowerCase()} hoàn thành trong ${label.toLowerCase()}`
                    : `Chưa có giao dịch hoàn thành trong ${label.toLowerCase()}`}
                </p>
                <p className="text-xs text-muted-foreground">
                  Khi khách hàng xác nhận nghiệm thu hoàn tất đơn hàng, doanh thu sẽ được ghi nhận
                  ngay tại đây.
                </p>
              </div>
            ) : (
              <div className="@container overflow-x-auto">
                <table className="w-full text-left text-sm @max-[62rem]:block">
                  <thead className="@max-[62rem]:sr-only bg-muted/50 text-xs text-muted-foreground border-b border-border">
                    <tr>
                      <th className="px-3 py-3 font-semibold">Mã đơn</th>
                      <th className="px-3 py-3 font-semibold">Dịch vụ &amp; Khách hàng</th>
                      <th className="px-3 py-3 font-semibold">Hoàn tất lúc</th>
                      <th className="px-3 py-3 font-semibold">Thanh toán</th>
                      <th className="px-3 py-3 font-semibold text-right">Doanh thu gốc</th>
                      <th className="px-3 py-3 font-semibold text-right">Hoa hồng</th>
                      <th className="px-3 py-3 font-semibold text-right">Thực nhận</th>
                    </tr>
                  </thead>
                  <tbody className="@max-[62rem]:block divide-y divide-border">
                    {transactions.map((tx) => (
                      <tr
                        key={tx.id}
                        className="hover:bg-muted/30 transition-colors @max-[62rem]:grid @max-[62rem]:gap-2 @max-[62rem]:p-4 @max-[62rem]:wrap-anywhere"
                      >
                        <td className="@min-[62rem]:px-3 @min-[62rem]:py-4 font-mono text-xs font-semibold text-foreground whitespace-nowrap">
                          #{tx.bookingCode}
                        </td>
                        <td className="@min-[62rem]:px-3 @min-[62rem]:py-4">
                          <p className="font-medium text-foreground">{tx.serviceTitle}</p>
                          <p className="text-xs text-muted-foreground">Khách: {tx.customerName}</p>
                        </td>
                        <td className="@min-[62rem]:px-3 @min-[62rem]:py-4 text-xs text-muted-foreground whitespace-nowrap">
                          <span className="@min-[62rem]:hidden">Hoàn tất </span>
                          {formatVnDateTime(tx.completedAt)}
                        </td>
                        <td className="@min-[62rem]:px-3 @min-[62rem]:py-4 whitespace-nowrap">
                          {tx.latestPayment ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-semibold text-foreground">
                                {getPaymentMethodLabel(
                                  tx.latestPayment.paymentMethod,
                                  tx.latestPayment.mode,
                                )}
                              </span>
                              <PaymentStatusBadge
                                status={tx.latestPayment.status}
                                cashUnconfirmed={tx.cashStatus === "UNCONFIRMED"}
                              />
                              <SettlementNote tx={tx} />
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              Hoàn tất nghiệm thu
                            </span>
                          )}
                        </td>
                        <td className="@max-[62rem]:flex @max-[62rem]:flex-wrap @max-[62rem]:justify-between @max-[62rem]:gap-x-2 @min-[62rem]:px-3 @min-[62rem]:py-4 text-right text-muted-foreground whitespace-nowrap tabular-nums">
                          <span className="@min-[62rem]:hidden text-muted-foreground">
                            Doanh thu gốc
                          </span>
                          {formatVnd(tx.totalPrice)}
                        </td>
                        <td className="@max-[62rem]:flex @max-[62rem]:flex-wrap @max-[62rem]:justify-between @max-[62rem]:gap-x-2 @min-[62rem]:px-3 @min-[62rem]:py-4 text-right text-xs font-medium text-destructive whitespace-nowrap tabular-nums">
                          <span className="@min-[62rem]:hidden text-muted-foreground">
                            Hoa hồng
                          </span>
                          {tx.commissionAmount > 0
                            ? `-${formatVnd(tx.commissionAmount)} (${tx.commissionRate}%)`
                            : "0 đ"}
                        </td>
                        <td className="@max-[62rem]:flex @max-[62rem]:flex-wrap @max-[62rem]:justify-between @max-[62rem]:gap-x-2 @min-[62rem]:px-3 @min-[62rem]:py-4 text-right font-bold text-primary whitespace-nowrap tabular-nums">
                          <span className="@min-[62rem]:hidden text-muted-foreground">
                            Thực nhận
                          </span>
                          {formatVnd(tx.netAmount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {totalPages > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-4">
                <p className="text-sm text-muted-foreground">
                  Trang <strong className="text-foreground">{page}</strong> / {totalPages}
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="min-h-[44px]"
                  >
                    <ChevronLeft className="size-4" />
                    Trước
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="min-h-[44px]"
                  >
                    Sau
                    <ChevronRight className="size-4" />
                  </Button>
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

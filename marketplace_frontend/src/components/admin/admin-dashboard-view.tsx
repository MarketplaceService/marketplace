"use client";

import { StatusLabel } from "@/components/ui/status-label";
import {
  BookingStatusBadge,
  PaymentStatusBadge,
} from "@/components/booking/booking-status-badge";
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
  useAdminBookingDetail,
  useAdminBookings,
  useAdminKpi,
  useAdminPendingTasks,
} from "@/hooks/use-admin-dashboard";
import { getPaymentMethodLabel } from "@/lib/payment";
import { formatVnd } from "@/lib/travel-fee";
import { cn } from "@/lib/utils";
import { formatVnDateTime } from "@/lib/vn-time";
import type {
  AdminKpiPeriod,
  CommissionChartGranularity,
} from "@/types/admin.types";
import type { BookingStatus } from "@/types/booking.types";
import {
  AlertTriangle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Inbox,
  Loader2,
  RefreshCw,
  Search,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";

const PERIOD_OPTIONS: { value: AdminKpiPeriod; label: string }[] = [
  { value: "today", label: "Hôm nay" },
  { value: "7d", label: "7 ngày qua" },
  { value: "30d", label: "30 ngày qua" },
  { value: "month", label: "Tháng này" },
  { value: "year", label: "Năm nay" },
  { value: "custom", label: "Tùy chọn ngày" },
];

function formatCompactMillions(amount: number): string {
  if (amount <= 0) return "0";
  if (amount >= 1_000_000) {
    return `${(amount / 1_000_000).toFixed(1).replace(/\.0$/, "")}tr`;
  }
  if (amount >= 1_000) {
    return `${Math.round(amount / 1_000)}k`;
  }
  return `${amount}đ`;
}

export function AdminDashboardView() {
  const [period, setPeriod] = useState<AdminKpiPeriod>("30d");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [trendRange, setTrendRange] = useState<"7d" | "30d">("7d");
  const [commissionGranularity, setCommissionGranularity] =
    useState<CommissionChartGranularity>("day");

  const [searchInput, setSearchInput] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<BookingStatus | "">("");
  const [bookingPage, setBookingPage] = useState(1);
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(
    null,
  );

  const customRangeInvalid =
    period === "custom" &&
    Boolean(customFrom && customTo && customFrom > customTo);

  const kpiQueryReady =
    period !== "custom" ||
    (Boolean(customFrom) && Boolean(customTo) && customFrom <= customTo);

  const { data: pending } = useAdminPendingTasks();
  const {
    data: kpi,
    isLoading: kpiLoading,
    isError: kpiError,
    refetch: refetchKpi,
  } = useAdminKpi(
    {
      period,
      from: period === "custom" ? customFrom : undefined,
      to: period === "custom" ? customTo : undefined,
      chartGranularity: commissionGranularity,
    },
    kpiQueryReady,
  );

  const { data: bookingsData, isLoading: bookingsLoading } = useAdminBookings({
    search: searchInput.trim() || undefined,
    category: categoryFilter || undefined,
    status: statusFilter || undefined,
    page: bookingPage,
    limit: 10,
  });

  const { data: bookingDetail, isLoading: detailLoading } =
    useAdminBookingDetail(selectedBookingId);

  const trendBars = useMemo(
    () => (trendRange === "7d" ? (kpi?.trend7d ?? []) : (kpi?.trend30d ?? [])),
    [kpi, trendRange],
  );
  const maxTrendRev = Math.max(1, ...trendBars.map((b) => b.revenue));
  const maxTrendBookings = Math.max(1, ...trendBars.map((b) => b.bookingCount));

  const commissionBars = kpi?.commissionChart ?? [];
  const maxCommission = Math.max(
    1,
    ...commissionBars.map((b) => Math.max(b.commissionAmount, b.netSettlementAmount)),
  );

  const categories = kpi?.categoryBreakdown ?? [];
  const activeCategories = categories.filter((category) => category.bookingCount > 0);
  const emptyCategories = categories.filter((category) => category.bookingCount === 0);

  const bookingTotal = kpi?.bookings.total ?? 0;
  const completedPct =
    bookingTotal > 0
      ? Math.round(((kpi?.bookings.completed ?? 0) / bookingTotal) * 1000) / 10
      : 0;
  const inProgressPct =
    bookingTotal > 0
      ? Math.round(((kpi?.bookings.inProgress ?? 0) / bookingTotal) * 1000) / 10
      : 0;
  const cancelledPct =
    bookingTotal > 0
      ? Math.round(((kpi?.bookings.cancelled ?? 0) / bookingTotal) * 1000) / 10
      : 0;

  const handleExportReport = () => {
    if (!kpi) {
      toast.info("Đang tải dữ liệu báo cáo...");
      return;
    }
    const lines = [
      ["Chỉ số", "Giá trị", "Kỳ lọc"],
      ["Tổng giá trị giao dịch (VND)", kpi.revenue.totalTransactionValue, kpi.period.label],
      ["Tổng đơn đặt lịch", kpi.bookings.total, kpi.period.label],
      ["Đơn hoàn thành", kpi.bookings.completed, kpi.period.label],
      ["Tỷ lệ hoàn thành (%)", kpi.bookings.completionRate, kpi.period.label],
      ["Thợ đang hoạt động", kpi.providers.activeCount, kpi.period.label],
      ["Tỷ lệ tranh chấp (%)", kpi.disputes.disputeRate, kpi.period.label],
      ["Hoa hồng COD (VND)", kpi.settlements.codCommission, kpi.period.label],
      ["Hoa hồng PayOS (VND)", kpi.settlements.payosCommission, kpi.period.label],
      ["Hoa hồng thực thu (VND)", kpi.settlements.totalPlatformCommission, kpi.period.label],
      ["Tổng tiền quyết toán cho Thợ (VND)", kpi.settlements.totalProviderNetSettlement, kpi.period.label],
    ]
      .map((row) => row.join(","))
      .join("\r\n");

    const blob = new Blob(["\uFEFF" + lines], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `servigo-admin-kpi-${kpi.period.from}-${kpi.period.to}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(`Đã xuất báo cáo KPI (${kpi.period.label})`);
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-8">
      {/* Header & Bộ lọc kỳ */}
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-foreground">Tổng quan vận hành</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm focus-within:ring-2 focus-within:ring-ring">
            <Calendar className="size-4 text-muted-foreground" />
            <select
              aria-label="Chọn kỳ lọc KPI"
              value={period}
              onChange={(e) => setPeriod(e.target.value as AdminKpiPeriod)}
              className="bg-transparent text-sm font-semibold text-foreground outline-none cursor-pointer"
            >
              {PERIOD_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {period === "custom" && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                aria-label="Từ ngày"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="h-10 rounded-xl border border-border bg-card px-3 text-sm text-foreground"
              />
              <span className="text-xs text-muted-foreground">→</span>
              <input
                type="date"
                aria-label="Đến ngày"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="h-10 rounded-xl border border-border bg-card px-3 text-sm text-foreground"
              />
            </div>
          )}

          <Button
            type="button"
            variant="outline"
            onClick={handleExportReport}
            className="min-h-10"
          >
            <Download className="size-4 text-muted-foreground" />
            Xuất báo cáo
          </Button>
        </div>
      </section>

      {customRangeInvalid && (
        <div role="alert" className="rounded-xl border border-border bg-card px-4 py-3 text-sm text-destructive">
          Khoảng ngày lọc không hợp lệ: ngày bắt đầu phải trước hoặc bằng ngày kết thúc.
        </div>
      )}

      {kpiError ? (
        <div className="rounded-2xl border border-destructive/30 bg-card p-8 text-center space-y-3">
          <p className="text-sm font-medium text-destructive">
            Không tải được số liệu KPI vận hành.
          </p>
          <Button type="button" variant="outline" onClick={() => void refetchKpi()}>
            <RefreshCw className="size-4" />
            Thử lại
          </Button>
        </div>
      ) : (
        <>
          <section aria-label="Chỉ số vận hành" aria-busy={kpiLoading} className="rounded-xl border border-border bg-card">
            <dl className="grid gap-x-4 gap-y-5 p-4 min-[380px]:grid-cols-2 sm:gap-x-6 sm:p-5 xl:grid-cols-4">
              <div className="min-w-0 space-y-1.5">
                <dt className="text-sm text-muted-foreground">Giá trị giao dịch</dt>
                <dd className="text-xl font-semibold tabular-nums wrap-anywhere sm:text-2xl">
                  {kpi ? formatVnd(kpi.revenue.totalTransactionValue) : "—"}
                </dd>
                {kpi && (
                  <dd className="text-sm text-muted-foreground">
                    {kpi.revenue.growthPercent > 0 ? "+" : ""}{kpi.revenue.growthPercent}% so với kỳ trước
                  </dd>
                )}
              </div>
              <div className="space-y-1.5">
                <dt className="text-sm text-muted-foreground">Đơn đặt lịch</dt>
                <dd className="text-2xl font-semibold tabular-nums">{kpi?.bookings.total ?? "—"}</dd>
                {kpi && (
                  <dd className="text-sm text-muted-foreground">{kpi.bookings.completionRate}% hoàn thành</dd>
                )}
              </div>
              <div className="space-y-1.5">
                <dt className="text-sm text-muted-foreground">Hồ sơ chờ duyệt</dt>
                <dd className="text-2xl font-semibold tabular-nums">
                  {pending?.pendingProviders ?? kpi?.providers.pendingCount ?? "—"}
                </dd>
                <dd>
                  <Link href="/admin/providers" className="text-sm font-medium text-primary hover:underline">
                    Duyệt hồ sơ
                  </Link>
                </dd>
              </div>
              <div className="space-y-1.5">
                <dt className="text-sm text-muted-foreground">Vụ việc đang mở</dt>
                <dd className="text-2xl font-semibold tabular-nums">
                  {pending?.openReports ?? kpi?.disputes.openCount ?? "—"}
                </dd>
                <dd className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium text-primary">
                  <Link href="/admin/disputes" className="hover:underline">Tranh chấp</Link>
                  <Link href="/admin/reports" className="hover:underline">Vi phạm</Link>
                </dd>
              </div>
            </dl>
            <div className="grid gap-5 border-t border-border p-5 md:grid-cols-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <h2 className="text-sm text-muted-foreground">Hoa hồng thực thu</h2>
                  <p className="text-xl font-semibold tabular-nums wrap-anywhere">
                    {kpi ? formatVnd(kpi.settlements.totalPlatformCommission) : "—"}
                  </p>
                </div>
                <Link href="/admin/commission" className="text-sm font-medium text-primary hover:underline">
                  Cấu hình hoa hồng
                </Link>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 md:border-l md:border-border md:pl-6">
                <div className="min-w-0 space-y-1">
                  <h2 className="text-sm text-muted-foreground">Đã quyết toán cho thợ</h2>
                  <p className="text-xl font-semibold tabular-nums wrap-anywhere">
                    {kpi ? formatVnd(kpi.settlements.totalProviderNetSettlement) : "—"}
                  </p>
                </div>
                <Link href="/admin/settlements" className="text-sm font-medium text-primary hover:underline">
                  {pending?.eligibleSettlements
                    ? `${pending.eligibleSettlements} đơn chờ quyết toán`
                    : "Xem quyết toán"}
                </Link>
              </div>
            </div>
            <details className="border-t border-border text-sm">
              <summary className="cursor-pointer px-5 py-3 font-medium hover:underline">
                Chi tiết chỉ số
              </summary>
              <div className="grid gap-5 px-5 pt-1 pb-5 leading-relaxed tabular-nums sm:grid-cols-2 xl:grid-cols-4">
                <div className="space-y-2">
                  <h3 className="font-medium">Giao dịch và hoa hồng</h3>
                  <p>Giá trị kỳ trước {kpi ? formatVnd(kpi.revenue.previousPeriodValue) : "—"}</p>
                  <p>COD {kpi ? formatVnd(kpi.settlements.codCommission) : "—"}</p>
                  <p>PayOS {kpi ? formatVnd(kpi.settlements.payosCommission) : "—"}</p>
                </div>
                <div className="space-y-2">
                  <h3 className="font-medium">Đơn trong kỳ</h3>
                  <div className="flex h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                    <div className="bg-primary" style={{ width: `${completedPct}%` }} />
                    <div className="bg-muted-foreground" style={{ width: `${inProgressPct}%` }} />
                    <div className="bg-border" style={{ width: `${cancelledPct}%` }} />
                  </div>
                  <p>
                    {kpi?.bookings.completed ?? "—"} hoàn thành · {kpi?.bookings.inProgress ?? "—"} đang làm ·{" "}
                    {kpi?.bookings.cancelled ?? "—"} đã hủy
                  </p>
                  <p>Trung bình {kpi?.bookings.avgHandlingMinutes ?? "—"} phút/đơn</p>
                </div>
                <div className="space-y-2">
                  <h3 className="font-medium">Thợ và quyết toán</h3>
                  <p>{kpi?.providers.activeCount ?? "—"} thợ hoạt động</p>
                  <p>{kpi?.providers.onlineCount ?? "—"} thợ trực tuyến</p>
                  <p>{pending?.eligibleSettlements ?? "—"} đơn chờ quyết toán</p>
                </div>
                <div className="space-y-2">
                  <h3 className="font-medium">Khiếu nại và vi phạm</h3>
                  <p>{pending?.openBookingDisputes ?? "—"} tranh chấp đơn</p>
                  <p>{pending?.openProviderReports ?? "—"} báo cáo về thợ</p>
                  <p>Tỷ lệ tranh chấp trong kỳ {kpi ? `${kpi.disputes.disputeRate}%` : "—"}</p>
                </div>
              </div>
            </details>
          </section>

          {/* Biểu đồ xu hướng & Tỷ trọng 8 danh mục */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Trái 8 cột: Xu hướng đơn & doanh thu */}
            <section className="lg:col-span-8 min-w-0 bg-card rounded-xl border border-border p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-border gap-3">
                <div>
                  <h2 className="font-display text-xl font-semibold text-foreground">
                    Đơn đặt lịch và doanh thu
                  </h2>
                </div>

                <div className="inline-flex p-1 bg-muted rounded-lg text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setTrendRange("7d")}
                    className={cn(
                      "px-3 py-1.5 rounded-md transition cursor-pointer",
                      trendRange === "7d"
                        ? "bg-card text-primary"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    7 ngày qua
                  </button>
                  <button
                    type="button"
                    onClick={() => setTrendRange("30d")}
                    className={cn(
                      "px-3 py-1.5 rounded-md transition cursor-pointer",
                      trendRange === "30d"
                        ? "bg-card text-primary"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    30 ngày qua
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded bg-primary" />
                  <span>Doanh thu</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded bg-muted-foreground/60" />
                  <span>Số đơn</span>
                </div>
              </div>

              <div
                className={cn(
                  "grid gap-3 sm:gap-4 items-end h-56 pt-6 pb-2 border-b border-border",
                  trendRange === "7d" ? "grid-cols-7" : "grid-cols-4",
                )}
              >
                {trendBars.map((bar) => {
                  const revPct =
                    bar.revenue > 0
                      ? Math.max(8, Math.round((bar.revenue / maxTrendRev) * 100))
                      : 4;
                  const countPct =
                    bar.bookingCount > 0
                      ? Math.max(
                          8,
                          Math.round((bar.bookingCount / maxTrendBookings) * 100),
                        )
                      : 4;
                  return (
                    <div
                      key={bar.key}
                      className="flex flex-col items-center gap-2 h-full justify-end group"
                    >
                      <span className="text-xs font-semibold text-muted-foreground opacity-0 group-hover:opacity-100 transition whitespace-nowrap">
                        {formatCompactMillions(bar.revenue)} · {bar.bookingCount}đ
                      </span>
                      <div className="w-full max-w-[44px] flex items-end gap-1 h-full justify-center">
                        <div
                          className="w-1/2 bg-primary rounded-t transition-all hover:bg-primary/85"
                          style={{ height: `${revPct}%` }}
                          title={`Doanh thu: ${formatVnd(bar.revenue)}`}
                        />
                        <div
                          className="w-1/2 bg-muted-foreground/60 rounded-t transition-all"
                          style={{ height: `${countPct}%` }}
                          title={`Số đơn: ${bar.bookingCount}`}
                        />
                      </div>
                      <span className="text-xs text-muted-foreground font-medium text-center">
                        {bar.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="min-w-0 space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5 lg:col-span-4">
              <h2 className="text-xl font-semibold">Tỷ trọng theo danh mục</h2>
              {activeCategories.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {kpiLoading ? "Đang tải…" : "Chưa có đơn trong kỳ này"}
                </p>
              ) : (
                <ul className="space-y-4">
                  {activeCategories.map((cat) => (
                    <li key={cat.id} className="space-y-2">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
                        <span className="font-medium wrap-anywhere">{cat.name}</span>
                        <span className="tabular-nums">
                          {cat.percentage}% <span className="text-muted-foreground">({cat.bookingCount} đơn)</span>
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-muted">
                        <div className="h-full bg-primary/80" style={{ width: `${cat.percentage}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {emptyCategories.length > 0 && (
                <details className="border-t border-border text-sm">
                  <summary className="cursor-pointer pt-4 font-medium text-muted-foreground hover:text-foreground">
                    {emptyCategories.length} danh mục chưa có đơn
                  </summary>
                  <ul className="mt-3 space-y-2 text-muted-foreground">
                    {emptyCategories.map((cat) => <li key={cat.id}>{cat.name}</li>)}
                  </ul>
                </details>
              )}
            </section>
          </div>

          {/* Biểu đồ hoa hồng theo ngày / tháng / năm (S31.5) */}
          <section className="bg-card rounded-xl border border-border p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-foreground flex items-center gap-2">
                  Hoa hồng và quyết toán
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Tính theo ngày ghi nhận quyết toán
                </p>
              </div>

              <div className="inline-flex p-1 bg-muted rounded-lg text-xs font-semibold">
                {(
                  [
                    { value: "day", label: "Theo ngày" },
                    { value: "month", label: "Theo tháng" },
                    { value: "year", label: "Theo năm" },
                  ] as const
                ).map((g) => (
                  <button
                    key={g.value}
                    type="button"
                    onClick={() => setCommissionGranularity(g.value)}
                    className={cn(
                      "px-3 py-1.5 rounded-md transition cursor-pointer",
                      commissionGranularity === g.value
                        ? "bg-card text-primary"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-6 text-xs text-muted-foreground">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded bg-primary" />
                <span>Hoa hồng sàn</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded bg-muted-foreground/60" />
                <span>Quyết toán cho Thợ</span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <div
                className="grid gap-2 sm:gap-3 items-end h-52 pt-6 pb-2 border-b border-border min-w-[560px]"
                style={{
                  gridTemplateColumns: `repeat(${Math.max(1, commissionBars.length)}, minmax(0, 1fr))`,
                }}
              >
                {commissionBars.map((bar) => {
                  const commPct =
                    bar.commissionAmount > 0
                      ? Math.max(
                          8,
                          Math.round((bar.commissionAmount / maxCommission) * 100),
                        )
                      : 3;
                  const netPct =
                    bar.netSettlementAmount > 0
                      ? Math.max(
                          8,
                          Math.round((bar.netSettlementAmount / maxCommission) * 100),
                        )
                      : 3;
                  return (
                    <div
                      key={bar.key}
                      className="flex flex-col items-center gap-1.5 h-full justify-end group"
                    >
                      <span className="text-[10px] font-semibold text-muted-foreground opacity-0 group-hover:opacity-100 transition whitespace-nowrap">
                        {formatCompactMillions(bar.commissionAmount)}
                      </span>
                      <div className="w-full max-w-[36px] flex items-end gap-1 h-full justify-center">
                        <div
                          className="w-1/2 bg-primary rounded-t"
                          style={{ height: `${commPct}%` }}
                          title={`Hoa hồng sàn: ${formatVnd(bar.commissionAmount)}`}
                        />
                        <div
                          className="w-1/2 bg-muted-foreground/60 rounded-t"
                          style={{ height: `${netPct}%` }}
                          title={`Quyết toán cho Thợ: ${formatVnd(bar.netSettlementAmount)}`}
                        />
                      </div>
                      <span className="text-xs text-muted-foreground font-medium">
                        {bar.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </>
      )}

      {/* Bảng tra cứu & giám sát đơn đặt lịch toàn sàn (S31.4) */}
      <section className="bg-card rounded-xl border border-border overflow-hidden">
        <div className="p-6 border-b border-border space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-semibold text-foreground">
                Tra cứu đơn đặt lịch
              </h2>
            </div>
            <span className="text-sm font-medium text-muted-foreground">
              Tổng {bookingsData?.total ?? 0} đơn
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-1">
            <div className="sm:col-span-5 relative">
              <Search className="size-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setBookingPage(1);
                }}
                placeholder="Tìm mã đơn, tên khách hoặc thợ"
                className="w-full h-10 pl-9 pr-3 rounded-lg border border-border bg-card text-sm text-foreground placeholder:text-muted-foreground focus:border-primary outline-none"
              />
            </div>

            <div className="sm:col-span-4">
              <select
                aria-label="Lọc theo danh mục dịch vụ"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setBookingPage(1);
                }}
                className="w-full h-10 px-3 rounded-lg border border-border bg-card text-sm text-foreground focus:border-primary outline-none cursor-pointer"
              >
                <option value="">Tất cả danh mục dịch vụ</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-3">
              <select
                aria-label="Lọc theo trạng thái đơn"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as BookingStatus | "");
                  setBookingPage(1);
                }}
                className="w-full h-10 px-3 rounded-lg border border-border bg-card text-sm text-foreground focus:border-primary outline-none cursor-pointer"
              >
                <option value="">Tất cả trạng thái</option>
                <option value="PENDING">Chờ xác nhận</option>
                <option value="CONFIRMED">Đã xác nhận</option>
                <option value="IN_PROGRESS">Đang thực hiện</option>
                <option value="COMPLETED">Đã hoàn thành</option>
                <option value="CANCELLED">Đã hủy</option>
                <option value="REJECTED">Đã từ chối</option>
              </select>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/60 border-b border-border text-muted-foreground text-xs">
              <tr>
                <th className="px-5 py-3.5">Mã đơn &amp; Thời gian</th>
                <th className="px-5 py-3.5">Khách hàng</th>
                <th className="px-5 py-3.5">Thợ</th>
                <th className="px-5 py-3.5">Danh mục dịch vụ</th>
                <th className="px-5 py-3.5">Giá trị &amp; Hoa hồng</th>
                <th className="px-5 py-3.5">Trạng thái</th>
                <th className="px-5 py-3.5 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {bookingsLoading ? (
                <tr>
                  <td colSpan={7} className="px-6 py-10 text-center text-muted-foreground">
                    <Loader2 className="size-5 animate-spin mx-auto mb-2" />
                    Đang tải danh sách đơn đặt lịch...
                  </td>
                </tr>
              ) : (bookingsData?.items ?? []).length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-muted-foreground">
                    <Inbox className="size-9 mx-auto mb-2 text-muted-foreground" />
                    <p className="font-medium text-foreground">
                      Không tìm thấy đơn đặt lịch nào phù hợp
                    </p>
                  </td>
                </tr>
              ) : (
                (bookingsData?.items ?? []).map((b) => (
                  <tr key={b.id} className="hover:bg-muted/40 transition-colors">
                    <td className="px-5 py-4">
                      <div className="font-bold text-foreground font-mono text-xs">
                        #{b.bookingCode}
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        {formatVnDateTime(b.createdAt)}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="font-semibold text-foreground text-sm">
                        {b.customer.name}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {b.customer.phone ?? "—"}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="font-semibold text-foreground text-sm">
                        {b.provider?.displayName ?? "—"}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {b.provider?.phone ?? "—"}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="font-medium text-foreground text-sm">
                        {b.categoryName ?? "Dịch vụ"}
                      </div>
                      <div className="text-xs text-muted-foreground truncate max-w-[200px]">
                        {b.serviceTitle}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="font-bold text-foreground tabular-nums">
                        {formatVnd(b.totalPrice)}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {b.paymentMethod
                          ? getPaymentMethodLabel(b.paymentMethod)
                          : "—"}{" "}
                        {b.estimatedCommission > 0 &&
                          `· HH ${b.commissionRate}% (${formatVnd(b.estimatedCommission)})`}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <BookingStatusBadge status={b.status} />
                        {b.hasOpenDispute && (
                          <StatusLabel tone="attention">Khiếu nại</StatusLabel>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-4 text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setSelectedBookingId(b.id)}
                        className="text-primary hover:text-primary"
                      >
                        <span>Chi tiết</span>
                        <Eye className="size-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {(bookingsData?.totalPages ?? 1) > 1 && (
          <div className="flex items-center justify-between border-t border-border px-6 py-4">
            <p className="text-xs text-muted-foreground">
              Trang <strong className="text-foreground">{bookingPage}</strong> /{" "}
              {bookingsData?.totalPages ?? 1}
            </p>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={bookingPage <= 1}
                onClick={() => setBookingPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="size-4" />
                Trước
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={bookingPage >= (bookingsData?.totalPages ?? 1)}
                onClick={() => setBookingPage((p) => p + 1)}
              >
                Sau
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        )}
      </section>

      {/* Modal xem chi tiết đơn đặt lịch */}
      <Dialog
        open={Boolean(selectedBookingId)}
        onOpenChange={(open) => {
          if (!open) setSelectedBookingId(null);
        }}
      >
        <DialogContent className="sm:max-w-2xl max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              <span>#{bookingDetail?.bookingCode ?? "Chi tiết đơn hàng"}</span>
              {bookingDetail && <BookingStatusBadge status={bookingDetail.status} />}
            </DialogTitle>
            <DialogDescription>
              {bookingDetail
                ? `Khởi tạo lúc ${formatVnDateTime(bookingDetail.createdAt)} · Lịch hẹn ${formatVnDateTime(bookingDetail.scheduledStartAt)}`
                : "Đang tải thông tin đơn đặt lịch..."}
            </DialogDescription>
          </DialogHeader>

          {detailLoading || !bookingDetail ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              <Loader2 className="size-5 animate-spin mx-auto mb-2" />
              Đang tải chi tiết...
            </div>
          ) : (
            <div className="space-y-5 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-3.5 bg-muted/50 rounded-xl border border-border">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Khách hàng
                  </span>
                  <p className="font-semibold text-foreground mt-0.5">
                    {bookingDetail.customer.name}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {bookingDetail.customer.phone ?? "—"} ·{" "}
                    {bookingDetail.serviceAddressSnapshot.district ??
                      bookingDetail.serviceAddressSnapshot.ward}
                    , {bookingDetail.serviceAddressSnapshot.city}
                  </p>
                </div>

                <div className="p-3.5 bg-muted/50 rounded-xl border border-border">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Thợ tiếp nhận
                  </span>
                  <p className="font-semibold text-foreground mt-0.5">
                    {bookingDetail.provider?.displayName ?? "—"}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {bookingDetail.categoryName ?? "Dịch vụ"} ·{" "}
                    {bookingDetail.provider?.phone ?? "—"}
                  </p>
                </div>
              </div>

              {/* Chi tiết giá & hoa hồng */}
              <div className="p-4 bg-muted/50 rounded-xl border border-border space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-xs font-semibold text-primary">
                      Tổng giá trị đơn hàng
                    </span>
                    <p className="font-display text-xl font-semibold text-primary">
                      {formatVnd(bookingDetail.totalPrice)}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-semibold text-muted-foreground">
                      Thanh toán
                    </span>
                    <div className="mt-0.5 flex items-center justify-end gap-2">
                      <span className="text-xs font-semibold text-foreground">
                        {bookingDetail.latestPayment
                          ? getPaymentMethodLabel(
                              bookingDetail.latestPayment.paymentMethod,
                              bookingDetail.latestPayment.mode,
                            )
                          : "Chưa có giao dịch"}
                      </span>
                      {bookingDetail.latestPayment && (
                        <PaymentStatusBadge
                          status={bookingDetail.latestPayment.status}
                        />
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-primary/15 text-xs">
                  <div>
                    <span className="text-muted-foreground">Tiền công:</span>
                    <p className="font-semibold text-foreground">
                      {formatVnd(bookingDetail.commissionBreakdown.serviceSubtotal)}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Di chuyển + Vật tư:</span>
                    <p className="font-semibold text-foreground">
                      {formatVnd(
                        bookingDetail.commissionBreakdown.distanceFee +
                          bookingDetail.commissionBreakdown.extraMaterialsTotal,
                      )}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">
                      Hoa hồng ({bookingDetail.commissionBreakdown.commissionRate}%):
                    </span>
                    <p className="font-semibold text-primary">
                      {formatVnd(
                        bookingDetail.settlement?.commissionAmount ??
                          bookingDetail.commissionBreakdown.estimatedCommission,
                      )}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Thợ dự kiến nhận:</span>
                    <p className="font-semibold text-foreground">
                      {formatVnd(
                        bookingDetail.settlement?.netAmount ??
                          bookingDetail.commissionBreakdown.estimatedNetIncome,
                      )}
                    </p>
                  </div>
                </div>
              </div>

              {/* Cảnh báo khiếu nại nếu có */}
              {bookingDetail.reports.length > 0 && (
                <div className="p-3.5 rounded-xl bg-muted/50 border border-border text-xs space-y-1.5">
                  <div className="flex items-center gap-1.5 font-bold text-destructive">
                    <AlertTriangle className="size-4" />
                    <span>
                      Đơn hàng có {bookingDetail.reports.length} báo cáo / khiếu nại:
                    </span>
                  </div>
                  {bookingDetail.reports.map((r) => (
                    <p key={r.id} className="text-muted-foreground">
                      • [{r.status}] {r.reason}
                    </p>
                  ))}
                  <Link
                    href="/admin/disputes"
                    className="inline-flex items-center gap-1 font-bold text-primary hover:underline pt-1"
                  >
                    Chuyển sang Trung tâm Xử lý tranh chấp →
                  </Link>
                </div>
              )}

              {/* Lịch sử trạng thái */}
              <div>
                <h3 className="text-xs font-semibold text-muted-foreground mb-3">
                  Lịch sử trạng thái đơn hàng
                </h3>
                <div className="space-y-3 border-l-2 border-primary/30 pl-4 ml-2">
                  {bookingDetail.statusHistories.map((h) => (
                    <div key={h.id} className="relative pl-1">
                      <div className="absolute -left-[21px] top-1.5 w-2.5 h-2.5 rounded-full bg-primary ring-4 ring-background" />
                      <span className="text-xs font-mono text-muted-foreground">
                        {formatVnDateTime(h.createdAt)}
                      </span>
                      <p className="text-xs font-semibold text-foreground mt-0.5">
                        {h.oldStatus ? `${h.oldStatus} → ${h.newStatus}` : h.newStatus}
                        {h.changedByName ? ` (${h.changedByName})` : ""}
                      </p>
                      {h.reason && (
                        <p className="text-xs text-muted-foreground">{h.reason}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setSelectedBookingId(null)}
            >
              Đóng
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

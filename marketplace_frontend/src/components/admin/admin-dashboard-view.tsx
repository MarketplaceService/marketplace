"use client";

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
import { getPaymentMethodLabel, isCashUnconfirmed } from "@/lib/payment";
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
  ArrowRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Coins,
  Download,
  Eye,
  Gavel,
  Hourglass,
  Inbox,
  Loader2,
  Percent,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingUp,
  Wallet,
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

const CATEGORY_BAR_COLORS = [
  "bg-primary",
  "bg-emerald-600",
  "bg-teal-600",
  "bg-cyan-600",
  "bg-amber-600",
  "bg-orange-500",
  "bg-indigo-600",
  "bg-slate-500",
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
    <main className="max-w-7xl w-full mx-auto px-4 sm:px-8 py-8 space-y-8">
      {/* Header & Bộ lọc kỳ */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-border/70">
        <div>
          <h1 className="font-display text-[28px] font-bold text-foreground tracking-tight">
            Tổng Quan Vận Hành Toàn Sàn
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            Theo dõi giá trị giao dịch, hoa hồng nền tảng, đơn đặt lịch, xét duyệt đối tác và tranh chấp vận hành.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm shadow-2xs">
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
            className="min-h-[40px] rounded-xl"
          >
            <Download className="size-4 text-primary" />
            Xuất Báo Cáo
          </Button>
        </div>
      </section>

      {customRangeInvalid && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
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
          {/* Hàng 1: 4 thẻ KPI vận hành theo mẫu screen9 */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {/* Thẻ 1: Tổng giá trị giao dịch */}
            <div className="bg-card rounded-xl border border-border p-5 shadow-2xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-muted-foreground">
                  <span className="text-xs font-medium">Tổng giá trị giao dịch</span>
                  <span
                    className={cn(
                      "inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-bold",
                      (kpi?.revenue.growthPercent ?? 0) >= 0
                        ? "bg-primary/10 text-primary"
                        : "bg-destructive/10 text-destructive",
                    )}
                  >
                    <TrendingUp className="size-3" />
                    {(kpi?.revenue.growthPercent ?? 0) >= 0 ? "+" : ""}
                    {kpi?.revenue.growthPercent ?? 0}%
                  </span>
                </div>
                <div className="mt-3">
                  <span className="font-display text-2xl font-bold text-foreground tabular-nums">
                    {kpiLoading ? "—" : formatVnd(kpi?.revenue.totalTransactionValue ?? 0)}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  So với kỳ trước ({formatVnd(kpi?.revenue.previousPeriodValue ?? 0)})
                </p>
                <div className="mt-4 h-9 w-full">
                  <svg className="w-full h-full overflow-visible" fill="none" viewBox="0 0 160 36">
                    <path
                      d="M0 28 C 30 25, 45 12, 70 18 C 95 24, 115 6, 140 10 L 160 4"
                      stroke="#006948"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                    />
                  </svg>
                </div>
              </div>
              <div className="mt-3 pt-3 border-t border-border/60 flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Kỳ: {kpi?.period.label ?? "—"}</span>
                <span className="font-semibold text-primary">
                  {kpi?.providers.activeCount ?? 0} thợ hoạt động
                </span>
              </div>
            </div>

            {/* Thẻ 2: Đơn đặt lịch trong kỳ */}
            <div className="bg-card rounded-xl border border-border p-5 shadow-2xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-muted-foreground">
                  <span className="text-xs font-medium">Đơn đặt lịch trong kỳ</span>
                  <Receipt className="size-4 text-muted-foreground" />
                </div>
                <div className="mt-3">
                  <span className="font-display text-2xl font-bold text-foreground tabular-nums">
                    {kpiLoading ? "—" : `${kpi?.bookings.total ?? 0} đơn`}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Tỷ lệ hoàn thành đạt {kpi?.bookings.completionRate ?? 0}%
                </p>

                <div className="mt-4 space-y-1.5">
                  <div className="w-full bg-muted h-2 rounded-full overflow-hidden flex">
                    <div
                      className="bg-emerald-500 h-2"
                      style={{ width: `${completedPct}%` }}
                    />
                    <div
                      className="bg-amber-500 h-2"
                      style={{ width: `${inProgressPct}%` }}
                    />
                    <div
                      className="bg-red-400 h-2"
                      style={{ width: `${cancelledPct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      {kpi?.bookings.completed ?? 0} Hoàn thành
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-amber-500" />
                      {kpi?.bookings.inProgress ?? 0} Đang chạy
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-red-400" />
                      {kpi?.bookings.cancelled ?? 0} Hủy
                    </span>
                  </div>
                </div>
              </div>
              <div className="mt-3 pt-3 border-t border-border/60 text-[11px] text-muted-foreground">
                Xử lý TB:{" "}
                <strong className="text-foreground">
                  {kpi?.bookings.avgHandlingMinutes ?? 0} phút / đơn
                </strong>
              </div>
            </div>

            {/* Thẻ 3: Hồ sơ NCC chờ duyệt */}
            <div className="bg-card rounded-xl border border-amber-200 bg-amber-50/20 p-5 shadow-2xs flex flex-col justify-between dark:border-amber-800/50 dark:bg-amber-950/15">
              <div>
                <div className="flex items-center justify-between text-amber-800 dark:text-amber-300">
                  <span className="text-xs font-medium">Hồ sơ đối tác chờ duyệt</span>
                  <Hourglass className="size-4 text-amber-600" />
                </div>
                <div className="mt-3">
                  <span className="font-display text-2xl font-bold text-amber-950 dark:text-amber-100 tabular-nums">
                    {pending?.pendingProviders ?? kpi?.providers.pendingCount ?? 0} hồ sơ
                  </span>
                </div>
                <p className="text-xs text-amber-700 dark:text-amber-300/80 mt-1">
                  Thợ đang hoạt động: {kpi?.providers.activeCount ?? 0} ({kpi?.providers.onlineCount ?? 0} trực tuyến)
                </p>
                <div className="mt-4 p-2.5 bg-amber-100/70 dark:bg-amber-900/30 rounded-lg text-[11px] text-amber-900 dark:text-amber-200 flex items-center justify-between">
                  <span>Đơn chờ quyết toán</span>
                  <span className="font-bold">{pending?.eligibleSettlements ?? 0} đơn</span>
                </div>
              </div>
              <div className="mt-3 pt-3 border-t border-amber-200/70 dark:border-amber-800/40">
                <Link
                  href="/admin/providers"
                  className="inline-flex items-center gap-1 text-primary hover:underline font-semibold text-xs"
                >
                  <span>Mở hàng đợi xét duyệt</span>
                  <ArrowRight className="size-3.5" />
                </Link>
              </div>
            </div>

            {/* Thẻ 4: Khiếu nại & Tỷ lệ tranh chấp */}
            <div className="bg-card rounded-xl border border-red-200 bg-red-50/20 p-5 shadow-2xs flex flex-col justify-between dark:border-red-900/50 dark:bg-red-950/15">
              <div>
                <div className="flex items-center justify-between text-red-800 dark:text-red-300">
                  <span className="text-xs font-medium">Khiếu nại &amp; Tranh chấp</span>
                  <Gavel className="size-4 text-destructive" />
                </div>
                <div className="mt-3">
                  <span className="font-display text-2xl font-bold text-red-950 dark:text-red-100 tabular-nums">
                    {pending?.openReports ?? kpi?.disputes.openCount ?? 0} vụ việc
                  </span>
                </div>
                <p className="text-xs text-red-700 dark:text-red-300/80 mt-1">
                  {pending?.openBookingDisputes ?? 0} tranh chấp đơn ·{" "}
                  {pending?.openProviderReports ?? 0} vi phạm thợ
                </p>
                <div className="mt-4 p-2.5 bg-red-100/70 dark:bg-red-900/30 rounded-lg text-[11px] text-red-900 dark:text-red-200 flex items-center justify-between">
                  <span>Tỷ lệ tranh chấp trong kỳ</span>
                  <span className="font-bold">{kpi?.disputes.disputeRate ?? 0}%</span>
                </div>
              </div>
              <div className="mt-3 pt-3 border-t border-red-200/70 dark:border-red-900/40">
                <Link
                  href="/admin/disputes"
                  className="inline-flex items-center gap-1 text-destructive hover:underline font-semibold text-xs"
                >
                  <span>Xử lý ngay</span>
                  <ArrowRight className="size-3.5" />
                </Link>
              </div>
            </div>
          </section>

          {/* Hàng 2 (S31.5): 2 chỉ số hoa hồng sàn & quyết toán thợ theo thời điểm quyết toán trong kỳ */}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="rounded-xl border border-primary/25 bg-primary/5 p-5 flex items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-primary flex items-center gap-1.5">
                  <Percent className="size-4" />
                  Hoa hồng thực thu trong kỳ
                </p>
                <p className="font-display text-2xl font-bold text-primary tabular-nums">
                  {kpiLoading
                    ? "—"
                    : formatVnd(kpi?.settlements.totalPlatformCommission ?? 0)}
                </p>
                <p className="text-xs text-muted-foreground">
                  COD {formatVnd(kpi?.settlements.codCommission ?? 0)} · PayOS {formatVnd(kpi?.settlements.payosCommission ?? 0)}
                </p>
              </div>
              <Link
                href="/admin/commission"
                className="shrink-0 rounded-xl border border-primary/30 bg-card px-3.5 py-2 text-xs font-semibold text-primary hover:bg-primary/10 transition"
              >
                Cấu hình hoa hồng
              </Link>
            </div>

            <div className="rounded-xl border border-border bg-card p-5 flex items-center justify-between gap-4 shadow-2xs">
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Wallet className="size-4 text-emerald-600" />
                  Tổng tiền quyết toán cho Thợ
                </p>
                <p className="font-display text-2xl font-bold text-foreground tabular-nums">
                  {kpiLoading
                    ? "—"
                    : formatVnd(kpi?.settlements.totalProviderNetSettlement ?? 0)}
                </p>
                <p className="text-xs text-muted-foreground">
                  Khoản thực nhận sau khấu trừ hoa hồng · {pending?.eligibleSettlements ?? 0} đơn đang chờ quyết toán
                </p>
              </div>
              <Link
                href="/admin/settlements"
                className="shrink-0 rounded-xl border border-border bg-muted/50 px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-muted transition"
              >
                Xem quyết toán
              </Link>
            </div>
          </section>

          {/* Biểu đồ xu hướng & Tỷ trọng 8 danh mục */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Trái 8 cột: Xu hướng đơn & doanh thu */}
            <section className="lg:col-span-8 bg-card rounded-xl border border-border p-6 shadow-2xs space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-border gap-3">
                <div>
                  <h2 className="font-display text-xl font-bold text-foreground">
                    Xu Hướng Đơn Đặt Lịch &amp; Doanh Thu
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Biến động số lượng đơn và giá trị giao dịch toàn sàn
                  </p>
                </div>

                <div className="inline-flex p-1 bg-muted rounded-lg text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setTrendRange("7d")}
                    className={cn(
                      "px-3 py-1.5 rounded-md transition cursor-pointer",
                      trendRange === "7d"
                        ? "bg-card text-primary shadow-2xs"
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
                        ? "bg-card text-primary shadow-2xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    30 ngày qua
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-6 text-xs text-muted-foreground">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded bg-primary" />
                  <span>Doanh thu giao dịch</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded bg-emerald-300" />
                  <span>Số lượng đơn đặt lịch</span>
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
                      <span className="text-[11px] font-semibold text-muted-foreground opacity-0 group-hover:opacity-100 transition whitespace-nowrap">
                        {formatCompactMillions(bar.revenue)} · {bar.bookingCount}đ
                      </span>
                      <div className="w-full max-w-[44px] flex items-end gap-1 h-full justify-center">
                        <div
                          className="w-1/2 bg-primary rounded-t transition-all hover:bg-primary/85"
                          style={{ height: `${revPct}%` }}
                          title={`Doanh thu: ${formatVnd(bar.revenue)}`}
                        />
                        <div
                          className="w-1/2 bg-emerald-300 rounded-t transition-all"
                          style={{ height: `${countPct}%` }}
                          title={`Số đơn: ${bar.bookingCount}`}
                        />
                      </div>
                      <span className="text-[11px] text-muted-foreground font-medium text-center">
                        {bar.label}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  Tổng trong kỳ lọc:{" "}
                  <strong className="text-foreground">
                    {formatVnd(kpi?.revenue.totalTransactionValue ?? 0)}
                  </strong>{" "}
                  ({kpi?.bookings.total ?? 0} đơn)
                </span>
                <span className="text-primary font-semibold inline-flex items-center gap-1">
                  <ShieldCheck className="size-4" />
                  Dữ liệu đối soát trực tiếp từ PostgreSQL
                </span>
              </div>
            </section>

            {/* Phải 4 cột: 8 danh mục dịch vụ gốc */}
            <section className="lg:col-span-4 bg-card rounded-xl border border-border p-6 shadow-2xs flex flex-col justify-between">
              <div>
                <div className="pb-4 border-b border-border">
                  <h2 className="font-display text-xl font-bold text-foreground">
                    Tỷ Trọng Theo Danh Mục
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    8 danh mục dịch vụ gốc trên nền tảng Servigo
                  </p>
                </div>

                <div className="mt-5 space-y-3.5">
                  {(kpi?.categoryBreakdown ?? []).length === 0 ? (
                    <p className="text-xs text-muted-foreground py-6 text-center">
                      Chưa có dữ liệu đơn đặt lịch theo danh mục trong kỳ này.
                    </p>
                  ) : (
                    (kpi?.categoryBreakdown ?? []).map((cat, idx) => (
                      <div key={cat.id} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-foreground">
                            {cat.name}
                          </span>
                          <span className="font-semibold text-foreground tabular-nums">
                            {cat.percentage}%{" "}
                            <span className="text-muted-foreground font-normal">
                              ({cat.bookingCount} đơn)
                            </span>
                          </span>
                        </div>
                        <div className="w-full bg-muted h-2 rounded-full overflow-hidden">
                          <div
                            className={cn(
                              "h-2 rounded-full",
                              CATEGORY_BAR_COLORS[idx % CATEGORY_BAR_COLORS.length],
                            )}
                            style={{ width: `${cat.percentage}%` }}
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-border text-center">
                <span className="text-xs text-muted-foreground">
                  Phân tích trên {kpi?.bookings.total ?? 0} đơn đặt lịch ({kpi?.period.label ?? "—"})
                </span>
              </div>
            </section>
          </div>

          {/* Biểu đồ hoa hồng theo ngày / tháng / năm (S31.5) */}
          <section className="bg-card rounded-xl border border-border p-6 shadow-2xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
              <div>
                <h2 className="font-display text-xl font-bold text-foreground flex items-center gap-2">
                  <Coins className="size-5 text-primary" />
                  Biểu Đồ Hoa Hồng Sàn &amp; Quyết Toán Thợ
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Thống kê theo thời điểm Admin ghi nhận quyết toán (chia theo Ngày / Tháng / Năm)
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
                        ? "bg-card text-primary shadow-2xs"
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
                <span className="w-3 h-3 rounded bg-emerald-300" />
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
                          className="w-1/2 bg-emerald-300 rounded-t"
                          style={{ height: `${netPct}%` }}
                          title={`Quyết toán cho Thợ: ${formatVnd(bar.netSettlementAmount)}`}
                        />
                      </div>
                      <span className="text-[11px] text-muted-foreground font-medium">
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
      <section className="bg-card rounded-xl border border-border shadow-2xs overflow-hidden">
        <div className="p-6 border-b border-border space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold text-foreground">
                Giám Sát Đơn Đặt Lịch Toàn Sàn
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Tra cứu đa tiêu chí theo mã đơn, khách hàng, nhà cung cấp, danh mục và trạng thái
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">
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
                placeholder="Tìm theo mã đơn #SV-..., khách hàng, nhà cung cấp..."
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
                {(kpi?.categoryBreakdown ?? []).map((c) => (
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
            <thead className="bg-muted/60 border-b border-border text-muted-foreground text-[11px] uppercase tracking-wider">
              <tr>
                <th className="px-5 py-3.5">Mã đơn &amp; Thời gian</th>
                <th className="px-5 py-3.5">Khách hàng</th>
                <th className="px-5 py-3.5">Nhà cung cấp</th>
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
                      <div className="text-[11px] text-muted-foreground mt-0.5">
                        {formatVnDateTime(b.createdAt)}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="font-semibold text-foreground text-sm">
                        {b.customer.name}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {b.customer.phone ?? "—"}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="font-semibold text-foreground text-sm">
                        {b.provider?.displayName ?? "—"}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {b.provider?.phone ?? "—"}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="font-medium text-foreground text-sm">
                        {b.categoryName ?? "Dịch vụ"}
                      </div>
                      <div className="text-[11px] text-muted-foreground truncate max-w-[200px]">
                        {b.serviceTitle}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="font-bold text-foreground tabular-nums">
                        {formatVnd(b.totalPrice)}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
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
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-50 text-destructive border border-red-200">
                            <AlertTriangle className="size-3" />
                            Khiếu nại
                          </span>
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
                  <span className="text-[11px] font-semibold text-muted-foreground uppercase">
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
                  <span className="text-[11px] font-semibold text-muted-foreground uppercase">
                    Nhà cung cấp tiếp nhận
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
              <div className="p-4 bg-primary/5 rounded-xl border border-primary/20 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[11px] font-semibold text-primary uppercase">
                      Tổng giá trị đơn hàng
                    </span>
                    <p className="font-display text-xl font-bold text-primary">
                      {formatVnd(bookingDetail.totalPrice)}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] font-semibold text-muted-foreground uppercase">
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
                          cashUnconfirmed={isCashUnconfirmed(bookingDetail)}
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
                <div className="p-3.5 rounded-xl bg-red-50/70 border border-red-200 text-xs space-y-1.5 dark:bg-red-950/30 dark:border-red-900">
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
                <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-3">
                  Lịch sử trạng thái đơn hàng
                </h3>
                <div className="space-y-3 border-l-2 border-primary/30 pl-4 ml-2">
                  {bookingDetail.statusHistories.map((h) => (
                    <div key={h.id} className="relative pl-1">
                      <div className="absolute -left-[21px] top-1.5 w-2.5 h-2.5 rounded-full bg-primary ring-4 ring-background" />
                      <span className="text-[11px] font-mono text-muted-foreground">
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
    </main>
  );
}

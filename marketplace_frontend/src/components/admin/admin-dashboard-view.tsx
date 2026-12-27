"use client";

import { StatusLabel } from "@/components/ui/status-label";
import {
  BookingStatusBadge,
  PaymentStatusBadge,
} from "@/components/booking/booking-status-badge";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-time-picker";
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
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Tổng quan vận hành
          </h1>
          <p className="text-sm text-muted-foreground">
            {kpi?.period.label
              ? `Số liệu tổng hợp cho kỳ: ${kpi.period.label}.`
              : "Theo dõi giao dịch, hoa hồng, hồ sơ chờ duyệt và tranh chấp toàn sàn."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex h-10 items-center gap-2 rounded-md border border-input bg-card px-3 text-sm focus-within:ring-2 focus-within:ring-ring">
            <Calendar className="size-4 text-muted-foreground" />
            <select
              aria-label="Chọn kỳ lọc KPI"
              value={period}
              onChange={(e) => setPeriod(e.target.value as AdminKpiPeriod)}
              className="cursor-pointer bg-transparent text-sm font-medium text-foreground outline-none"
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
              <DatePicker
                aria-label="Từ ngày"
                placeholder="Từ ngày"
                value={customFrom}
                onChange={setCustomFrom}
                className="h-10 w-40 rounded-md border-input bg-card px-3"
              />
              <span className="text-xs text-muted-foreground">đến</span>
              <DatePicker
                aria-label="Đến ngày"
                placeholder="Đến ngày"
                value={customTo}
                onChange={setCustomTo}
                className="h-10 w-40 rounded-md border-input bg-card px-3"
              />
            </div>
          )}

          <Button
            type="button"
            variant="outline"
            onClick={handleExportReport}
            className="h-10 rounded-md"
          >
            <Download className="size-4 text-muted-foreground" />
            Xuất báo cáo
          </Button>
        </div>
      </section>

      {customRangeInvalid && (
        <div
          role="alert"
          className="rounded-[10px] border border-destructive/30 bg-destructive-subtle/40 px-4 py-3 text-sm text-destructive"
        >
          Khoảng ngày lọc không hợp lệ: ngày bắt đầu phải trước hoặc bằng ngày kết thúc.
        </div>
      )}

      {kpiError ? (
        <div className="space-y-3 rounded-[10px] border border-destructive/30 bg-destructive-subtle/40 p-8 text-center">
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
          <section
            aria-label="Chỉ số vận hành"
            aria-busy={kpiLoading}
            className="overflow-hidden rounded-[10px] border border-border bg-card"
          >
            <dl className="grid gap-y-5 p-4 min-[380px]:grid-cols-2 min-[380px]:gap-x-4 sm:gap-x-6 sm:p-5 xl:grid-cols-4 xl:gap-0 xl:divide-x xl:divide-border xl:p-0">
              <div className="min-w-0 space-y-1.5 xl:p-5">
                <dt className="text-sm text-muted-foreground">Giá trị giao dịch</dt>
                <dd className="font-mono text-xl font-semibold tabular-nums text-foreground wrap-anywhere sm:text-2xl">
                  {kpi ? formatVnd(kpi.revenue.totalTransactionValue) : "—"}
                </dd>
                {kpi && (
                  <dd className="text-xs text-muted-foreground">
                    <span className="font-mono font-medium tabular-nums text-foreground">
                      {kpi.revenue.growthPercent > 0 ? "+" : ""}
                      {kpi.revenue.growthPercent}%
                    </span>{" "}
                    so với kỳ trước
                  </dd>
                )}
              </div>
              <div className="space-y-1.5 xl:p-5">
                <dt className="text-sm text-muted-foreground">Đơn đặt lịch</dt>
                <dd className="font-mono text-2xl font-semibold tabular-nums text-foreground">
                  {kpi?.bookings.total ?? "—"}
                </dd>
                {kpi && (
                  <dd className="text-xs text-muted-foreground">
                    <span className="font-mono font-medium tabular-nums text-foreground">
                      {kpi.bookings.completionRate}%
                    </span>{" "}
                    hoàn thành
                  </dd>
                )}
              </div>
              <div className="space-y-1.5 xl:p-5">
                <dt className="text-sm text-muted-foreground">Hồ sơ chờ duyệt</dt>
                <dd
                  className={cn(
                    "font-mono text-2xl font-semibold tabular-nums",
                    (pending?.pendingProviders ?? kpi?.providers.pendingCount ?? 0) > 0
                      ? "text-warning"
                      : "text-foreground",
                  )}
                >
                  {pending?.pendingProviders ?? kpi?.providers.pendingCount ?? "—"}
                </dd>
                <dd>
                  <Link
                    href="/admin/providers"
                    className="rounded-md text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Duyệt hồ sơ
                  </Link>
                </dd>
              </div>
              <div className="space-y-1.5 xl:p-5">
                <dt className="text-sm text-muted-foreground">Vụ việc đang mở</dt>
                <dd
                  className={cn(
                    "font-mono text-2xl font-semibold tabular-nums",
                    (pending?.openReports ?? kpi?.disputes.openCount ?? 0) > 0
                      ? "text-destructive"
                      : "text-foreground",
                  )}
                >
                  {pending?.openReports ?? kpi?.disputes.openCount ?? "—"}
                </dd>
                <dd className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-medium text-primary">
                  <Link
                    href="/admin/disputes"
                    className="rounded-md hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Tranh chấp
                  </Link>
                  <Link
                    href="/admin/reports"
                    className="rounded-md hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Vi phạm
                  </Link>
                </dd>
              </div>
            </dl>
            <div className="grid gap-5 border-t border-border p-4 sm:p-5 md:grid-cols-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <h2 className="font-sans text-sm font-normal text-muted-foreground">
                    Hoa hồng thực thu
                  </h2>
                  <p className="font-mono text-xl font-semibold tabular-nums text-primary wrap-anywhere">
                    {kpi ? formatVnd(kpi.settlements.totalPlatformCommission) : "—"}
                  </p>
                </div>
                <Link
                  href="/admin/commission"
                  className="rounded-md text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Cấu hình hoa hồng
                </Link>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 md:border-l md:border-border md:pl-6">
                <div className="min-w-0 space-y-1">
                  <h2 className="font-sans text-sm font-normal text-muted-foreground">
                    Đã quyết toán cho thợ
                  </h2>
                  <p className="font-mono text-xl font-semibold tabular-nums text-foreground wrap-anywhere">
                    {kpi ? formatVnd(kpi.settlements.totalProviderNetSettlement) : "—"}
                  </p>
                </div>
                <Link
                  href="/admin/settlements"
                  className="rounded-md text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {pending?.eligibleSettlements
                    ? `${pending.eligibleSettlements} đơn chờ quyết toán`
                    : "Xem quyết toán"}
                </Link>
              </div>
            </div>
            <details className="border-t border-border text-sm">
              <summary className="cursor-pointer px-5 py-3 font-medium text-foreground transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                Chi tiết chỉ số
              </summary>
              <div className="grid gap-5 px-5 pt-2 pb-5 leading-relaxed sm:grid-cols-2 xl:grid-cols-4">
                <div className="space-y-1.5">
                  <h3 className="font-medium text-foreground">Giao dịch và hoa hồng</h3>
                  <p className="text-muted-foreground">
                    Giá trị kỳ trước:{" "}
                    <span className="font-mono tabular-nums text-foreground">
                      {kpi ? formatVnd(kpi.revenue.previousPeriodValue) : "—"}
                    </span>
                  </p>
                  <p className="text-muted-foreground">
                    COD:{" "}
                    <span className="font-mono tabular-nums text-foreground">
                      {kpi ? formatVnd(kpi.settlements.codCommission) : "—"}
                    </span>
                  </p>
                  <p className="text-muted-foreground">
                    PayOS:{" "}
                    <span className="font-mono tabular-nums text-foreground">
                      {kpi ? formatVnd(kpi.settlements.payosCommission) : "—"}
                    </span>
                  </p>
                </div>
                <div className="space-y-1.5">
                  <h3 className="font-medium text-foreground">Đơn trong kỳ</h3>
                  <div className="flex h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                    <div className="bg-primary" style={{ width: `${completedPct}%` }} />
                    <div className="bg-info" style={{ width: `${inProgressPct}%` }} />
                    <div className="bg-border" style={{ width: `${cancelledPct}%` }} />
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground">
                    <span>
                      <span className="font-mono tabular-nums text-foreground">
                        {kpi?.bookings.completed ?? "—"}
                      </span>{" "}
                      hoàn thành
                    </span>
                    <span>
                      <span className="font-mono tabular-nums text-foreground">
                        {kpi?.bookings.inProgress ?? "—"}
                      </span>{" "}
                      đang làm
                    </span>
                    <span>
                      <span className="font-mono tabular-nums text-foreground">
                        {kpi?.bookings.cancelled ?? "—"}
                      </span>{" "}
                      đã hủy
                    </span>
                  </div>
                  <p className="text-muted-foreground">
                    Trung bình{" "}
                    <span className="font-mono tabular-nums text-foreground">
                      {kpi?.bookings.avgHandlingMinutes ?? "—"}
                    </span>{" "}
                    phút/đơn
                  </p>
                </div>
                <div className="space-y-1.5">
                  <h3 className="font-medium text-foreground">Thợ và quyết toán</h3>
                  <p className="text-muted-foreground">
                    <span className="font-mono tabular-nums text-foreground">
                      {kpi?.providers.activeCount ?? "—"}
                    </span>{" "}
                    thợ hoạt động
                  </p>
                  <p className="text-muted-foreground">
                    <span className="font-mono tabular-nums text-foreground">
                      {kpi?.providers.onlineCount ?? "—"}
                    </span>{" "}
                    thợ trực tuyến
                  </p>
                  <p className="text-muted-foreground">
                    <span className="font-mono tabular-nums text-foreground">
                      {pending?.eligibleSettlements ?? "—"}
                    </span>{" "}
                    đơn chờ quyết toán
                  </p>
                </div>
                <div className="space-y-1.5">
                  <h3 className="font-medium text-foreground">Khiếu nại và vi phạm</h3>
                  <p className="text-muted-foreground">
                    <span className="font-mono tabular-nums text-foreground">
                      {pending?.openBookingDisputes ?? "—"}
                    </span>{" "}
                    tranh chấp đơn
                  </p>
                  <p className="text-muted-foreground">
                    <span className="font-mono tabular-nums text-foreground">
                      {pending?.openProviderReports ?? "—"}
                    </span>{" "}
                    báo cáo về thợ
                  </p>
                  <p className="text-muted-foreground">
                    Tỷ lệ tranh chấp:{" "}
                    <span className="font-mono tabular-nums text-foreground">
                      {kpi ? `${kpi.disputes.disputeRate}%` : "—"}
                    </span>
                  </p>
                </div>
              </div>
            </details>
          </section>

          {/* Biểu đồ xu hướng & Tỷ trọng 8 danh mục */}
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            {/* Trái 8 cột: Xu hướng đơn & doanh thu */}
            <section className="min-w-0 space-y-4 rounded-[10px] border border-border bg-card p-4 sm:p-5 lg:col-span-8">
              <div className="flex flex-col justify-between gap-3 border-b border-border pb-4 sm:flex-row sm:items-center">
                <h2 className="font-serif text-xl font-semibold text-foreground">
                  Đơn đặt lịch và doanh thu
                </h2>

                <div className="inline-flex rounded-md border border-border bg-muted/60 p-0.5 text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => setTrendRange("7d")}
                    className={cn(
                      "cursor-pointer rounded-md px-3 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      trendRange === "7d"
                        ? "bg-card font-semibold text-primary"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    7 ngày qua
                  </button>
                  <button
                    type="button"
                    onClick={() => setTrendRange("30d")}
                    className={cn(
                      "cursor-pointer rounded-md px-3 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      trendRange === "30d"
                        ? "bg-card font-semibold text-primary"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    30 ngày qua
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-[3px] bg-primary" />
                  <span>Doanh thu</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-[3px] bg-tertiary/80" />
                  <span>Số đơn</span>
                </div>
              </div>

              <div
                className={cn(
                  "grid h-56 items-end gap-3 border-b border-border pt-6 pb-2 sm:gap-4",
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
                      className="group flex h-full flex-col items-center justify-end gap-2"
                    >
                      <span className="whitespace-nowrap font-mono text-[11px] font-medium tabular-nums text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100">
                        {formatCompactMillions(bar.revenue)} ({bar.bookingCount} đơn)
                      </span>
                      <div className="flex h-full w-full max-w-[44px] items-end justify-center gap-1">
                        <div
                          className="w-1/2 rounded-t-[3px] bg-primary transition-colors hover:bg-primary/85"
                          style={{ height: `${revPct}%` }}
                          title={`Doanh thu: ${formatVnd(bar.revenue)}`}
                        />
                        <div
                          className="w-1/2 rounded-t-[3px] bg-tertiary/80 transition-colors hover:bg-tertiary"
                          style={{ height: `${countPct}%` }}
                          title={`Số đơn: ${bar.bookingCount}`}
                        />
                      </div>
                      <span className="text-center font-mono text-xs font-medium text-muted-foreground tabular-nums">
                        {bar.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="min-w-0 space-y-4 rounded-[10px] border border-border bg-card p-4 sm:p-5 lg:col-span-4">
              <h2 className="font-serif text-xl font-semibold text-foreground">
                Tỷ trọng theo danh mục
              </h2>
              {activeCategories.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {kpiLoading ? "Đang tải…" : "Chưa có đơn trong kỳ này"}
                </p>
              ) : (
                <ul className="space-y-4">
                  {activeCategories.map((cat) => (
                    <li key={cat.id} className="space-y-2">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
                        <span className="font-medium text-foreground wrap-anywhere">{cat.name}</span>
                        <span className="font-mono tabular-nums text-foreground">
                          {cat.percentage}%{" "}
                          <span className="text-xs text-muted-foreground">
                            ({cat.bookingCount} đơn)
                          </span>
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-muted">
                        <div className="h-full bg-primary/85" style={{ width: `${cat.percentage}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {emptyCategories.length > 0 && (
                <details className="border-t border-border text-sm">
                  <summary className="cursor-pointer pt-4 font-medium text-muted-foreground transition-colors hover:text-foreground">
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
          <section className="space-y-5 rounded-[10px] border border-border bg-card p-4 sm:p-6">
            <div className="flex flex-col justify-between gap-3 border-b border-border pb-4 sm:flex-row sm:items-center">
              <div>
                <h2 className="font-serif text-xl font-semibold text-foreground">
                  Hoa hồng và quyết toán
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Tính theo ngày ghi nhận quyết toán
                </p>
              </div>

              <div className="inline-flex rounded-md border border-border bg-muted/60 p-0.5 text-xs font-medium">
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
                      "cursor-pointer rounded-md px-3 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      commissionGranularity === g.value
                        ? "bg-card font-semibold text-primary"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-muted-foreground">
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-[3px] bg-primary" />
                <span>Hoa hồng sàn</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-[3px] bg-tertiary/80" />
                <span>Quyết toán cho thợ</span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <div
                className="grid h-52 min-w-[560px] items-end gap-2 border-b border-border pt-6 pb-2 sm:gap-3"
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
                      className="group flex h-full flex-col items-center justify-end gap-1.5"
                    >
                      <span className="whitespace-nowrap font-mono text-[10px] font-medium tabular-nums text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100">
                        {formatCompactMillions(bar.commissionAmount)}
                      </span>
                      <div className="flex h-full w-full max-w-[36px] items-end justify-center gap-1">
                        <div
                          className="w-1/2 rounded-t-[3px] bg-primary transition-colors hover:bg-primary/85"
                          style={{ height: `${commPct}%` }}
                          title={`Hoa hồng sàn: ${formatVnd(bar.commissionAmount)}`}
                        />
                        <div
                          className="w-1/2 rounded-t-[3px] bg-tertiary/80 transition-colors hover:bg-tertiary"
                          style={{ height: `${netPct}%` }}
                          title={`Quyết toán cho thợ: ${formatVnd(bar.netSettlementAmount)}`}
                        />
                      </div>
                      <span className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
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
      <section className="overflow-hidden rounded-[10px] border border-border bg-card">
        <div className="space-y-4 border-b border-border p-4 sm:p-6">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <h2 className="font-serif text-xl font-semibold text-foreground">
              Tra cứu đơn đặt lịch
            </h2>
            <span className="text-sm text-muted-foreground">
              Tổng{" "}
              <span className="font-mono font-semibold tabular-nums text-foreground">
                {bookingsData?.total ?? 0}
              </span>{" "}
              đơn
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-12">
            <div className="relative sm:col-span-5">
              <Search className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setBookingPage(1);
                }}
                placeholder="Tìm mã đơn, tên khách hoặc thợ"
                className="h-10 w-full rounded-md border border-input bg-background pr-3 pl-9 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                className="h-10 w-full cursor-pointer rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                className="h-10 w-full cursor-pointer rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
            <thead className="border-b border-border bg-muted/60 text-xs font-medium text-muted-foreground">
              <tr>
                <th className="px-5 py-3.5">Mã đơn và thời gian</th>
                <th className="px-5 py-3.5">Khách hàng</th>
                <th className="px-5 py-3.5">Thợ</th>
                <th className="px-5 py-3.5">Danh mục dịch vụ</th>
                <th className="px-5 py-3.5">Giá trị và hoa hồng</th>
                <th className="px-5 py-3.5">Trạng thái</th>
                <th className="px-5 py-3.5 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {bookingsLoading ? (
                <tr>
                  <td colSpan={7} className="px-6 py-10 text-center text-muted-foreground">
                    <Loader2 className="mx-auto mb-2 size-5 animate-spin text-primary" />
                    Đang tải danh sách đơn đặt lịch…
                  </td>
                </tr>
              ) : (bookingsData?.items ?? []).length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-muted-foreground">
                    <Inbox className="mx-auto mb-2 size-9 text-muted-foreground" />
                    <p className="font-medium text-foreground">
                      Không tìm thấy đơn đặt lịch nào phù hợp
                    </p>
                  </td>
                </tr>
              ) : (
                (bookingsData?.items ?? []).map((b) => (
                  <tr key={b.id} className="transition-colors hover:bg-muted/40">
                    <td className="px-5 py-4">
                      <div className="font-mono text-xs font-semibold text-foreground tabular-nums">
                        #{b.bookingCode}
                      </div>
                      <div className="mt-0.5 font-mono text-xs text-muted-foreground tabular-nums">
                        {formatVnDateTime(b.createdAt)}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="text-sm font-semibold text-foreground">
                        {b.customer.name}
                      </div>
                      <div className="font-mono text-xs text-muted-foreground tabular-nums">
                        {b.customer.phone ?? "—"}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="text-sm font-semibold text-foreground">
                        {b.provider?.displayName ?? "—"}
                      </div>
                      <div className="font-mono text-xs text-muted-foreground tabular-nums">
                        {b.provider?.phone ?? "—"}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="text-sm font-medium text-foreground">
                        {b.categoryName ?? "Dịch vụ"}
                      </div>
                      <div className="max-w-[200px] truncate text-xs text-muted-foreground">
                        {b.serviceTitle}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="font-mono font-semibold text-foreground tabular-nums">
                        {formatVnd(b.totalPrice)}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                        <span>
                          {b.paymentMethod
                            ? getPaymentMethodLabel(b.paymentMethod)
                            : "—"}
                        </span>
                        {b.estimatedCommission > 0 && (
                          <span className="font-mono tabular-nums">
                            HH {b.commissionRate}% ({formatVnd(b.estimatedCommission)})
                          </span>
                        )}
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
                        className="rounded-md text-primary hover:text-primary"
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
              Trang{" "}
              <strong className="font-mono font-semibold text-foreground tabular-nums">
                {bookingPage}
              </strong>{" "}
              /{" "}
              <span className="font-mono tabular-nums">
                {bookingsData?.totalPages ?? 1}
              </span>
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
        <DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2 font-serif text-lg">
              <span className="font-mono tabular-nums">
                #{bookingDetail?.bookingCode ?? "Chi tiết đơn hàng"}
              </span>
              {bookingDetail && <BookingStatusBadge status={bookingDetail.status} />}
            </DialogTitle>
            <DialogDescription>
              {bookingDetail ? (
                <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                  <span>
                    Khởi tạo:{" "}
                    <span className="font-mono tabular-nums text-foreground">
                      {formatVnDateTime(bookingDetail.createdAt)}
                    </span>
                  </span>
                  <span>
                    Lịch hẹn:{" "}
                    <span className="font-mono tabular-nums text-foreground">
                      {formatVnDateTime(bookingDetail.scheduledStartAt)}
                    </span>
                  </span>
                </span>
              ) : (
                "Đang tải thông tin đơn đặt lịch…"
              )}
            </DialogDescription>
          </DialogHeader>

          {detailLoading || !bookingDetail ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              <Loader2 className="mx-auto mb-2 size-5 animate-spin text-primary" />
              Đang tải chi tiết…
            </div>
          ) : (
            <div className="space-y-5 text-sm">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-0.5 rounded-md bg-muted/55 p-3.5">
                  <span className="text-xs font-medium text-muted-foreground">
                    Khách hàng
                  </span>
                  <p className="font-semibold text-foreground">
                    {bookingDetail.customer.name}
                  </p>
                  <p className="font-mono text-xs text-muted-foreground tabular-nums">
                    {bookingDetail.customer.phone ?? "—"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {bookingDetail.serviceAddressSnapshot.district ??
                      bookingDetail.serviceAddressSnapshot.ward}
                    , {bookingDetail.serviceAddressSnapshot.city}
                  </p>
                </div>

                <div className="space-y-0.5 rounded-md bg-muted/55 p-3.5">
                  <span className="text-xs font-medium text-muted-foreground">
                    Thợ tiếp nhận
                  </span>
                  <p className="font-semibold text-foreground">
                    {bookingDetail.provider?.displayName ?? "—"}
                  </p>
                  <p className="font-mono text-xs text-muted-foreground tabular-nums">
                    {bookingDetail.provider?.phone ?? "—"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {bookingDetail.categoryName ?? "Dịch vụ"}
                  </p>
                </div>
              </div>

              {/* Chi tiết giá & hoa hồng */}
              <div className="space-y-3 rounded-md bg-muted/55 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className="text-xs font-medium text-muted-foreground">
                      Tổng giá trị đơn hàng
                    </span>
                    <p className="font-mono text-xl font-semibold text-primary tabular-nums">
                      {formatVnd(bookingDetail.totalPrice)}
                    </p>
                  </div>
                  <div className="text-left sm:text-right">
                    <span className="text-xs font-medium text-muted-foreground">
                      Thanh toán
                    </span>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 sm:justify-end">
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

                <div className="grid grid-cols-2 gap-3 border-t border-border pt-3 text-xs sm:grid-cols-4">
                  <div>
                    <span className="text-muted-foreground">Tiền công</span>
                    <p className="mt-0.5 font-mono font-semibold text-foreground tabular-nums">
                      {formatVnd(bookingDetail.commissionBreakdown.serviceSubtotal)}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Di chuyển và vật tư</span>
                    <p className="mt-0.5 font-mono font-semibold text-foreground tabular-nums">
                      {formatVnd(
                        bookingDetail.commissionBreakdown.distanceFee +
                          bookingDetail.commissionBreakdown.extraMaterialsTotal,
                      )}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">
                      Hoa hồng ({bookingDetail.commissionBreakdown.commissionRate}%)
                    </span>
                    <p className="mt-0.5 font-mono font-semibold text-primary tabular-nums">
                      {formatVnd(
                        bookingDetail.settlement?.commissionAmount ??
                          bookingDetail.commissionBreakdown.estimatedCommission,
                      )}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Thợ dự kiến nhận</span>
                    <p className="mt-0.5 font-mono font-semibold text-foreground tabular-nums">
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
                <div className="space-y-2 rounded-md bg-destructive-subtle/50 p-3.5 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-destructive">
                    <AlertTriangle className="size-4 shrink-0" />
                    <span>
                      Đơn hàng có{" "}
                      <span className="font-mono tabular-nums">
                        {bookingDetail.reports.length}
                      </span>{" "}
                      báo cáo / khiếu nại
                    </span>
                  </div>
                  <ul className="space-y-1 text-foreground">
                    {bookingDetail.reports.map((r) => (
                      <li key={r.id}>
                        <span className="font-mono font-medium">[{r.status}]</span> {r.reason}
                      </li>
                    ))}
                  </ul>
                  <Link
                    href="/admin/disputes"
                    className="inline-flex items-center gap-1 rounded-md pt-0.5 font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>Mở trung tâm xử lý tranh chấp</span>
                    <ArrowRight className="size-3.5" />
                  </Link>
                </div>
              )}

              {/* Lịch sử trạng thái */}
              <div>
                <h3 className="mb-3 text-xs font-semibold text-muted-foreground">
                  Lịch sử trạng thái đơn hàng
                </h3>
                <div className="ml-2 space-y-3 border-l border-border pl-4">
                  {bookingDetail.statusHistories.map((h) => (
                    <div key={h.id} className="relative pl-1">
                      <div className="absolute top-1.5 -left-[20px] size-2 rounded-[2px] bg-primary" />
                      <span className="font-mono text-xs text-muted-foreground tabular-nums">
                        {formatVnDateTime(h.createdAt)}
                      </span>
                      <p className="mt-0.5 text-xs font-semibold text-foreground">
                        {h.oldStatus ? (
                          <span className="inline-flex flex-wrap items-center gap-1">
                            <span className="font-mono">{h.oldStatus}</span>
                            <ArrowRight className="size-3 text-muted-foreground" />
                            <span className="font-mono">{h.newStatus}</span>
                          </span>
                        ) : (
                          <span className="font-mono">{h.newStatus}</span>
                        )}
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

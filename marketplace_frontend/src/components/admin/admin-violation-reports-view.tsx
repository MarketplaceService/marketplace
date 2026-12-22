"use client";

import { BookingStatusBadge } from "@/components/booking/booking-status-badge";
import { ReportStatusBadge } from "@/components/report/report-status-badge";
import { Button } from "@/components/ui/button";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import {
  useAdminReportDetail,
  useAdminReports,
  useResolveAdminReport,
  useReviewAdminReport,
} from "@/hooks/use-reports";
import { roleLabel } from "@/lib/user-role";
import { cn } from "@/lib/utils";
import { formatVnDateTime } from "@/lib/vn-time";
import type {
  ReportSortOrder,
  ReportStatus,
  ReportTargetType,
} from "@/types/report.types";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Flag,
  Inbox,
  Loader2,
  RefreshCw,
  Scale,
  Search,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

const STATUS_PILLS: Array<{ key: ReportStatus | "ALL"; label: string }> = [
  { key: "ALL", label: "Tất cả" },
  { key: "OPEN", label: "Mới tiếp nhận" },
  { key: "REVIEWING", label: "Đang xem xét" },
  { key: "RESOLVED", label: "Đã giải quyết" },
  { key: "REJECTED", label: "Từ chối" },
];

export function AdminViolationReportsView({
  initialReportId,
}: {
  initialReportId?: string;
}) {
  const [statusFilter, setStatusFilter] = useState<ReportStatus | "ALL">("ALL");
  const [targetType, setTargetType] = useState<ReportTargetType | "ALL">("ALL");
  const [sortOrder, setSortOrder] = useState<ReportSortOrder>("NEWEST");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 250);
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialReportId ?? null,
  );

  // State kết luận kiểm duyệt khi báo cáo đang REVIEWING
  const [conclusionDecision, setConclusionDecision] = useState<
    "RESOLVED" | "REJECTED"
  >("RESOLVED");
  const [resolutionNote, setResolutionNote] = useState("");
  const [noteError, setNoteError] = useState<string | null>(null);

  const {
    data: listData,
    isLoading,
    isError,
    refetch,
  } = useAdminReports({
    status: statusFilter,
    targetType,
    sort: sortOrder,
    search: debouncedSearch.trim() || undefined,
    page,
    limit: 6,
  });

  const items = listData?.items ?? [];
  const counts = listData?.counts ?? {
    all: 0,
    open: 0,
    reviewing: 0,
    resolved: 0,
    rejected: 0,
  };
  const total = listData?.total ?? 0;
  const totalPages = listData?.totalPages ?? 1;

  // Giữ nguyên mục Admin đã chủ động chọn kể cả khi mục đó rời khỏi bộ lọc hiện tại,
  // tránh nhảy sang items[0] làm nộp kết luận nhầm báo cáo khác.
  const activeReportId = selectedId ?? initialReportId ?? items[0]?.id ?? null;

  const {
    data: detail,
    isLoading: isDetailLoading,
    isError: isDetailError,
    refetch: refetchDetail,
  } = useAdminReportDetail(activeReportId ?? undefined, Boolean(activeReportId));

  const { mutate: startReview, isPending: isStartingReview } =
    useReviewAdminReport();
  const { mutate: resolveReport, isPending: isResolving } =
    useResolveAdminReport();

  const handleSelectReport = (reportId: string) => {
    setSelectedId(reportId);
    setConclusionDecision("RESOLVED");
    setResolutionNote("");
    setNoteError(null);
  };

  const handleResetFilters = () => {
    setSearch("");
    setTargetType("ALL");
    setSortOrder("NEWEST");
    setStatusFilter("ALL");
    setPage(1);
  };

  const handleSubmitConclusion = () => {
    if (!detail) return;
    const trimmed = resolutionNote.trim();
    if (!trimmed) {
      setNoteError("Vui lòng nhập ghi chú kết luận xử lý trước khi xác nhận.");
      return;
    }

    setNoteError(null);
    resolveReport(
      {
        reportId: detail.id,
        payload: {
          decision: conclusionDecision,
          resolutionNote: trimmed,
          disputeAction: "NONE",
        },
      },
      {
        onSuccess: () => {
          setResolutionNote("");
          setConclusionDecision("RESOLVED");
        },
      },
    );
  };

  const countForPill = (key: ReportStatus | "ALL"): number => {
    switch (key) {
      case "ALL":
        return counts.all;
      case "OPEN":
        return counts.open;
      case "REVIEWING":
        return counts.reviewing;
      case "RESOLVED":
        return counts.resolved;
      case "REJECTED":
        return counts.rejected;
    }
  };

  const closedTotal = counts.resolved + counts.rejected;
  const startRange = total === 0 ? 0 : (page - 1) * 6 + 1;
  const endRange = Math.min(page * 6, total);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-8 space-y-6">
      {/* Page Title (screen21) */}
      <div>
        <h1 className="font-serif text-2xl sm:text-[28px] font-bold tracking-tight text-foreground">
          Báo Cáo Vi Phạm
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Tiếp nhận, phân loại và xử lý các phản ánh vi phạm đối với nhà cung cấp và đơn đặt lịch.
        </p>
      </div>

      {/* Dải tổng quan bất đối xứng 3 khối (6 : 3 : 3) theo screen21 */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-6 flex items-center justify-between gap-4 rounded-xl border border-red-200 bg-card p-5 dark:border-red-900/60">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-medium text-destructive">
              <span className="size-2 rounded-full bg-destructive" />
              <span>Mới tiếp nhận</span>
            </div>
            <div className="flex items-baseline gap-2.5 pt-1">
              <span className="font-serif text-3xl font-bold text-foreground tabular-nums">
                {counts.open}
              </span>
              <span className="text-sm font-medium text-muted-foreground">
                báo cáo chờ nhận xem xét
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Các báo cáo mới gửi từ người dùng, ưu tiên nhận xử lý sớm.
            </p>
          </div>
          <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-red-100 bg-red-50 text-destructive dark:border-red-900/50 dark:bg-red-950/40">
            <Flag className="size-5" />
          </div>
        </div>

        <div className="lg:col-span-3 flex flex-col justify-between rounded-xl border border-border bg-card p-5">
          <div className="flex items-center justify-between text-sm font-medium text-muted-foreground">
            <span>Đang xem xét</span>
            <span className="size-2 rounded-full bg-warning" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-serif text-2xl font-bold text-foreground tabular-nums">
              {counts.reviewing}
            </span>
            <span className="text-xs text-muted-foreground">hồ sơ</span>
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            Đang kiểm tra ngữ cảnh và chờ kết luận.
          </p>
        </div>

        <div className="lg:col-span-3 flex flex-col justify-between rounded-xl border border-border bg-card p-5">
          <div className="flex items-center justify-between text-sm font-medium text-muted-foreground">
            <span>Đã xử lý</span>
            <span className="size-2 rounded-full bg-emerald-500" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-serif text-2xl font-bold text-foreground tabular-nums">
              {closedTotal}
            </span>
            <span className="text-xs text-muted-foreground">hồ sơ</span>
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            Đã giải quyết hoặc đã từ chối.
          </p>
        </div>
      </section>

      {/* Thanh tìm kiếm & Lọc trạng thái */}
      <section className="rounded-xl border border-border bg-card p-4 space-y-3">
        <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm mã báo cáo #RP, lý do, người gửi, nhà cung cấp hoặc mã đơn..."
              className="w-full rounded-lg border border-input bg-background py-2 pr-3 pl-9 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition"
            />
          </div>

          <select
            aria-label="Lọc đối tượng báo cáo"
            value={targetType}
            onChange={(e) => {
              setTargetType(e.target.value as ReportTargetType | "ALL");
              setPage(1);
            }}
            className="h-10 cursor-pointer rounded-lg border border-input bg-background px-3 text-sm font-medium text-foreground focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
          >
            <option value="ALL">Đối tượng: Tất cả</option>
            <option value="BOOKING">Gắn đơn đặt lịch</option>
            <option value="PROVIDER">Hồ sơ nhà cung cấp</option>
          </select>

          <select
            aria-label="Sắp xếp báo cáo"
            value={sortOrder}
            onChange={(e) => {
              setSortOrder(e.target.value as ReportSortOrder);
              setPage(1);
            }}
            className="h-10 cursor-pointer rounded-lg border border-input bg-background px-3 text-sm font-medium text-foreground focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
          >
            <option value="NEWEST">Mới nhất trước</option>
            <option value="OLDEST">Cũ nhất trước</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {STATUS_PILLS.map((pill) => {
              const active = statusFilter === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => {
                    setStatusFilter(pill.key);
                    setPage(1);
                  }}
                  className={cn(
                    "cursor-pointer rounded-full px-3 py-1.5 text-xs transition tabular-nums",
                    active
                      ? "bg-primary font-semibold text-primary-foreground"
                      : "bg-muted font-medium text-muted-foreground hover:text-foreground",
                  )}
                >
                  {pill.label} ({countForPill(pill.key)})
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleResetFilters}
            className="cursor-pointer px-2 py-1 text-xs font-medium text-muted-foreground transition hover:text-primary"
          >
            Đặt lại bộ lọc
          </button>
        </div>
      </section>

      {/* Bố cục Master-Detail 2 cột (5 : 7) theo screen21 */}
      <section className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* CỘT TRÁI (5 cột): Hàng chờ báo cáo */}
        <div className="lg:col-span-5 flex flex-col overflow-hidden rounded-xl border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
            <h2 className="font-serif text-base font-bold text-foreground">
              Danh sách báo cáo
            </h2>
            <span className="text-xs font-medium text-muted-foreground tabular-nums">
              {total} báo cáo
            </span>
          </div>

          {isLoading ? (
            <div className="divide-y divide-border p-4 space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-24 animate-pulse rounded-lg bg-muted"
                />
              ))}
            </div>
          ) : isError ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm text-destructive">
                Không tải được danh sách báo cáo vi phạm.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void refetch()}
              >
                <RefreshCw className="size-4" />
                Thử lại
              </Button>
            </div>
          ) : items.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Inbox className="mx-auto size-8 text-muted-foreground/60" />
              <p className="text-sm font-medium text-foreground">
                Không tìm thấy báo cáo phù hợp
              </p>
              <p className="text-xs text-muted-foreground">
                Thử thay đổi từ khóa hoặc đặt lại bộ lọc trạng thái.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleResetFilters}
                className="mt-2"
              >
                Đặt lại bộ lọc
              </Button>
            </div>
          ) : (
            <div className="max-h-[680px] divide-y divide-border overflow-y-auto">
              {items.map((item) => {
                const isSelected = item.id === activeReportId;
                const targetLine = item.booking
                  ? `${item.provider?.displayName ?? "Nhà cung cấp"} · Đơn #${item.booking.bookingCode}`
                  : `${item.provider?.displayName ?? "Nhà cung cấp"} · Hồ sơ nhà cung cấp`;

                return (
                  <article
                    key={item.id}
                    onClick={() => handleSelectReport(item.id)}
                    className={cn(
                      "cursor-pointer border-l-4 p-4 transition-colors",
                      isSelected
                        ? "border-l-primary bg-primary/5"
                        : "border-l-transparent hover:bg-muted/60",
                    )}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          "font-mono text-xs font-semibold",
                          isSelected ? "text-primary" : "text-muted-foreground",
                        )}
                      >
                        #{item.reportCode}
                      </span>
                      <ReportStatusBadge status={item.status} audience="admin" />
                    </div>
                    <h3 className="line-clamp-1 text-sm font-semibold text-foreground">
                      {item.reason}
                    </h3>
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      {targetLine}
                    </p>
                    <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
                      <span className="truncate">{item.reporter.name}</span>
                      <span className="shrink-0 tabular-nums">
                        {formatVnDateTime(item.createdAt)}
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Phân trang */}
          <div className="flex items-center justify-between border-t border-border bg-muted/30 px-4 py-3 text-xs text-muted-foreground">
            <span className="tabular-nums">
              {total === 0
                ? "0 báo cáo"
                : `Hiển thị ${startRange}–${endRange} trong ${total}`}
            </span>
            {totalPages > 1 && (
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="h-8 px-2"
                >
                  <ChevronLeft className="size-3.5" />
                </Button>
                <span className="px-2 font-semibold text-foreground tabular-nums">
                  {page}/{totalPages}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="h-8 px-2"
                >
                  <ChevronRight className="size-3.5" />
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* CỘT PHẢI (7 cột): Chi tiết & Xử lý báo cáo */}
        <div className="lg:col-span-7 rounded-xl border border-border bg-card p-6 space-y-6">
          {!activeReportId ? (
            <div className="py-16 text-center text-sm text-muted-foreground">
              Chọn một báo cáo từ hàng chờ bên trái để xem chi tiết và xử lý.
            </div>
          ) : isDetailLoading ? (
            <div className="space-y-4">
              <div className="h-24 animate-pulse rounded-xl bg-muted" />
              <div className="h-32 animate-pulse rounded-xl bg-muted" />
              <div className="h-44 animate-pulse rounded-xl bg-muted" />
            </div>
          ) : isDetailError || !detail ? (
            <div className="py-12 text-center space-y-3">
              <p className="text-sm text-destructive">
                Không tải được chi tiết báo cáo.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void refetchDetail()}
              >
                <RefreshCw className="size-4" />
                Thử lại
              </Button>
            </div>
          ) : (
            <>
              {/* 1. Đầu hồ sơ */}
              <div className="border-b border-border pb-5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-primary/10 px-2.5 py-1 font-mono text-xs font-bold text-primary">
                      #{detail.reportCode}
                    </span>
                    <ReportStatusBadge status={detail.status} audience="admin" />
                  </div>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    Gửi lúc: {formatVnDateTime(detail.createdAt)}
                  </span>
                </div>

                <h2 className="pt-1 font-serif text-xl sm:text-2xl font-bold leading-snug text-foreground">
                  {detail.reason}
                </h2>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <p className="text-sm text-muted-foreground">
                    {detail.booking ? (
                      <>
                        Phạm vi: Gắn đơn đặt lịch{" "}
                        <span className="font-mono font-semibold text-foreground">
                          #{detail.booking.bookingCode}
                        </span>
                      </>
                    ) : (
                      "Phạm vi: Báo cáo trực tiếp hồ sơ nhà cung cấp"
                    )}
                  </p>
                  {detail.booking && (
                    <Link
                      href={`/admin/disputes?reportId=${detail.id}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/5 px-3 py-1.5 text-xs font-semibold text-primary transition hover:bg-primary/10"
                    >
                      <Scale className="size-3.5" />
                      <span>Mở bàn xử lý tranh chấp</span>
                      <ArrowRight className="size-3.5" />
                    </Link>
                  )}
                </div>
              </div>

              {/* 2. Mô tả chi tiết */}
              <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-1.5">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Nội dung mô tả
                </div>
                <p className="text-sm leading-relaxed text-foreground whitespace-pre-line">
                  {detail.description || "Không có mô tả chi tiết bổ sung."}
                </p>
              </div>

              {/* 3. Đối chiếu 2 bên (không lộ provider_document) */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-border bg-card p-4 space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Người báo cáo
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-foreground">
                      {detail.reporter.name}
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {roleLabel(detail.reporter.role)}
                      {detail.reporter.email ? ` · ${detail.reporter.email}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center justify-between border-t border-border pt-2 text-xs text-muted-foreground">
                    <span>Liên hệ:</span>
                    <span className="font-mono font-medium text-foreground tabular-nums">
                      {detail.reporter.phone || "Chưa cập nhật"}
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-card p-4 space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Đối tượng bị báo cáo
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-foreground">
                        {detail.provider?.displayName ?? "Nhà cung cấp"}
                      </span>
                      {detail.provider && (
                        <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                          {detail.provider.verificationStatus === "APPROVED"
                            ? "Đã duyệt"
                            : detail.provider.verificationStatus}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 truncate text-xs text-muted-foreground">
                      {detail.provider?.primaryServiceTitle ??
                        "Dịch vụ trên Servigo"}
                    </div>
                  </div>
                  {detail.booking && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 text-xs text-muted-foreground">
                      <span>Đơn đặt lịch:</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-medium text-foreground">
                          #{detail.booking.bookingCode}
                        </span>
                        <BookingStatusBadge status={detail.booking.status} />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* 4. Khu vực Hành động Kiểm duyệt (OPEN / REVIEWING / CLOSED) */}
              <div className="border-t border-border pt-5 space-y-4">
                {detail.status === "OPEN" ? (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-border bg-muted/40 p-4 text-sm leading-relaxed text-muted-foreground">
                      Báo cáo đang ở trạng thái{" "}
                      <strong className="text-foreground">Mới tiếp nhận</strong>.
                      Bấm nhận xem xét để khóa xử lý và chuyển sang bước đối chiếu thông tin.
                    </div>
                    <Button
                      type="button"
                      size="lg"
                      disabled={isStartingReview}
                      onClick={() => startReview(detail.id)}
                      className="w-full min-h-[46px] rounded-xl text-sm font-semibold gap-2"
                    >
                      {isStartingReview ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <ClipboardCheck className="size-4" />
                      )}
                      <span>Nhận xem xét báo cáo</span>
                    </Button>
                  </div>
                ) : detail.status === "REVIEWING" ? (
                  <div className="space-y-4">
                    <h3 className="font-serif text-base font-bold text-foreground">
                      Kết luận kiểm duyệt
                    </h3>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label
                        className={cn(
                          "flex cursor-pointer items-start gap-3 rounded-xl p-3.5 transition",
                          conclusionDecision === "RESOLVED"
                            ? "border-2 border-primary bg-primary/5"
                            : "border border-border bg-card hover:bg-muted/50",
                        )}
                      >
                        <input
                          type="radio"
                          name="report_conclusion_action"
                          value="RESOLVED"
                          checked={conclusionDecision === "RESOLVED"}
                          onChange={() => setConclusionDecision("RESOLVED")}
                          className="mt-0.5 size-4 accent-primary"
                        />
                        <div>
                          <div className="text-sm font-semibold text-foreground">
                            Xác nhận &amp; Giải quyết
                          </div>
                          <div className="mt-0.5 text-xs text-muted-foreground">
                            Phản ánh có cơ sở và hoàn tất xử lý báo cáo.
                          </div>
                        </div>
                      </label>

                      <label
                        className={cn(
                          "flex cursor-pointer items-start gap-3 rounded-xl p-3.5 transition",
                          conclusionDecision === "REJECTED"
                            ? "border-2 border-primary bg-primary/5"
                            : "border border-border bg-card hover:bg-muted/50",
                        )}
                      >
                        <input
                          type="radio"
                          name="report_conclusion_action"
                          value="REJECTED"
                          checked={conclusionDecision === "REJECTED"}
                          onChange={() => setConclusionDecision("REJECTED")}
                          className="mt-0.5 size-4 accent-primary"
                        />
                        <div>
                          <div className="text-sm font-semibold text-foreground">
                            Từ chối báo cáo
                          </div>
                          <div className="mt-0.5 text-xs text-muted-foreground">
                            Chưa đủ căn cứ hoặc ngoài phạm vi vi phạm.
                          </div>
                        </div>
                      </label>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="violation-resolution-note"
                        className="block text-sm font-medium text-foreground"
                      >
                        Ghi chú kết luận xử lý{" "}
                        <span className="text-destructive">*</span>
                      </label>
                      <textarea
                        id="violation-resolution-note"
                        rows={4}
                        maxLength={2000}
                        value={resolutionNote}
                        onChange={(e) => {
                          setResolutionNote(e.target.value);
                          if (noteError) setNoteError(null);
                        }}
                        placeholder="Nhập căn cứ xác minh và kết luận xử lý nội bộ..."
                        className={cn(
                          "w-full rounded-xl border bg-background p-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition",
                          noteError ? "border-destructive" : "border-input",
                        )}
                      />
                      {noteError && (
                        <p className="text-xs font-medium text-destructive">
                          {noteError}
                        </p>
                      )}
                    </div>

                    <Button
                      type="button"
                      size="lg"
                      disabled={isResolving}
                      onClick={handleSubmitConclusion}
                      className="w-full min-h-[46px] rounded-xl text-sm font-semibold gap-2"
                    >
                      {isResolving ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Check className="size-4" />
                      )}
                      <span>Xác nhận kết luận</span>
                    </Button>
                  </div>
                ) : (
                  <div
                    className={cn(
                      "rounded-xl border p-4 space-y-2",
                      detail.status === "RESOLVED"
                        ? "border-emerald-200 bg-emerald-50/60 dark:border-emerald-800/60 dark:bg-emerald-950/30"
                        : "border-border bg-muted/40",
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 text-sm font-semibold",
                          detail.status === "RESOLVED"
                            ? "text-primary"
                            : "text-foreground",
                        )}
                      >
                        <CheckCircle2 className="size-4" />
                        {detail.status === "RESOLVED"
                          ? "Kết luận: Đã giải quyết báo cáo"
                          : "Kết luận: Đã từ chối báo cáo"}
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {detail.resolvedByName ?? "Quản trị viên"}
                        {detail.resolvedAt
                          ? ` · ${formatVnDateTime(detail.resolvedAt)}`
                          : ""}
                      </span>
                    </div>
                    {detail.resolutionNote && (
                      <p className="text-sm leading-relaxed text-foreground whitespace-pre-line">
                        {detail.resolutionNote}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* 5. Dấu vết xử lý (tận dụng cột sẵn có của report, không tạo bảng audit riêng — S30.3) */}
              <div className="border-t border-border pt-4">
                <div className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Dấu vết xử lý
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-slate-400" />
                    Tạo báo cáo ({formatVnDateTime(detail.createdAt)})
                  </span>
                  {detail.status === "REVIEWING" && (
                    <>
                      <span className="text-border">→</span>
                      <span className="inline-flex items-center gap-1.5 font-medium text-primary">
                        <span className="size-2 rounded-full bg-primary" />
                        Đang xem xét ({formatVnDateTime(detail.updatedAt)})
                      </span>
                    </>
                  )}
                  {(detail.status === "RESOLVED" ||
                    detail.status === "REJECTED") && (
                    <>
                      <span className="text-border">→</span>
                      <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                        <span className="size-2 rounded-full bg-emerald-500" />
                        {detail.status === "RESOLVED"
                          ? "Đã giải quyết"
                          : "Đã từ chối"}{" "}
                        bởi {detail.resolvedByName ?? "Quản trị viên"}
                        {detail.resolvedAt
                          ? ` (${formatVnDateTime(detail.resolvedAt)})`
                          : ""}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

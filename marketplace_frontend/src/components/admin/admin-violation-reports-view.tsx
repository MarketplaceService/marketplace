"use client";

import { VerificationStatus } from "./verification-status";
import { SummaryCount } from "./summary-count";
import { StatusLabel } from "@/components/ui/status-label";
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
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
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
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-8 sm:py-8">
      {/* Page Title (screen21) */}
      <div className="space-y-1">
        <h1 className="font-serif text-2xl font-semibold text-foreground sm:text-3xl">
          Báo cáo vi phạm
        </h1>
        <p className="text-sm text-muted-foreground">
          Tiếp nhận, xác minh thông tin hai bên và ghi nhận kết luận kiểm duyệt cho báo cáo về thợ hoặc đơn hàng.
        </p>
      </div>

      {/* Dải tổng quan bất đối xứng 3 khối (6 : 3 : 3) theo screen21 */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <SummaryCount className="lg:col-span-6" label="Mới tiếp nhận" value={counts.open} />
        <SummaryCount className="lg:col-span-3" label="Đang xem xét" value={counts.reviewing} />
        <SummaryCount className="lg:col-span-3" label="Đã xử lý" value={closedTotal} />
      </section>

      {/* Thanh tìm kiếm & Lọc trạng thái */}
      <section className="space-y-3 rounded-[10px] border border-border bg-card p-4">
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
              placeholder="Tìm mã báo cáo #RP, lý do, người gửi, thợ hoặc mã đơn…"
              className="h-10 w-full rounded-md border border-input bg-background pr-3 pl-9 text-sm text-foreground transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <select
            aria-label="Lọc đối tượng báo cáo"
            value={targetType}
            onChange={(e) => {
              setTargetType(e.target.value as ReportTargetType | "ALL");
              setPage(1);
            }}
            className="h-10 cursor-pointer rounded-md border border-input bg-background px-3 text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="ALL">Đối tượng: Tất cả</option>
            <option value="BOOKING">Gắn đơn đặt lịch</option>
            <option value="PROVIDER">Hồ sơ thợ</option>
          </select>

          <select
            aria-label="Sắp xếp báo cáo"
            value={sortOrder}
            onChange={(e) => {
              setSortOrder(e.target.value as ReportSortOrder);
              setPage(1);
            }}
            className="h-10 cursor-pointer rounded-md border border-input bg-background px-3 text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                    "cursor-pointer rounded-md px-3 py-1.5 text-xs tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "bg-primary font-semibold text-primary-foreground"
                      : "bg-muted font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                  )}
                >
                  {pill.label}{" "}
                  <span className="font-mono">({countForPill(pill.key)})</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleResetFilters}
            className="cursor-pointer rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Đặt lại bộ lọc
          </button>
        </div>
      </section>

      {/* Bố cục Master-Detail 2 cột (5 : 7) theo screen21 */}
      <section className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* CỘT TRÁI (5 cột): Hàng chờ báo cáo */}
        <div className="flex flex-col overflow-hidden rounded-[10px] border border-border bg-card lg:col-span-5">
          <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
            <h2 className="font-serif text-base font-semibold text-foreground">
              Danh sách báo cáo
            </h2>
            <span className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
              {total} báo cáo
            </span>
          </div>

          {isLoading ? (
            <div className="space-y-3 divide-y divide-border p-4">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-24 animate-pulse rounded-md bg-muted"
                />
              ))}
            </div>
          ) : isError ? (
            <div className="space-y-3 p-8 text-center">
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
            <div className="space-y-2 p-10 text-center">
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

                return (
                  <article
                    key={item.id}
                    onClick={() => handleSelectReport(item.id)}
                    className={cn(
                      "cursor-pointer border-l-[3px] p-4 transition-colors",
                      isSelected
                        ? "border-l-primary bg-accent/60"
                        : "border-l-transparent hover:bg-muted/50",
                    )}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          "font-mono text-xs font-semibold tabular-nums",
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
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                      <span className="truncate font-medium text-foreground">
                        {item.provider?.displayName ?? "Thợ"}
                      </span>
                      {item.booking ? (
                        <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] tabular-nums">
                          Đơn #{item.booking.bookingCode}
                        </span>
                      ) : (
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[11px]">
                          Hồ sơ thợ
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
                      <span className="truncate">{item.reporter.name}</span>
                      <span className="shrink-0 font-mono tabular-nums">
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
            <span className="font-mono tabular-nums">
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
                  className="h-8 rounded-md px-2"
                >
                  <ChevronLeft className="size-3.5" />
                </Button>
                <span className="px-2 font-mono font-semibold text-foreground tabular-nums">
                  {page}/{totalPages}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="h-8 rounded-md px-2"
                >
                  <ChevronRight className="size-3.5" />
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* CỘT PHẢI (7 cột): Chi tiết & Xử lý báo cáo */}
        <div className="space-y-6 rounded-[10px] border border-border bg-card p-5 sm:p-6 lg:col-span-7">
          {!activeReportId ? (
            <div className="py-16 text-center text-sm text-muted-foreground">
              Chọn một báo cáo từ hàng chờ bên trái để xem chi tiết và xử lý.
            </div>
          ) : isDetailLoading ? (
            <div className="space-y-4">
              <div className="h-24 animate-pulse rounded-md bg-muted" />
              <div className="h-32 animate-pulse rounded-md bg-muted" />
              <div className="h-44 animate-pulse rounded-md bg-muted" />
            </div>
          ) : isDetailError || !detail ? (
            <div className="space-y-3 py-12 text-center">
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
              <div className="space-y-2 border-b border-border pb-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-accent px-2.5 py-1 font-mono text-xs font-semibold text-accent-foreground tabular-nums">
                      #{detail.reportCode}
                    </span>
                    <ReportStatusBadge status={detail.status} audience="admin" />
                  </div>
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">
                    Gửi lúc: {formatVnDateTime(detail.createdAt)}
                  </span>
                </div>

                <h2 className="pt-1 font-serif text-xl leading-snug font-semibold text-foreground sm:text-2xl">
                  {detail.reason}
                </h2>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <p className="text-sm text-muted-foreground">
                    {detail.booking ? (
                      <>
                        Phạm vi: Gắn đơn đặt lịch{" "}
                        <span className="font-mono font-semibold text-foreground tabular-nums">
                          #{detail.booking.bookingCode}
                        </span>
                      </>
                    ) : (
                      "Phạm vi: Báo cáo trực tiếp hồ sơ thợ"
                    )}
                  </p>
                  {detail.booking && (
                    <Link
                      href={`/admin/disputes?reportId=${detail.id}`}
                      className="inline-flex items-center gap-1.5 rounded-md border border-primary/30 bg-accent/60 px-3 py-1.5 text-xs font-semibold text-accent-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Scale className="size-3.5" />
                      <span>Mở bàn xử lý tranh chấp</span>
                      <ArrowRight className="size-3.5" />
                    </Link>
                  )}
                </div>
              </div>

              {/* 2. Mô tả chi tiết */}
              <div className="space-y-1.5 rounded-md bg-muted/55 p-4">
                <div className="text-xs font-semibold text-muted-foreground">
                  Nội dung mô tả
                </div>
                <p className="text-sm leading-relaxed whitespace-pre-line text-foreground">
                  {detail.description || "Không có mô tả chi tiết bổ sung."}
                </p>
              </div>

              {/* 3. Đối chiếu 2 bên (không lộ provider_document) */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-2 rounded-md bg-muted/55 p-4">
                  <div className="text-xs font-semibold text-muted-foreground">
                    Người báo cáo
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-foreground">
                      {detail.reporter.name}
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {roleLabel(detail.reporter.role)}
                    </div>
                    {detail.reporter.email && (
                      <div className="mt-0.5 text-xs text-muted-foreground break-all">
                        {detail.reporter.email}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center justify-between border-t border-border pt-2 text-xs text-muted-foreground">
                    <span>Liên hệ</span>
                    <span className="font-mono font-medium text-foreground tabular-nums">
                      {detail.reporter.phone || "Chưa cập nhật"}
                    </span>
                  </div>
                </div>

                <div className="space-y-2 rounded-md bg-muted/55 p-4">
                  <div className="text-xs font-semibold text-muted-foreground">
                    Đối tượng bị báo cáo
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-foreground">
                        {detail.provider?.displayName ?? "Thợ"}
                      </span>
                      {detail.provider && (
                        <VerificationStatus status={detail.provider.verificationStatus} />
                      )}
                    </div>
                    <div className="mt-0.5 truncate text-xs text-muted-foreground">
                      {detail.provider?.primaryServiceTitle ??
                        "Dịch vụ trên Servigo"}
                    </div>
                  </div>
                  {detail.booking && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 text-xs text-muted-foreground">
                      <span>Đơn đặt lịch</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-medium text-foreground tabular-nums">
                          #{detail.booking.bookingCode}
                        </span>
                        <BookingStatusBadge status={detail.booking.status} />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* 4. Khu vực Hành động Kiểm duyệt (OPEN / REVIEWING / CLOSED) */}
              <div className="space-y-4 border-t border-border pt-5">
                {detail.status === "OPEN" ? (
                  <div className="space-y-4">
                    <div className="rounded-md bg-muted/55 p-4 text-sm leading-relaxed text-muted-foreground">
                      Báo cáo đang ở trạng thái{" "}
                      <strong className="text-foreground">Mới tiếp nhận</strong>.
                      Bấm nhận xem xét để khóa xử lý và chuyển sang bước đối chiếu thông tin.
                    </div>
                    <Button
                      type="button"
                      size="lg"
                      disabled={isStartingReview}
                      onClick={() => startReview(detail.id)}
                      className="min-h-11 w-full gap-2 rounded-md text-sm font-semibold"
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
                    <h3 className="font-serif text-base font-semibold text-foreground">
                      Kết luận kiểm duyệt
                    </h3>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label
                        className={cn(
                          "flex cursor-pointer items-start gap-3 rounded-md border p-3.5 transition-colors",
                          conclusionDecision === "RESOLVED"
                            ? "border-primary bg-accent/50 ring-1 ring-primary"
                            : "border-border bg-card hover:bg-muted/50",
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
                            Xác nhận và giải quyết
                          </div>
                          <div className="mt-0.5 text-xs text-muted-foreground">
                            Phản ánh có cơ sở và hoàn tất xử lý báo cáo.
                          </div>
                        </div>
                      </label>

                      <label
                        className={cn(
                          "flex cursor-pointer items-start gap-3 rounded-md border p-3.5 transition-colors",
                          conclusionDecision === "REJECTED"
                            ? "border-primary bg-accent/50 ring-1 ring-primary"
                            : "border-border bg-card hover:bg-muted/50",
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
                        placeholder="Nhập căn cứ xác minh và kết luận xử lý nội bộ…"
                        className={cn(
                          "w-full rounded-md border bg-background p-3 text-sm text-foreground transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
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
                      className="min-h-11 w-full gap-2 rounded-md text-sm font-semibold"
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
                  <div className="space-y-2 border-t border-border pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <StatusLabel tone={detail.status === "RESOLVED" ? "success" : "neutral"}>
                        {detail.status === "RESOLVED" ? "Đã giải quyết báo cáo" : "Đã từ chối báo cáo"}
                      </StatusLabel>
                      <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                        <span>{detail.resolvedByName ?? "Quản trị viên"}</span>
                        {detail.resolvedAt && (
                          <span className="font-mono tabular-nums">
                            {formatVnDateTime(detail.resolvedAt)}
                          </span>
                        )}
                      </span>
                    </div>
                    {detail.resolutionNote && (
                      <p className="text-sm leading-relaxed whitespace-pre-line text-foreground">
                        {detail.resolutionNote}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* 5. Dấu vết xử lý (tận dụng cột sẵn có của report, không tạo bảng audit riêng — S30.3) */}
              <div className="border-t border-border pt-4">
                <div className="mb-2.5 text-xs font-semibold text-muted-foreground">
                  Dấu vết xử lý
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-md bg-muted/60 px-2.5 py-1 text-muted-foreground">
                    Tạo báo cáo (
                    <span className="font-mono tabular-nums">
                      {formatVnDateTime(detail.createdAt)}
                    </span>
                    )
                  </span>
                  {detail.status === "REVIEWING" && (
                    <>
                      <ChevronRight className="size-3.5 text-muted-foreground" />
                      <span className="rounded-md bg-accent px-2.5 py-1 font-medium text-accent-foreground">
                        Đang xem xét (
                        <span className="font-mono tabular-nums">
                          {formatVnDateTime(detail.updatedAt)}
                        </span>
                        )
                      </span>
                    </>
                  )}
                  {(detail.status === "RESOLVED" ||
                    detail.status === "REJECTED") && (
                    <>
                      <ChevronRight className="size-3.5 text-muted-foreground" />
                      <span
                        className={cn(
                          "rounded-md px-2.5 py-1 font-medium",
                          detail.status === "RESOLVED"
                            ? "bg-success-subtle text-success"
                            : "bg-muted text-foreground",
                        )}
                      >
                        {detail.status === "RESOLVED"
                          ? "Đã giải quyết"
                          : "Đã từ chối"}{" "}
                        bởi {detail.resolvedByName ?? "Quản trị viên"}
                        {detail.resolvedAt && (
                          <span className="font-mono tabular-nums">
                            {" "}
                            ({formatVnDateTime(detail.resolvedAt)})
                          </span>
                        )}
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

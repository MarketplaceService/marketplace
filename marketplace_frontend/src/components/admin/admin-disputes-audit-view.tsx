"use client";

import { BeforeAfterSlider } from "@/components/booking/before-after-slider";
import {
  BookingStatusBadge,
  PaymentStatusBadge,
} from "@/components/booking/booking-status-badge";
import { ChatImageLightbox } from "@/components/chat/chat-image-lightbox";
import { ReportStatusBadge } from "@/components/report/report-status-badge";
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
  useAdminReportDetail,
  useAdminReports,
  useResolveAdminReport,
  useReviewAdminReport,
} from "@/hooks/use-reports";
import { isCashUnconfirmed } from "@/lib/payment";
import { formatVnd } from "@/lib/travel-fee";
import { cn } from "@/lib/utils";
import { formatVnDateTime } from "@/lib/vn-time";
import type { InspectionPhoto } from "@/types/booking.types";
import type { ReportStatus } from "@/types/report.types";
import {
  AlertCircle,
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Columns3,
  Flag,
  History,
  Hourglass,
  Inbox,
  Loader2,
  RefreshCw,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
  Undo2,
  User,
  Wrench,
  ZoomIn,
} from "lucide-react";
import { useState } from "react";

const DISPUTE_TABS: Array<{ key: ReportStatus | "ALL"; label: string }> = [
  { key: "ALL", label: "Tất cả" },
  { key: "OPEN", label: "Mới" },
  { key: "REVIEWING", label: "Đang xem" },
  { key: "RESOLVED", label: "Giải quyết" },
  { key: "REJECTED", label: "Từ chối" },
];

export function AdminDisputesAuditView({
  initialReportId,
}: {
  initialReportId?: string;
}) {
  const [statusFilter, setStatusFilter] = useState<ReportStatus | "ALL">("ALL");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialReportId ?? null,
  );
  const [compareMode, setCompareMode] = useState<"grid" | "slider">("grid");
  const [lightbox, setLightbox] = useState<{
    url: string;
    caption?: string;
  } | null>(null);
  const [resolutionNote, setResolutionNote] = useState("");
  const [noteError, setNoteError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<
    "KEEP_FOR_PROVIDER" | "REFUND_CUSTOMER" | null
  >(null);

  const {
    data: listData,
    isLoading,
    isError,
    refetch,
  } = useAdminReports({
    status: statusFilter,
    targetType: "BOOKING",
    sort: "NEWEST",
    page,
    limit: 8,
  });

  const items = listData?.items ?? [];
  const disputeCounts = listData?.bookingDisputeCounts ?? {
    all: 0,
    open: 0,
    reviewing: 0,
    resolved: 0,
    rejected: 0,
  };
  const total = listData?.total ?? 0;
  const totalPages = listData?.totalPages ?? 1;

  // Giữ nguyên mục Admin đã chủ động chọn kể cả khi mục đó vừa đổi trạng thái và rời khỏi bộ lọc hiện tại,
  // tránh nhảy sang items[0] làm nộp phán quyết nhầm khiếu nại khác.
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

  const handleSelectDispute = (id: string) => {
    setSelectedId(id);
    setResolutionNote("");
    setNoteError(null);
    setCompareMode("grid");
  };

  const handleRequestVerdict = (
    action: "KEEP_FOR_PROVIDER" | "REFUND_CUSTOMER",
  ) => {
    const trimmed = resolutionNote.trim();
    if (!trimmed) {
      setNoteError(
        "Vui lòng nhập ghi chú kết luận xử lý nội bộ trước khi xác nhận.",
      );
      return;
    }
    setNoteError(null);
    setConfirmAction(action);
  };

  const handleExecuteVerdict = () => {
    if (!detail || !confirmAction) return;
    const trimmed = resolutionNote.trim();
    if (!trimmed) return;

    resolveReport(
      {
        reportId: detail.id,
        payload: {
          decision:
            confirmAction === "REFUND_CUSTOMER" ? "RESOLVED" : "REJECTED",
          disputeAction: confirmAction,
          resolutionNote: trimmed,
        },
      },
      {
        onSuccess: () => {
          setConfirmAction(null);
          setResolutionNote("");
        },
      },
    );
  };

  const bookingDetail = detail?.bookingDetail ?? null;
  const inspection = bookingDetail?.inspectionImages ?? null;
  const initialPhotos = inspection?.initial ?? [];
  const beforePhotos = inspection?.before ?? [];
  const afterPhotos = inspection?.after ?? [];
  const extraMaterials = inspection?.extraMaterials ?? [];
  const extraMaterialsTotal = Math.round(
    extraMaterials.reduce(
      (sum, item) => sum + Number(item.quantity) * Number(item.unitPrice),
      0,
    ),
  );
  const canUseSlider = beforePhotos.length > 0 && afterPhotos.length > 0;

  // Kiểm tra khả năng Hủy đơn & Hoàn tiền theo nghiệp vụ S30.2 + #150
  const refundBlockReason = !bookingDetail
    ? "Báo cáo không gắn đơn đặt lịch."
    : bookingDetail.settlementRecorded
      ? "Đơn đã được ghi nhận quyết toán cho thợ — không thể tự động hủy hoàn tiền trong phạm vi demo."
      : bookingDetail.status === "IN_PROGRESS"
        ? "Đơn đang ở trạng thái Đang thực hiện (chưa nghiệm thu hoàn thành), không thể hủy giữa chừng."
        : bookingDetail.status === "CANCELLED" ||
            bookingDetail.status === "REJECTED"
          ? "Đơn đặt lịch đã ở trạng thái đóng (Đã hủy / Từ chối)."
          : null;

  const addressText = bookingDetail?.serviceAddressSnapshot
    ? [
        bookingDetail.serviceAddressSnapshot.addressLine1,
        bookingDetail.serviceAddressSnapshot.ward,
        bookingDetail.serviceAddressSnapshot.district,
        bookingDetail.serviceAddressSnapshot.city,
      ]
        .filter(Boolean)
        .join(", ")
    : "Chưa có địa chỉ";

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-8 space-y-6">
      {/* Page Title (screen11) */}
      <div>
        <h1 className="font-serif text-2xl sm:text-[28px] font-bold tracking-tight text-foreground">
          Xử Lý Tranh Chấp &amp; Khiếu Nại Dịch Vụ
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Thẩm định phản ánh vi phạm từ khách hàng, đối soát bằng chứng hình ảnh nghiệm thu thực tế và ra quyết định xử lý.
        </p>
      </div>

      {/* 4 Thẻ thống kê nhanh (screen11) */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col justify-between rounded-xl border border-border bg-card p-5">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-medium">Tổng số khiếu nại</span>
            <Flag className="size-4" />
          </div>
          <div className="mt-4 flex items-baseline justify-between">
            <span className="font-serif text-3xl font-bold text-foreground tabular-nums">
              {disputeCounts.all}
            </span>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
              Gắn đơn hàng
            </span>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-red-200 bg-red-50/30 p-5 dark:border-red-900/60 dark:bg-red-950/20">
          <div className="flex items-center justify-between text-destructive">
            <span className="text-xs font-medium">Mới tiếp nhận</span>
            <AlertCircle className="size-4" />
          </div>
          <div className="mt-4 flex items-baseline justify-between">
            <span className="font-serif text-3xl font-bold text-destructive tabular-nums">
              {disputeCounts.open}
            </span>
            <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-destructive dark:bg-red-950/60">
              Cần xử lý ngay
            </span>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-amber-200 bg-amber-50/30 p-5 dark:border-amber-800/60 dark:bg-amber-950/20">
          <div className="flex items-center justify-between text-amber-700 dark:text-amber-300">
            <span className="text-xs font-medium">Đang xem xét</span>
            <Hourglass className="size-4" />
          </div>
          <div className="mt-4 flex items-baseline justify-between">
            <span className="font-serif text-3xl font-bold text-amber-700 dark:text-amber-300 tabular-nums">
              {disputeCounts.reviewing}
            </span>
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
              Đang đối soát
            </span>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-emerald-200 bg-emerald-50/30 p-5 dark:border-emerald-800/60 dark:bg-emerald-950/20">
          <div className="flex items-center justify-between text-primary">
            <span className="text-xs font-medium">Đã giải quyết</span>
            <CheckCircle2 className="size-4" />
          </div>
          <div className="mt-4 flex items-baseline justify-between">
            <span className="font-serif text-3xl font-bold text-primary tabular-nums">
              {disputeCounts.resolved}
            </span>
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-primary dark:bg-emerald-950/60">
              Từ chối: {disputeCounts.rejected}
            </span>
          </div>
        </div>
      </section>

      {/* Bố cục chính 2 cột: Hàng đợi (4 cột) & Không gian thẩm định (8 cột) */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* CỘT TRÁI (4 cột): Hàng đợi khiếu nại gắn đơn */}
        <section className="lg:col-span-4 flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs">
          <div className="space-y-3 border-b border-border p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Inbox className="size-4 text-primary" />
                <h2 className="font-serif text-base font-bold text-foreground">
                  Danh sách khiếu nại
                </h2>
              </div>
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
                {total} vụ việc
              </span>
            </div>

            <div className="flex flex-wrap gap-1 rounded-lg bg-muted p-1 text-xs">
              {DISPUTE_TABS.map((tab) => {
                const active = statusFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => {
                      setStatusFilter(tab.key);
                      setPage(1);
                    }}
                    className={cn(
                      "flex-1 cursor-pointer rounded-md px-2 py-1.5 text-center font-medium transition-colors whitespace-nowrap",
                      active
                        ? "bg-card text-foreground shadow-xs font-semibold"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {isLoading ? (
            <div className="space-y-3 p-4">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-24 animate-pulse rounded-lg bg-muted"
                />
              ))}
            </div>
          ) : isError ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-xs text-destructive">
                Không tải được hàng đợi tranh chấp.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void refetch()}
              >
                <RefreshCw className="size-3.5" />
                Thử lại
              </Button>
            </div>
          ) : items.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Scale className="mx-auto size-8 text-muted-foreground/50" />
              <p className="text-sm font-medium text-foreground">
                Không có vụ tranh chấp nào
              </p>
              <p className="text-xs text-muted-foreground">
                Chưa có khiếu nại gắn đơn hàng trong mục này.
              </p>
            </div>
          ) : (
            <div className="max-h-[720px] divide-y divide-border overflow-y-auto">
              {items.map((item) => {
                const isSelected = item.id === activeReportId;
                return (
                  <article
                    key={item.id}
                    onClick={() => handleSelectDispute(item.id)}
                    className={cn(
                      "cursor-pointer border-l-4 p-4 transition-colors",
                      isSelected
                        ? "border-l-primary bg-primary/5"
                        : "border-l-transparent hover:bg-muted/60",
                      (item.status === "RESOLVED" ||
                        item.status === "REJECTED") &&
                        !isSelected &&
                        "opacity-85",
                    )}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          "font-mono text-xs font-bold tracking-wide",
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
                    {(item.status === "OPEN" || item.status === "REVIEWING") && (
                      <p
                        className={cn(
                          "mt-1 text-xs",
                          item.overdue ? "font-semibold text-destructive" : "text-muted-foreground",
                        )}
                      >
                        {item.overdue ? "Quá hạn cần xử lý từ" : "Hạn xử lý"}{" "}
                        {formatVnDateTime(item.dueAt)}
                      </p>
                    )}
                    {item.booking && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Đơn hàng:{" "}
                        <span className="font-mono font-medium text-foreground">
                          #{item.booking.bookingCode}
                        </span>
                      </p>
                    )}
                    <div className="mt-2.5 flex items-center justify-between border-t border-border pt-2 text-[11px] text-muted-foreground">
                      <span className="truncate">
                        Khách:{" "}
                        <strong className="font-medium text-foreground">
                          {item.reporter.name}
                        </strong>
                      </span>
                      {item.booking && (
                        <span className="shrink-0 font-semibold text-foreground tabular-nums">
                          {formatVnd(item.booking.totalPrice)}
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-border bg-muted/30 px-4 py-2.5 text-xs text-muted-foreground">
              <span className="tabular-nums">
                Trang {page}/{totalPages}
              </span>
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
            </div>
          )}
        </section>

        {/* CỘT PHẢI (8 cột): Không gian thẩm định & ra phán quyết */}
        <section className="lg:col-span-8 space-y-6">
          {!activeReportId ? (
            <div className="rounded-xl border border-border bg-card p-14 text-center text-sm text-muted-foreground">
              Chọn một vụ tranh chấp ở cột bên trái để đối soát ảnh nghiệm thu và ra phán quyết.
            </div>
          ) : isDetailLoading ? (
            <div className="space-y-6">
              <div className="h-48 animate-pulse rounded-xl bg-muted" />
              <div className="h-64 animate-pulse rounded-xl bg-muted" />
              <div className="h-48 animate-pulse rounded-xl bg-muted" />
            </div>
          ) : isDetailError || !detail ? (
            <div className="rounded-xl border border-destructive/30 bg-card p-10 text-center space-y-3">
              <p className="text-sm text-destructive">
                Không tải được hồ sơ tranh chấp.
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
              {/* KHỐI 1: THÔNG TIN VỤ VIỆC & HAI BÊN LIÊN QUAN */}
              <div className="rounded-xl border border-border bg-card p-6 shadow-xs space-y-5">
                <div className="flex flex-col justify-between gap-3 border-b border-border pb-4 sm:flex-row sm:items-start">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-primary/10 px-2.5 py-1 font-mono text-xs font-bold text-primary">
                        #{detail.reportCode}
                      </span>
                      <ReportStatusBadge
                        status={detail.status}
                        audience="admin"
                      />
                      {bookingDetail && (
                        <BookingStatusBadge status={bookingDetail.status} />
                      )}
                      {bookingDetail?.latestPayment && (
                        <PaymentStatusBadge
                          status={bookingDetail.latestPayment.status}
                          cashUnconfirmed={isCashUnconfirmed(bookingDetail)}
                        />
                      )}
                    </div>
                    <h2 className="font-serif text-xl font-bold text-foreground">
                      {detail.reason}
                    </h2>
                  </div>

                  {bookingDetail && (
                    <div className="shrink-0 text-left sm:text-right">
                      <span className="block text-xs text-muted-foreground">
                        Giá trị đơn hàng
                      </span>
                      <span className="font-serif text-xl font-bold text-primary tabular-nums">
                        {formatVnd(bookingDetail.totalPrice)}
                      </span>
                    </div>
                  )}
                </div>

                {/* Đối chiếu 2 bên (Khách hàng vs Nhà cung cấp) */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border border-border bg-muted/40 p-3.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground">
                        <User className="size-4" />
                        Khách hàng gửi báo cáo
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        Nguyên đơn
                      </span>
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        {detail.reporter.name}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {addressText}
                      </p>
                      <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                        {detail.reporter.phone || detail.reporter.email}
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl border border-border bg-muted/40 p-3.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground">
                        <Wrench className="size-4" />
                        Nhà cung cấp thực hiện
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        Bị đơn
                      </span>
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        {detail.provider?.displayName ?? "Nhà cung cấp"}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {bookingDetail?.serviceTitleSnapshot ??
                          detail.provider?.primaryServiceTitle ??
                          "Dịch vụ trên Servigo"}
                      </p>
                      <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                        {detail.provider?.phone || "Chưa cập nhật SĐT"}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Mô tả chi tiết khiếu nại từ khách */}
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Nội dung phản ánh chi tiết từ khách hàng:
                  </span>
                  <div className="rounded-lg border border-red-200/80 bg-red-50/60 p-3.5 text-xs sm:text-sm leading-relaxed text-foreground whitespace-pre-line dark:border-red-900/60 dark:bg-red-950/30">
                    {detail.description || "Không có mô tả bổ sung."}
                  </div>
                </div>
              </div>

              {/* KHỐI 2: ĐỐI CHIẾU HÌNH ẢNH HIỆN TRƯỜNG (ẢNH KHÁCH vs BEFORE / AFTER CỦA NCC) */}
              <div className="rounded-xl border border-border bg-card p-6 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                  <div className="flex items-center gap-2">
                    <Columns3 className="size-5 text-primary" />
                    <h3 className="font-serif text-[17px] font-bold text-foreground">
                      Đối chiếu hình ảnh hiện trường
                    </h3>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {canUseSlider && (
                      <div className="inline-flex rounded-lg border border-border bg-muted p-0.5 text-xs">
                        <button
                          type="button"
                          onClick={() => setCompareMode("grid")}
                          className={cn(
                            "inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 font-medium transition",
                            compareMode === "grid"
                              ? "bg-card text-foreground shadow-xs"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          <Columns3 className="size-3.5" />
                          <span>3 cột</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setCompareMode("slider")}
                          className={cn(
                            "inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 font-medium transition",
                            compareMode === "slider"
                              ? "bg-card text-foreground shadow-xs"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          <SlidersHorizontal className="size-3.5" />
                          <span>Thanh trượt</span>
                        </button>
                      </div>
                    )}
                    <span className="rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">
                      Bằng chứng thực tế
                    </span>
                  </div>
                </div>

                {compareMode === "slider" && canUseSlider ? (
                  <BeforeAfterSlider
                    before={beforePhotos}
                    after={afterPhotos}
                  />
                ) : (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    <EvidencePhotoColumn
                      title="Ảnh hiện trạng (Khách)"
                      badgeText="Khách gửi"
                      badgeClass="bg-destructive text-destructive-foreground"
                      borderClass="border-red-200 dark:border-red-900/60"
                      titleClass="text-destructive"
                      photos={initialPhotos}
                      emptyText="Khách không đính kèm ảnh ban đầu"
                      onOpenLightbox={(url, caption) =>
                        setLightbox({ url, caption })
                      }
                    />

                    <EvidencePhotoColumn
                      title="TRƯỚC KHI SỬA (NCC)"
                      badgeText="TRƯỚC KHI SỬA"
                      badgeClass="bg-slate-800 text-white"
                      borderClass="border-border"
                      titleClass="text-muted-foreground"
                      photos={beforePhotos}
                      emptyText="Chưa có ảnh trước khi sửa"
                      onOpenLightbox={(url, caption) =>
                        setLightbox({ url, caption })
                      }
                    />

                    <EvidencePhotoColumn
                      title="SAU KHI SỬA (NCC)"
                      badgeText="SAU KHI SỬA"
                      badgeClass="bg-primary text-primary-foreground"
                      borderClass="border-emerald-200 dark:border-emerald-800/60"
                      titleClass="text-primary"
                      photos={afterPhotos}
                      emptyText="Chưa có ảnh sau khi sửa"
                      onOpenLightbox={(url, caption) =>
                        setLightbox({ url, caption })
                      }
                    />
                  </div>
                )}

                {/* Bảng vật tư phát sinh & Ghi chú bàn giao của thợ (hỗ trợ đối soát sai lệch giá) */}
                {extraMaterials.length > 0 && (
                  <div className="border-t border-border pt-4 space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold text-foreground">
                      <span>Vật tư phát sinh thợ đã kê khai</span>
                      <span className="text-primary tabular-nums">
                        +{formatVnd(extraMaterialsTotal)}
                      </span>
                    </div>
                    <div className="overflow-x-auto rounded-lg border border-border">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-muted/50 text-muted-foreground">
                          <tr>
                            <th className="px-3 py-2 font-semibold">Vật tư</th>
                            <th className="px-3 py-2 text-right font-semibold">
                              SL
                            </th>
                            <th className="px-3 py-2 text-right font-semibold">
                              Đơn giá
                            </th>
                            <th className="px-3 py-2 text-right font-semibold">
                              Thành tiền
                            </th>
                            <th className="px-3 py-2 font-semibold">Lý do</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {extraMaterials.map((item, idx) => (
                            <tr key={`${item.name}-${idx}`}>
                              <td className="px-3 py-2 font-medium text-foreground">
                                {item.name}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums">
                                {item.quantity}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums">
                                {formatVnd(item.unitPrice)}
                              </td>
                              <td className="px-3 py-2 text-right font-semibold text-foreground tabular-nums">
                                {formatVnd(
                                  Math.round(
                                    Number(item.quantity) *
                                      Number(item.unitPrice),
                                  ),
                                )}
                              </td>
                              <td className="px-3 py-2 text-muted-foreground">
                                {item.reason}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {inspection?.fieldNote && (
                  <div className="border-t border-border pt-3 text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">
                      Ghi chú bàn giao của NCC:{" "}
                    </span>
                    <span>{inspection.fieldNote}</span>
                  </div>
                )}
              </div>

              {/* KHỐI 3: NHẬT KÝ CHUYỂN TRẠNG THÁI ĐƠN HÀNG (booking_status_history) */}
              {bookingDetail && (
                <div className="rounded-xl border border-border bg-card p-6 shadow-xs space-y-4">
                  <div className="flex items-center justify-between border-b border-border pb-3">
                    <div className="flex items-center gap-2">
                      <History className="size-5 text-primary" />
                      <h3 className="font-serif text-[17px] font-bold text-foreground">
                        Nhật ký chuyển trạng thái đơn hàng
                      </h3>
                    </div>
                    <span className="font-mono text-xs font-medium text-muted-foreground">
                      Mã đơn: #{bookingDetail.bookingCode}
                    </span>
                  </div>

                  <ol className="relative space-y-4 pl-6 before:absolute before:top-2 before:bottom-2 before:left-2 before:w-0.5 before:bg-border">
                    {bookingDetail.statusHistories.map((event) => (
                      <li key={event.id} className="relative">
                        <span
                          className={cn(
                            "absolute -left-6 top-1.5 size-2.5 rounded-full ring-4 ring-card",
                            event.newStatus === "CANCELLED" ||
                              event.newStatus === "REJECTED"
                              ? "bg-destructive"
                              : event.newStatus === "COMPLETED"
                                ? "bg-emerald-500"
                                : "bg-primary",
                          )}
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <BookingStatusBadge status={event.newStatus} />
                          <span className="text-[11px] text-muted-foreground tabular-nums">
                            {formatVnDateTime(event.createdAt)}
                          </span>
                        </div>
                        {event.reason && (
                          <p className="mt-1 text-xs text-muted-foreground">
                            {event.reason}
                            {event.changedByName
                              ? ` — ${event.changedByName}`
                              : ""}
                          </p>
                        )}
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {/* KHỐI 4: PHÁN QUYẾT XỬ LÝ CỦA QUẢN TRỊ VIÊN (S30.1 & S30.2) */}
              <div className="rounded-xl border border-primary/30 bg-card p-6 shadow-xs space-y-5">
                <div className="flex items-center gap-2.5 border-b border-border pb-3">
                  <ShieldCheck className="size-5 text-primary" />
                  <div>
                    <h3 className="font-serif text-lg font-bold text-foreground">
                      Phán quyết xử lý của Quản trị viên
                    </h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Đối chiếu ảnh thực tế và nhập ghi chú kết luận xử lý nội bộ trước khi chốt phán quyết chính thức.
                    </p>
                  </div>
                </div>

                {detail.status === "OPEN" ? (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
                      Vụ tranh chấp đang ở trạng thái{" "}
                      <strong className="text-foreground">Mới tiếp nhận</strong>.
                      Nhận xem xét để khóa xử lý trước khi ra phán quyết cuối cùng.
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
                      <span>Nhận xem xét tranh chấp</span>
                    </Button>
                  </div>
                ) : detail.status === "REVIEWING" ? (
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="dispute-resolution-note"
                        className="block text-xs font-semibold text-foreground"
                      >
                        Ghi chú kết luận xử lý nội bộ của Quản trị viên{" "}
                        <span className="text-destructive">*</span>
                      </label>
                      <textarea
                        id="dispute-resolution-note"
                        rows={3}
                        maxLength={2000}
                        value={resolutionNote}
                        onChange={(e) => {
                          setResolutionNote(e.target.value);
                          if (noteError) setNoteError(null);
                        }}
                        placeholder="Ví dụ: Đã đối soát ảnh hiện trường. Xác nhận lỗi thi công của nhà cung cấp / hoặc NCC đã hoàn thành đúng hạng mục..."
                        className={cn(
                          "w-full rounded-lg border bg-background p-3 text-xs sm:text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none",
                          noteError ? "border-destructive" : "border-input",
                        )}
                      />
                      {noteError && (
                        <p className="text-xs font-medium text-destructive">
                          {noteError}
                        </p>
                      )}
                    </div>

                    {refundBlockReason && (
                      <div className="flex items-start gap-2 rounded-xl border border-amber-300/70 bg-amber-50/80 p-3 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
                        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                        <span>{refundBlockReason}</span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        disabled={isResolving}
                        onClick={() => handleRequestVerdict("KEEP_FOR_PROVIDER")}
                        className="min-h-[48px] rounded-xl text-xs sm:text-sm font-semibold gap-2"
                      >
                        <BadgeCheck className="size-4 text-primary" />
                        <span>Bác bỏ khiếu nại</span>
                      </Button>

                      <Button
                        type="button"
                        size="lg"
                        disabled={isResolving || Boolean(refundBlockReason)}
                        onClick={() => handleRequestVerdict("REFUND_CUSTOMER")}
                        className="min-h-[48px] rounded-xl text-xs sm:text-sm font-semibold gap-2"
                      >
                        <Undo2 className="size-4" />
                        <span>Hủy đơn &amp; Hoàn tiền cho Khách hàng</span>
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div
                    className={cn(
                      "rounded-xl border p-4 space-y-2 text-xs",
                      detail.status === "RESOLVED"
                        ? "border-emerald-200 bg-emerald-50/70 text-primary dark:border-emerald-800/60 dark:bg-emerald-950/30"
                        : "border-border bg-muted/40 text-foreground",
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-bold">
                        <CheckCircle2 className="size-4" />
                        <span>
                          {detail.status === "RESOLVED"
                            ? "Đã chấp nhận khiếu nại & xử lý"
                            : "Đã bác bỏ khiếu nại"}
                        </span>
                      </div>
                      <span className="text-muted-foreground tabular-nums">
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
            </>
          )}
        </section>
      </div>

      {/* Dialog xác nhận phán quyết */}
      {(() => {
        const isAlreadyClosed =
          detail?.status === "RESOLVED" || detail?.status === "REJECTED";
        const isRefundNowBlocked =
          confirmAction === "REFUND_CUSTOMER" && Boolean(refundBlockReason);
        const isActionStale = !detail || isAlreadyClosed || isRefundNowBlocked;

        return (
          <Dialog
            open={Boolean(confirmAction)}
            onOpenChange={(open) => {
              if (!open && !isResolving) setConfirmAction(null);
            }}
          >
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>
                  {confirmAction === "REFUND_CUSTOMER"
                    ? "Xác nhận Hủy đơn & Hoàn tiền cho Khách?"
                    : "Xác nhận bác bỏ khiếu nại?"}
                </DialogTitle>
                <DialogDescription>
                  {confirmAction === "REFUND_CUSTOMER"
                    ? `Đơn #${bookingDetail?.bookingCode ?? ""} sẽ chuyển trạng thái sang Đã hủy (CANCELLED) và giao dịch thanh toán sẽ được cập nhật Hoàn tiền trên hệ thống (không tự động chuyển khoản ngân hàng).`
                    : `Khiếu nại #${detail?.reportCode ?? ""} sẽ chuyển sang Từ chối, đơn #${bookingDetail?.bookingCode ?? ""} giữ nguyên trạng thái hoàn thành và thanh toán cho nhà cung cấp.`}
                </DialogDescription>
              </DialogHeader>
              {isActionStale && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-400/60 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200"
                >
                  {isAlreadyClosed
                    ? "Khiếu nại này vừa được Admin khác xử lý xong, nên thao tác này không còn hiệu lực."
                    : (refundBlockReason ??
                      "Trạng thái khiếu nại vừa thay đổi, thao tác này không còn hiệu lực.")}
                </div>
              )}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isResolving}
                  onClick={() => setConfirmAction(null)}
                  className="min-h-[44px]"
                >
                  Quay lại
                </Button>
                <Button
                  type="button"
                  variant={
                    confirmAction === "REFUND_CUSTOMER"
                      ? "destructive"
                      : "default"
                  }
                  disabled={isResolving || isActionStale}
                  onClick={handleExecuteVerdict}
                  className="min-h-[44px] gap-2"
                >
                  {isResolving ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Đang xử lý...
                    </>
                  ) : confirmAction === "KEEP_FOR_PROVIDER" ? (
                    "Bác bỏ khiếu nại"
                  ) : (
                    "Xác nhận phán quyết"
                  )}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        );
      })()}

      <ChatImageLightbox
        imageUrl={lightbox?.url ?? null}
        caption={lightbox?.caption}
        onClose={() => setLightbox(null)}
      />
    </div>
  );
}

function EvidencePhotoColumn({
  title,
  badgeText,
  badgeClass,
  borderClass,
  titleClass,
  photos,
  emptyText,
  onOpenLightbox,
}: {
  title: string;
  badgeText: string;
  badgeClass: string;
  borderClass: string;
  titleClass: string;
  photos: InspectionPhoto[];
  emptyText: string;
  onOpenLightbox: (url: string, caption?: string) => void;
}) {
  const validPhotos = photos.filter((p) => Boolean(p.url));
  const primary = validPhotos[0];

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className={cn("font-semibold", titleClass)}>{title}</span>
        {primary?.capturedAt && (
          <span className="text-[11px] text-muted-foreground tabular-nums">
            {formatVnDateTime(primary.capturedAt)}
          </span>
        )}
      </div>

      {primary ? (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => onOpenLightbox(primary.url, primary.caption || title)}
            className={cn(
              "group relative block aspect-[4/3] w-full cursor-pointer overflow-hidden rounded-lg border bg-muted",
              borderClass,
            )}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={primary.url}
              alt={primary.caption || title}
              className="size-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
            <span
              className={cn(
                "absolute top-2 left-2 rounded px-2 py-0.5 text-[10px] font-bold",
                badgeClass,
              )}
            >
              {badgeText}
            </span>
            <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-medium text-white">
              <ZoomIn className="size-3" />
              Phóng to
            </span>
          </button>

          {validPhotos.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {validPhotos.slice(1).map((extra, idx) => (
                <button
                  key={`${extra.url}-${idx}`}
                  type="button"
                  onClick={() =>
                    onOpenLightbox(
                      extra.url,
                      extra.caption || `${title} #${idx + 2}`,
                    )
                  }
                  className="size-12 cursor-pointer overflow-hidden rounded-md border border-border bg-muted"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={extra.url}
                    alt={`${title} ${idx + 2}`}
                    className="size-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}

          {primary.caption && (
            <p className="text-[11px] leading-normal text-muted-foreground">
              {primary.caption}
            </p>
          )}
        </div>
      ) : (
        <div
          className={cn(
            "flex aspect-[4/3] items-center justify-center rounded-lg border border-dashed bg-muted/30 p-4 text-center text-xs text-muted-foreground",
            borderClass,
          )}
        >
          {emptyText}
        </div>
      )}
    </div>
  );
}

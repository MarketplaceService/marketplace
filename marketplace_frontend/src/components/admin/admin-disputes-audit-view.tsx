"use client";

import { SummaryCount } from "./summary-count";
import { StatusLabel } from "@/components/ui/status-label";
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
  AlertTriangle,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Columns3,
  History,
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
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-8 sm:py-8">
      {/* Page Title (screen11) */}
      <div className="space-y-1">
        <h1 className="font-serif text-2xl font-semibold text-foreground sm:text-3xl">
          Tranh chấp và khiếu nại
        </h1>
        <p className="text-sm text-muted-foreground">
          Đối chiếu ảnh hiện trạng, ảnh trước và sau thi công, vật tư phát sinh và nhật ký đơn trước khi chốt phán quyết.
        </p>
      </div>

      {/* 4 Thẻ thống kê nhanh (screen11) */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryCount label="Khiếu nại về đơn hàng" value={disputeCounts.all} />
        <SummaryCount label="Mới tiếp nhận" value={disputeCounts.open} />
        <SummaryCount label="Đang xem xét" value={disputeCounts.reviewing} />
        <SummaryCount
          label="Đã giải quyết"
          value={disputeCounts.resolved}
          detail={`Đã từ chối ${disputeCounts.rejected}`}
        />
      </section>

      {/* Bố cục chính 2 cột: Hàng đợi (4 cột) & Không gian thẩm định (8 cột) */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* CỘT TRÁI (4 cột): Hàng đợi khiếu nại gắn đơn */}
        <section className="flex flex-col overflow-hidden rounded-[10px] border border-border bg-card lg:col-span-4">
          <div className="space-y-3 border-b border-border p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Inbox className="size-4 text-muted-foreground" />
                <h2 className="font-serif text-base font-semibold text-foreground">
                  Danh sách khiếu nại
                </h2>
              </div>
              <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-xs font-medium text-muted-foreground tabular-nums">
                {total} vụ việc
              </span>
            </div>

            <div className="flex flex-wrap gap-1 rounded-md border border-border bg-muted/60 p-0.5 text-xs">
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
                      "flex-1 cursor-pointer rounded-md px-2 py-1.5 text-center font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? "bg-card font-semibold text-primary"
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
                  className="h-24 animate-pulse rounded-md bg-muted"
                />
              ))}
            </div>
          ) : isError ? (
            <div className="space-y-3 p-8 text-center">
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
            <div className="space-y-2 p-10 text-center">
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
                      "cursor-pointer border-l-[3px] p-4 transition-colors",
                      isSelected
                        ? "border-l-primary bg-accent/60"
                        : "border-l-transparent hover:bg-muted/50",
                      (item.status === "RESOLVED" ||
                        item.status === "REJECTED") &&
                        !isSelected &&
                        "opacity-85",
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
                        <span className="font-mono font-medium text-foreground tabular-nums">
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
                        <span className="shrink-0 font-mono font-semibold text-foreground tabular-nums">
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
              <span className="font-mono tabular-nums">
                Trang {page}/{totalPages}
              </span>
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
            </div>
          )}
        </section>

        {/* CỘT PHẢI (8 cột): Không gian thẩm định & ra phán quyết */}
        <section className="space-y-6 lg:col-span-8">
          {!activeReportId ? (
            <div className="rounded-[10px] border border-border bg-card p-14 text-center text-sm text-muted-foreground">
              Chọn một vụ tranh chấp ở cột bên trái để đối soát ảnh nghiệm thu và ra phán quyết.
            </div>
          ) : isDetailLoading ? (
            <div className="space-y-6">
              <div className="h-48 animate-pulse rounded-[10px] bg-muted" />
              <div className="h-64 animate-pulse rounded-[10px] bg-muted" />
              <div className="h-48 animate-pulse rounded-[10px] bg-muted" />
            </div>
          ) : isDetailError || !detail ? (
            <div className="space-y-3 rounded-[10px] border border-destructive/30 bg-destructive-subtle/40 p-10 text-center">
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
              <div className="space-y-5 rounded-[10px] border border-border bg-card p-5 sm:p-6">
                <div className="flex flex-col justify-between gap-3 border-b border-border pb-4 sm:flex-row sm:items-start">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-accent px-2.5 py-1 font-mono text-xs font-semibold text-accent-foreground tabular-nums">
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
                    <h2 className="font-serif text-xl font-semibold text-foreground">
                      {detail.reason}
                    </h2>
                  </div>

                  {bookingDetail && (
                    <div className="shrink-0 text-left sm:text-right">
                      <span className="block text-xs text-muted-foreground">
                        Giá trị đơn hàng
                      </span>
                      <span className="font-mono text-xl font-semibold text-primary tabular-nums">
                        {formatVnd(bookingDetail.totalPrice)}
                      </span>
                    </div>
                  )}
                </div>

                {/* Đối chiếu 2 bên (Khách hàng vs Nhà cung cấp) */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-2 rounded-md bg-muted/55 p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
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
                      <p className="mt-0.5 font-mono text-xs text-muted-foreground tabular-nums">
                        {detail.reporter.phone || detail.reporter.email}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2 rounded-md bg-muted/55 p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                        <Wrench className="size-4" />
                        Thợ thực hiện
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        Bị đơn
                      </span>
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        {detail.provider?.displayName ?? "Thợ"}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {bookingDetail?.serviceTitleSnapshot ??
                          detail.provider?.primaryServiceTitle ??
                          "Dịch vụ trên Servigo"}
                      </p>
                      <p className="mt-0.5 font-mono text-xs text-muted-foreground tabular-nums">
                        {detail.provider?.phone || "Chưa cập nhật SĐT"}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Mô tả chi tiết khiếu nại từ khách */}
                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-muted-foreground">
                    Nội dung phản ánh chi tiết từ khách hàng
                  </span>
                  <div className="rounded-md bg-muted/55 p-3.5 text-xs leading-relaxed whitespace-pre-line text-foreground sm:text-sm">
                    {detail.description || "Không có mô tả bổ sung."}
                  </div>
                </div>
              </div>

              {/* KHỐI 2: ĐỐI CHIẾU HÌNH ẢNH HIỆN TRƯỜNG (ẢNH KHÁCH vs BEFORE / AFTER CỦA NCC) */}
              <div className="space-y-4 rounded-[10px] border border-border bg-card p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                  <div className="flex items-center gap-2">
                    <Columns3 className="size-5 text-muted-foreground" />
                    <h3 className="font-serif text-lg font-semibold text-foreground">
                      Đối chiếu hình ảnh hiện trường
                    </h3>
                  </div>

                  <div className="flex items-center gap-2">
                    {canUseSlider && (
                      <div className="inline-flex rounded-md border border-border bg-muted/60 p-0.5 text-xs">
                        <button
                          type="button"
                          onClick={() => setCompareMode("grid")}
                          className={cn(
                            "inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            compareMode === "grid"
                              ? "bg-card text-primary"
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
                            "inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            compareMode === "slider"
                              ? "bg-card text-primary"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          <SlidersHorizontal className="size-3.5" />
                          <span>Thanh trượt</span>
                        </button>
                      </div>
                    )}
                    <span className="rounded-md bg-muted px-2.5 py-1 text-xs text-muted-foreground">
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
                      borderClass="border-destructive/30"
                      titleClass="text-destructive"
                      photos={initialPhotos}
                      emptyText="Khách không đính kèm ảnh ban đầu"
                      onOpenLightbox={(url, caption) =>
                        setLightbox({ url, caption })
                      }
                    />

                    <EvidencePhotoColumn
                      title="Trước khi sửa (NCC)"
                      badgeText="Trước khi sửa"
                      badgeClass="bg-band text-band-foreground"
                      borderClass="border-border"
                      titleClass="text-foreground"
                      photos={beforePhotos}
                      emptyText="Chưa có ảnh trước khi sửa"
                      onOpenLightbox={(url, caption) =>
                        setLightbox({ url, caption })
                      }
                    />

                    <EvidencePhotoColumn
                      title="Sau khi sửa (NCC)"
                      badgeText="Sau khi sửa"
                      badgeClass="bg-primary text-primary-foreground"
                      borderClass="border-primary/30"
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
                  <div className="space-y-2 border-t border-border pt-4">
                    <div className="flex items-center justify-between text-xs font-semibold text-foreground">
                      <span>Vật tư phát sinh thợ đã kê khai</span>
                      <span className="font-mono text-foreground tabular-nums">
                        +{formatVnd(extraMaterialsTotal)}
                      </span>
                    </div>
                    <div className="overflow-x-auto rounded-md border border-border">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-muted/60 text-muted-foreground">
                          <tr>
                            <th className="px-3 py-2 font-medium">Vật tư</th>
                            <th className="px-3 py-2 text-right font-medium">
                              SL
                            </th>
                            <th className="px-3 py-2 text-right font-medium">
                              Đơn giá
                            </th>
                            <th className="px-3 py-2 text-right font-medium">
                              Thành tiền
                            </th>
                            <th className="px-3 py-2 font-medium">Lý do</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {extraMaterials.map((item, idx) => (
                            <tr key={`${item.name}-${idx}`}>
                              <td className="px-3 py-2 font-medium text-foreground">
                                {item.name}
                              </td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums">
                                {item.quantity}
                              </td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums">
                                {formatVnd(item.unitPrice)}
                              </td>
                              <td className="px-3 py-2 text-right font-mono font-semibold text-foreground tabular-nums">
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
                <div className="space-y-4 rounded-[10px] border border-border bg-card p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                    <div className="flex items-center gap-2">
                      <History className="size-5 text-muted-foreground" />
                      <h3 className="font-serif text-lg font-semibold text-foreground">
                        Nhật ký chuyển trạng thái đơn hàng
                      </h3>
                    </div>
                    <span className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
                      Mã đơn: #{bookingDetail.bookingCode}
                    </span>
                  </div>

                  <ol className="relative space-y-4 pl-6 before:absolute before:top-2 before:bottom-2 before:left-[5px] before:w-px before:bg-border">
                    {bookingDetail.statusHistories.map((event) => (
                      <li key={event.id} className="relative">
                        <span
                          className={cn(
                            "absolute top-1.5 -left-[22px] size-2.5 rounded-[2px]",
                            event.newStatus === "CANCELLED" ||
                              event.newStatus === "REJECTED"
                              ? "bg-destructive"
                              : event.newStatus === "COMPLETED"
                                ? "bg-success"
                                : "bg-primary",
                          )}
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <BookingStatusBadge status={event.newStatus} />
                          <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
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
              <div className="space-y-5 rounded-[10px] border border-border bg-card p-5 sm:p-6">
                <div className="flex items-start gap-2.5 border-b border-border pb-3">
                  <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" />
                  <div>
                    <h3 className="font-serif text-lg font-semibold text-foreground">
                      Phán quyết xử lý của Quản trị viên
                    </h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Đối chiếu ảnh thực tế và nhập ghi chú kết luận xử lý nội bộ trước khi chốt phán quyết chính thức.
                    </p>
                  </div>
                </div>

                {detail.status === "OPEN" ? (
                  <div className="space-y-4">
                    <div className="rounded-md bg-muted/55 p-4 text-sm text-muted-foreground">
                      Vụ tranh chấp đang ở trạng thái{" "}
                      <strong className="text-foreground">Mới tiếp nhận</strong>.
                      Nhận xem xét để khóa xử lý trước khi ra phán quyết cuối cùng.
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
                        placeholder="Ví dụ: Đã đối soát ảnh hiện trường. Xác nhận lỗi thi công của thợ / hoặc NCC đã hoàn thành đúng hạng mục…"
                        className={cn(
                          "w-full rounded-md border bg-background p-3 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm",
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
                      <div className="flex items-start gap-2 rounded-md bg-warning-subtle p-3 text-xs text-warning">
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
                        className="min-h-11 gap-2 rounded-md text-xs font-semibold sm:text-sm"
                      >
                        <BadgeCheck className="size-4 text-muted-foreground" />
                        <span>Bác bỏ khiếu nại</span>
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        disabled={isResolving || Boolean(refundBlockReason)}
                        onClick={() => handleRequestVerdict("REFUND_CUSTOMER")}
                        className="min-h-11 gap-2 rounded-md border-destructive/40 text-xs font-semibold text-destructive hover:bg-destructive-subtle hover:text-destructive sm:text-sm"
                      >
                        <Undo2 className="size-4" />
                        <span>Hủy đơn và hoàn tiền cho khách</span>
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2 border-t border-border pt-4 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <StatusLabel tone={detail.status === "RESOLVED" ? "success" : "neutral"}>
                        {detail.status === "RESOLVED" ? "Đã chấp nhận và xử lý khiếu nại" : "Đã bác bỏ khiếu nại"}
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
                <DialogTitle className="font-serif text-lg">
                  {confirmAction === "REFUND_CUSTOMER"
                    ? "Xác nhận hủy đơn và hoàn tiền cho khách?"
                    : "Xác nhận bác bỏ khiếu nại?"}
                </DialogTitle>
                <DialogDescription>
                  {confirmAction === "REFUND_CUSTOMER"
                    ? `Đơn #${bookingDetail?.bookingCode ?? ""} sẽ chuyển trạng thái sang Đã hủy (CANCELLED) và giao dịch thanh toán sẽ được cập nhật Hoàn tiền trên hệ thống (không tự động chuyển khoản ngân hàng).`
                    : `Khiếu nại #${detail?.reportCode ?? ""} sẽ chuyển sang Từ chối, đơn #${bookingDetail?.bookingCode ?? ""} được giữ cho nhà cung cấp và không hoàn tiền.`}
                </DialogDescription>
              </DialogHeader>
              {isActionStale && (
                <div
                  role="alert"
                  className="rounded-md border border-warning/30 bg-warning-subtle p-3 text-xs text-warning"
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
                  className="min-h-10 rounded-md"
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
                  className="min-h-10 gap-2 rounded-md"
                >
                  {isResolving ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Đang xử lý…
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
          <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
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
              "group relative block aspect-[4/3] w-full cursor-pointer overflow-hidden rounded-md border bg-muted transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              borderClass,
            )}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={primary.url}
              alt={primary.caption || title}
              className="size-full object-cover"
            />
            <span
              className={cn(
                "absolute top-2 left-2 rounded-md px-2 py-0.5 text-[10px] font-semibold",
                badgeClass,
              )}
            >
              {badgeText}
            </span>
            <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-band/85 px-1.5 py-0.5 text-[10px] font-medium text-band-foreground">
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

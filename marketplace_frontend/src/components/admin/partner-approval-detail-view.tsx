"use client";

import { VerificationStatus } from "./verification-status";
import { StatusLabel } from "@/components/ui/status-label";
import { useCurrentUser } from "@/hooks/use-auth";
import {
  useAdminApproveProvider,
  useAdminProviderDetail,
  useAdminRejectProvider,
} from "@/hooks/use-provider";
import {
  AlertCircle,
  BadgeCheck,
  FileCheck2,
  FileText,
  Loader2,
  MapPin,
  RefreshCw,
  User,
  X,
  XCircle,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import { toast } from "sonner";

const ServiceAreaMapPicker = dynamic(
  () => import("../provider/service-area-map-picker"),
  {
    ssr: false,
    loading: () => (
      <div className="h-64 w-full animate-pulse rounded-xl bg-muted" />
    ),
  },
);

const PRICE_UNIT_LABELS: Record<string, string> = {
  FIXED: "Trọn gói",
  HOURLY: "Theo giờ",
  FROM: "Từ mức giá",
};

const isPdfDocument = (url?: string | null) =>
  Boolean(url && (url.startsWith("data:application/pdf") || /\.pdf(\?|$)/i.test(url)));

interface PartnerApprovalDetailViewProps {
  providerId: string;
  onClose?: () => void;
  isModal?: boolean;
}

export function PartnerApprovalDetailView({
  providerId,
  onClose,
  isModal = false,
}: PartnerApprovalDetailViewProps) {
  const { data: profile, isLoading } = useAdminProviderDetail(providerId);
  const approveMutation = useAdminApproveProvider();
  const rejectMutation = useAdminRejectProvider();
  const { data: currentUser } = useCurrentUser();

  const [showRejectBox, setShowRejectBox] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [previewDocUrl, setPreviewDocUrl] = useState<string | null>(null);
  const rejectBoxRef = useRef<HTMLDivElement>(null);

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-28 text-muted-foreground gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <span className="text-xs font-medium">Đang tải chi tiết hồ sơ...</span>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="space-y-3 py-20 text-center text-muted-foreground">
        <AlertCircle className="mx-auto h-10 w-10 text-warning" />
        <p className="text-sm font-semibold text-foreground">
          Không tìm thấy hồ sơ thợ
        </p>
        {isModal && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-border px-4 py-1.5 text-xs font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Đóng
          </button>
        )}
      </div>
    );
  }

  const isPending = profile.verificationStatus === "PENDING";
  const isApproved = profile.verificationStatus === "APPROVED";
  const isRejected = profile.verificationStatus === "REJECTED";

  const adminName = currentUser?.name || "Quản trị viên";
  const adminCode = currentUser?.id
    ? `#SV-ADM-${currentUser.id.slice(0, 4).toUpperCase()}`
    : "#SV-ADM-01";

  const handleApprove = () => {
    approveMutation.mutate(providerId, {
      onSuccess: () => {
        setShowRejectBox(false);
      },
    });
  };

  const handleReject = () => {
    if (!rejectReason.trim()) {
      toast.error("Vui lòng nhập lý do từ chối hồ sơ!");
      return;
    }
    rejectMutation.mutate(
      { id: providerId, reason: rejectReason.trim() },
      {
        onSuccess: () => {
          setShowRejectBox(false);
          setRejectReason("");
        },
      },
    );
  };

  const handleToggleRejectBox = (open: boolean) => {
    setShowRejectBox(open);
    if (open) {
      setTimeout(() => {
        rejectBoxRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "nearest",
        });
      }, 80);
    }
  };

  const serviceArea = profile.serviceAreas?.[0] ?? {
    centerLatitude: 10.8456,
    centerLongitude: 106.7719,
    radiusKm: 7.0,
    areaName: "Vùng trung tâm Quận 9, TP.HCM",
    isActive: true,
  };
  const registeredServices = profile.services ?? [];

  const docItems = [
    {
      title: "1. CCCD / CMND Mặt trước",
      tag: "Mặt trước CCCD",
      type: "ID_CARD_FRONT",
      baseName: "cccd_mat_truoc",
    },
    {
      title: "2. CCCD / CMND Mặt sau",
      tag: "Mặt sau CCCD",
      type: "ID_CARD_BACK",
      baseName: "cccd_mat_sau",
    },
    {
      title: "3. Chứng chỉ nghề / Bằng cấp chuyên môn",
      tag: "Chứng chỉ nghề",
      type: "CERTIFICATE",
      baseName: "chung_chi_nghe",
    },
    {
      title: "4. Ảnh chân dung & Dụng cụ tác nghiệp",
      tag: "Ảnh dụng cụ",
      type: "TOOLKIT_PHOTO",
      baseName: "anh_dung_cu",
    },
  ];

  return (
    <div
      className={
        isModal
          ? "flex w-full flex-col rounded-xl bg-card text-foreground wrap-anywhere"
          : "flex w-full flex-col overflow-hidden rounded-[10px] border border-border bg-card text-foreground wrap-anywhere"
      }
    >
      {/* ========================================================================= */}
      {/* 1. HEADER                                                                 */}
      {/* ========================================================================= */}
      <div className="flex items-start justify-between gap-3 border-b border-border bg-card p-4 sm:px-6 sm:py-5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="relative shrink-0">
            <div className="flex size-10 items-center justify-center overflow-hidden rounded-full border border-border bg-accent text-lg font-semibold text-accent-foreground sm:size-14">
              {profile.user?.image ? (
                <img
                  src={profile.user.image}
                  alt={profile.displayName}
                  className="h-full w-full object-cover"
                />
              ) : (
                profile.displayName ? profile.displayName[0].toUpperCase() : "P"
              )}
            </div>
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-serif text-xl font-semibold text-foreground">
                {profile.displayName}
              </h2>

              <VerificationStatus status={profile.verificationStatus} />
            </div>

            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span>
                Họ tên:{" "}
                <strong className="font-semibold text-foreground">
                  {profile.user?.name || "Thợ"}
                </strong>
              </span>
              <span className="border-l border-border pl-3">
                {profile.user?.email || "chưa cập nhật"}
              </span>
              <span className="border-l border-border pl-3 font-mono text-muted-foreground tabular-nums">
                #{profile.id.slice(0, 8)}
              </span>
            </p>
          </div>
        </div>

        {isModal && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Đóng hồ sơ"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* ========================================================================= */}
      {/* 2. BODY SCROLLABLE AREA                                                   */}
      {/* ========================================================================= */}
      <div
        className={`divide-y divide-border bg-card ${
          isModal ? "sm:max-h-[calc(92dvh-16rem)] sm:overflow-y-auto" : ""
        }`}
      >
        {/* PHẦN 1: THÔNG TIN HỒ SƠ & NGÀNH NGHỀ */}
        <section className="space-y-4 p-4 sm:p-6">
          <div className="flex items-center gap-2">
            <User className="h-4 w-4 text-muted-foreground" />
            <h3 className="font-serif text-base font-semibold text-foreground">
              Thông tin hồ sơ và ngành nghề đăng ký
            </h3>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-md bg-muted/55 p-3">
              <span className="text-xs font-medium text-muted-foreground">
                Số điện thoại nhận việc
              </span>
              <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-foreground">
                {profile.phone || "0908 123 456"}
              </p>
            </div>
            <div className="rounded-md bg-muted/55 p-3">
              <span className="text-xs font-medium text-muted-foreground">
                Kinh nghiệm làm việc
              </span>
              <p className="mt-0.5 text-sm font-semibold text-foreground">
                <span className="font-mono tabular-nums">{profile.experienceYears ?? 0}</span>{" "}
                năm kinh nghiệm
              </p>
            </div>
            <div className="rounded-md bg-muted/55 p-3">
              <span className="text-xs font-medium text-muted-foreground">
                Ngành nghề chính
              </span>
              <p className="mt-0.5 text-sm font-semibold text-foreground">
                {profile.categoryName || profile.categoryId || "Chưa cập nhật"}
              </p>
            </div>
          </div>

          {/* Các dịch vụ đăng ký */}
          <div className="rounded-md bg-muted/40 p-3.5 text-sm">
            <span className="text-xs font-semibold text-primary">
              Dịch vụ đăng ký (
              <span className="font-mono tabular-nums">{registeredServices.length}</span>)
            </span>
            {registeredServices.length === 0 ? (
              <p className="mt-1 text-xs font-medium text-foreground">
                Chưa thiết lập dịch vụ riêng (hệ thống tự tạo dịch vụ mặc định khi duyệt)
              </p>
            ) : (
              <ul className="mt-1.5 divide-y divide-border">
                {registeredServices.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-col items-start justify-between gap-1 py-2 first:pt-1 last:pb-0 sm:flex-row sm:items-center"
                  >
                    <p className="font-medium text-foreground">{item.title}</p>
                    <p className="shrink-0 font-mono text-xs font-semibold tabular-nums text-foreground">
                      {Number(item.basePrice).toLocaleString("vi-VN")} đ (
                      {PRICE_UNIT_LABELS[item.priceUnit] ?? item.priceUnit}),{" "}
                      {item.durationMinutes} phút
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Giới thiệu năng lực */}
          <div>
            <span className="text-xs font-medium text-muted-foreground">
              Giới thiệu năng lực và kinh nghiệm
            </span>
            <p className="mt-1.5 max-w-[65ch] rounded-md bg-muted/40 p-3 text-sm leading-relaxed text-foreground">
              {profile.bio ||
                "Chuyên cung cấp dịch vụ kỹ thuật điện nước dân dụng hơn 5 năm tại khu vực TP.HCM. Đầy đủ trang thiết bị tác nghiệp chuyên dụng, xử lý nhanh chóng, cam kết bảo hành trách nhiệm."}
            </p>
          </div>

          {/* Banner Meta khi APPROVED */}
          {isApproved && (
            <div className="flex items-start gap-2.5 rounded-md bg-success-subtle p-3.5 text-xs text-foreground">
              <BadgeCheck className="mt-0.5 h-5 w-5 shrink-0 text-success" />
              <div>
                <span>
                  Hồ sơ đã được phê duyệt lúc{" "}
                  <strong className="font-mono tabular-nums">
                    {profile.approvedAt
                      ? new Date(profile.approvedAt).toLocaleString("vi-VN")
                      : "Vừa xong"}
                  </strong>
                  .
                </span>
                <p className="mt-1 text-xs text-success">
                  Vai trò tài khoản:{" "}
                  <code className="rounded bg-card px-1.5 py-0.5 font-mono font-semibold text-foreground">
                    Thợ
                  </code>
                  . Dịch vụ đăng ký đã được kích hoạt trên sàn.
                </p>
              </div>
            </div>
          )}

          {/* Banner Meta khi REJECTED */}
          {isRejected && (
            <div className="flex items-start gap-2.5 rounded-md bg-destructive-subtle/60 p-3.5 text-xs text-destructive">
              <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
              <div>
                <span className="font-semibold">Lý do từ chối hồ sơ:</span>
                <p className="mt-0.5 font-medium text-foreground italic">
                  &quot;{profile.rejectionReason || "Chưa đạt yêu cầu tài liệu xác minh"}&quot;
                </p>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Quyền tài khoản giữ nguyên:{" "}
                  <code className="rounded bg-card px-1.5 py-0.5 font-mono font-semibold text-foreground">
                    Khách hàng
                  </code>
                  . Khách hàng có thể bổ sung hồ sơ và gửi lại bất kỳ lúc nào.
                </p>
              </div>
            </div>
          )}
        </section>

        {/* PHẦN 2: KHU VỰC PHỤC VỤ */}
        <section className="space-y-4 p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-muted-foreground" />
              <h3 className="font-serif text-base font-semibold text-foreground">
                Khu vực phục vụ đăng ký và bán kính hoạt động
              </h3>
            </div>
            <span className="rounded-md border border-border bg-muted px-2.5 py-0.5 font-mono text-xs font-medium text-foreground tabular-nums">
              Bán kính: {serviceArea.radiusKm} km
            </span>
          </div>

          <ServiceAreaMapPicker
            latitude={Number(serviceArea.centerLatitude)}
            longitude={Number(serviceArea.centerLongitude)}
            radiusKm={Number(serviceArea.radiusKm)}
            onChangeCenter={() => {}}
            interactive={false}
          />

          <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
            <div className="rounded-md bg-muted/55 p-3">
              <span className="text-[11px] font-medium text-muted-foreground">
                Ghi chú vùng
              </span>
              <p className="mt-0.5 font-semibold text-foreground">
                {serviceArea.areaName || "Vùng trung tâm Quận 9, TP.HCM"}
              </p>
            </div>
            <div className="rounded-md bg-muted/55 p-3">
              <span className="text-[11px] font-medium text-muted-foreground">
                Tọa độ tâm
              </span>
              <p className="mt-0.5 font-mono text-foreground tabular-nums">
                {Number(serviceArea.centerLatitude).toFixed(4)},{" "}
                {Number(serviceArea.centerLongitude).toFixed(4)}
              </p>
            </div>
            <div className="rounded-md bg-muted/55 p-3">
              <span className="text-[11px] font-medium text-muted-foreground">
                Trạng thái vùng
              </span>
              <div className="mt-1">
                <StatusLabel tone="success">Đang hoạt động</StatusLabel>
              </div>
            </div>
          </div>
        </section>

        {/* PHẦN 3: 4 TÀI LIỆU XÁC MINH DANH TÍNH */}
        <section className="space-y-4 p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileCheck2 className="h-4 w-4 text-muted-foreground" />
              <h3 className="font-serif text-base font-semibold text-foreground">
                Tài liệu xác minh danh tính (4 mục theo quy chuẩn)
              </h3>
            </div>
            <span className="rounded-md border border-border bg-muted px-2.5 py-0.5 font-mono text-xs font-medium text-muted-foreground tabular-nums">
              {profile.documents?.length ?? 0}/4 tài liệu đính kèm
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {docItems.map((doc, idx) => {
              const uploadedDoc = profile.documents?.find(
                (d) => d.documentType === doc.type,
              );
              const fileUrl = uploadedDoc?.fileUrl ?? null;
              const isPdf = isPdfDocument(fileUrl);
              const displayFilename = fileUrl
                ? `${doc.baseName}.${isPdf ? "pdf" : "jpg"}`
                : "Chưa nộp";

              return (
                <div
                  key={idx}
                  className="flex flex-col justify-between space-y-3 rounded-[10px] border border-border bg-background/60 p-3.5 transition-colors hover:border-primary/50"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-foreground wrap-anywhere">
                      {doc.title}
                    </span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="rounded-md border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                        {doc.tag}
                      </span>
                      {fileUrl ? (
                        <VerificationStatus status={profile.verificationStatus} />
                      ) : (
                        <StatusLabel tone="attention">Chưa nộp</StatusLabel>
                      )}
                    </div>
                  </div>

                  {/* Preview Aspect 1.58/1 */}
                  <div className="relative flex aspect-[1.58/1] w-full items-center justify-center overflow-hidden rounded-md border border-border bg-muted/40">
                    {!fileUrl ? (
                      <div className="flex flex-col items-center gap-1.5 px-4 text-center text-muted-foreground">
                        <FileText className="h-7 w-7 opacity-50" />
                        <span className="text-xs font-medium">Chưa có tài liệu đính kèm</span>
                      </div>
                    ) : isPdf ? (
                      <div className="flex flex-col items-center gap-2 px-4 text-center text-primary">
                        <FileText className="h-9 w-9" />
                        <span className="text-xs font-semibold text-foreground">
                          Tài liệu PDF đính kèm
                        </span>
                      </div>
                    ) : (
                      <img
                        src={fileUrl}
                        alt={doc.title}
                        className="h-full w-full object-cover"
                      />
                    )}
                  </div>

                  {/* Subline */}
                  <div className="flex items-center justify-between pt-0.5 text-[11px] text-muted-foreground">
                    <span className="max-w-[170px] truncate font-mono">
                      {displayFilename}
                    </span>
                    {fileUrl && (
                      <button
                        type="button"
                        onClick={() => setPreviewDocUrl(fileUrl)}
                        className="cursor-pointer rounded-md font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {isPdf ? "Xem PDF" : "Xem lớn"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* ===================================================================== */}
        {/* KHUNG NHẬP LÝ DO TỪ CHỐI INLINE (Hiển thị khi bấm 'Từ chối hồ sơ')     */}
        {/* ===================================================================== */}
        {showRejectBox && !isPending && (
          <div className="p-4 sm:p-6">
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-warning/30 bg-warning-subtle p-4 text-xs text-warning"
            >
              <span>
                Hồ sơ này vừa được xử lý ở nơi khác ({isApproved ? "Đã duyệt" : "Đã từ chối"}), nên thao tác từ chối không còn hiệu lực.
              </span>
              <button
                type="button"
                onClick={() => handleToggleRejectBox(false)}
                className="shrink-0 cursor-pointer rounded-md border border-border bg-card px-3 py-1.5 font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Đóng
              </button>
            </div>
          </div>
        )}
        {isPending && showRejectBox && (
          <div ref={rejectBoxRef} className="p-4 sm:p-6">
            <div className="space-y-3 rounded-[10px] border border-destructive/30 bg-destructive-subtle/40 p-4 animate-in fade-in zoom-in-95">
              <label
                htmlFor="reject-reason-input"
                className="block text-xs font-semibold text-destructive"
              >
                Nhập lý do từ chối hồ sơ <span className="text-destructive">*</span>
              </label>
              <textarea
                id="reject-reason-input"
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Ví dụ: Ảnh CCCD mặt sau bị mờ không đọc được thông tin số hiệu, vui lòng chụp lại rõ nét…"
                className="w-full resize-none rounded-md border border-destructive/30 bg-card p-3 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40"
              />
              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => handleToggleRejectBox(false)}
                  className="cursor-pointer rounded-md border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={rejectMutation.isPending || !rejectReason.trim()}
                  onClick={handleReject}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-destructive px-4 py-1.5 text-xs font-semibold text-destructive-foreground transition-colors hover:bg-destructive/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {rejectMutation.isPending && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  <span>Xác nhận từ chối</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* 3. FOOTER ACTIONS                                                         */}
      {/* ========================================================================= */}
      <div className="flex flex-col items-center justify-between gap-3 border-t border-border bg-card p-4 sm:flex-row sm:px-6">
        {/* Left: Tên Admin */}
        <div className="text-xs text-muted-foreground">
          <span>Admin: </span>
          <strong className="font-semibold text-foreground">{adminName}</strong>
          <span className="font-mono text-muted-foreground"> ({adminCode})</span>
        </div>

        {/* Right: Actions Cluster */}
        <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
          {/* TRƯỜNG HỢP 1: PENDING (Chờ duyệt) */}
          {isPending && (
            <>
              <button
                type="button"
                onClick={() => handleToggleRejectBox(true)}
                className="inline-flex min-h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-destructive/40 px-3.5 py-2 text-xs font-semibold text-destructive transition-colors hover:bg-destructive-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span>Từ chối</span>
              </button>

              <button
                type="button"
                disabled={approveMutation.isPending}
                onClick={handleApprove}
                className="inline-flex min-h-10 flex-auto cursor-pointer items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              >
                {approveMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Duyệt và cấp quyền thợ</span>
              </button>
            </>
          )}

          {/* TRƯỜNG HỢP 2: REJECTED (Đã từ chối -> Có nút Xem xét & Phê duyệt lại) */}
          {isRejected && (
            <>
              <button
                type="button"
                disabled={approveMutation.isPending}
                onClick={handleApprove}
                className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-md bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              >
                {approveMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
                <span>Xem xét và phê duyệt lại</span>
              </button>

              {isModal && onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-10 cursor-pointer rounded-md border border-border bg-card px-4 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Đóng
                </button>
              )}
            </>
          )}

          {/* TRƯỜNG HỢP 3: APPROVED (Đã duyệt) */}
          {isApproved && (
            <>
              <span className="mr-2 hidden text-xs text-muted-foreground italic sm:inline">
                Hồ sơ đã ở trạng thái phê duyệt chính thức
              </span>
              {isModal && onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-10 cursor-pointer rounded-md border border-border bg-card px-4 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Đóng
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 4. MODAL XEM LỚN TÀI LIỆU                                                  */}
      {/* ========================================================================= */}
      {previewDocUrl && (
        <div
          className="fixed inset-0 z-70 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs animate-in fade-in"
          onClick={() => setPreviewDocUrl(null)}
        >
          <div
            className="relative max-h-[90dvh] max-w-4xl overflow-hidden rounded-xl border border-border bg-card p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPreviewDocUrl(null)}
              aria-label="Đóng xem lớn"
              className="absolute top-4 right-4 z-10 flex h-8 w-8 cursor-pointer items-center justify-center rounded-md bg-band/85 text-band-foreground transition-colors hover:bg-band focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-5 w-5" />
            </button>
            {isPdfDocument(previewDocUrl) ? (
              <iframe
                src={previewDocUrl}
                title="Chi tiết tài liệu PDF"
                className="h-[80dvh] w-[min(85vw,820px)] rounded-md border-0 bg-card"
              />
            ) : (
              <img
                src={previewDocUrl}
                alt="Chi tiết tài liệu"
                className="mx-auto max-h-[82dvh] w-auto rounded-md object-contain"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

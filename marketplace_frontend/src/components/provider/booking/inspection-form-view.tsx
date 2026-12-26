"use client";

import { LifecycleLine } from "@/components/booking/booking-lifecycle";
import { StatusLabel } from "@/components/ui/status-label";
import { BookingStatusBadge } from "@/components/booking/booking-status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useBookingDetail } from "@/hooks/use-bookings";
import {
  useSubmitInspection,
  useUploadInspectionImage,
} from "@/hooks/use-provider-bookings";
import { getApiErrorMessage } from "@/lib/api/api-error";
import { formatVnd } from "@/lib/travel-fee";
import { formatVnDateTime } from "@/lib/vn-time";
import type {
  BookingDetail,
  ExtraMaterialItem,
  InspectionPhoto,
  TechnicalSpecItem,
} from "@/types/booking.types";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  Camera,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Send,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";

const MAX_PHOTOS_PER_SIDE = 10;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

interface MaterialDraft {
  name: string;
  quantity: string;
  unitPrice: string;
  reason: string;
}

export function InspectionFormView({ bookingId }: { bookingId: string }) {
  const {
    data: booking,
    isLoading,
    isError,
    error,
    refetch,
  } = useBookingDetail(bookingId);

  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <div className="h-24 animate-pulse rounded-[10px] bg-muted" />
        <div className="h-80 animate-pulse rounded-[10px] bg-muted" />
      </div>
    );
  }

  if (isError || !booking) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
        <div className="space-y-4 rounded-[10px] border border-destructive/30 bg-card p-8 text-center">
          <AlertCircle className="mx-auto size-10 text-destructive" />
          <div className="space-y-1">
            <h1 className="font-serif text-lg font-semibold text-foreground">
              Không tải được thông tin đơn đặt lịch
            </h1>
            <p className="text-sm text-muted-foreground">
              {getApiErrorMessage(
                error,
                "Đơn đặt lịch không tồn tại hoặc không thuộc quyền quản lý của bạn.",
              )}
            </p>
          </div>
          <div className="flex justify-center gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => void refetch()}
              className="h-10 rounded-md"
            >
              <RefreshCw className="size-4" />
              Thử lại
            </Button>
            <Link
              href="/provider/inspections"
              className="inline-flex h-10 items-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
            >
              Về danh sách nghiệm thu
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (booking.status !== "IN_PROGRESS") {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
        <div className="space-y-4 rounded-[10px] border border-border bg-card p-8 text-center">
          <AlertCircle className="mx-auto size-10 text-warning" />
          <div className="space-y-1">
            <div className="flex justify-center">
              <BookingStatusBadge status={booking.status} />
            </div>
            <h1 className="font-serif text-lg font-semibold text-foreground">
              Đơn <span className="font-mono">#{booking.bookingCode}</span> hiện không ở trạng thái Đang thực hiện
            </h1>
            <p className="text-sm text-muted-foreground">
              Chỉ các đơn ở trạng thái Đang thực hiện mới có thể tải ảnh và nộp biên bản nghiệm thu.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            <Link
              href="/provider/bookings"
              className="inline-flex h-10 items-center gap-1.5 rounded-md border border-border px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              <ArrowLeft className="size-4" />
              Quay lại đơn hàng
            </Link>
            <Link
              href={`/provider/bookings/${booking.id}`}
              className="inline-flex h-10 items-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
            >
              Xem chi tiết đơn
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <InspectionFormEditor key={booking.id} booking={booking} />;
}

function InspectionFormEditor({ booking }: { booking: BookingDetail }) {
  const router = useRouter();
  const beforeInputRef = useRef<HTMLInputElement>(null);
  const afterInputRef = useRef<HTMLInputElement>(null);

  // Theo dõi phiên bản biên bản khi mở form để cảnh báo trước khi ghi đè nếu có cập nhật từ nơi khác
  const [baseSubmittedAt, setBaseSubmittedAt] = useState<string | null>(
    () => booking.inspectionImages?.submittedAt ?? null,
  );
  const [hasEditedLocally, setHasEditedLocally] = useState(false);

  const [beforePhotos, setBeforePhotos] = useState<InspectionPhoto[]>(
    () => booking.inspectionImages?.before ?? [],
  );
  const [afterPhotos, setAfterPhotos] = useState<InspectionPhoto[]>(
    () => booking.inspectionImages?.after ?? [],
  );
  const [technicalSpecs, setTechnicalSpecs] = useState<TechnicalSpecItem[]>(
    () => booking.inspectionImages?.technicalSpecs ?? [],
  );
  const [extraMaterials, setExtraMaterials] = useState<MaterialDraft[]>(() =>
    (booking.inspectionImages?.extraMaterials ?? []).map((item) => ({
      name: item.name,
      quantity: String(item.quantity),
      unitPrice: String(item.unitPrice),
      reason: item.reason,
    })),
  );
  const [fieldNote, setFieldNote] = useState(
    () => booking.inspectionImages?.fieldNote ?? "",
  );
  const [uploadingSide, setUploadingSide] = useState<"before" | "after" | null>(
    null,
  );

  const remoteSubmittedAt = booking.inspectionImages?.submittedAt ?? null;
  const hasRemoteInspectionConflict =
    Boolean(remoteSubmittedAt) && remoteSubmittedAt !== baseSubmittedAt;

  const applyLatestServerDraft = () => {
    setBeforePhotos(booking.inspectionImages?.before ?? []);
    setAfterPhotos(booking.inspectionImages?.after ?? []);
    setTechnicalSpecs(booking.inspectionImages?.technicalSpecs ?? []);
    setExtraMaterials(
      (booking.inspectionImages?.extraMaterials ?? []).map((item) => ({
        name: item.name,
        quantity: String(item.quantity),
        unitPrice: String(item.unitPrice),
        reason: item.reason,
      })),
    );
    setFieldNote(booking.inspectionImages?.fieldNote ?? "");
    setBaseSubmittedAt(remoteSubmittedAt);
    setHasEditedLocally(false);
  };

  const { mutateAsync: uploadImage } = useUploadInspectionImage();
  const { mutate: submitInspection, isPending: isSubmitting } =
    useSubmitInspection();

  const initialPhotos = booking.inspectionImages?.initial ?? [];

  const existingExtraTotal = Math.round(
    (booking.inspectionImages?.extraMaterials ?? []).reduce(
      (sum, item) => sum + Number(item.quantity) * Number(item.unitPrice),
      0,
    ),
  );
  const snapshot = booking.serviceAddressSnapshot;
  const baseBookingTotal =
    snapshot?.basePriceSnapshot !== undefined &&
    snapshot?.basePriceSnapshot !== null
      ? (snapshot.priceUnitSnapshot === "HOURLY"
          ? Math.round(
              Number(snapshot.basePriceSnapshot) *
                (Number(snapshot.durationMinutesSnapshot ?? 60) / 60),
            )
          : Math.round(Number(snapshot.basePriceSnapshot))) +
        Math.round(Number(snapshot.distanceFee ?? 0))
      : Math.max(0, Math.round(Number(booking.totalPrice) - existingExtraTotal));

  const extraMaterialsTotal = Math.round(
    extraMaterials.reduce((sum, item) => {
      const qty = Number(item.quantity);
      const price = Number(item.unitPrice);
      if (
        !Number.isFinite(qty) ||
        !Number.isFinite(price) ||
        qty <= 0 ||
        price < 0
      ) {
        return sum;
      }
      return sum + qty * price;
    }, 0),
  );
  const projectedTotal = baseBookingTotal + extraMaterialsTotal;

  const handleUploadSide = async (
    kind: "before" | "after",
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;

    const currentList = kind === "before" ? beforePhotos : afterPhotos;
    const remaining = MAX_PHOTOS_PER_SIDE - currentList.length;
    if (remaining <= 0) {
      toast.error(`Mỗi bên chỉ tải tối đa ${MAX_PHOTOS_PER_SIDE} ảnh`);
      return;
    }

    const candidates = files.slice(0, remaining);
    for (const file of candidates) {
      if (!ALLOWED_MIME.has(file.type)) {
        toast.error("Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP");
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        toast.error(`Ảnh "${file.name}" vượt quá dung lượng 5MB`);
        return;
      }
    }

    setUploadingSide(kind);
    try {
      const uploaded: InspectionPhoto[] = [];
      for (const file of candidates) {
        const photo = await uploadImage({
          bookingId: booking.id,
          kind,
          file,
        });
        uploaded.push(photo);
      }

      if (kind === "before") {
        setBeforePhotos((prev) => [...prev, ...uploaded]);
      } else {
        setAfterPhotos((prev) => [...prev, ...uploaded]);
      }
      toast.success(`Đã tải lên ${uploaded.length} ảnh`);
    } catch {
      // Lỗi đã được mutationErrorToast xử lý
    } finally {
      setUploadingSide(null);
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();

    if (beforePhotos.length < 1 || afterPhotos.length < 1) {
      toast.error(
        "Cần tải tối thiểu 1 ảnh Trước khi sửa và 1 ảnh Sau khi sửa",
      );
      return;
    }

    const cleanedSpecs: TechnicalSpecItem[] = [];
    for (const spec of technicalSpecs) {
      const label = spec.label.trim();
      const value = spec.value.trim();
      const status = spec.status?.trim();
      if (!label && !value && !status) continue;
      if (!label || !value) {
        toast.error(
          "Mỗi dòng thông số kỹ thuật cần nhập đủ Tên thông số và Giá trị",
        );
        return;
      }
      cleanedSpecs.push({
        label,
        value,
        ...(status ? { status } : {}),
      });
    }

    const cleanedMaterials: ExtraMaterialItem[] = [];
    for (const item of extraMaterials) {
      const name = item.name.trim();
      const reason = item.reason.trim();
      if (!name && !reason) continue;
      const quantity = Number(item.quantity);
      const unitPrice = Number(item.unitPrice);
      if (!name || !reason || Number.isNaN(quantity) || quantity <= 0 || Number.isNaN(unitPrice) || unitPrice < 0) {
        toast.error(
          "Mỗi dòng vật tư phát sinh cần đủ Tên vật tư, SL > 0, Đơn giá ≥ 0 và Lý do",
        );
        return;
      }
      cleanedMaterials.push({ name, quantity, unitPrice, reason });
    }

    submitInspection(
      {
        bookingId: booking.id,
        payload: {
          before: beforePhotos,
          after: afterPhotos,
          technicalSpecs: cleanedSpecs.length > 0 ? cleanedSpecs : undefined,
          extraMaterials:
            cleanedMaterials.length > 0 ? cleanedMaterials : undefined,
          fieldNote: fieldNote.trim() || undefined,
        },
      },
      {
        onSuccess: () => {
          router.push(`/provider/bookings/${booking.id}`);
        },
      },
    );
  };

  const canSubmit =
    beforePhotos.length >= 1 &&
    afterPhotos.length >= 1 &&
    !uploadingSide &&
    !isSubmitting;

  return (
    <form
      onSubmit={handleSubmit}
      onChange={() => {
        if (!hasEditedLocally) setHasEditedLocally(true);
      }}
      className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 sm:px-6 sm:py-8"
    >
      {hasRemoteInspectionConflict && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-[10px] border border-warning/35 bg-warning-subtle p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5 text-sm">
            <AlertCircle className="mt-0.5 size-5 shrink-0 text-warning" />
            <div>
              <p className="font-semibold text-foreground">
                Biên bản nghiệm thu vừa được cập nhật từ nơi khác
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {hasEditedLocally
                  ? "Dữ liệu bạn đang chỉnh sửa vẫn được giữ nguyên. Hãy tải bản mới nhất hoặc kiểm tra kỹ trước khi lưu để tránh ghi đè."
                  : "Có bản biên bản mới hơn trên hệ thống. Bạn có thể tải bản mới nhất để đồng bộ."}
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={applyLatestServerDraft}
            className="shrink-0"
          >
            Tải bản mới nhất
          </Button>
        </div>
      )}
      {/* Header */}
      <div className="space-y-1.5">
        <Link
          href="/provider/inspections"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Quay lại danh sách nghiệm thu
        </Link>
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="font-serif text-xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Biên bản nghiệm thu <span className="font-mono tabular-nums">#{booking.bookingCode}</span>
          </h1>
          <BookingStatusBadge status={booking.status} />
        </div>
      </div>

      <div className="rounded-[10px] border border-border bg-card p-4">
        <LifecycleLine lifecycle={booking.lifecycle} className="text-sm" />
        <p className="mt-1 text-sm text-muted-foreground">
          Nộp đủ ảnh Trước/Sau thì khách có 24 giờ để nghiệm thu. Nội dung hoặc số tiền thay đổi mới
          tính lại 24 giờ, tối đa 3 lần sửa; sửa thêm sẽ chuyển quản trị viên xác minh.
        </p>
      </div>

      {/* Tóm tắt thông tin đơn & giá niêm yết */}
      <section className="space-y-4 rounded-[10px] border border-border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <h2 className="font-serif text-lg font-semibold text-foreground">
              {booking.serviceTitleSnapshot}
            </h2>
            <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
              <span>
                Khách hàng:{" "}
                <strong className="text-foreground">
                  {booking.customer.name}
                </strong>
              </span>
              <span className="font-mono tabular-nums">— {booking.serviceAddressSnapshot.phone}</span>
            </p>
            <p className="flex items-center gap-2 font-mono text-xs text-muted-foreground tabular-nums">
              <CalendarClock className="size-3.5 text-primary" />
              {formatVnDateTime(booking.scheduledStartAt)}
            </p>
            <p className="flex items-start gap-2 text-xs text-muted-foreground">
              <MapPin className="mt-0.5 size-3.5 shrink-0 text-primary" />
              <span>
                {booking.serviceAddressSnapshot.addressLine1},{" "}
                {booking.serviceAddressSnapshot.ward},{" "}
                {booking.serviceAddressSnapshot.city}
              </span>
            </p>
          </div>

          <div className="space-y-1 text-left sm:text-right">
            <p className="text-xs font-medium text-muted-foreground">
              {extraMaterialsTotal > 0
                ? "Tổng tiền đơn sau khi cộng vật tư"
                : "Tổng tiền đơn hàng"}
            </p>
            <p className="font-mono text-2xl font-semibold text-primary tabular-nums">
              {formatVnd(projectedTotal)}
            </p>
            {extraMaterialsTotal > 0 && (
              <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
                Giá gốc {formatVnd(baseBookingTotal)} + Vật tư{" "}
                <strong className="text-foreground">
                  {formatVnd(extraMaterialsTotal)}
                </strong>
              </p>
            )}
          </div>
        </div>

        {initialPhotos.length > 0 && (
          <div className="space-y-2 border-t border-border pt-4">
            <p className="text-xs font-semibold text-muted-foreground">
              Ảnh hiện trạng ban đầu khách hàng đã gửi
            </p>
            <div className="flex flex-wrap gap-3">
              {initialPhotos.map((img, idx) => (
                <a
                  key={img.url}
                  href={img.url}
                  target="_blank"
                  rel="noreferrer"
                  className="block size-20 overflow-hidden rounded-md border border-border bg-muted"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={img.url}
                    alt={`Hiện trạng ban đầu ${idx + 1}`}
                    className="size-full object-cover"
                  />
                </a>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 2 vùng upload ảnh Before / After */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <PhotoUploadSideCard
          title="Ảnh trước khi sửa"
          subtitle="Chụp rõ tình trạng thiết bị/vị trí hỏng trước khi thao tác"
          badgeCount={beforePhotos.length}
          photos={beforePhotos}
          inputRef={beforeInputRef}
          isUploading={uploadingSide === "before"}
          onSelectFiles={(e) => void handleUploadSide("before", e)}
          onRemove={(url) =>
            setBeforePhotos((prev) => prev.filter((item) => item.url !== url))
          }
        />

        <PhotoUploadSideCard
          title="Ảnh sau khi sửa"
          subtitle="Chụp rõ kết quả đã hoàn thiện, sạch sẽ và vận hành ổn định"
          badgeCount={afterPhotos.length}
          photos={afterPhotos}
          inputRef={afterInputRef}
          isUploading={uploadingSide === "after"}
          onSelectFiles={(e) => void handleUploadSide("after", e)}
          onRemove={(url) =>
            setAfterPhotos((prev) => prev.filter((item) => item.url !== url))
          }
        />
      </div>

      {/* Thông số kiểm tra kỹ thuật */}
      <section className="space-y-4 rounded-[10px] border border-border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-serif text-base font-semibold text-foreground">
              Thông số kiểm tra kỹ thuật (tùy chọn)
            </h2>
            <p className="text-xs text-muted-foreground">
              Ví dụ: Áp suất gas, nhiệt độ cửa gió, điện trở cách điện...
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              setTechnicalSpecs((prev) => [
                ...prev,
                { label: "", value: "", status: "Đạt chuẩn" },
              ])
            }
            className="h-10 rounded-md"
          >
            <Plus className="size-4" />
            Thêm thông số
          </Button>
        </div>

        {technicalSpecs.length > 0 && (
          <div className="divide-y divide-border border-t border-border">
            {technicalSpecs.map((spec, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 items-center gap-2 py-3 sm:grid-cols-12"
              >
                <Input
                  value={spec.label}
                  onChange={(e) =>
                    setTechnicalSpecs((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, label: e.target.value } : item,
                      ),
                    )
                  }
                  placeholder="Tên thông số (VD: Nhiệt độ cửa gió)"
                  className="h-10 rounded-md sm:col-span-5"
                />
                <Input
                  value={spec.value}
                  onChange={(e) =>
                    setTechnicalSpecs((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, value: e.target.value } : item,
                      ),
                    )
                  }
                  placeholder="Giá trị đo (VD: 11°C)"
                  className="h-10 rounded-md font-mono tabular-nums sm:col-span-3"
                />
                <Input
                  value={spec.status ?? ""}
                  onChange={(e) =>
                    setTechnicalSpecs((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, status: e.target.value } : item,
                      ),
                    )
                  }
                  placeholder="Đánh giá (VD: Đạt chuẩn)"
                  className="h-10 rounded-md sm:col-span-3"
                />
                <div className="flex justify-end sm:col-span-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Xóa thông số ${idx + 1}`}
                    onClick={() =>
                      setTechnicalSpecs((prev) =>
                        prev.filter((_, i) => i !== idx),
                      )
                    }
                    className="size-10 rounded-md text-destructive hover:bg-destructive-subtle"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Vật tư phát sinh */}
      <section className="space-y-4 rounded-[10px] border border-border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-serif text-base font-semibold text-foreground">
              Vật tư phát sinh (tùy chọn)
            </h2>
            <p className="text-xs text-muted-foreground">
              Ghi nhận minh bạch các linh kiện thay thế thực tế ngoài phạm vi dịch vụ chuẩn.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              setExtraMaterials((prev) => [
                ...prev,
                { name: "", quantity: "1", unitPrice: "0", reason: "" },
              ])
            }
            className="h-10 rounded-md"
          >
            <Plus className="size-4" />
            Thêm vật tư
          </Button>
        </div>

        <div
          role="note"
          className="flex items-start gap-2.5 rounded-md bg-warning-subtle/60 p-3 text-xs text-foreground"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
          <span>
            Chỉ thực hiện khi đã thỏa thuận với khách hàng tại chỗ —{" "}
            <strong className="font-semibold">
              chi phí vật tư sẽ được cộng trực tiếp vào tổng giá trị đơn hàng
            </strong>{" "}
            khi bạn gửi biên bản nghiệm thu (dự kiến:{" "}
            <strong className="font-mono tabular-nums">{formatVnd(projectedTotal)}</strong>).
          </span>
        </div>

        {extraMaterials.length > 0 && (
          <div className="overflow-hidden rounded-md border border-border bg-background">
            <div className="hidden gap-2 border-b border-border bg-muted/50 px-3 py-2 text-xs font-semibold text-muted-foreground sm:grid sm:grid-cols-12">
              <span className="sm:col-span-3">Tên vật tư</span>
              <span className="sm:col-span-2">SL</span>
              <span className="sm:col-span-2">Đơn giá</span>
              <span className="text-right sm:col-span-2">Thành tiền</span>
              <span className="sm:col-span-2">Lý do</span>
              <span className="sm:col-span-1" aria-hidden="true" />
            </div>
            <div className="divide-y divide-border">
              {extraMaterials.map((item, idx) => {
                const qty = Number(item.quantity);
                const price = Number(item.unitPrice);
                const lineTotal =
                  Number.isFinite(qty) &&
                  Number.isFinite(price) &&
                  qty > 0 &&
                  price >= 0
                    ? Math.round(qty * price)
                    : 0;

                return (
                  <div
                    key={idx}
                    className="grid grid-cols-1 gap-2 p-3 sm:grid-cols-12 sm:items-center"
                  >
                    <div className="space-y-1 sm:col-span-3 sm:space-y-0">
                      <Label
                        htmlFor={`material-name-${idx}`}
                        className="text-xs text-muted-foreground sm:sr-only"
                      >
                        Tên vật tư
                      </Label>
                      <Input
                        id={`material-name-${idx}`}
                        value={item.name}
                        onChange={(e) =>
                          setExtraMaterials((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, name: e.target.value } : row,
                            ),
                          )
                        }
                        placeholder="Tên vật tư"
                        className="h-10 rounded-md"
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2 sm:space-y-0">
                      <Label
                        htmlFor={`material-qty-${idx}`}
                        className="text-xs text-muted-foreground sm:sr-only"
                      >
                        SL
                      </Label>
                      <Input
                        id={`material-qty-${idx}`}
                        type="number"
                        min="0.01"
                        step="any"
                        value={item.quantity}
                        onChange={(e) =>
                          setExtraMaterials((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? { ...row, quantity: e.target.value }
                                : row,
                            ),
                          )
                        }
                        placeholder="SL"
                        className="h-10 rounded-md font-mono tabular-nums"
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2 sm:space-y-0">
                      <Label
                        htmlFor={`material-price-${idx}`}
                        className="text-xs text-muted-foreground sm:sr-only"
                      >
                        Đơn giá
                      </Label>
                      <Input
                        id={`material-price-${idx}`}
                        type="number"
                        min="0"
                        step="1000"
                        value={item.unitPrice}
                        onChange={(e) =>
                          setExtraMaterials((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? { ...row, unitPrice: e.target.value }
                                : row,
                            ),
                          )
                        }
                        placeholder="Đơn giá (đ)"
                        className="h-10 rounded-md font-mono tabular-nums"
                      />
                    </div>
                    <div className="flex items-center justify-between font-mono text-sm font-semibold text-foreground tabular-nums sm:col-span-2 sm:justify-end">
                      <span className="font-sans text-xs font-normal text-muted-foreground sm:hidden">
                        Thành tiền
                      </span>
                      <span>{formatVnd(lineTotal)}</span>
                    </div>
                    <div className="space-y-1 sm:col-span-2 sm:space-y-0">
                      <Label
                        htmlFor={`material-reason-${idx}`}
                        className="text-xs text-muted-foreground sm:sr-only"
                      >
                        Lý do
                      </Label>
                      <Input
                        id={`material-reason-${idx}`}
                        value={item.reason}
                        onChange={(e) =>
                          setExtraMaterials((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? { ...row, reason: e.target.value }
                                : row,
                            ),
                          )
                        }
                        placeholder="Nhập lý do"
                        className="h-10 rounded-md"
                      />
                    </div>
                    <div className="flex justify-end sm:col-span-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Xóa vật tư ${idx + 1}`}
                        onClick={() =>
                          setExtraMaterials((prev) =>
                            prev.filter((_, i) => i !== idx),
                          )
                        }
                        className="size-10 rounded-md text-destructive hover:bg-destructive-subtle"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/40 px-4 py-3 text-sm">
              <span className="font-medium text-muted-foreground">
                Tổng vật tư phát sinh
              </span>
              <span className="font-mono font-semibold text-foreground tabular-nums">
                +{formatVnd(extraMaterialsTotal)}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Ghi chú bàn giao & Nút gửi */}
      <section className="space-y-4 rounded-[10px] border border-border bg-card p-5 sm:p-6">
        <div className="space-y-2">
          <Label htmlFor="inspection-field-note">
            Ghi chú bàn giao &amp; hướng dẫn bảo dưỡng (tùy chọn)
          </Label>
          <textarea
            id="inspection-field-note"
            rows={3}
            maxLength={2000}
            value={fieldNote}
            onChange={(e) => setFieldNote(e.target.value)}
            placeholder="Ví dụ: Đã vệ sinh dàn lạnh/dàn nóng, thông đường thoát nước và kiểm tra chạy thử ổn định 15 phút..."
            className="w-full rounded-md border border-input bg-background px-3.5 py-2.5 text-sm text-foreground focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary/20"
          />
        </div>

        <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">
            {beforePhotos.length >= 1 && afterPhotos.length >= 1 ? (
              <StatusLabel tone="success">
                Đủ ảnh trước ({beforePhotos.length}) và sau ({afterPhotos.length})
              </StatusLabel>
            ) : (
              <StatusLabel tone="attention">
                Cần ít nhất một ảnh trước và một ảnh sau khi sửa.
              </StatusLabel>
            )}
          </p>

          <Button
            type="submit"
            size="lg"
            disabled={!canSubmit}
            className="h-11 rounded-md px-6 text-sm font-semibold"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Đang gửi biên bản...
              </>
            ) : (
              <>
                <Send className="size-4" />
                Gửi biên bản cho khách
              </>
            )}
          </Button>
        </div>
      </section>
    </form>
  );
}

function PhotoUploadSideCard({
  title,
  subtitle,
  badgeCount,
  photos,
  inputRef,
  isUploading,
  onSelectFiles,
  onRemove,
}: {
  title: string;
  subtitle: string;
  badgeCount: number;
  photos: InspectionPhoto[];
  inputRef: React.RefObject<HTMLInputElement | null>;
  isUploading: boolean;
  onSelectFiles: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemove: (url: string) => void;
}) {
  return (
    <section className="space-y-4 rounded-[10px] border border-border bg-card p-5 sm:p-6">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="font-serif text-base font-semibold text-foreground">{title}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>
        </div>
        <span
          className={
            badgeCount >= 1
              ? "shrink-0 rounded-md bg-success-subtle px-2 py-0.5 font-mono text-xs font-medium text-success tabular-nums"
              : "shrink-0 rounded-md bg-warning-subtle px-2 py-0.5 font-mono text-xs font-medium text-warning tabular-nums"
          }
        >
          {badgeCount} ảnh
        </span>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        onChange={onSelectFiles}
        className="hidden"
      />

      <Button
        type="button"
        variant="outline"
        disabled={isUploading || photos.length >= MAX_PHOTOS_PER_SIDE}
        onClick={() => inputRef.current?.click()}
        className="h-10 w-full rounded-md border-dashed"
      >
        {isUploading ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <Camera className="size-4" />
        )}
        {isUploading ? "Đang tải ảnh lên..." : "Chọn ảnh tải lên (JPG/PNG/WebP)"}
      </Button>

      {photos.length > 0 && (
        <div className="grid grid-cols-3 gap-2.5">
          {photos.map((photo, index) => (
            <div
              key={`${photo.url}-${index}`}
              className="relative aspect-square overflow-hidden rounded-md border border-border bg-muted"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photo.url}
                alt={`${title} ${index + 1}`}
                className="size-full object-cover"
              />
              <button
                type="button"
                onClick={() => onRemove(photo.url)}
                aria-label={`Xóa ảnh ${index + 1}`}
                className="absolute top-1.5 right-1.5 flex size-7 cursor-pointer items-center justify-center rounded-md bg-band/85 text-band-foreground transition-colors hover:bg-destructive"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

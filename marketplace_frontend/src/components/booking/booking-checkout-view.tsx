"use client";

import { StatusLabel } from "@/components/ui/status-label";
import { BookingPaymentMethodSlot } from "@/components/booking/booking-payment-method-slot";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useAddresses } from "@/hooks/use-addresses";
import { useAuthSession } from "@/hooks/use-auth";
import {
  checkoutDraftKey,
  useBookingPreview,
  useCreateBooking,
  useUploadInitialBookingImages,
} from "@/hooks/use-bookings";
import { usePaymentMethods } from "@/hooks/use-payment";
import { usePublicProvider } from "@/hooks/use-provider";
import { useProviderSlotsRealtime } from "@/hooks/use-realtime-sync";
import { getApiErrorMessage } from "@/lib/api/api-error";
import { FREE_TRAVEL_KM, formatVnd } from "@/lib/travel-fee";
import { cn } from "@/lib/utils";
import { formatVnDateTime } from "@/lib/vn-time";
import type { InspectionPhoto, PaymentMethod } from "@/types/booking.types";
import {
  AlertCircle,
  ArrowLeft,
  CalendarClock,
  Camera,
  CheckCircle2,
  Loader2,
  LogIn,
  MapPin,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";

const MAX_INITIAL_PHOTOS = 3;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

interface BookingCheckoutViewProps {
  providerId: string;
  serviceId?: string;
  startAt?: string;
}

/**
 * Vỏ của trang checkout: chặn guest và admin trước khi gọi API đặt lịch.
 * proxy.ts đã chuyển người chưa đăng nhập và phiên ẩn danh sang trang đăng nhập; lớp này bắt nốt
 * trường hợp phiên trong cache là guest hoặc vừa hết hạn.
 */
export function BookingCheckoutView(props: BookingCheckoutViewProps) {
  const { data: session, isLoading } = useAuthSession();

  if (isLoading) {
    return (
      <main className="mx-auto w-full max-w-6xl space-y-4 px-4 py-8 sm:px-6">
        <div className="h-10 w-1/2 animate-pulse rounded-[10px] bg-muted" />
        <div className="h-64 animate-pulse rounded-[10px] bg-muted" />
      </main>
    );
  }

  if (!session?.isAuthenticated || session.isGuest || !session.user) {
    const query = new URLSearchParams();
    if (props.serviceId) query.set("serviceId", props.serviceId);
    if (props.startAt) query.set("startAt", props.startAt);
    const queryString = query.toString();
    const redirectTo = `/providers/${props.providerId}/book${queryString ? `?${queryString}` : ""}`;

    return (
      <CheckoutNotice
        icon={<LogIn className="mx-auto size-10 text-primary" />}
        title="Đăng nhập để đặt lịch"
        description="Bạn cần đăng nhập bằng tài khoản đã xác minh để đặt lịch và thanh toán. Khung giờ bạn chọn được giữ nguyên sau khi đăng nhập."
        href={`/auth/signin?redirect=${encodeURIComponent(redirectTo)}`}
        actionLabel="Đăng nhập"
      />
    );
  }

  if (session.user.role === "admin") {
    return (
      <CheckoutNotice
        icon={<ShieldAlert className="mx-auto size-10 text-warning" />}
        title="Tài khoản quản trị không đặt lịch được"
        description="Dùng tài khoản Khách hoặc Thợ để đặt lịch."
        href={`/providers/${props.providerId}`}
        actionLabel="Quay lại hồ sơ thợ"
      />
    );
  }

  return <BookingCheckoutContent {...props} userId={session.user.id} />;
}

function CheckoutNotice({
  icon,
  title,
  description,
  href,
  actionLabel,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  href: string;
  actionLabel: string;
}) {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
      <div className="space-y-4 rounded-[10px] border border-border bg-card p-8 text-center">
        {icon}
        <div className="space-y-1">
          <h1 className="font-serif text-xl font-semibold text-foreground">{title}</h1>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        <Link
          href={href}
          className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
        >
          {actionLabel}
        </Link>
      </div>
    </main>
  );
}

function BookingCheckoutContent({
  userId,
  providerId,
  serviceId,
  startAt,
}: BookingCheckoutViewProps & { userId: string }) {
  const client = useQueryClient();
  useProviderSlotsRealtime(providerId);
  const draftKey = checkoutDraftKey(userId);
  const [draft] = useState(() => client.getQueryData<{
    addressId: string;
    customerNote: string;
    initialImages: InspectionPhoto[];
    startAt: string;
  }>(draftKey));
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Chặn bấm "Xác nhận" hai lần trước khi isPending kịp cập nhật
  const submittingRef = useRef(false);

  const [pickedAddressId, setPickedAddressId] = useState<string | null>(draft?.addressId ?? null);
  const [customerNote, setCustomerNote] = useState(draft?.customerNote ?? "");
  const [initialImages, setInitialImages] = useState<InspectionPhoto[]>(draft?.initialImages ?? []);
  const [pickedMethod, setPickedMethod] = useState<PaymentMethod | null>(draft ? "cod" : null);

  const { data: paymentMethods, isLoading: methodsLoading } = usePaymentMethods();
  const isMethodEnabled = (method: PaymentMethod) =>
    paymentMethods?.methods.some((item) => item.method === method && item.enabled) ?? false;
  // PayOS được chọn sẵn khi đã bật; lựa chọn của khách chỉ được giữ nếu phương thức đó còn bật
  const paymentMethod: PaymentMethod =
    pickedMethod && isMethodEnabled(pickedMethod)
      ? pickedMethod
      : isMethodEnabled("payos")
        ? "payos"
        : "cod";

  const { data: provider, isLoading: providerLoading } = usePublicProvider(providerId);
  const {
    data: addresses = [],
    isLoading: addressesLoading,
    isError: addressesError,
    refetch: refetchAddresses,
  } = useAddresses();

  const effectiveAddressId =
    pickedAddressId && addresses.some((a) => a.id === pickedAddressId)
      ? pickedAddressId
      : (addresses.find((a) => a.isDefault)?.id ?? addresses[0]?.id ?? null);

  const previewPayload =
    serviceId && startAt && effectiveAddressId
      ? {
          serviceId,
          addressId: effectiveAddressId,
          scheduledStartAt: startAt,
        }
      : null;

  const {
    data: preview,
    isLoading: previewLoading,
    isError: previewError,
    error: previewErrorObj,
    refetch: refetchPreview,
  } = useBookingPreview(previewPayload);

  const { mutateAsync: uploadImages, isPending: isUploadingImages } =
    useUploadInitialBookingImages();
  const { mutate: createBooking, isPending: isCreating } = useCreateBooking();

  if (!serviceId || !startAt) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
        <div className="space-y-4 rounded-[10px] border border-border bg-card p-8 text-center">
          <AlertCircle className="mx-auto size-10 text-warning" />
          <div className="space-y-1">
            <h1 className="font-serif text-xl font-semibold text-foreground">
              Thiếu thông tin dịch vụ hoặc khung giờ
            </h1>
            <p className="text-sm text-muted-foreground">
              Chọn lại dịch vụ và giờ trống trên hồ sơ thợ.
            </p>
          </div>
          <Link
            href={`/providers/${providerId}`}
            className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <ArrowLeft className="size-4" />
            Quay lại chọn khung giờ
          </Link>
        </div>
      </main>
    );
  }

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (selected.length === 0) return;

    const remaining = MAX_INITIAL_PHOTOS - initialImages.length;
    if (remaining <= 0) {
      toast.error("Chỉ được đính kèm tối đa 3 ảnh hiện trạng ban đầu");
      return;
    }

    const candidates = selected.slice(0, remaining);
    if (selected.length > remaining) {
      toast.warning(`Chỉ tải thêm được ${remaining} ảnh nữa (tối đa 3 ảnh)`);
    }

    for (const file of candidates) {
      if (!ALLOWED_MIME.has(file.type)) {
        toast.error("Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP");
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        toast.error(`Ảnh "${file.name}" vượt quá dung lượng tối đa 5MB`);
        return;
      }
    }

    try {
      const uploaded = await uploadImages(candidates);
      setInitialImages((prev) => [...prev, ...uploaded]);
      toast.success(`Đã tải lên ${uploaded.length} ảnh hiện trạng`);
    } catch {
      // Lỗi đã được mutationErrorToast hiển thị
    }
  };

  const handleRemoveImage = (url: string) => {
    setInitialImages((prev) => prev.filter((item) => item.url !== url));
  };

  const blockedCod = paymentMethod === "cod" && preview?.codAvailable === false;
  const handleSubmit = () => {
    if (
      submittingRef.current ||
      !effectiveAddressId ||
      !preview?.canBook ||
      blockedCod ||
      isCreating ||
      isUploadingImages ||
      methodsLoading
    ) {
      return;
    }
    submittingRef.current = true;

    createBooking(
      {
        serviceId,
        addressId: effectiveAddressId,
        scheduledStartAt: startAt,
        customerNote: customerNote.trim() || undefined,
        initialImages: initialImages.length > 0 ? initialImages : undefined,
        paymentMethod,
      },
      {
        // Tiền chỉ được thu sau khi thợ nhận đơn: luôn về trang đơn, giữ submittingRef để không đặt lặp
        onSuccess: (created) => {
          client.removeQueries({ queryKey: draftKey });
          router.push(`/bookings/${created.id}`);
        },
        onError: () => {
          void refetchPreview();
          submittingRef.current = false;
        },
      },
    );
  };

  const serviceInfo =
    preview?.service ??
    provider?.services.find((item) => item.id === serviceId) ??
    null;

  const saveDraftAndChangeSlot = () => {
    client.setQueryData(draftKey, {
      addressId: effectiveAddressId ?? "",
      customerNote,
      initialImages,
      startAt: startAt ?? "",
    });
    router.push(
      `/providers/${providerId}?serviceId=${encodeURIComponent(serviceId)}`,
    );
  };

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={saveDraftAndChangeSlot}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="size-4" />
            Đổi khung giờ hoặc dịch vụ
          </button>
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Xác nhận đặt lịch
          </h1>
        </div>
      </div>

      {preview && !preview.canBook && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-[10px] border border-warning/35 bg-warning-subtle p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 size-5 shrink-0 text-warning" />
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-foreground">
                Khung giờ bạn chọn hiện không còn trống
              </p>
              <p className="text-xs text-muted-foreground">
                {preview.unavailableReason ??
                  "Khung giờ vừa được đặt hoặc thợ đã cập nhật lịch."} Các thông tin bạn đã nhập (ghi chú, ảnh hiện trạng, địa chỉ) vẫn được giữ lại khi bạn chọn khung giờ khác.
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={saveDraftAndChangeSlot}
            className="shrink-0"
          >
            Chọn khung giờ khác
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Cột trái: Thông tin đặt lịch, Địa chỉ & Ảnh hiện trạng */}
        <div className="space-y-5 lg:col-span-7">
          {/* 1. Thông tin Thợ & Khung giờ */}
          <section className="space-y-4 rounded-[10px] border border-border bg-card p-5 sm:p-6">
            <h2 className="font-serif text-lg font-semibold text-foreground">
              Thông tin lịch hẹn
            </h2>

            {providerLoading ? (
              <div className="h-20 animate-pulse rounded-md bg-muted" />
            ) : (
              <div className="flex flex-col gap-4 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar className="size-11 shrink-0 rounded-md border border-border">
                    <AvatarImage
                      src={provider?.avatarUrl ?? undefined}
                      alt={provider?.displayName ?? "Thợ"}
                      className="rounded-md object-cover"
                    />
                    <AvatarFallback className="rounded-md bg-muted font-semibold text-foreground">
                      {(provider?.displayName?.charAt(0) || "T").toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">
                      {serviceInfo?.title ?? "Dịch vụ đã chọn"}
                    </p>
                    <p className="truncate text-sm text-muted-foreground">
                      Thợ phụ trách: <span className="font-medium text-foreground">{provider?.displayName ?? "Đang tải..."}</span>
                    </p>
                  </div>
                </div>

                <div className="shrink-0 rounded-md bg-accent/55 px-3.5 py-2.5 text-sm">
                  <div className="flex items-center gap-2 font-mono font-semibold text-accent-foreground tabular-nums">
                    <CalendarClock className="size-4 shrink-0" />
                    <span>{formatVnDateTime(startAt)}</span>
                  </div>
                  {serviceInfo && (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Thời lượng dự kiến: <span className="font-mono tabular-nums">{serviceInfo.durationMinutes}</span> phút
                    </p>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* 2. Địa chỉ phục vụ */}
          <section className="space-y-4 rounded-[10px] border border-border bg-card p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-serif text-lg font-semibold text-foreground">
                Địa chỉ thực hiện dịch vụ
              </h2>
              <Link
                href="/account"
                className="inline-flex h-9 items-center gap-1 text-xs font-semibold text-primary hover:underline"
              >
                <Plus className="size-3.5" />
                Quản lý sổ địa chỉ
              </Link>
            </div>

            {addressesLoading ? (
              <div className="space-y-2.5">
                <div className="h-20 animate-pulse rounded-md bg-muted" />
                <div className="h-20 animate-pulse rounded-md bg-muted" />
              </div>
            ) : addressesError ? (
              <div className="flex items-center justify-between gap-3 rounded-md bg-destructive-subtle/50 p-4">
                <p className="text-sm text-destructive">
                  Không tải được sổ địa chỉ của bạn.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-md"
                  onClick={() => void refetchAddresses()}
                >
                  <RefreshCw className="size-3.5" />
                  Thử lại
                </Button>
              </div>
            ) : addresses.length === 0 ? (
              <div className="space-y-3 rounded-md border border-dashed border-border p-6 text-center">
                <MapPin className="mx-auto size-7 text-muted-foreground" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-foreground">
                    Bạn chưa có địa chỉ nhận dịch vụ nào
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Hãy thêm ít nhất một địa chỉ có tọa độ để hệ thống tính chính xác cự ly và phí di chuyển.
                  </p>
                </div>
                <Link
                  href="/account"
                  className="inline-flex h-10 items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  <Plus className="size-4" />
                  Thêm địa chỉ ngay
                </Link>
              </div>
            ) : (
              <div className="space-y-2.5">
                {addresses.map((addr) => {
                  const isSelected = addr.id === effectiveAddressId;
                  return (
                    <button
                      key={addr.id}
                      type="button"
                      onClick={() => setPickedAddressId(addr.id)}
                      aria-pressed={isSelected}
                      className={cn(
                        "min-h-[44px] w-full cursor-pointer rounded-md border p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-primary",
                        isSelected
                          ? "border-primary bg-accent/35"
                          : "border-border bg-card hover:bg-muted/50",
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                            <span className="text-sm font-semibold text-foreground">
                              {addr.fullName}
                            </span>
                            <span className="font-mono text-xs text-muted-foreground tabular-nums">
                              {addr.phone}
                            </span>
                            {addr.isDefault && (
                              <span className="rounded-md bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground">
                                Mặc định
                              </span>
                            )}
                          </div>
                          <p className="text-sm text-muted-foreground">
                            {addr.addressLine1}
                            {addr.addressLine2 ? `, ${addr.addressLine2}` : ""},{" "}
                            {addr.ward}
                            {addr.district ? `, ${addr.district}` : ""}, {addr.city}
                          </p>
                        </div>
                        {isSelected && (
                          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-primary" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {preview && effectiveAddressId && (
              <div className="border-t border-border pt-4">
                <StatusLabel
                  tone={preview.inServiceArea ? "success" : "error"}
                  className="text-xs font-semibold sm:text-sm"
                >
                  Khoảng cách ước tính: <span className="font-mono tabular-nums">{preview.pricing.distanceKm} km</span>
                  {preview.inServiceArea
                    ? preview.pricing.isFreeShipping
                      ? " — Miễn phí di chuyển"
                      : ` — Phụ phí di chuyển ${formatVnd(preview.pricing.distanceFee)}`
                    : " — Nằm ngoài vùng phục vụ của thợ"}
                </StatusLabel>
                {preview.provider.areaName && preview.provider.radiusKm && (
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    Vùng phục vụ của thợ: {preview.provider.areaName} (bán kính <span className="font-mono tabular-nums">{preview.provider.radiusKm}</span> km)
                  </p>
                )}
              </div>
            )}
          </section>

          {/* 3. Ghi chú & Ảnh hiện trạng ban đầu */}
          <section className="space-y-4 rounded-[10px] border border-border bg-card p-5 sm:p-6">
            <div>
              <h2 className="font-serif text-lg font-semibold text-foreground">
                Mô tả tình trạng &amp; ảnh hiện trạng ban đầu
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Giúp thợ chuẩn bị đúng dụng cụ, linh kiện trước khi di chuyển đến nhà bạn.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="booking-customer-note">
                Ghi chú cho thợ (tùy chọn)
              </Label>
              <textarea
                id="booking-customer-note"
                rows={3}
                maxLength={1000}
                value={customerNote}
                onChange={(e) => setCustomerNote(e.target.value)}
                placeholder="Ví dụ: Máy lạnh Daikin 1.5HP chảy nước dàn lạnh, nhà ở tầng 3, gọi trước khi đến 15 phút..."
                className="w-full rounded-md border border-input bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary/20"
              />
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium text-foreground">
                  Ảnh hiện trạng ban đầu (<span className="font-mono tabular-nums">{initialImages.length}/{MAX_INITIAL_PHOTOS}</span>)
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={handleFileChange}
                  className="hidden"
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={
                    initialImages.length >= MAX_INITIAL_PHOTOS || isUploadingImages
                  }
                  onClick={() => fileInputRef.current?.click()}
                  className="h-10 rounded-md"
                >
                  {isUploadingImages ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Camera className="size-4" />
                  )}
                  {isUploadingImages ? "Đang tải ảnh..." : "Thêm ảnh hiện trạng"}
                </Button>
              </div>

              {initialImages.length > 0 && (
                <div className="grid grid-cols-3 gap-3">
                  {initialImages.map((img, index) => (
                    <div
                      key={img.url}
                      className="group relative aspect-square overflow-hidden rounded-md border border-border bg-muted"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={img.url}
                        alt={`Hiện trạng ban đầu ${index + 1}`}
                        className="size-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveImage(img.url)}
                        aria-label={`Xóa ảnh hiện trạng ${index + 1}`}
                        className="absolute top-1.5 right-1.5 flex size-7 cursor-pointer items-center justify-center rounded-md bg-band/85 text-band-foreground transition-colors hover:bg-destructive"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Cột phải: Bảng tính tổng tiền & Nút xác nhận */}
        <aside className="lg:col-span-5">
          <div className="space-y-5 rounded-[10px] border border-border bg-card p-5 lg:sticky lg:top-20 sm:p-6">
            <h2 className="font-serif text-lg font-semibold text-foreground">
              Tóm tắt chi phí dự kiến
            </h2>

            {!effectiveAddressId ? (
              <p className="rounded-md bg-muted/60 p-3.5 text-sm text-muted-foreground">
                Chọn hoặc thêm địa chỉ để tính tổng tiền.
              </p>
            ) : previewLoading ? (
              <div className="space-y-3">
                <div className="h-5 w-2/3 animate-pulse rounded-md bg-muted" />
                <div className="h-5 w-full animate-pulse rounded-md bg-muted" />
                <div className="h-12 w-full animate-pulse rounded-md bg-muted" />
              </div>
            ) : previewError ? (
              <div className="space-y-3 rounded-md bg-destructive-subtle/50 p-3.5">
                <p className="text-sm font-medium text-destructive">
                  {getApiErrorMessage(
                    previewErrorObj,
                    "Không kiểm tra được báo giá cho khung giờ này",
                  )}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-md"
                  onClick={() => void refetchPreview()}
                >
                  <RefreshCw className="size-3.5" />
                  Thử lại
                </Button>
              </div>
            ) : preview ? (
              <>
                {!preview.canBook && preview.unavailableReason && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 border-t border-border pt-3 text-sm text-destructive"
                  >
                    <AlertCircle className="mt-0.5 size-4 shrink-0" />
                    <span>{preview.unavailableReason}</span>
                  </div>
                )}

                <div className="space-y-3 border-t border-border pt-4 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-muted-foreground">
                        Giá dịch vụ (<span className="font-mono tabular-nums">{preview.pricing.durationMinutes}</span> phút)
                      </p>
                      {preview.pricing.priceUnit === "HOURLY" && (
                        <p className="text-xs text-muted-foreground">
                          Tính theo giờ: <span className="font-mono tabular-nums">{formatVnd(preview.pricing.basePrice)}</span> ×{" "}
                          <span className="font-mono tabular-nums">{preview.pricing.durationMinutes}/60</span> phút
                        </p>
                      )}
                      {preview.pricing.priceUnit === "FROM" && (
                        <p className="text-xs text-muted-foreground">
                          Đơn giá khởi điểm tối thiểu trên sàn
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 font-mono font-semibold text-foreground tabular-nums">
                      {formatVnd(preview.pricing.serviceSubtotal)}
                    </span>
                  </div>

                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-muted-foreground">
                        Phí di chuyển (<span className="font-mono tabular-nums">{preview.pricing.distanceKm} km</span>)
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Miễn phí ≤ <span className="font-mono tabular-nums">{FREE_TRAVEL_KM}</span> km, vượt +<span className="font-mono tabular-nums">5.000</span> đ/km
                      </p>
                    </div>
                    <span
                      className={cn(
                        "shrink-0 font-mono font-semibold tabular-nums",
                        preview.pricing.isFreeShipping
                          ? "text-success"
                          : "text-foreground",
                      )}
                    >
                      {preview.pricing.isFreeShipping
                        ? "Miễn phí"
                        : formatVnd(preview.pricing.distanceFee)}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between border-t border-border pt-3">
                    <span className="text-base font-semibold text-foreground">
                      Tổng tiền đơn
                    </span>
                    <span className="font-mono text-2xl font-semibold text-primary tabular-nums">
                      {formatVnd(preview.pricing.totalPrice)}
                    </span>
                  </div>
                </div>

                {draft && (
                  <p className="text-sm text-muted-foreground">
                    Đã giữ địa chỉ, ghi chú và ảnh. Lịch cũ <span className="font-mono tabular-nums">{formatVnDateTime(draft.startAt)}</span>.
                    Vui lòng kiểm tra lịch mới trước khi đặt.
                  </p>
                )}
                {preview.codAvailable === false && (
                  <div role="status" className="space-y-3 border-t border-border pt-4 text-sm text-foreground">
                    <p>
                      Thợ này hiện chưa hỗ trợ thanh toán trực tiếp cho đơn này.
                      Bạn có thể chọn PayOS hoặc đổi Thợ và chọn lại lịch.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        className="rounded-md"
                        onClick={() => {
                          client.setQueryData(draftKey, {
                            addressId: effectiveAddressId, customerNote, initialImages, startAt,
                          });
                          router.push("/");
                        }}
                      >
                        Đổi Thợ
                      </Button>
                      {isMethodEnabled("payos") && paymentMethod !== "payos" && (
                        <Button variant="outline" className="rounded-md" onClick={() => setPickedMethod("payos")}>Chọn PayOS</Button>
                      )}
                    </div>
                  </div>
                )}
                {preview.canBook && preview.acceptDeadlineAt && (
                  <p className="rounded-md bg-muted/55 p-3 text-sm text-foreground">
                    Thợ cần nhận đơn trước{" "}
                    <strong className="font-mono tabular-nums">
                      {formatVnDateTime(preview.acceptDeadlineAt)}
                    </strong>
                    . Quá hạn, đơn tự hủy và bạn có thể đặt thợ khác. Thợ nhận được cả ngoài giờ làm việc.
                  </p>
                )}
                <BookingPaymentMethodSlot
                  value={paymentMethod}
                  onChange={setPickedMethod}
                  data={paymentMethods}
                  codAvailable={preview.codAvailable}
                  isLoading={methodsLoading}
                  totalPrice={preview.pricing.totalPrice}
                />

                <Button
                  type="button"
                  size="lg"
                  disabled={
                    !preview.canBook || blockedCod || isCreating || isUploadingImages || methodsLoading
                  }
                  onClick={handleSubmit}
                  className="h-11 w-full rounded-md text-sm font-semibold"
                >
                  {isCreating ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Đang tạo đơn đặt lịch...
                    </>
                  ) : (
                    "Xác nhận đặt lịch"
                  )}
                </Button>

                <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
                  <span>
                    Giá tổng trên sàn được khóa cố định theo đơn. Mọi vật tư phát sinh (nếu có) chỉ thực hiện khi bạn đồng ý trực tiếp tại chỗ.
                  </span>
                </p>
              </>
            ) : null}
          </div>
        </aside>
      </div>
    </main>
  );
}

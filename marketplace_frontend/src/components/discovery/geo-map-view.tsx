"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useAddresses } from "@/hooks/use-addresses";
import { useCurrentUser } from "@/hooks/use-auth";
import { useCategories, useNearbyServices } from "@/hooks/use-discovery";
import type { NearbyServiceItem } from "@/types/discovery.types";
import {
  Loader2,
  LocateFixed,
  MapPinOff,
  Navigation,
  RefreshCw,
  Search,
  Star,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ServiceDetailDialog } from "./service-detail-dialog";

// Import động component bản đồ với SSR false để tránh lỗi Leaflet chạy trên Node.js
const NearbyProvidersMap = dynamic(() => import("./nearby-providers-map"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-muted/30">
      <div className="flex flex-col items-center gap-2">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-xs text-muted-foreground font-medium">Đang tải bản đồ số...</p>
      </div>
    </div>
  ),
});

const DEFAULT_CENTER = {
  lat: 10.8456,
  lng: 106.7719,
  label: "Quận 9, TP. Hồ Chí Minh",
};

const DEFAULT_CATEGORIES = [
  { slug: "sua-dien-lanh", name: "Sửa điện lạnh (Điều hòa, Tủ lạnh)" },
  { slug: "sua-dien-nuoc", name: "Sửa điện nước (Ống nước, Chập điện)" },
  { slug: "sua-khoa-cua-cuon", name: "Sửa khóa & Cửa cuốn" },
  { slug: "thong-tac-ve-sinh", name: "Thông tắc vệ sinh" },
  { slug: "ve-sinh-nha-cua", name: "Vệ sinh nhà cửa" },
  { slug: "thiet-bi-gia-dung", name: "Thiết bị gia dụng (Máy giặt, Lò vi sóng)" },
  { slug: "son-sua-chong-tham", name: "Sơn sửa & Chống thấm" },
  { slug: "do-go-noi-that", name: "Đồ gỗ & Nội thất" },
];

function formatVND(amount: number) {
  return new Intl.NumberFormat("vi-VN").format(amount) + "đ";
}

export default function GeoMapView() {
  const searchParams = useSearchParams();
  const initialCategory = searchParams.get("category") || "";
  const initialKeyword = searchParams.get("keyword") || "";

  return (
    <GeoMapViewInner
      key={`${initialCategory}::${initialKeyword}`}
      initialCategory={initialCategory}
      initialKeyword={initialKeyword}
    />
  );
}

function GeoMapViewInner({
  initialCategory,
  initialKeyword,
}: {
  initialCategory: string;
  initialKeyword: string;
}) {
  // 1. Quản lý trạng thái Vị trí tâm quét
  const [customCenter, setCustomCenter] = useState<{
    lat: number;
    lng: number;
    label: string;
  } | null>(null);

  // 2. Thông tin User & Địa chỉ mặc định (Chỉ gọi với Customer/Provider để tránh 403 khi Admin mở /map)
  const { data: user } = useCurrentUser();
  const canUseAddresses = user?.role === "customer" || user?.role === "provider";
  const { data: addresses } = useAddresses(canUseAddresses);

  const defaultAddress = useMemo(() => {
    if (!addresses || addresses.length === 0) return null;
    return (
      addresses.find(
        (a) =>
          a.isDefault &&
          Number.isFinite(a.latitude) &&
          Number.isFinite(a.longitude),
      ) ??
      addresses.find(
        (a) => Number.isFinite(a.latitude) && Number.isFinite(a.longitude),
      )
    );
  }, [addresses]);

  const centerLat = customCenter?.lat ?? defaultAddress?.latitude ?? DEFAULT_CENTER.lat;
  const centerLng = customCenter?.lng ?? defaultAddress?.longitude ?? DEFAULT_CENTER.lng;
  const centerLabel =
    customCenter?.label ??
    defaultAddress?.addressLine1 ??
    defaultAddress?.ward ??
    DEFAULT_CENTER.label;

  // Nút lấy GPS hiện tại (Ưu tiên 2)
  const handleRequestMyLocation = useCallback(() => {
    if (typeof window === "undefined" || !navigator.geolocation) {
      toast.error("Trình duyệt không hỗ trợ xác định vị trí GPS.");
      return;
    }

    toast.info("Đang định vị vị trí hiện tại của bạn...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = parseFloat(pos.coords.latitude.toFixed(6));
        const lng = parseFloat(pos.coords.longitude.toFixed(6));
        setCustomCenter({
          lat,
          lng,
          label: "Vị trí GPS của bạn",
        });
        toast.success("Đã cập nhật vị trí GPS thành công!");
      },
      (err) => {
        let msg = "Không thể lấy vị trí";
        if (err.code === 1) msg = "Bạn đã từ chối quyền truy cập vị trí";
        else if (err.code === 2) msg = "Không xác định được vị trí";
        else if (err.code === 3) msg = "Hết thời gian yêu cầu định vị";
        toast.error(msg);
      },
      { timeout: 10000, enableHighAccuracy: true },
    );
  }, []);

  // 3. Quản lý trạng thái bộ lọc
  const [radius, setRadius] = useState<number>(5);
  const [keyword, setKeyword] = useState<string>(initialKeyword);
  const [debouncedKeyword, setDebouncedKeyword] = useState<string>(initialKeyword);
  const [category, setCategory] = useState<string>(initialCategory);
  const [priceRange, setPriceRange] = useState<
    "all" | "under_200" | "200_500" | "over_500"
  >("all");
  const [minExperienceYears, setMinExperienceYears] = useState<number>(0);
  const [sort, setSort] = useState<"distance" | "rating" | "price">("distance");
  const [selectedServiceIdState, setSelectedServiceIdState] = useState<string | null>(null);
  const [selectionTrigger, setSelectionTrigger] = useState<number>(0);
  const [detailServiceId, setDetailServiceId] = useState<string | null>(null);

  // Debounce tìm kiếm từ khóa
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedKeyword(keyword.trim());
    }, 350);
    return () => clearTimeout(timer);
  }, [keyword]);

  // Chuyển đổi mức giá sang minPrice & maxPrice (đồng bộ với CustomerDashboardView)
  const minPrice = useMemo(() => {
    if (priceRange === "200_500") return 200000;
    if (priceRange === "over_500") return 500000;
    return undefined;
  }, [priceRange]);

  const maxPrice = useMemo(() => {
    if (priceRange === "under_200") return 200000;
    if (priceRange === "200_500") return 500000;
    return undefined;
  }, [priceRange]);

  // Lấy danh sách danh mục
  const { data: categories = [] } = useCategories();
  const categoryOptions = categories.length > 0 ? categories : DEFAULT_CATEGORIES;

  // Lấy danh sách dịch vụ lân cận từ API
  const {
    data: items = [],
    isLoading,
    isError,
    refetch,
  } = useNearbyServices({
    lat: centerLat,
    lng: centerLng,
    radius,
    category: category || undefined,
    keyword: debouncedKeyword || undefined,
    minPrice,
    maxPrice,
    minExperienceYears: minExperienceYears || undefined,
    sort,
  });

  const selectedServiceId = useMemo(() => {
    if (
      selectedServiceIdState &&
      items.some((i) => i.service.id === selectedServiceIdState)
    ) {
      return selectedServiceIdState;
    }
    return null;
  }, [items, selectedServiceIdState]);

  // Xử lý chọn dịch vụ từ thẻ hoặc từ pin bản đồ
  const handleSelectService = (serviceId: string) => {
    setSelectedServiceIdState(serviceId);
    setSelectionTrigger((prev) => prev + 1);
    const cardEl = document.getElementById(`provider-card-${serviceId}`);
    if (cardEl) {
      cardEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  };

  // Đặt lại bộ lọc về mặc định
  const handleResetFilters = () => {
    setKeyword("");
    setCategory("");
    setPriceRange("all");
    setMinExperienceYears(0);
    setSort("distance");
    setRadius(10); // Nâng bán kính lên 10km để dễ tìm thấy
  };

  return (
    <main className="relative flex h-[calc(100dvh-4rem)] w-full flex-col overflow-hidden bg-background select-none lg:flex-row">
      {/* ========================================================================= */}
      {/* CỘT TRÁI: BỘ LỌC ĐA TIÊU CHÍ (S17.2) & DANH SÁCH NHÀ CUNG CẤP            */}
      {/* ========================================================================= */}
      <aside className="order-2 z-20 flex h-[52%] w-full shrink-0 flex-col overflow-hidden border-t border-border bg-card lg:order-1 lg:h-full lg:w-[420px] lg:border-t-0 lg:border-r">
        {/* Khối Bộ lọc */}
        <div className="space-y-3 border-b border-border bg-card p-4 sm:p-5">
          <div>
            <h1 className="font-serif text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
              Thợ gần bạn
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
              <span className="max-w-[210px] truncate" title={centerLabel}>
                {centerLabel}
              </span>
              <span className="h-3 w-px bg-border" aria-hidden="true" />
              <button
                type="button"
                onClick={handleRequestMyLocation}
                className="inline-flex cursor-pointer items-center gap-1 font-medium text-primary hover:underline"
              >
                <LocateFixed className="h-3 w-3" />
                <span>Cập nhật GPS</span>
              </button>
            </div>
          </div>

          {/* Ô tìm kiếm từ khóa S17.2 */}
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Tìm theo tên thợ hoặc dịch vụ..."
              className="w-full rounded-md border border-input bg-background py-2 pr-8 pl-9 text-xs text-foreground placeholder:text-muted-foreground transition-colors focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary/20"
            />
            {keyword && (
              <button
                type="button"
                onClick={() => setKeyword("")}
                className="absolute top-2.5 right-2.5 cursor-pointer text-muted-foreground hover:text-foreground"
                title="Xóa tìm kiếm"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Nhóm chọn danh mục, mức giá và kinh nghiệm */}
          <div className="space-y-2">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full cursor-pointer rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground transition-colors focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary/20"
            >
              <option value="">Tất cả danh mục</option>
              {categoryOptions.map((cat) => (
                <option key={cat.slug} value={cat.slug}>
                  {cat.name}
                </option>
              ))}
            </select>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={priceRange}
                onChange={(e) =>
                  setPriceRange(
                    e.target.value as "all" | "under_200" | "200_500" | "over_500",
                  )
                }
                className="w-full cursor-pointer rounded-md border border-input bg-background px-2.5 py-2 text-xs text-foreground transition-colors focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary/20"
              >
                <option value="all">Mọi mức giá</option>
                <option value="under_200">Dưới 200.000đ</option>
                <option value="200_500">200.000đ - 500.000đ</option>
                <option value="over_500">Trên 500.000đ</option>
              </select>

              <select
                value={minExperienceYears}
                onChange={(e) => setMinExperienceYears(Number(e.target.value))}
                className="w-full cursor-pointer rounded-md border border-input bg-background px-2.5 py-2 text-xs text-foreground transition-colors focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary/20"
              >
                <option value={0}>Mọi kinh nghiệm</option>
                <option value={3}>≥ 3 năm KN</option>
                <option value={5}>≥ 5 năm KN</option>
              </select>
            </div>
          </div>

          {/* Thanh sắp xếp nhanh */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="text-xs font-medium text-muted-foreground">
              Sắp xếp
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-md bg-muted p-1">
              <button
                type="button"
                onClick={() => setSort("distance")}
                className={`cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1 text-xs transition-colors ${
                  sort === "distance"
                    ? "bg-card font-semibold text-primary border border-border"
                    : "border border-transparent font-medium text-muted-foreground hover:text-foreground"
                }`}
              >
                Gần nhất
              </button>
              <button
                type="button"
                onClick={() => setSort("rating")}
                className={`cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1 text-xs transition-colors ${
                  sort === "rating"
                    ? "bg-card font-semibold text-primary border border-border"
                    : "border border-transparent font-medium text-muted-foreground hover:text-foreground"
                }`}
              >
                Đánh giá cao
              </button>
              <button
                type="button"
                onClick={() => setSort("price")}
                className={`cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1 text-xs transition-colors ${
                  sort === "price"
                    ? "bg-card font-semibold text-primary border border-border"
                    : "border border-transparent font-medium text-muted-foreground hover:text-foreground"
                }`}
              >
                Giá thấp nhất
              </button>
            </div>
          </div>
        </div>

        {/* Danh sách cuộn các Thẻ Dịch vụ */}
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <p className="text-xs">Đang quét tìm thợ quanh đây...</p>
            </div>
          ) : isError ? (
            <div className="mt-2 rounded-[10px] border border-dashed border-border bg-muted/40 p-6 text-center text-muted-foreground">
              <p className="text-sm font-semibold text-foreground">
                Đã xảy ra lỗi khi tải dữ liệu
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Vui lòng thử lại sau giây lát.
              </p>
              <button
                type="button"
                onClick={() => refetch()}
                className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Thử lại</span>
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="mt-2 rounded-[10px] border border-dashed border-border bg-muted/30 p-6 text-center text-muted-foreground">
              <div className="mx-auto mb-3 flex size-10 items-center justify-center rounded-md bg-muted text-muted-foreground">
                <MapPinOff className="h-5 w-5" />
              </div>
              <p className="text-sm font-semibold text-foreground">
                Không tìm thấy thợ nào
              </p>
              <p className="mx-auto mt-1 max-w-xs text-xs text-muted-foreground">
                Hãy thử tăng bán kính quét trên bản đồ hoặc điều chỉnh lại các
                tiêu chí bộ lọc.
              </p>
              <button
                type="button"
                onClick={handleResetFilters}
                className="mt-4 cursor-pointer rounded-md bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
              >
                Đặt lại bộ lọc &amp; Tăng bán kính
              </button>
            </div>
          ) : (
            items.map((item: NearbyServiceItem) => {
              const isSelected = item.service.id === selectedServiceId;
              const isFreeShipping = item.distance.isFreeShipping;
              const feeFormatted = formatVND(item.distance.distanceFee);
              const providerProfileHref = `/providers/${item.provider.id}?serviceId=${item.service.id}`;

              return (
                <article
                  key={item.service.id}
                  id={`provider-card-${item.service.id}`}
                  onClick={() => handleSelectService(item.service.id)}
                  className={`group cursor-pointer rounded-[10px] border p-4 transition-colors ${
                    isSelected
                      ? "border-primary bg-accent/35"
                      : "border-border bg-card hover:border-primary/40"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    {/* Avatar thợ */}
                    <Link
                      href={providerProfileHref}
                      onClick={(e) => e.stopPropagation()}
                      title="Xem hồ sơ thợ"
                      className="shrink-0 transition-opacity hover:opacity-90"
                    >
                      <Avatar className="h-11 w-11 rounded-md border border-border">
                        <AvatarImage
                          src={item.provider.avatar ?? undefined}
                          alt={item.provider.displayName}
                          className="rounded-md object-cover"
                        />
                        <AvatarFallback className="rounded-md bg-muted text-sm font-semibold text-foreground">
                          {(item.provider.displayName.trim().charAt(0) || "?").toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                    </Link>

                    {/* Nội dung thông tin thợ & dịch vụ */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="truncate text-sm font-semibold text-foreground">
                          <Link
                            href={providerProfileHref}
                            onClick={(e) => e.stopPropagation()}
                            className="block max-w-full truncate text-left hover:text-primary hover:underline"
                          >
                            {item.provider.displayName}
                          </Link>
                        </h3>
                        <div className="flex shrink-0 items-center gap-1 text-xs font-medium">
                          <Star
                            className={`h-3.5 w-3.5 ${
                              item.provider.reviewCount > 0
                                ? "fill-tertiary text-tertiary"
                                : "text-muted-foreground/60"
                            }`}
                          />
                          <span className={item.provider.reviewCount > 0 ? "font-mono tabular-nums text-foreground" : "text-muted-foreground"}>
                            {item.provider.reviewCount > 0
                              ? `${item.provider.ratingAverage.toFixed(1)} (${item.provider.reviewCount})`
                              : "Mới"}
                          </span>
                        </div>
                      </div>

                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {item.service.title}
                      </p>

                      <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                        <span className="inline-flex items-center gap-1 font-medium text-muted-foreground">
                          <Navigation className="h-3.5 w-3.5 text-primary" />
                          <span className="font-mono tabular-nums">{item.distance.distanceKm} km</span>
                        </span>
                        <span className="h-3 w-px bg-border" aria-hidden="true" />
                        <span className="font-mono text-muted-foreground tabular-nums">
                          {item.service.durationMinutes} phút
                        </span>
                        {!isFreeShipping ? (
                          <>
                            <span className="h-3 w-px bg-border" aria-hidden="true" />
                            <span className="font-medium text-foreground">
                              Phí <span className="font-mono tabular-nums">{feeFormatted}</span>
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="h-3 w-px bg-border" aria-hidden="true" />
                            <span className="font-medium text-success">Miễn phí di chuyển</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Phần giá & Nút đặt lịch */}
                  <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                    <div className="min-w-0">
                      {!isFreeShipping && (
                        <span className="block text-[11px] text-muted-foreground">
                          Giá gốc <span className="font-mono tabular-nums">{formatVND(item.service.basePrice)}</span>
                        </span>
                      )}
                      <div className="flex items-baseline gap-1.5">
                        <span className="whitespace-nowrap text-xs text-muted-foreground">Tạm tính</span>
                        <span className="font-mono text-sm font-semibold text-foreground tabular-nums">
                          {formatVND(item.distance.estimatedTotal)}
                        </span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDetailServiceId(item.service.id);
                        }}
                        className="cursor-pointer rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                      >
                        Chi tiết
                      </button>
                      <Link
                        href={providerProfileHref}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center whitespace-nowrap rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                      >
                        Đặt lịch
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </aside>

      {/* ========================================================================= */}
      {/* CỘT PHẢI: BẢN ĐỒ VECTOR LEAFLET + MAPLIBRE & SLIDER BÁN KÍNH               */}
      {/* ========================================================================= */}
      <section className="order-1 relative h-[48%] w-full overflow-hidden bg-muted/20 lg:order-2 lg:h-full lg:flex-1">
        {/* Floating Radius Control Bar (Thanh trượt bán kính nổi phía trên) */}
        <div className="pointer-events-auto absolute top-3 right-3 left-3 z-20 mx-auto max-w-2xl sm:top-4 sm:right-6 sm:left-6">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-border bg-card/95 px-3.5 py-2.5 sm:flex-nowrap sm:gap-3 sm:px-4">
            {/* Chỉ báo số lượng theo bán kính */}
            <div className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-foreground">
              <span className="font-mono tabular-nums">{items.length}</span>
              <span>dịch vụ trong vùng</span>
            </div>

            <div className="hidden h-5 w-px bg-border sm:block" aria-hidden="true" />

            {/* Thanh trượt bán kính 2km - 20km */}
            <div className="flex min-w-[160px] flex-1 items-center gap-2">
              <span className="font-mono text-[11px] font-medium text-muted-foreground tabular-nums">
                2km
              </span>
              <div className="relative flex flex-1 items-center">
                <input
                  type="range"
                  min={2}
                  max={20}
                  step={1}
                  value={radius}
                  onChange={(e) => setRadius(Number(e.target.value))}
                  aria-label="Bán kính tìm thợ theo km"
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-md bg-muted accent-primary"
                />
              </div>
              <div className="min-w-[54px] rounded-md border border-primary/25 bg-accent px-2 py-0.5 text-center font-mono text-xs font-semibold text-accent-foreground tabular-nums">
                {radius} km
              </div>
            </div>

            {/* Công thức tính phí di chuyển S18.2 */}
            <div className="hidden items-center gap-1.5 whitespace-nowrap rounded-md border border-border bg-muted/60 px-2.5 py-1 text-[11px] font-medium text-muted-foreground md:flex">
              <span>≤ <span className="font-mono tabular-nums">3</span>km: <span className="font-mono tabular-nums">0đ</span></span>
              <span className="h-3 w-px bg-border" aria-hidden="true" />
              <span>Sau <span className="font-mono tabular-nums">3</span>km: +<span className="font-mono tabular-nums">5.000đ</span>/km</span>
            </div>
          </div>
        </div>

        {/* Bản đồ tương tác Leaflet + MapLibre */}
        <NearbyProvidersMap
          centerLat={centerLat}
          centerLng={centerLng}
          centerLabel={centerLabel}
          radiusKm={radius}
          items={items}
          selectedServiceId={selectedServiceId}
          selectionTrigger={selectionTrigger}
          onSelectService={handleSelectService}
          onChangeCenter={(lat, lng) => {
            setCustomCenter({
              lat,
              lng,
              label: "Vị trí tùy chọn trên bản đồ",
            });
          }}
          onRequestMyLocation={handleRequestMyLocation}
        />
      </section>

      {/* Modal Xem chi tiết dịch vụ S17.3 từ bản đồ */}
      <ServiceDetailDialog
        serviceId={detailServiceId}
        open={Boolean(detailServiceId)}
        onClose={() => setDetailServiceId(null)}
      />
    </main>
  );
}

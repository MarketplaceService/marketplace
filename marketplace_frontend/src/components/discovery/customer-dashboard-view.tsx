"use client";

import { useCategories, useSearchServices } from "@/hooks/use-discovery";
import type { ServiceListItem } from "@/types/discovery.types";
import {
  AirVent,
  Armchair,
  ChevronLeft,
  ChevronRight,
  Clock,
  KeyRound,
  LucideIcon,
  MapPin,
  PaintRoller,
  Pipette,
  Refrigerator,
  RotateCcw,
  Search,
  SearchX,
  Sparkles,
  Star,
  Truck,
  Wrench,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar";
import { ServiceDetailDialog } from "./service-detail-dialog";

interface CustomerDashboardViewProps {
  user: {
    name?: string | null;
    email?: string | null;
  };
}

// 8 danh mục chuẩn
const DEFAULT_CATEGORIES = [
  { slug: "sua-dien-lanh", name: "Sửa điện lạnh", icon: AirVent },
  { slug: "sua-dien-nuoc", name: "Sửa điện nước", icon: Wrench },
  { slug: "sua-khoa-cua-cuon", name: "Sửa khóa & Cửa cuốn", icon: KeyRound },
  { slug: "thong-tac-ve-sinh", name: "Thông tắc vệ sinh", icon: Pipette },
  { slug: "ve-sinh-nha-cua", name: "Vệ sinh nhà cửa", icon: Sparkles },
  { slug: "thiet-bi-gia-dung", name: "Thiết bị gia dụng", icon: Refrigerator },
  { slug: "son-sua-chong-tham", name: "Sơn sửa & Chống thấm", icon: PaintRoller },
  { slug: "do-go-noi-that", name: "Đồ gỗ & Nội thất", icon: Armchair },
];

function getCategoryIcon(slug: string): LucideIcon {
  const match = DEFAULT_CATEGORIES.find((c) => c.slug === slug);
  if (match) return match.icon;
  if (slug.includes("lanh")) return AirVent;
  if (slug.includes("nuoc")) return Wrench;
  if (slug.includes("khoa")) return KeyRound;
  if (slug.includes("thong")) return Pipette;
  if (slug.includes("ve-sinh")) return Sparkles;
  if (slug.includes("gia-dung")) return Refrigerator;
  if (slug.includes("son")) return PaintRoller;
  if (slug.includes("go") || slug.includes("that")) return Armchair;
  return Wrench;
}

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("vi-VN").format(amount) + "đ";
}

function getPriceUnitLabel(unit: string): string {
  switch (unit) {
    case "FIXED":
      return "Cố định";
    case "HOURLY":
      return "Theo giờ";
    case "FROM":
      return "Giá từ";
    default:
      return unit;
  }
}

type PriceRange = "all" | "under_200" | "200_500" | "over_500";
type SortOption = "newest" | "price_asc" | "price_desc" | "rating";

export function CustomerDashboardView({ user }: CustomerDashboardViewProps) {
  // Bộ lọc
  const [keywordInput, setKeywordInput] = useState<string>("");
  const [debouncedKeyword, setDebouncedKeyword] = useState<string>("");
  const [category, setCategory] = useState<string>("all");
  const [priceRange, setPriceRange] = useState<PriceRange>("all");
  const [minExperienceYears, setMinExperienceYears] = useState<number>(0);
  const [sort, setSort] = useState<SortOption>("newest");
  const [page, setPage] = useState<number>(1);

  // Modal Chi tiết S17.3
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(
    null,
  );
  const [detailOpen, setDetailOpen] = useState<boolean>(false);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedKeyword(keywordInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [keywordInput]);

  // Chuyển đổi khoảng giá
  const { minPrice, maxPrice } = useMemo(() => {
    switch (priceRange) {
      case "under_200":
        return { minPrice: undefined, maxPrice: 200000 };
      case "200_500":
        return { minPrice: 200000, maxPrice: 500000 };
      case "over_500":
        return { minPrice: 500000, maxPrice: undefined };
      default:
        return { minPrice: undefined, maxPrice: undefined };
    }
  }, [priceRange]);

  // API calls
  const { data: apiCategories } = useCategories();
  const { data: servicesData, isLoading } = useSearchServices({
    keyword: debouncedKeyword || undefined,
    category: category !== "all" ? category : undefined,
    minPrice,
    maxPrice,
    minExperienceYears: minExperienceYears > 0 ? minExperienceYears : undefined,
    sort,
    page,
    limit: 9,
  });

  const categoriesList =
    apiCategories && apiCategories.length > 0
      ? apiCategories.slice(0, 8)
      : DEFAULT_CATEGORIES.map((c, i) => ({
          id: `default-${i}`,
          name: c.name,
          slug: c.slug,
          icon: null,
          activeServicesCount: 0,
        }));

  const handleCategorySelect = (selectedSlug: string) => {
    setCategory((prev) => (prev === selectedSlug ? "all" : selectedSlug));
    setPage(1);
  };

  const handleResetFilters = () => {
    setKeywordInput("");
    setDebouncedKeyword("");
    setCategory("all");
    setPriceRange("all");
    setMinExperienceYears(0);
    setSort("newest");
    setPage(1);
  };

  const handleOpenDetail = (id: string) => {
    setSelectedServiceId(id);
    setDetailOpen(true);
  };

  const handleCloseDetail = () => {
    setDetailOpen(false);
    setSelectedServiceId(null);
  };

  const displayName = user.name || user.email?.split("@")[0] || "bạn";
  const items = servicesData?.items || [];
  const totalPages = servicesData?.totalPages || 1;
  const hasActiveFilters =
    Boolean(debouncedKeyword) ||
    category !== "all" ||
    priceRange !== "all" ||
    minExperienceYears > 0 ||
    sort !== "newest";

  return (
    <div className="flex flex-col min-h-screen bg-background text-foreground">
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
        {/* ========================================================================= */}
        {/* KHU VỰC 1: VÀO THẲNG VIỆC — TIÊU ĐỀ GỌN & THANH TÌM KIẾM / BỘ LỌC          */}
        {/* ========================================================================= */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0 wrap-anywhere">
              <h1 className="font-serif text-2xl sm:text-[28px] font-semibold tracking-tight text-foreground leading-tight">
                Tìm dịch vụ quanh bạn
              </h1>
              <p className="text-sm text-muted-foreground mt-0.5">
                Xin chào, {displayName}
              </p>
            </div>
            <Link
              href="/map"
              className="inline-flex items-center justify-center h-9 px-3.5 rounded-md border border-border bg-card text-foreground hover:bg-muted text-sm font-medium transition-colors whitespace-nowrap"
            >
              Mở bản đồ định vị
            </Link>
          </div>

          {/* Thanh công cụ tìm kiếm + 4 bộ lọc phẳng, đồng bộ chiều cao h-10 */}
          <div className="rounded-[10px] border border-border bg-card p-3.5 sm:p-4 space-y-3">
            <div className="relative w-full">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
              <input
                type="text"
                value={keywordInput}
                onChange={(e) => setKeywordInput(e.target.value)}
                aria-label="Tìm dịch vụ, sự cố hoặc tên thợ"
                placeholder="Tìm dịch vụ, sự cố hoặc tên thợ"
                className="w-full h-10 pl-9 pr-9 rounded-md border border-input bg-background text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-0"
              />
              {keywordInput && (
                <button
                  type="button"
                  onClick={() => {
                    setKeywordInput("");
                    setDebouncedKeyword("");
                    setPage(1);
                  }}
                  aria-label="Xóa từ khóa"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label htmlFor="filter-category" className="block text-xs font-medium text-muted-foreground mb-1">
                  Danh mục
                </label>
                <select
                  id="filter-category"
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value);
                    setPage(1);
                  }}
                  className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-0 cursor-pointer"
                >
                  <option value="all">Tất cả danh mục</option>
                  {categoriesList.map((cat) => (
                    <option key={cat.slug} value={cat.slug}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="filter-priceRange" className="block text-xs font-medium text-muted-foreground mb-1">
                  Khoảng giá
                </label>
                <select
                  id="filter-priceRange"
                  value={priceRange}
                  onChange={(e) => {
                    setPriceRange(e.target.value as PriceRange);
                    setPage(1);
                  }}
                  className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-0 cursor-pointer"
                >
                  <option value="all">Tất cả mức giá</option>
                  <option value="under_200">Dưới 200.000đ</option>
                  <option value="200_500">200.000đ – 500.000đ</option>
                  <option value="over_500">Trên 500.000đ</option>
                </select>
              </div>

              <div>
                <label htmlFor="filter-minExperienceYears" className="block text-xs font-medium text-muted-foreground mb-1">
                  Kinh nghiệm của thợ
                </label>
                <select
                  id="filter-minExperienceYears"
                  value={minExperienceYears}
                  onChange={(e) => {
                    setMinExperienceYears(parseInt(e.target.value, 10) || 0);
                    setPage(1);
                  }}
                  className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-0 cursor-pointer"
                >
                  <option value="0">Mọi kinh nghiệm</option>
                  <option value="3">Từ 3 năm kinh nghiệm</option>
                  <option value="5">Từ 5 năm kinh nghiệm trở lên</option>
                </select>
              </div>

              <div>
                <label htmlFor="filter-sort" className="block text-xs font-medium text-muted-foreground mb-1">
                  Sắp xếp
                </label>
                <select
                  id="filter-sort"
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value as SortOption);
                    setPage(1);
                  }}
                  className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-0 cursor-pointer"
                >
                  <option value="newest">Mới nhất</option>
                  <option value="price_asc">Giá: Thấp đến cao</option>
                  <option value="price_desc">Giá: Cao đến thấp</option>
                  <option value="rating">Đánh giá cao nhất</option>
                </select>
              </div>
            </div>
          </div>

          {/* Dải lọc nhanh 8 danh mục ngang gọn gàng */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible">
            <button
              type="button"
              aria-pressed={category === "all"}
              onClick={() => {
                setCategory("all");
                setPage(1);
              }}
              className={`shrink-0 h-9 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                category === "all"
                  ? "bg-primary text-primary-foreground"
                  : "border border-border bg-card text-foreground hover:bg-muted"
              }`}
            >
              Tất cả
            </button>
            {categoriesList.map((cat) => {
              const IconComp = getCategoryIcon(cat.slug);
              const isActive = category === cat.slug;
              return (
                <button
                  key={cat.slug}
                  aria-pressed={isActive}
                  type="button"
                  onClick={() => handleCategorySelect(cat.slug)}
                  className={`shrink-0 h-9 px-3 rounded-md text-xs font-medium transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    isActive
                      ? "bg-primary text-primary-foreground"
                      : "border border-border bg-card text-foreground hover:bg-muted"
                  }`}
                >
                  <IconComp
                    aria-hidden="true"
                    className={isActive ? "size-3.5" : "size-3.5 text-muted-foreground"}
                  />
                  <span>{cat.name}</span>
                </button>
              );
            })}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="shrink-0 h-9 px-3 rounded-md text-xs font-medium text-primary hover:bg-muted inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Xóa bộ lọc</span>
              </button>
            )}
          </div>
        </section>

        {/* ========================================================================= */}
        {/* KHU VỰC 2: DANH SÁCH DỊCH VỤ ĐANG HOẠT ĐỘNG (S17.1, S17.2, S17.3)         */}
        {/* ========================================================================= */}
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-border">
            <div className="flex flex-wrap items-baseline gap-2.5">
              <h2 className="font-serif text-lg font-semibold text-foreground">
                Dịch vụ phù hợp
              </h2>
              <span className="text-xs text-muted-foreground tabular-nums">
                {isLoading
                  ? "Đang tải..."
                  : `${items.length} kết quả`}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
              <span>Thợ đã xác minh hồ sơ</span>
              <span className="inline-flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-primary shrink-0" />
                Miễn phí di chuyển ≤ 3 km
              </span>
            </div>
          </div>

          {/* Loading Skeleton */}
          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[...Array(6)].map((_, i) => (
                <div
                  key={i}
                  className="bg-card rounded-[10px] border border-border p-5 space-y-4 animate-pulse"
                >
                  <div className="h-4 w-24 bg-muted rounded" />
                  <div className="h-5 w-4/5 bg-muted rounded" />
                  <div className="flex items-center gap-3">
                    <div className="size-10 rounded-md bg-muted" />
                    <div className="flex-1 space-y-1.5">
                      <div className="h-4 w-28 bg-muted rounded" />
                      <div className="h-3 w-36 bg-muted rounded" />
                    </div>
                  </div>
                  <div className="h-9 bg-muted rounded-md" />
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            /* Empty State */
            <div className="py-12 px-4 text-center bg-card rounded-[10px] border border-dashed border-border space-y-3">
              <div className="size-11 mx-auto rounded-md bg-muted text-muted-foreground flex items-center justify-center">
                <SearchX className="w-5 h-5" />
              </div>
              <h3 className="font-serif text-base font-semibold text-foreground">
                Không tìm thấy dịch vụ phù hợp
              </h3>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                Thử đổi từ khóa hoặc nới bớt điều kiện lọc.
              </p>
              <button
                type="button"
                onClick={handleResetFilters}
                className="mt-1 h-9 px-4 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors cursor-pointer"
              >
                Xóa bộ lọc
              </button>
            </div>
          ) : (
            /* Service Cards Grid */
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {items.map((item: ServiceListItem) => (
                <article
                  key={item.id}
                  className="min-w-0 rounded-[10px] border border-border bg-card p-4 sm:p-5 hover:border-primary/50 transition-colors flex flex-col justify-between gap-4 wrap-anywhere"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="truncate">
                        {item.category?.name || "Dịch vụ"}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums shrink-0">
                        <Clock className="w-3.5 h-3.5" />
                        {item.durationMinutes} phút
                      </span>
                    </div>

                    <h3 className="font-serif text-base font-semibold text-foreground leading-snug line-clamp-2">
                      {item.title}
                    </h3>

                    <div className="flex items-center gap-3 pt-1">
                      <Avatar className="size-10 rounded-md border border-border shrink-0">
                        <AvatarImage
                          src={item.provider?.avatar ?? undefined}
                          alt={item.provider?.displayName}
                          className="object-cover"
                        />
                        <AvatarFallback className="rounded-md bg-muted text-foreground font-semibold text-sm">
                          {item.provider?.displayName?.charAt(0) || "T"}
                        </AvatarFallback>
                      </Avatar>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-foreground truncate">
                            {item.provider?.displayName}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 text-xs shrink-0 tabular-nums ${
                              item.provider.reviewCount > 0
                                ? "text-foreground font-medium"
                                : "text-muted-foreground"
                            }`}
                          >
                            <Star
                              className={`w-3.5 h-3.5 ${
                                item.provider.reviewCount > 0
                                  ? "fill-tertiary text-tertiary"
                                  : "text-muted-foreground/70"
                              }`}
                            />
                            {item.provider.reviewCount > 0
                              ? `${item.provider.ratingAverage.toFixed(1)} (${item.provider.reviewCount})`
                              : "Mới"}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground truncate">
                          {item.provider?.experienceYears || 0} năm kinh nghiệm
                        </p>
                      </div>
                    </div>

                    <p className="text-xs text-muted-foreground flex items-center gap-1.5 truncate">
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        {item.provider?.areaName || "Khu vực lân cận"}
                      </span>
                    </p>
                  </div>

                  {/* Chân thẻ gọn: giá + 2 nút hành động cân đối */}
                  <div className="pt-3 border-t border-border space-y-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono text-base font-semibold text-primary tabular-nums">
                        {formatCurrency(item.basePrice)}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {getPriceUnitLabel(item.priceUnit)}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenDetail(item.id)}
                        className="w-full h-9 px-2 rounded-md border border-border bg-card hover:bg-muted text-foreground text-xs font-semibold text-center transition-colors cursor-pointer"
                      >
                        Chi tiết
                      </button>
                      {item.provider?.id ? (
                        <Link
                          href={`/providers/${item.provider.id}?serviceId=${item.id}`}
                          className="w-full h-9 px-2 rounded-md bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold text-center transition-colors inline-flex items-center justify-center"
                        >
                          Xem hồ sơ
                        </Link>
                      ) : (
                        <button
                          type="button"
                          disabled
                          className="w-full h-9 px-2 rounded-md bg-muted text-muted-foreground text-xs font-semibold text-center inline-flex items-center justify-center cursor-not-allowed opacity-60"
                        >
                          Xem hồ sơ
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}

          {/* Phân trang Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-4">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 h-9 px-3.5 rounded-md border border-border bg-card text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Trước</span>
              </button>
              <span className="text-xs font-medium text-muted-foreground tabular-nums">
                Trang {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 h-9 px-3.5 rounded-md border border-border bg-card text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <span>Sau</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </section>
      </main>

      {/* Modal Xem chi tiết dịch vụ S17.3 */}
      <ServiceDetailDialog
        serviceId={selectedServiceId}
        open={detailOpen}
        onClose={handleCloseDetail}
      />
    </div>
  );
}

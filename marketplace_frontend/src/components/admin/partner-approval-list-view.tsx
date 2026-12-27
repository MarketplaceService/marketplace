"use client";

import { VerificationStatus } from "./verification-status";
import { SummaryCount } from "./summary-count";
import { useCategories } from "@/hooks/use-discovery";
import { useAdminProviders } from "@/hooks/use-provider";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  FileCheck,
  Loader2,
  RefreshCw,
  Search,
} from "lucide-react";
import { useState } from "react";
import { PartnerApprovalDetailView } from "./partner-approval-detail-view";

const FALLBACK_CATEGORIES = [
  { id: "sua-dien-lanh", name: "Sửa điện lạnh" },
  { id: "sua-dien-nuoc", name: "Sửa điện nước" },
  { id: "sua-khoa-cua-cuon", name: "Sửa khóa & Cửa cuốn" },
  { id: "thong-tac-ve-sinh", name: "Thông tắc vệ sinh" },
  { id: "ve-sinh-nha-cua", name: "Vệ sinh nhà cửa" },
  { id: "thiet-bi-gia-dung", name: "Thiết bị gia dụng" },
  { id: "son-sua-chong-tham", name: "Sơn sửa & Chống thấm" },
  { id: "do-go-noi-that", name: "Đồ gỗ & Nội thất" },
];

export function PartnerApprovalListView() {
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [selectedStatus, setSelectedStatus] = useState("ALL");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [selectedProviderId, setSelectedProviderId] = useState<string | null>(
    null,
  );

  const { data: apiCategories } = useCategories();
  const categoryOptions =
    apiCategories && apiCategories.length > 0
      ? apiCategories.map((c) => ({ id: c.id, name: c.name }))
      : FALLBACK_CATEGORIES;

  const { data, isLoading, refetch } = useAdminProviders({
    search: searchTerm || undefined,
    category: selectedCategory || undefined,
    status: selectedStatus || undefined,
    page,
    limit: pageSize,
  });

  const stats = data?.stats ?? {
    total: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
  };

  const items = data?.items ?? [];
  const totalFiltered = data?.total ?? items.length;
  const totalPages = Math.max(
    1,
    data?.totalPages ?? Math.ceil(totalFiltered / pageSize),
  );

  const handleResetFilters = () => {
    setSearchTerm("");
    setSelectedCategory("");
    setSelectedStatus("ALL");
    setPage(1);
  };

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-8 sm:py-8">
      {/* 1. Page Title */}
      <div className="mb-6 space-y-1">
        <h1 className="font-serif text-2xl font-semibold text-foreground sm:text-3xl">
          Hồ sơ thợ
        </h1>
        <p className="text-sm text-muted-foreground">
          Thẩm định giấy tờ định danh, chuyên môn và vùng phục vụ trước khi cấp quyền nhận đơn.
        </p>
      </div>

      {/* 2. STAT CARDS */}
      <section className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryCount label="Tổng hồ sơ đăng ký" value={stats.total} />
        <SummaryCount label="Chờ duyệt" value={stats.pending} />
        <SummaryCount label="Đã duyệt" value={stats.approved} />
        <SummaryCount label="Đã từ chối" value={stats.rejected} />
      </section>

      {/* 3. FILTERS BAR */}
      <section className="mb-6 space-y-3 rounded-[10px] border border-border bg-card p-4">
        <div className="flex flex-col gap-3 lg:flex-row">
          {/* Search box */}
          <div className="relative flex-1">
            <Search className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm theo tên hiển thị, họ tên, email, SĐT, mã hồ sơ #01a1d4f3…"
              className="h-10 w-full rounded-md border border-input bg-background pr-4 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Category dropdown */}
            <select
              aria-label="Lọc theo ngành nghề"
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value);
                setPage(1);
              }}
              className="h-10 min-w-[200px] cursor-pointer rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">Ngành nghề: Tất cả</option>
              {categoryOptions.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>

            {/* Reset button */}
            <button
              type="button"
              onClick={handleResetFilters}
              title="Đặt lại bộ lọc"
              aria-label="Đặt lại bộ lọc"
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-md border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Status Filter */}
        <div className="flex items-center gap-2 overflow-x-auto border-t border-border pt-3">
          <span className="mr-1 shrink-0 text-xs font-medium text-muted-foreground">
            Trạng thái:
          </span>
          {[
            { id: "ALL", label: "Tất cả" },
            { id: "PENDING", label: "Chờ duyệt" },
            { id: "APPROVED", label: "Đã duyệt" },
            { id: "REJECTED", label: "Đã từ chối" },
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => {
                setSelectedStatus(pill.id);
                setPage(1);
              }}
              className={`shrink-0 cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                selectedStatus === pill.id
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </section>

      {/* 4. TABLE */}
      <div className="overflow-hidden rounded-[10px] border border-border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/60 text-xs font-medium text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Thợ</th>
                <th className="px-3 py-3">Liên hệ và KN</th>
                <th className="px-3 py-3">Chuyên môn</th>
                <th className="px-3 py-3">Tài liệu</th>
                <th className="px-3 py-3">Ngày ĐK</th>
                <th className="px-3 py-3">Trạng thái</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="py-16 text-center text-muted-foreground">
                    <Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" />
                    <p className="mt-2 text-xs">Đang tải danh sách hồ sơ…</p>
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-16 text-center text-muted-foreground">
                    Không có hồ sơ nào phù hợp với bộ lọc hiện tại.
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const area = item.serviceAreas?.[0];
                  return (
                    <tr
                      key={item.id}
                      className="transition-colors hover:bg-muted/40"
                    >
                      {/* Cột 1: Nhà cung cấp */}
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-accent text-xs font-semibold text-accent-foreground">
                            {item.displayName ? item.displayName[0].toUpperCase() : "P"}
                          </div>
                          <div className="min-w-0">
                            <p className="max-w-[160px] truncate text-xs font-semibold text-foreground">
                              {item.displayName}
                            </p>
                            <p className="max-w-[160px] truncate text-[11px] text-muted-foreground">
                              {item.user?.email || item.user?.name || "Thợ"}
                            </p>
                            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                              #{item.id.slice(0, 8)}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Cột 2: SĐT & Kinh nghiệm */}
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <p className="font-mono font-semibold text-foreground tabular-nums">
                          {item.phone || "—"}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          <span className="font-mono tabular-nums">{item.experienceYears ?? 0}</span>{" "}
                          năm KN
                        </p>
                      </td>

                      {/* Cột 3: Ngành nghề & Vùng */}
                      <td className="px-3 py-3.5">
                        <p className="max-w-[150px] truncate font-medium text-foreground">
                          {item.categoryName || item.categoryId || "Chưa cập nhật"}
                        </p>
                        <p className="font-mono text-[11px] whitespace-nowrap text-muted-foreground tabular-nums">
                          {area?.radiusKm ? `${area.radiusKm} km` : "5.0 km"}
                        </p>
                      </td>

                      {/* Cột 4: Tài liệu KYC */}
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 rounded-md border border-primary/20 bg-accent px-2 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap text-accent-foreground tabular-nums">
                          <FileCheck className="h-3 w-3 shrink-0" />
                          <span>{item.documents?.length ?? 0}/4</span>
                        </span>
                      </td>

                      {/* Cột 5: Ngày đăng ký */}
                      <td className="px-3 py-3.5 font-mono whitespace-nowrap text-muted-foreground tabular-nums">
                        {item.createdAt ? new Date(item.createdAt).toLocaleDateString("vi-VN") : "Hôm nay"}
                      </td>

                      {/* Cột 6: Trạng thái */}
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <VerificationStatus status={item.verificationStatus} />
                      </td>

                      {/* Cột 7: Thao tác */}
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedProviderId(item.id)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Eye className="h-3.5 w-3.5 shrink-0" />
                          <span>Xét duyệt</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* 4. THANH PHÂN TRANG (PAGINATION FOOTER) */}
        <div className="flex flex-col items-center justify-between gap-3 border-t border-border bg-card px-5 py-3.5 text-xs text-muted-foreground sm:flex-row">
          <div className="flex items-center gap-3">
            <span>
              Hiển thị{" "}
              <strong className="font-mono font-semibold text-foreground tabular-nums">
                {totalFiltered === 0 ? 0 : (page - 1) * pageSize + 1}
              </strong>
              –
              <strong className="font-mono font-semibold text-foreground tabular-nums">
                {Math.min(page * pageSize, totalFiltered)}
              </strong>{" "}
              trong tổng số{" "}
              <strong className="font-mono font-semibold text-foreground tabular-nums">
                {totalFiltered}
              </strong>{" "}
              hồ sơ
            </span>
            <div className="hidden h-4 w-px bg-border sm:block" />
            <div className="flex items-center gap-1.5">
              <label
                htmlFor="page-size-select"
                className="hidden text-xs text-muted-foreground sm:inline"
              >
                Hiển thị:
              </label>
              <select
                id="page-size-select"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="cursor-pointer rounded-md border border-input bg-card px-2.5 py-1 font-mono text-xs font-medium text-foreground tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value={5}>5 / trang</option>
                <option value={10}>10 / trang</option>
                <option value={20}>20 / trang</option>
              </select>
            </div>
          </div>

          {/* Controls */}
          {totalFiltered > 0 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40"
                title="Trang trước"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => {
                if (
                  p === 1 ||
                  p === totalPages ||
                  (p >= page - 1 && p <= page + 1)
                ) {
                  const isActive = p === page;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPage(p)}
                      className={`flex h-8 min-w-[32px] cursor-pointer items-center justify-center rounded-md px-2 font-mono text-xs font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        isActive
                          ? "border border-primary bg-primary text-primary-foreground"
                          : "border border-border text-foreground hover:bg-muted"
                      }`}
                    >
                      {p}
                    </button>
                  );
                }
                if (p === page - 2 || p === page + 2) {
                  return (
                    <span
                      key={p}
                      className="px-1 text-xs text-muted-foreground"
                    >
                      …
                    </span>
                  );
                }
                return null;
              })}

              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40"
                title="Trang kế tiếp"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 5. APPRAISAL MODAL (SCREEN 10) */}
      {selectedProviderId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-in fade-in sm:p-6"
          onClick={() => setSelectedProviderId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Thẩm định hồ sơ đối tác"
            className="max-h-[92dvh] w-full max-w-4xl overflow-y-auto overscroll-contain rounded-xl border border-border bg-card"
            onClick={(e) => e.stopPropagation()}
          >
            <PartnerApprovalDetailView
              providerId={selectedProviderId}
              isModal
              onClose={() => {
                setSelectedProviderId(null);
                refetch();
              }}
            />
          </div>
        </div>
      )}
    </main>
  );
}

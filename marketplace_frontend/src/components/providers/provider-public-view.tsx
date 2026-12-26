"use client";

import { StatusLabel } from "@/components/ui/status-label";
import { ReportFormDialog } from "@/components/report/report-form-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useCurrentUser } from "@/hooks/use-auth";
import { useCreateConversation } from "@/hooks/use-chat";
import {
  useProviderRadar,
  useProviderReviews,
  usePublicProvider,
} from "@/hooks/use-provider";
import {
  BadgeCheck,
  ChevronRight,
  Flag,
  Loader2,
  MapPin,
  MessageSquare,
  Star,
  Wrench,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatKm } from "../provider/schedule/service-area-card";
import { ProviderRadarCard } from "./provider-radar-card";
import { ProviderReviewsCard } from "./provider-reviews-card";
import { SlotPicker } from "./slot-picker";

// Form đăng ký lưu tên ngành nghề kèm số thứ tự, ví dụ "1. Điện lạnh (Điều hòa, ...)"
const categoryLabel = (category: string | null) =>
  category?.replace(/^\d+\.\s*/, "").trim() || null;

export function ProviderPublicView({
  providerId,
  serviceId,
}: {
  providerId: string;
  serviceId?: string;
}) {
  const router = useRouter();
  const [reviewsPage, setReviewsPage] = useState(1);
  const [reportDialogOpen, setReportDialogOpen] = useState(false);
  const { data: currentUser } = useCurrentUser();
  const { data: provider, isLoading, isError } = usePublicProvider(providerId);
  const { data: radar, isLoading: radarLoading } = useProviderRadar(providerId);
  const { data: reviewsData, isLoading: reviewsLoading } = useProviderReviews(
    providerId,
    { page: reviewsPage, limit: 5 },
  );
  const { mutate: openConversation, isPending: isOpeningChat } =
    useCreateConversation();

  const handleDirectChat = () => {
    if (!currentUser || currentUser.isAnonymous) {
      const redirect = encodeURIComponent(`/providers/${providerId}`);
      router.push(`/auth/signin?redirect=${redirect}`);
      return;
    }
    openConversation(
      { providerId },
      {
        onSuccess: (conv) => {
          router.push(`/messages?conversationId=${conv.id}`);
        },
      },
    );
  };

  const handleOpenReportProvider = () => {
    if (!currentUser || currentUser.isAnonymous) {
      const redirect = encodeURIComponent(`/providers/${providerId}`);
      router.push(`/auth/signin?redirect=${redirect}`);
      return;
    }
    setReportDialogOpen(true);
  };

  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8 sm:px-6">
        <div className="h-40 animate-pulse rounded-[10px] bg-muted" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="h-96 animate-pulse rounded-[10px] bg-muted lg:col-span-5" />
          <div className="h-96 animate-pulse rounded-[10px] bg-muted lg:col-span-7" />
        </div>
      </div>
    );
  }

  if (isError || !provider) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-16 text-center sm:px-8">
        <p className="text-lg font-semibold text-foreground">Không tìm thấy thợ này</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Hồ sơ có thể chưa được duyệt hoặc đã ngừng hoạt động.
        </p>
        <Link
          href="/"
          className="mt-4 inline-block text-sm font-semibold text-primary hover:underline"
        >
          Về trang chủ
        </Link>
      </div>
    );
  }

  const category = categoryLabel(provider.category);
  const area = provider.serviceArea;

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground"
      >
        <Link href="/" className="hover:text-foreground">
          Trang chủ
        </Link>
        {category && (
          <>
            <ChevronRight className="size-3.5" />
            <span>{category}</span>
          </>
        )}
        <ChevronRight className="size-3.5" />
        <span className="font-medium text-foreground">{provider.displayName}</span>
      </nav>

      <section className="rounded-[10px] border border-border bg-card p-5 sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <Avatar className="size-20 shrink-0 self-start rounded-[10px] border border-border sm:size-24">
            {provider.avatarUrl && (
              <AvatarImage
                src={provider.avatarUrl}
                alt={provider.displayName}
                className="rounded-[10px] object-cover"
              />
            )}
            <AvatarFallback className="rounded-[10px] bg-muted text-2xl font-semibold text-foreground sm:text-3xl">
              {provider.displayName.charAt(0).toUpperCase()}
            </AvatarFallback>
          </Avatar>

          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                {provider.displayName}
              </h1>
              <StatusLabel tone="success">Đã xác minh hồ sơ và chứng chỉ</StatusLabel>
              <StatusLabel tone={provider.isOnline ? "success" : "neutral"}>
                {provider.isOnline ? "Sẵn sàng nhận việc" : "Đang tạm nghỉ"}
              </StatusLabel>
            </div>

            <ul className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
              {category && (
                <li className="flex items-center gap-1.5">
                  <Wrench className="size-4 shrink-0 text-muted-foreground" />
                  <span>{category}</span>
                </li>
              )}
              {provider.experienceYears !== null && (
                <li className="flex items-center gap-1.5">
                  <BadgeCheck className="size-4 shrink-0 text-muted-foreground" />
                  <span>
                    <span className="font-mono tabular-nums">{provider.experienceYears}</span> năm kinh nghiệm
                  </span>
                </li>
              )}
              {area && (
                <li className="flex items-center gap-1.5">
                  <MapPin className="size-4 shrink-0 text-muted-foreground" />
                  <span>
                    {area.areaName ? `${area.areaName} — ` : ""}Bán kính phục vụ{" "}
                    <span className="font-mono tabular-nums">{formatKm(area.radiusKm)}</span> km
                  </span>
                </li>
              )}
              <li className="flex items-center gap-1.5">
                <Star
                  className={
                    provider.reviewCount > 0
                      ? "size-4 shrink-0 fill-tertiary text-tertiary"
                      : "size-4 shrink-0 text-muted-foreground"
                  }
                />
                {provider.reviewCount > 0 ? (
                  <span>
                    <strong className="font-mono text-foreground tabular-nums">
                      {provider.ratingAverage.toFixed(1)} / 5.0
                    </strong>{" "}
                    <span>(<span className="font-mono tabular-nums">{provider.reviewCount}</span> đánh giá)</span>
                  </span>
                ) : (
                  <span>Chưa có đánh giá</span>
                )}
              </li>
            </ul>

            {provider.bio && (
              <p className="max-w-3xl text-sm leading-relaxed text-foreground/85">
                {provider.bio}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                disabled={isOpeningChat}
                onClick={handleDirectChat}
                className="h-10 gap-2 rounded-md border-border text-foreground hover:bg-muted"
              >
                {isOpeningChat ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <MessageSquare className="size-4" />
                )}
                Nhắn tin tư vấn
              </Button>

              {currentUser?.role !== "admin" && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleOpenReportProvider}
                  className="h-10 gap-1.5 rounded-md text-xs font-medium text-muted-foreground hover:bg-destructive-subtle hover:text-destructive"
                >
                  <Flag className="size-3.5" />
                  Báo cáo thợ
                </Button>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Cột phải trên desktop, ưu tiên lên đầu trên mobile 375px: Chọn dịch vụ, giá & lịch đặt */}
        <section className="order-1 lg:order-2 lg:col-span-7 lg:sticky lg:top-20">
          <SlotPicker
            providerId={provider.id}
            serviceId={serviceId}
            isOnline={provider.isOnline}
            services={provider.services}
          />
        </section>

        {/* Cột trái trên desktop: Radar uy tín 5 chiều + Danh sách đánh giá */}
        <section className="order-2 space-y-6 lg:order-1 lg:col-span-5">
          <ProviderRadarCard radar={radar} isLoading={radarLoading} />
          <ProviderReviewsCard
            data={reviewsData}
            isLoading={reviewsLoading}
            page={reviewsPage}
            onPageChange={setReviewsPage}
          />
        </section>
      </div>
      <ReportFormDialog
        open={reportDialogOpen}
        onOpenChange={setReportDialogOpen}
        reportedProviderId={provider.id}
        providerName={provider.displayName}
      />
    </div>
  );
}

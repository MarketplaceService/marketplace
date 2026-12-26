"use client";

import { Button } from "@/components/ui/button";
import { useCurrentUser } from "@/hooks/use-auth";
import { useServiceDetail } from "@/hooks/use-discovery";
import { useProviderSlotsRealtime } from "@/hooks/use-realtime-sync";
import { useAvailableSlots } from "@/hooks/use-schedule";
import { formatVnd } from "@/lib/travel-fee";
import { cn } from "@/lib/utils";
import {
  addDays,
  DAY_NAMES,
  DAY_SHORT_NAMES,
  dayOfWeekOf,
  formatDateOnly,
  todayInVietnam,
} from "@/lib/vn-time";
import type { PublicProviderServiceItem } from "@/services/provider.services";
import type { AvailableSlot, SlotStatus } from "@/services/schedule.services";
import { AlertCircle, CalendarCheck, ChevronLeft, ChevronRight, Clock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

// Backend chỉ trả khung giờ trong 30 ngày tới
const MAX_DAYS_AHEAD = 30;
const DAYS_PER_PAGE = 7;
const DEFAULT_SLOT_MINUTES = 60;

const STATUS_LEGEND: { status: SlotStatus; label: string; swatchClass: string }[] = [
  { status: "AVAILABLE", label: "Còn trống", swatchClass: "border-border bg-card text-foreground" },
  { status: "HELD", label: "Tạm giữ", swatchClass: "border-warning/30 bg-warning-subtle text-warning" },
  { status: "BOOKED", label: "Đã kín", swatchClass: "border-border bg-muted text-muted-foreground" },
];

const PRICE_UNIT_LABELS: Record<"FIXED" | "HOURLY" | "FROM", string> = {
  FIXED: "Trọn gói",
  HOURLY: "Theo giờ",
  FROM: "Giá từ",
};

export function SlotPicker({
  providerId,
  serviceId,
  isOnline = true,
  services = [],
}: {
  providerId: string;
  serviceId?: string;
  isOnline?: boolean;
  services?: PublicProviderServiceItem[];
}) {
  const router = useRouter();
  const { data: currentUser, isLoading: isAuthLoading } = useCurrentUser();
  useProviderSlotsRealtime(providerId);
  const [today] = useState(() => todayInVietnam());
  const lastDay = addDays(today, MAX_DAYS_AHEAD);
  const [pageStart, setPageStart] = useState(today);
  const [selectedDate, setSelectedDate] = useState(today);
  // Chỉ lưu khung giờ chọn nháp ở client; chỉ khóa/giữ lịch khi người dùng đã đăng nhập và đặt lịch
  const [selectedStartAt, setSelectedStartAt] = useState<string | null>(null);
  const [selectedRangeLabel, setSelectedRangeLabel] = useState<string | null>(null);
  const [pickedServiceId, setPickedServiceId] = useState<string | null>(() => {
    if (serviceId && services.some((item) => item.id === serviceId)) {
      return serviceId;
    }
    return services[0]?.id ?? null;
  });

  const activeServiceId =
    pickedServiceId && services.some((item) => item.id === pickedServiceId)
      ? pickedServiceId
      : serviceId && services.some((item) => item.id === serviceId)
        ? serviceId
        : (services[0]?.id ?? serviceId ?? null);

  const matchedProviderService =
    services.find((item) => item.id === activeServiceId) ?? null;

  const { data: selectedService } = useServiceDetail(
    matchedProviderService ? null : activeServiceId,
  );
  // Chỉ dùng thời lượng của dịch vụ khi dịch vụ đúng là của thợ đang xem
  const durationMinutes =
    matchedProviderService?.durationMinutes ??
    (selectedService?.provider?.id === providerId && selectedService.durationMinutes > 0
      ? selectedService.durationMinutes
      : DEFAULT_SLOT_MINUTES);

  const days = Array.from({ length: DAYS_PER_PAGE }, (_, index) => addDays(pageStart, index)).filter(
    (date) => date <= lastDay,
  );

  const { data, isLoading, isError } = useAvailableSlots(
    providerId,
    selectedDate,
    durationMinutes,
  );
  const slots = data?.slots ?? [];
  const selectedSlot =
    slots.find((slot) => slot.startAt === selectedStartAt && slot.status === "AVAILABLE") ?? null;
  // Khi dữ liệu lịch trống tải xong mà khung giờ khách vừa chọn không còn AVAILABLE
  // (bị người khác đặt/giữ hoặc thợ khóa lịch), hiện thông báo ngay nhưng vẫn giữ dịch vụ và ngày đang xem.
  const selectedSlotUnavailable =
    Boolean(selectedStartAt) && !isLoading && Boolean(data) && !selectedSlot;

  const selectDate = (date: string) => {
    setSelectedDate(date);
    setSelectedStartAt(null);
    setSelectedRangeLabel(null);
  };

  const movePage = (direction: 1 | -1) => {
    const nextStart = addDays(pageStart, direction * DAYS_PER_PAGE);
    setPageStart(nextStart);
    selectDate(nextStart);
  };

  const handleContinue = () => {
    if (!isOnline || !selectedSlot || !activeServiceId || isAuthLoading) return;
    const bookUrl = `/providers/${providerId}/book?serviceId=${encodeURIComponent(
      activeServiceId,
    )}&startAt=${encodeURIComponent(selectedSlot.startAt)}`;

    if (!currentUser) {
      router.push(`/auth/signin?redirect=${encodeURIComponent(bookUrl)}`);
      return;
    }
    router.push(bookUrl);
  };

  const selectedPrice =
    matchedProviderService?.basePrice ??
    (selectedService?.provider?.id === providerId ? selectedService.basePrice : null);
  const selectedDayLabel = `${DAY_NAMES[dayOfWeekOf(selectedDate)]}, ${formatDateOnly(selectedDate)}`;

  return (
    <section className="rounded-[10px] border border-border bg-card p-5 sm:p-6">
      {!isOnline && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-3 rounded-md border border-warning/30 bg-warning-subtle/60 p-3.5 text-sm text-foreground"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-warning" />
          <div>
            <p className="font-semibold text-warning">Thợ hiện đang tạm nghỉ nhận việc</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Bạn vẫn có thể xem lịch dự kiến bên dưới nhưng hiện chưa thể gửi yêu cầu đặt lịch mới cho thợ này.
            </p>
          </div>
        </div>
      )}

      {services.length > 0 && (
        <div className="mb-5 border-b border-border pb-5">
          <p className="mb-2.5 text-xs font-semibold text-muted-foreground">
            Chọn dịch vụ cần đặt
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {services.map((item) => {
              const isPicked = item.id === activeServiceId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setPickedServiceId(item.id);
                    setSelectedStartAt(null);
                    setSelectedRangeLabel(null);
                  }}
                  aria-pressed={isPicked}
                  className={cn(
                    "flex cursor-pointer items-center justify-between gap-3 rounded-md border p-3 text-left transition-colors",
                    isPicked
                      ? "border-primary bg-accent/40"
                      : "border-border bg-card hover:border-primary/40 hover:bg-muted/40",
                  )}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">{item.title}</p>
                    <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                      <span>{PRICE_UNIT_LABELS[item.priceUnit]}</span>
                      <span className="h-3 w-px bg-border" aria-hidden="true" />
                      <span className="font-mono tabular-nums">{item.durationMinutes} phút</span>
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-sm font-semibold text-primary tabular-nums">
                    {formatVnd(item.basePrice)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-lg font-semibold text-foreground sm:text-xl">Chọn ngày và giờ</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Khung giờ trống được tính theo lịch làm việc và ngày nghỉ của thợ
          </p>
        </div>
        <ul className="flex flex-wrap gap-1.5 text-[11px] font-medium">
          {STATUS_LEGEND.map((item) => (
            <li
              key={item.status}
              className={cn("rounded-md border px-2 py-0.5", item.swatchClass)}
            >
              {item.label}
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-5">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-xs font-semibold text-muted-foreground">
            Chọn ngày phục vụ (tháng <span className="font-mono tabular-nums">{selectedDate.slice(5, 7)}/{selectedDate.slice(0, 4)}</span>)
          </p>
          <div className="flex gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={pageStart <= today}
              onClick={() => movePage(-1)}
              aria-label="Tuần trước"
              className="rounded-md"
            >
              <ChevronLeft />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={addDays(pageStart, DAYS_PER_PAGE) > lastDay}
              onClick={() => movePage(1)}
              aria-label="Tuần sau"
              className="rounded-md"
            >
              <ChevronRight />
            </Button>
          </div>
        </div>
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
          {days.map((date) => {
            const isSelected = date === selectedDate;
            return (
              <button
                key={date}
                type="button"
                onClick={() => selectDate(date)}
                aria-pressed={isSelected}
                className={cn(
                  "cursor-pointer rounded-md border px-1 py-2 text-center transition-colors",
                  isSelected
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card hover:bg-muted",
                )}
              >
                <span
                  className={cn(
                    "block text-[11px] font-medium",
                    isSelected ? "text-primary-foreground/85" : "text-muted-foreground",
                  )}
                >
                  {DAY_SHORT_NAMES[dayOfWeekOf(date)]}
                </span>
                <span className="block font-mono text-sm font-semibold tabular-nums sm:text-base">{date.slice(8, 10)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="flex flex-wrap items-center gap-x-2 text-xs font-semibold text-muted-foreground">
            <span>Khung giờ khả dụng</span>
            <span className="h-3 w-px bg-border" aria-hidden="true" />
            <span className="text-foreground">{selectedDayLabel}</span>
          </p>
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <Clock className="size-3.5" />
            Thời lượng: <span className="font-mono tabular-nums">{durationMinutes}</span> phút
          </span>
        </div>

        {selectedSlotUnavailable && (
          <div
            role="alert"
            className="mb-3 flex items-start gap-2.5 rounded-md border border-warning/30 bg-warning-subtle/60 p-3.5 text-sm text-foreground"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-warning" />
            <div>
              <p className="font-semibold">
                Khung giờ {selectedRangeLabel ? `${selectedRangeLabel} ` : ""}bạn vừa chọn không còn trống
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Lịch của thợ vừa được cập nhật. Dịch vụ và ngày bạn chọn vẫn được giữ nguyên — hãy chọn một khung giờ còn trống khác.
              </p>
            </div>
          </div>
        )}

        {isLoading ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {Array.from({ length: 6 }, (_, index) => (
              <div
                key={index}
                className="h-14 animate-pulse rounded-md bg-muted"
              />
            ))}
          </div>
        ) : isError ? (
          <p className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            Không tải được khung giờ, bạn hãy thử lại sau.
          </p>
        ) : slots.length === 0 ? (
          <p className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            Thợ không nhận lịch vào ngày này hoặc đã hết khung giờ trống. Bạn hãy chọn ngày khác.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {slots.map((slot) => (
              <SlotCard
                key={slot.startAt}
                slot={slot}
                isSelected={selectedSlot?.startAt === slot.startAt}
                onSelect={() => {
                  setSelectedStartAt(slot.startAt);
                  setSelectedRangeLabel(`${slot.startTime} - ${slot.endTime}`);
                }}
              />
            ))}
          </div>
        )}
      </div>

      <div className="mt-5 flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-2 text-sm text-muted-foreground">
          <CalendarCheck className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          {selectedSlot ? (
            <div className="min-w-0">
              <p className="text-foreground">
                <strong className="font-mono font-semibold tabular-nums">
                  {selectedSlot.startTime} - {selectedSlot.endTime}
                </strong>{" "}
                <span className="text-muted-foreground">{selectedDayLabel}</span>
              </p>
              {selectedPrice !== null && (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Giá dịch vụ: <span className="font-mono font-semibold text-primary tabular-nums">{formatVnd(selectedPrice)}</span>
                </p>
              )}
            </div>
          ) : (
            <span>Chọn một khung giờ còn trống để tiếp tục</span>
          )}
        </div>
        <Button
          type="button"
          size="lg"
          disabled={!isOnline || !selectedSlot || !activeServiceId || isAuthLoading}
          onClick={handleContinue}
          className="shrink-0 rounded-md px-5"
        >
          {!isOnline
            ? "Thợ đang tạm nghỉ"
            : !isAuthLoading && !currentUser
              ? "Đăng nhập để đặt lịch"
              : "Tiếp tục đặt lịch"}
        </Button>
      </div>
    </section>
  );
}

function SlotCard({
  slot,
  isSelected,
  onSelect,
}: {
  slot: AvailableSlot;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const range = `${slot.startTime} - ${slot.endTime}`;

  if (slot.status === "BOOKED") {
    return (
      <div className="flex items-center justify-between rounded-md border border-border bg-muted p-3 text-muted-foreground opacity-65">
        <div>
          <p className="font-mono text-sm font-semibold line-through tabular-nums">{range}</p>
          <p className="text-xs">Đã kín lịch</p>
        </div>
      </div>
    );
  }

  if (slot.status === "HELD") {
    return (
      <div className="flex items-center justify-between rounded-md border border-warning/30 bg-warning-subtle/70 p-3 text-warning">
        <div>
          <p className="font-mono text-sm font-semibold tabular-nums">{range}</p>
          <p className="text-xs">Đang tạm giữ</p>
        </div>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={isSelected}
      className={cn(
        "flex cursor-pointer items-center rounded-md border p-3 text-left transition-colors",
        isSelected
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-card text-foreground hover:border-primary/60 hover:bg-muted/50",
      )}
    >
      <div>
        <p className="font-mono text-sm font-semibold tabular-nums">{range}</p>
        <p className={cn("text-xs", isSelected ? "text-primary-foreground/85" : "text-muted-foreground")}>
          {isSelected ? "Đang chọn" : "Còn trống"}
        </p>
      </div>
    </button>
  );
}

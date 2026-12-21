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
import {
  AlertCircle,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  CirclePlus,
  Clock,
  LockKeyhole,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

// Backend chỉ trả khung giờ trong 30 ngày tới
const MAX_DAYS_AHEAD = 30;
const DAYS_PER_PAGE = 7;
const DEFAULT_SLOT_MINUTES = 60;

const STATUS_LEGEND: { status: SlotStatus; label: string; dotClass: string }[] = [
  { status: "AVAILABLE", label: "Còn trống", dotClass: "bg-primary" },
  { status: "HELD", label: "Tạm giữ", dotClass: "bg-warning" },
  { status: "BOOKED", label: "Đã kín", dotClass: "bg-muted-foreground/50" },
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

  const selectedDayLabel = `${DAY_NAMES[dayOfWeekOf(selectedDate)]}, ${formatDateOnly(selectedDate)}`;

  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-xs sm:p-6">
      {!isOnline && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-3 rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm text-foreground"
        >
          <AlertCircle className="mt-0.5 size-5 shrink-0 text-warning" />
          <div>
            <p className="font-semibold">Thợ hiện đang tạm nghỉ nhận việc</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Bạn vẫn có thể xem lịch dự kiến bên dưới nhưng hiện chưa thể gửi yêu cầu đặt lịch mới cho thợ này.
            </p>
          </div>
        </div>
      )}

      {services.length > 0 && (
        <div className="mb-5 border-b border-border pb-5">
          <p className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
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
                    "flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 text-left transition-colors",
                    isPicked
                      ? "border-primary bg-primary/5 ring-2 ring-primary/20"
                      : "border-border hover:bg-muted/60",
                  )}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">{item.title}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {PRICE_UNIT_LABELS[item.priceUnit]} • {item.durationMinutes} phút
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-bold text-primary">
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
          <h2 className="text-lg font-bold text-foreground">Chọn ngày &amp; khung giờ phục vụ</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Khung giờ trống được tính theo lịch làm việc và ngày nghỉ của thợ
          </p>
        </div>
        <ul className="flex flex-wrap gap-3 text-xs text-muted-foreground">
          {STATUS_LEGEND.map((item) => (
            <li
              key={item.status}
              className="flex items-center gap-1.5"
            >
              <span className={cn("size-2.5 rounded-full", item.dotClass)} />
              {item.label}
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-5">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Chọn ngày phục vụ (tháng {selectedDate.slice(5, 7)}/{selectedDate.slice(0, 4)})
          </p>
          <div className="flex gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={pageStart <= today}
              onClick={() => movePage(-1)}
              aria-label="Tuần trước"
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
                  "cursor-pointer rounded-xl border px-1 py-2.5 text-center transition-colors",
                  isSelected
                    ? "border-primary bg-primary text-primary-foreground shadow-xs ring-2 ring-primary/20"
                    : "border-border hover:bg-muted",
                )}
              >
                <span
                  className={cn(
                    "block text-[11px] font-medium",
                    isSelected ? "text-primary-foreground/80" : "text-muted-foreground",
                  )}
                >
                  {DAY_SHORT_NAMES[dayOfWeekOf(date)]}
                </span>
                <span className="block text-base font-bold">{date.slice(8, 10)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Khung giờ khả dụng • {selectedDayLabel}
          </p>
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <Clock className="size-3.5" />
            Thời lượng: {durationMinutes} phút
          </span>
        </div>

        {selectedSlotUnavailable && (
          <div
            role="alert"
            className="mb-3 flex items-start gap-2.5 rounded-xl border border-warning/50 bg-warning/10 p-3 text-sm text-foreground"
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
                className="h-16 animate-pulse rounded-xl bg-muted"
              />
            ))}
          </div>
        ) : isError ? (
          <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            Không tải được khung giờ, bạn hãy thử lại sau.
          </p>
        ) : slots.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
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
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <CalendarCheck className="size-4 text-primary" />
          {selectedSlot ? (
            <span>
              Đã chọn{" "}
              <strong className="text-foreground">
                {selectedSlot.startTime} - {selectedSlot.endTime}
              </strong>{" "}
              • {selectedDayLabel}
            </span>
          ) : (
            <span>Chọn một khung giờ còn trống để tiếp tục</span>
          )}
        </p>
        <Button
          type="button"
          size="lg"
          disabled={!isOnline || !selectedSlot || !activeServiceId || isAuthLoading}
          onClick={handleContinue}
          className="px-4"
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
      <div className="flex items-center justify-between rounded-xl border border-border bg-muted/50 p-3 text-muted-foreground">
        <div>
          <p className="text-sm font-semibold line-through">{range}</p>
          <p className="text-xs">Đã kín lịch</p>
        </div>
      </div>
    );
  }

  if (slot.status === "HELD") {
    return (
      <div className="flex items-center justify-between rounded-xl border border-warning/40 bg-warning/10 p-3 text-warning">
        <div>
          <p className="text-sm font-semibold">{range}</p>
          <p className="text-xs">Đang tạm giữ</p>
        </div>
        <LockKeyhole className="size-4" />
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={isSelected}
      className={cn(
        "flex cursor-pointer items-center justify-between rounded-xl p-3 text-left text-primary transition-colors",
        isSelected
          ? "border-2 border-primary bg-primary/10 ring-2 ring-primary/20"
          : "border border-primary/30 bg-primary/5 hover:bg-primary/10",
      )}
    >
      <div>
        <p className="text-sm font-semibold">{range}</p>
        <p className="text-xs">{isSelected ? "Đang chọn" : "Sẵn sàng phục vụ"}</p>
      </div>
      <CirclePlus className="size-4" />
    </button>
  );
}

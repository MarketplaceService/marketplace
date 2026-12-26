"use client";

import { Popover } from "@base-ui/react/popover";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Clock } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { nowAsDatetimeLocal, todayInVietnam } from "@/lib/vn-time";

// Thứ Hai lên đầu chuẩn lịch Việt Nam, Chủ Nhật xếp cuối
const WEEKDAY_HEADERS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

const MONTH_OPTIONS = Array.from({ length: 12 }, (_, index) => ({
  value: index + 1,
  label: `Tháng ${index + 1}`,
}));

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const ALL_MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));

interface CalendarCell {
  date: string;
  day: number;
  inCurrentMonth: boolean;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatIsoDate(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function parseDateParts(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function parseTimeParts(value: string): { hour: string; minute: string } | null {
  const match = /^(\d{2}):(\d{2})/.exec(value);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return { hour: match[1], minute: match[2] };
}

function splitDateTime(value: string): { date: string; time: string } {
  if (!value) return { date: "", time: "" };
  const [datePart = "", timePart = ""] = value.split("T");
  return {
    date: parseDateParts(datePart) ? datePart.slice(0, 10) : "",
    time: parseTimeParts(timePart) ? timePart.slice(0, 5) : "",
  };
}

function formatDisplayDate(dateStr: string): string {
  const parts = parseDateParts(dateStr);
  if (!parts) return "";
  return `${pad2(parts.day)}/${pad2(parts.month)}/${parts.year}`;
}

function buildCalendarGrid(year: number, month: number): CalendarCell[] {
  const firstWeekday = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const totalDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const prevMonthYear = month === 1 ? year - 1 : year;
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevMonthDays = new Date(Date.UTC(prevMonthYear, prevMonth, 0)).getUTCDate();

  const nextMonthYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;

  const cells: CalendarCell[] = [];

  for (let i = firstWeekday - 1; i >= 0; i--) {
    const day = prevMonthDays - i;
    cells.push({
      date: formatIsoDate(prevMonthYear, prevMonth, day),
      day,
      inCurrentMonth: false,
    });
  }

  for (let day = 1; day <= totalDays; day++) {
    cells.push({
      date: formatIsoDate(year, month, day),
      day,
      inCurrentMonth: true,
    });
  }

  let nextDay = 1;
  while (cells.length < 42) {
    cells.push({
      date: formatIsoDate(nextMonthYear, nextMonth, nextDay),
      day: nextDay,
      inCurrentMonth: false,
    });
    nextDay++;
  }

  return cells;
}

function resolveYearRange(
  currentYear: number,
  fromYear?: number,
  toYear?: number,
  extraYears: (number | undefined)[] = [],
): number[] {
  let minY = fromYear ?? currentYear - 10;
  let maxY = toYear ?? currentYear + 10;

  for (const y of extraYears) {
    if (typeof y === "number" && Number.isFinite(y)) {
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  const years: number[] = [];
  for (let y = minY; y <= maxY; y++) {
    years.push(y);
  }
  return years;
}

interface CalendarGridProps {
  selectedDate: string;
  viewYear: number;
  viewMonth: number;
  today: string;
  minDate?: string;
  maxDate?: string;
  years: number[];
  onChangeView: (year: number, month: number) => void;
  onSelectDate: (date: string) => void;
}

function CalendarGrid({
  selectedDate,
  viewYear,
  viewMonth,
  today,
  minDate,
  maxDate,
  years,
  onChangeView,
  onSelectDate,
}: CalendarGridProps) {
  const cells = buildCalendarGrid(viewYear, viewMonth);
  const minYear = years[0] ?? viewYear;
  const maxYear = years[years.length - 1] ?? viewYear;

  const canGoPrev = viewYear > minYear || viewMonth > 1;
  const canGoNext = viewYear < maxYear || viewMonth < 12;

  const goPrevMonth = () => {
    if (!canGoPrev) return;
    if (viewMonth === 1) {
      onChangeView(viewYear - 1, 12);
    } else {
      onChangeView(viewYear, viewMonth - 1);
    }
  };

  const goNextMonth = () => {
    if (!canGoNext) return;
    if (viewMonth === 12) {
      onChangeView(viewYear + 1, 1);
    } else {
      onChangeView(viewYear, viewMonth + 1);
    }
  };

  return (
    <div>
      {/* Điều hướng tháng / năm */}
      <div className="mb-3 flex items-center justify-between gap-1">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Tháng trước"
          disabled={!canGoPrev}
          onClick={goPrevMonth}
        >
          <ChevronLeft />
        </Button>

        <div className="flex items-center gap-1.5">
          <select
            aria-label="Chọn tháng"
            value={viewMonth}
            onChange={(e) => onChangeView(viewYear, Number(e.target.value))}
            className="h-8 cursor-pointer rounded-md border border-input bg-background px-2 text-xs font-semibold text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            {MONTH_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Chọn năm"
            value={viewYear}
            onChange={(e) => onChangeView(Number(e.target.value), viewMonth)}
            className="h-8 cursor-pointer rounded-md border border-input bg-background px-2 text-xs font-semibold tabular-nums text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Tháng sau"
          disabled={!canGoNext}
          onClick={goNextMonth}
        >
          <ChevronRight />
        </Button>
      </div>

      {/* Hàng thứ trong tuần */}
      <div className="mb-1 grid grid-cols-7 text-center">
        {WEEKDAY_HEADERS.map((label) => (
          <span
            key={label}
            className="py-1 text-xs font-medium text-muted-foreground select-none"
          >
            {label}
          </span>
        ))}
      </div>

      {/* Lưới 42 ngày */}
      <div className="grid grid-cols-7 gap-0.5">
        {cells.map((cell) => {
          const isSelected = selectedDate === cell.date;
          const isToday = today === cell.date;
          const isDisabled =
            (minDate !== undefined && cell.date < minDate) ||
            (maxDate !== undefined && cell.date > maxDate);

          return (
            <button
              key={cell.date}
              type="button"
              disabled={isDisabled}
              aria-pressed={isSelected}
              aria-label={formatDisplayDate(cell.date)}
              onClick={() => onSelectDate(cell.date)}
              className={cn(
                "flex h-9 w-full cursor-pointer items-center justify-center rounded-lg text-sm tabular-nums transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                !cell.inCurrentMonth && !isSelected && "text-muted-foreground/50",
                cell.inCurrentMonth && !isSelected && "text-foreground hover:bg-muted",
                !cell.inCurrentMonth && !isSelected && !isDisabled && "hover:bg-muted/60",
                isToday && !isSelected && "font-semibold ring-1 ring-primary/60",
                isSelected && "bg-primary font-semibold text-primary-foreground hover:bg-primary/90",
                isDisabled && "pointer-events-none cursor-not-allowed opacity-35",
              )}
            >
              {cell.day}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface DatePickerProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  min?: string;
  max?: string;
  disabled?: boolean;
  invalid?: boolean;
  clearable?: boolean;
  fromYear?: number;
  toYear?: number;
  className?: string;
  align?: "start" | "center" | "end";
  "aria-label"?: string;
}

export function DatePicker({
  id,
  value,
  onChange,
  placeholder = "Chọn ngày",
  min,
  max,
  disabled = false,
  invalid = false,
  clearable = true,
  fromYear,
  toYear,
  className,
  align = "start",
  "aria-label": ariaLabel,
}: DatePickerProps) {
  const today = todayInVietnam();
  const todayParts = parseDateParts(today)!;
  const selectedParts = parseDateParts(value);

  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(selectedParts?.year ?? todayParts.year);
  const [viewMonth, setViewMonth] = useState(selectedParts?.month ?? todayParts.month);

  const minParts = min ? parseDateParts(min) : null;
  const maxParts = max ? parseDateParts(max) : null;

  const years = resolveYearRange(todayParts.year, fromYear, toYear, [
    selectedParts?.year,
    minParts?.year,
    maxParts?.year,
    viewYear,
  ]);

  const todayDisabled =
    (min !== undefined && today < min) || (max !== undefined && today > max);

  const handleOpenChange = (nextOpen: boolean) => {
    if (disabled) return;
    if (nextOpen) {
      const anchor = selectedParts ?? todayParts;
      setViewYear(anchor.year);
      setViewMonth(anchor.month);
    }
    setOpen(nextOpen);
  };

  const handleSelectDate = (date: string) => {
    onChange(date);
    setOpen(false);
  };

  const displayValue = formatDisplayDate(value);

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <Popover.Trigger
        id={id}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        render={
          <Button
            type="button"
            variant="outline"
            className={cn(
              "h-9 w-full justify-start gap-2 border-input bg-transparent px-2.5 font-normal text-foreground hover:bg-muted/50 dark:bg-input/30",
              !displayValue && "text-muted-foreground",
              className,
            )}
          />
        }
      >
        <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
        <span className="truncate tabular-nums">{displayValue || placeholder}</span>
        <ChevronDown className="ml-auto size-4 shrink-0 text-muted-foreground" />
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Positioner align={align} sideOffset={6} collisionPadding={12} className="z-50">
          <Popover.Popup
            aria-label={ariaLabel ?? "Chọn ngày"}
            className="w-76 max-w-[calc(100vw-1.5rem)] max-h-[var(--available-height)] overflow-y-auto rounded-2xl border border-border bg-popover p-3 text-popover-foreground shadow-lg outline-none"
          >
            <CalendarGrid
              selectedDate={value}
              viewYear={viewYear}
              viewMonth={viewMonth}
              today={today}
              minDate={min}
              maxDate={max}
              years={years}
              onChangeView={(y, m) => {
                setViewYear(y);
                setViewMonth(m);
              }}
              onSelectDate={handleSelectDate}
            />

            <div className="mt-3 flex items-center justify-between border-t border-border pt-2">
              {clearable ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={!value}
                  onClick={() => {
                    onChange("");
                    setOpen(false);
                  }}
                >
                  Xóa
                </Button>
              ) : (
                <span />
              )}

              <Button
                type="button"
                variant="link"
                size="sm"
                disabled={todayDisabled}
                onClick={() => handleSelectDate(today)}
              >
                Hôm nay
              </Button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

export interface DateTimePickerProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  min?: string;
  max?: string;
  disabled?: boolean;
  invalid?: boolean;
  clearable?: boolean;
  fromYear?: number;
  toYear?: number;
  className?: string;
  align?: "start" | "center" | "end";
  "aria-label"?: string;
}

export function DateTimePicker({
  id,
  value,
  onChange,
  placeholder = "Chọn ngày và giờ",
  min,
  max,
  disabled = false,
  invalid = false,
  clearable = true,
  fromYear,
  toYear,
  className,
  align = "start",
  "aria-label": ariaLabel,
}: DateTimePickerProps) {
  const today = todayInVietnam();
  const todayParts = parseDateParts(today)!;
  const current = splitDateTime(value);
  const minSplit = min ? splitDateTime(min) : { date: "", time: "" };
  const maxSplit = max ? splitDateTime(max) : { date: "", time: "" };

  const selectedParts = parseDateParts(current.date);
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(selectedParts?.year ?? todayParts.year);
  const [viewMonth, setViewMonth] = useState(selectedParts?.month ?? todayParts.month);

  const minParts = minSplit.date ? parseDateParts(minSplit.date) : null;
  const maxParts = maxSplit.date ? parseDateParts(maxSplit.date) : null;

  const years = resolveYearRange(todayParts.year, fromYear, toYear, [
    selectedParts?.year,
    minParts?.year,
    maxParts?.year,
    viewYear,
  ]);

  const clampTimeForDate = (date: string, time: string): string => {
    let nextTime = time || "08:00";
    if (minSplit.date && minSplit.time && date === minSplit.date && nextTime < minSplit.time) {
      nextTime = minSplit.time;
    }
    if (maxSplit.date && maxSplit.time && date === maxSplit.date && nextTime > maxSplit.time) {
      nextTime = maxSplit.time;
    }
    return nextTime;
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (disabled) return;
    if (nextOpen) {
      const anchor = selectedParts ?? minParts ?? todayParts;
      setViewYear(anchor.year);
      setViewMonth(anchor.month);
    }
    setOpen(nextOpen);
  };

  const handleSelectDate = (date: string) => {
    const nextTime = clampTimeForDate(date, current.time || "08:00");
    onChange(`${date}T${nextTime}`);
    const parts = parseDateParts(date);
    if (parts) {
      setViewYear(parts.year);
      setViewMonth(parts.month);
    }
  };

  const activeTime = parseTimeParts(current.time) ?? { hour: "08", minute: "00" };

  const handleChangeTime = (nextHour: string, nextMinute: string) => {
    const targetDate = current.date || (minSplit.date && today < minSplit.date ? minSplit.date : today);
    const clamped = clampTimeForDate(targetDate, `${nextHour}:${nextMinute}`);
    onChange(`${targetDate}T${clamped}`);
  };

  const nowValue = nowAsDatetimeLocal();
  const nowDisabled =
    (min !== undefined && nowValue < min) || (max !== undefined && nowValue > max);

  const minTimeForActiveDate =
    minSplit.date && current.date === minSplit.date ? minSplit.time : undefined;
  const maxTimeForActiveDate =
    maxSplit.date && current.date === maxSplit.date ? maxSplit.time : undefined;

  const isHourDisabled = (hour: string) => {
    if (minTimeForActiveDate && `${hour}:59` < minTimeForActiveDate) return true;
    if (maxTimeForActiveDate && `${hour}:00` > maxTimeForActiveDate) return true;
    return false;
  };

  const isMinuteDisabled = (minute: string) => {
    const candidate = `${activeTime.hour}:${minute}`;
    if (minTimeForActiveDate && candidate < minTimeForActiveDate) return true;
    if (maxTimeForActiveDate && candidate > maxTimeForActiveDate) return true;
    return false;
  };

  const displayValue =
    current.date && current.time
      ? `${formatDisplayDate(current.date)} ${current.time}`
      : "";

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <Popover.Trigger
        id={id}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        render={
          <Button
            type="button"
            variant="outline"
            className={cn(
              "h-9 w-full justify-start gap-2 border-input bg-transparent px-2.5 font-normal text-foreground hover:bg-muted/50 dark:bg-input/30",
              !displayValue && "text-muted-foreground",
              className,
            )}
          />
        }
      >
        <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
        <span className="truncate tabular-nums">{displayValue || placeholder}</span>
        <ChevronDown className="ml-auto size-4 shrink-0 text-muted-foreground" />
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Positioner align={align} sideOffset={6} collisionPadding={12} className="z-50">
          <Popover.Popup
            aria-label={ariaLabel ?? "Chọn ngày và giờ"}
            className="w-76 max-w-[calc(100vw-1.5rem)] max-h-[var(--available-height)] overflow-y-auto rounded-2xl border border-border bg-popover p-3 text-popover-foreground shadow-lg outline-none"
          >
            <CalendarGrid
              selectedDate={current.date}
              viewYear={viewYear}
              viewMonth={viewMonth}
              today={today}
              minDate={minSplit.date || undefined}
              maxDate={maxSplit.date || undefined}
              years={years}
              onChangeView={(y, m) => {
                setViewYear(y);
                setViewMonth(m);
              }}
              onSelectDate={handleSelectDate}
            />

            {/* Thanh chọn giờ 24h tiếng Việt */}
            <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3">
              <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Clock className="size-3.5" />
                Giờ (24h)
              </span>

              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Chọn giờ"
                  value={activeTime.hour}
                  onChange={(e) => handleChangeTime(e.target.value, activeTime.minute)}
                  className="h-8 cursor-pointer rounded-md border border-input bg-background px-2 text-sm font-medium tabular-nums text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  {HOURS.map((h) => (
                    <option key={h} value={h} disabled={isHourDisabled(h)}>
                      {h} giờ
                    </option>
                  ))}
                </select>
                <span className="text-sm font-semibold text-muted-foreground">:</span>
                <select
                  aria-label="Chọn phút"
                  value={activeTime.minute}
                  onChange={(e) => handleChangeTime(activeTime.hour, e.target.value)}
                  className="h-8 cursor-pointer rounded-md border border-input bg-background px-2 text-sm font-medium tabular-nums text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  {ALL_MINUTES.map((m) => (
                    <option key={m} value={m} disabled={isMinuteDisabled(m)}>
                      {m} phút
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between border-t border-border pt-2">
              {clearable ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={!value}
                  onClick={() => {
                    onChange("");
                    setOpen(false);
                  }}
                >
                  Xóa
                </Button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-1">
                {!nowDisabled && (
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    onClick={() => {
                      const now = nowAsDatetimeLocal();
                      onChange(now);
                      const p = parseDateParts(now.slice(0, 10));
                      if (p) {
                        setViewYear(p.year);
                        setViewMonth(p.month);
                      }
                    }}
                  >
                    Bây giờ
                  </Button>
                )}
                <Button type="button" size="sm" onClick={() => setOpen(false)}>
                  Xong
                </Button>
              </div>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

export interface TimePickerProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  minuteStep?: number;
  className?: string;
  align?: "start" | "center" | "end";
  "aria-label"?: string;
}

export function TimePicker({
  id,
  value,
  onChange,
  placeholder = "--:--",
  disabled = false,
  invalid = false,
  minuteStep = 5,
  className,
  align = "start",
  "aria-label": ariaLabel,
}: TimePickerProps) {
  const [open, setOpen] = useState(false);
  const parsed = parseTimeParts(value);
  const selectedHour = parsed?.hour ?? "08";
  const selectedMinute = parsed?.minute ?? "00";

  // Đảm bảo phút lẻ đang lưu (nếu có) vẫn xuất hiện trong danh sách để chọn/hiển thị
  const minuteList = Array.from(
    new Set([
      ...ALL_MINUTES.filter((m) => Number(m) % minuteStep === 0),
      ...(parsed ? [parsed.minute] : []),
    ]),
  ).sort();

  const handleOpenChange = (nextOpen: boolean) => {
    if (disabled) return;
    setOpen(nextOpen);
  };

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <Popover.Trigger
        id={id}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        render={
          <Button
            type="button"
            variant="outline"
            className={cn(
              "h-8 justify-start gap-1.5 border-input bg-transparent px-2 font-normal text-foreground hover:bg-muted/50 dark:bg-input/30",
              !parsed && "text-muted-foreground",
              className,
            )}
          />
        }
      >
        <Clock className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="tabular-nums">{parsed ? `${parsed.hour}:${parsed.minute}` : placeholder}</span>
        <ChevronDown className="ml-auto size-3.5 shrink-0 text-muted-foreground" />
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Positioner align={align} sideOffset={6} collisionPadding={12} className="z-50">
          <Popover.Popup
            aria-label={ariaLabel ?? "Chọn giờ"}
            className="w-52 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-border bg-popover p-3 text-popover-foreground shadow-lg outline-none"
          >
            <div className="mb-2 grid grid-cols-2 gap-2 text-center text-xs font-semibold text-muted-foreground">
              <span>Giờ</span>
              <span>Phút</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="max-h-48 space-y-0.5 overflow-y-auto pr-1">
                {HOURS.map((h) => {
                  const active = parsed?.hour === h;
                  return (
                    <button
                      key={h}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChange(`${h}:${selectedMinute}`)}
                      className={cn(
                        "flex h-8 w-full cursor-pointer items-center justify-center rounded-md text-sm tabular-nums transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active
                          ? "bg-primary font-semibold text-primary-foreground"
                          : "text-foreground hover:bg-muted",
                      )}
                    >
                      {h}
                    </button>
                  );
                })}
              </div>

              <div className="max-h-48 space-y-0.5 overflow-y-auto pr-1">
                {minuteList.map((m) => {
                  const active = parsed?.minute === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChange(`${selectedHour}:${m}`)}
                      className={cn(
                        "flex h-8 w-full cursor-pointer items-center justify-center rounded-md text-sm tabular-nums transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active
                          ? "bg-primary font-semibold text-primary-foreground"
                          : "text-foreground hover:bg-muted",
                      )}
                    >
                      {m}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-2 flex justify-end border-t border-border pt-2">
              <Button type="button" size="sm" onClick={() => setOpen(false)}>
                Xong
              </Button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

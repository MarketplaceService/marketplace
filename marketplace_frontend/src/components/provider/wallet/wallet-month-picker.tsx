import { Popover } from "@base-ui/react/popover";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { todayInVietnam } from "@/lib/vn-time";

export function WalletMonthPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const current = todayInVietnam().slice(0, 7);
  const selectedYear = Number((value || current).slice(0, 4));
  const [year, setYear] = useState(selectedYear);
  const [open, setOpen] = useState(false);

  function choose(month: string) {
    onChange(month);
    setOpen(false);
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next) setYear(selectedYear);
        setOpen(next);
      }}
    >
      <Popover.Trigger
        render={
          <Button variant="outline" className="h-10 w-full justify-start gap-2 font-normal" />
        }
      >
        <CalendarDays className="text-muted-foreground" />
        {value ? `Tháng ${value.slice(5)}/${value.slice(0, 4)}` : "Tất cả thời gian"}
        <ChevronDown className="ml-auto text-muted-foreground" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="start" sideOffset={6} collisionPadding={12} className="z-50">
          <Popover.Popup
            aria-label="Chọn tháng giao dịch"
            className="w-80 max-w-[calc(100vw-1.5rem)] max-h-[var(--available-height)] overflow-y-auto rounded-2xl border bg-popover p-3 text-popover-foreground shadow-lg outline-none"
          >
            <div className="mb-2 flex items-center justify-between">
              <Button
                variant="ghost"
                size="icon"
                aria-label="Năm trước"
                disabled={year <= 1000}
                onClick={() => setYear(year - 1)}
              >
                <ChevronLeft />
              </Button>
              <strong aria-live="polite" className="text-sm">
                Năm {year}
              </strong>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Năm sau"
                disabled={year >= 9999}
                onClick={() => setYear(year + 1)}
              >
                <ChevronRight />
              </Button>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {Array.from({ length: 12 }, (_, index) => {
                const month = `${year}-${String(index + 1).padStart(2, "0")}`;
                const selected = value === month;
                return (
                  <Button
                    key={month}
                    aria-pressed={selected}
                    variant={selected ? "default" : "ghost"}
                    className="h-10 px-1 text-sm"
                    onClick={() => choose(month)}
                  >
                    Tháng {index + 1}
                  </Button>
                );
              })}
            </div>
            <div className="mt-2 flex justify-between border-t pt-2">
              <Button variant="ghost" onClick={() => choose("")}>
                Xóa
              </Button>
              <Button variant="link" onClick={() => choose(current)}>
                Tháng này
              </Button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

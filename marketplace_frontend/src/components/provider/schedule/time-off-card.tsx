"use client";

import { Button } from "@/components/ui/button";
import { DateTimePicker } from "@/components/ui/date-time-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  isConflictError,
  useCreateTimeOff,
  useDeleteTimeOff,
  useMyTimeOffs,
} from "@/hooks/use-schedule";
import { getApiErrorMessage } from "@/lib/api/api-error";
import {
  datetimeLocalToVnIso,
  formatVnDateTime,
  nowAsDatetimeLocal,
} from "@/lib/vn-time";
import { CalendarOff, Loader2, Plus, Trash2, TriangleAlert } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

export function TimeOffCard() {
  const { data: timeOffs = [], isLoading } = useMyTimeOffs();
  const createTimeOff = useCreateTimeOff();
  const deleteTimeOff = useDeleteTimeOff();

  const [startAt, setStartAt] = useState("");
  const [endAt, setEndAt] = useState("");
  const [reason, setReason] = useState("");

  // Khoảng nghỉ trùng đơn đã xác nhận: hiện lời backend trả về thành khung cảnh báo
  const conflictMessage = isConflictError(createTimeOff.error)
    ? getApiErrorMessage(createTimeOff.error, "Khoảng nghỉ trùng với đơn đặt lịch đã xác nhận")
    : null;

  const clearConflict = () => {
    if (createTimeOff.error) createTimeOff.reset();
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();

    if (!startAt || !endAt) {
      toast.warning("Vui lòng chọn đầy đủ thời gian bắt đầu và kết thúc nghỉ");
      return;
    }
    if (endAt <= startAt) {
      toast.warning("Thời điểm kết thúc nghỉ phải sau thời điểm bắt đầu");
      return;
    }
    if (endAt <= nowAsDatetimeLocal()) {
      toast.warning("Khoảng nghỉ phải kết thúc sau thời điểm hiện tại");
      return;
    }
    if (!reason.trim()) {
      toast.warning("Vui lòng nhập lý do nghỉ");
      return;
    }

    createTimeOff.mutate(
      {
        startAt: datetimeLocalToVnIso(startAt),
        endAt: datetimeLocalToVnIso(endAt),
        reason: reason.trim(),
      },
      {
        onSuccess: () => {
          setStartAt("");
          setEndAt("");
          setReason("");
        },
      },
    );
  };

  return (
    <section className="rounded-[10px] border border-border bg-card p-5 sm:p-6">
      <h2 className="flex items-center gap-2 font-serif text-lg font-semibold text-foreground">
        <CalendarOff className="size-4 text-muted-foreground" />
        Đăng ký lịch nghỉ đột xuất / Nghỉ phép
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Khóa khoảng thời gian tạm ngưng nhận lịch và tự động loại trừ khỏi lưới giờ trống
      </p>

      {/* noValidate: tự kiểm tra để báo lỗi bằng toast tiếng Việt thay vì tooltip của trình duyệt */}
      <form
        noValidate
        onSubmit={handleSubmit}
        className="mt-5 space-y-4 rounded-md bg-muted/45 p-4"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label
              htmlFor="time-off-start"
              className="text-xs font-semibold text-muted-foreground"
            >
              Thời gian bắt đầu nghỉ
            </Label>
            <DateTimePicker
              id="time-off-start"
              value={startAt}
              min={nowAsDatetimeLocal()}
              placeholder="Chọn ngày và giờ bắt đầu"
              onChange={(value) => {
                setStartAt(value);
                clearConflict();
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label
              htmlFor="time-off-end"
              className="text-xs font-semibold text-muted-foreground"
            >
              Thời gian kết thúc nghỉ
            </Label>
            <DateTimePicker
              id="time-off-end"
              value={endAt}
              min={startAt || nowAsDatetimeLocal()}
              placeholder="Chọn ngày và giờ kết thúc"
              onChange={(value) => {
                setEndAt(value);
                clearConflict();
              }}
            />
          </div>
        </div>

        <label className="block space-y-1.5 text-xs font-semibold text-muted-foreground">
          Lý do nghỉ
          <Input
            value={reason}
            maxLength={255}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Ví dụ: Bảo dưỡng thiết bị định kỳ / Việc gia đình..."
            className="h-9 rounded-md"
          />
        </label>

        {conflictMessage && (
          <div className="flex items-start gap-2 rounded-md bg-destructive-subtle/60 p-3 text-sm text-destructive">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            <span>
              <strong>Xung đột lịch hẹn đã xác nhận: </strong>
              {conflictMessage}
            </span>
          </div>
        )}

        <div className="flex justify-end">
          <Button
            type="submit"
            variant="outline"
            disabled={createTimeOff.isPending}
            className="h-9 rounded-md border-primary/40 text-primary hover:bg-accent hover:text-accent-foreground"
          >
            {createTimeOff.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
            Thêm lịch nghỉ
          </Button>
        </div>
      </form>

      <div className="mt-5">
        <h3 className="text-sm font-semibold text-foreground">
          Các khoảng nghỉ sắp tới (<span className="font-mono tabular-nums">{timeOffs.length}</span>)
        </h3>

        {isLoading ? (
          <div className="mt-3 h-16 animate-pulse rounded-md bg-muted" />
        ) : timeOffs.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">Chưa có khoảng nghỉ nào sắp tới.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border border-t border-border">
            {timeOffs.map((timeOff) => {
              const isDeleting = deleteTimeOff.isPending && deleteTimeOff.variables === timeOff.id;

              return (
                <li
                  key={timeOff.id}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-sm font-semibold text-foreground tabular-nums">
                      {formatVnDateTime(timeOff.startAt)} – {formatVnDateTime(timeOff.endAt)}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">{timeOff.reason}</p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-9 shrink-0 rounded-md hover:bg-destructive-subtle"
                    disabled={isDeleting}
                    onClick={() => deleteTimeOff.mutate(timeOff.id)}
                    title="Xóa lịch nghỉ này"
                    aria-label="Xóa lịch nghỉ này"
                  >
                    {isDeleting ? (
                      <Loader2 className="animate-spin" />
                    ) : (
                      <Trash2 className="text-destructive" />
                    )}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

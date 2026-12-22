"use client";

import { StatusLabel } from "@/components/ui/status-label";
import { Button } from "@/components/ui/button";
import { DateTimePicker } from "@/components/ui/date-time-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  useAdminCommissionPolicies,
  usePublishCommissionPolicy,
} from "@/hooks/use-commission";
import { formatVnDateTime } from "@/lib/vn-time";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  History,
  Loader2,
  Percent,
} from "lucide-react";
import { useMemo, useState } from "react";

function defaultEffectiveAtInput(minDays = 7): string {
  const target = new Date(Date.now() + (minDays + 1) * 24 * 60 * 60 * 1000);
  const shifted = new Date(target.getTime() + 7 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 16);
}

export function AdminCommissionView() {
  const [page, setPage] = useState(1);
  const { data, isLoading } = useAdminCommissionPolicies({ page, limit: 10 });
  const { mutate: publishPolicy, isPending } = usePublishCommissionPolicy();

  const [mountNow] = useState(() => Date.now());
  const [rateInput, setRateInput] = useState("10");
  const [effectiveAtInput, setEffectiveAtInput] = useState(() =>
    defaultEffectiveAtInput(7),
  );
  const [reasonInput, setReasonInput] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const minNoticeDays = data?.minNoticeDays ?? 7;

  const minAllowedDateTimeText = useMemo(() => {
    const min = new Date(mountNow + minNoticeDays * 24 * 60 * 60 * 1000);
    return formatVnDateTime(min.toISOString());
  }, [minNoticeDays, mountNow]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsedRate = Number(rateInput);
    if (!Number.isFinite(parsedRate) || parsedRate < 0 || parsedRate > 30) {
      setFormError("Tỷ lệ hoa hồng phải nằm trong khoảng từ 0% đến 30%.");
      return;
    }

    const trimmedReason = reasonInput.trim();
    if (!trimmedReason) {
      setFormError("Vui lòng nhập lý do thay đổi chính sách hoa hồng.");
      return;
    }

    if (!effectiveAtInput) {
      setFormError("Vui lòng chọn thời điểm áp dụng chính sách mới.");
      return;
    }

    const effectiveDate = new Date(`${effectiveAtInput}:00+07:00`);
    if (Number.isNaN(effectiveDate.getTime())) {
      setFormError("Thời điểm hiệu lực không hợp lệ.");
      return;
    }

    const minEffectiveMs = Date.now() + minNoticeDays * 24 * 60 * 60 * 1000;
    if (effectiveDate.getTime() < minEffectiveMs) {
      setFormError(
        `Chính sách mới chỉ được có hiệu lực sau thời điểm hiện tại ít nhất ${minNoticeDays} ngày (từ ${minAllowedDateTimeText}).`,
      );
      return;
    }

    publishPolicy(
      {
        rate: parsedRate,
        effectiveAt: effectiveDate.toISOString(),
        reason: trimmedReason,
      },
      {
        onSuccess: () => {
          setReasonInput("");
        },
      },
    );
  };

  const current = data?.currentPolicy;
  const upcoming = data?.upcomingPolicy;
  const historyItems = data?.history.items ?? [];
  const totalPages = data?.history.totalPages ?? 1;

  return (
    <main className="max-w-6xl w-full mx-auto px-4 sm:px-8 py-8 space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-foreground">
          Chính sách hoa hồng
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Hoa hồng từ 0–30% tiền công. Thông báo cho tất cả thợ ít nhất {minNoticeDays} ngày trước khi áp dụng.
        </p>
      </div>

      {/* Trạng thái hiện hành & sắp áp dụng */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="rounded-xl border border-border bg-card p-4 sm:p-6 space-y-2">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-semibold">
              Tỷ lệ hoa hồng hiện hành
            </span>
          </div>
          <div className="font-display text-3xl font-semibold text-foreground tabular-nums">
            {isLoading ? "—" : `${current?.rate ?? 10}%`}
          </div>
          <p className="text-xs text-muted-foreground">
            Áp dụng từ {current ? formatVnDateTime(current.effectiveAt) : "—"} · Chỉ tính trên tiền công dịch vụ, loại trừ phí di chuyển &amp; vật tư.
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 sm:p-6 space-y-2">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-semibold">
              Thay đổi sắp có hiệu lực
            </span>
          </div>
          {upcoming ? (
            <>
              <div className="font-display text-3xl font-semibold text-foreground tabular-nums">
                {upcoming.rate}%
                {upcoming.previousRate !== null && (
                  <span className="ml-2 text-sm font-medium text-muted-foreground">
                    (từ {upcoming.previousRate}%)
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Hiệu lực lúc <strong>{formatVnDateTime(upcoming.effectiveAt)}</strong> · Lý do: {upcoming.reason}
              </p>
            </>
          ) : (
            <>
              <div className="text-lg font-semibold text-foreground">
                Chưa có lịch điều chỉnh mới
              </div>
              <p className="text-xs text-muted-foreground">
                Đơn đặt lịch mới tiếp tục chốt theo tỷ lệ hiện hành ({current?.rate ?? 10}%).
              </p>
            </>
          )}
        </div>
      </section>

      {/* Form công bố phiên bản mới */}
      <section className="rounded-xl border border-border bg-card p-4 sm:p-6 space-y-5">
        <div>
          <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
            <Percent className="size-5 text-muted-foreground" />
            Công bố thay đổi chính sách mới
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Mỗi lần công bố tạo một phiên bản mới bất biến, thông báo ngay tới toàn bộ Thợ đã duyệt và chỉ áp dụng cho đơn đặt từ thời điểm hiệu lực.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-3 space-y-1.5">
            <Label htmlFor="commission-rate">Tỷ lệ mới (0 – 30%)</Label>
            <Input
              id="commission-rate"
              type="number"
              min={0}
              max={30}
              step="0.5"
              value={rateInput}
              onChange={(e) => setRateInput(e.target.value)}
              required
            />
          </div>

          <div className="md:col-span-4 space-y-1.5">
            <Label htmlFor="commission-effective-at">
              Thời điểm hiệu lực (sau ít nhất {minNoticeDays} ngày)
            </Label>
            <DateTimePicker
              id="commission-effective-at"
              value={effectiveAtInput}
              onChange={setEffectiveAtInput}
              clearable={false}
              className="h-8"
            />
          </div>

          <div className="md:col-span-5 space-y-1.5">
            <Label htmlFor="commission-reason">Lý do thay đổi (bắt buộc)</Label>
            <Input
              id="commission-reason"
              type="text"
              maxLength={1000}
              placeholder="Ví dụ: Điều chỉnh phí nền tảng và hỗ trợ bảo hiểm đơn hàng..."
              value={reasonInput}
              onChange={(e) => setReasonInput(e.target.value)}
              required
            />
          </div>

          {formError && (
            <div className="md:col-span-12 flex items-start gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 text-xs text-destructive">
              <AlertCircle className="size-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <div className="md:col-span-12 flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-xs text-muted-foreground">
              Thời điểm hiệu lực sớm nhất hợp lệ: <strong>{minAllowedDateTimeText}</strong>
            </p>
            <Button type="submit" disabled={isPending} className="min-h-[44px] px-6">
              {isPending && <Loader2 className="size-4 animate-spin" />}
              Công bố &amp; Thông báo cho Thợ
            </Button>
          </div>
        </form>
      </section>

      {/* Lịch sử phiên bản chính sách */}
      <section className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="p-6 border-b border-border flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="size-5 text-muted-foreground" />
            <h2 className="text-lg font-semibold text-foreground">
              Lịch sử thay đổi chính sách hoa hồng
            </h2>
          </div>
          <span className="text-xs text-muted-foreground">
            Tổng {data?.history.total ?? 0} phiên bản
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/60 text-xs text-muted-foreground border-b border-border">
              <tr>
                <th className="px-5 py-3">Tỷ lệ</th>
                <th className="px-5 py-3">Lý do thay đổi</th>
                <th className="px-5 py-3">Thời điểm công bố</th>
                <th className="px-5 py-3">Thời điểm hiệu lực</th>
                <th className="px-5 py-3">Người thực hiện</th>
                <th className="px-5 py-3">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-muted-foreground">
                    Đang tải lịch sử chính sách...
                  </td>
                </tr>
              ) : historyItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-muted-foreground">
                    Chưa có lịch sử điều chỉnh nào.
                  </td>
                </tr>
              ) : (
                historyItems.map((item) => {
                  const isFuture =
                    new Date(item.effectiveAt).getTime() > mountNow;
                  return (
                    <tr key={item.id} className="hover:bg-muted/30">
                      <td className="px-5 py-3.5 font-bold tabular-nums whitespace-nowrap">
                        {item.previousRate !== null ? (
                          <span>
                            {item.previousRate}% →{" "}
                            <span className="text-primary">{item.rate}%</span>
                          </span>
                        ) : (
                          <span className="text-primary">{item.rate}% (Mặc định)</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-foreground max-w-md">
                        {item.reason}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-muted-foreground whitespace-nowrap">
                        {formatVnDateTime(item.publishedAt)}
                      </td>
                      <td className="px-5 py-3.5 text-xs font-medium text-foreground whitespace-nowrap">
                        {formatVnDateTime(item.effectiveAt)}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-muted-foreground">
                        {item.publishedByName ?? "Hệ thống"}
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <StatusLabel tone={item.isActive ? "success" : isFuture ? "attention" : "neutral"}>
                          {item.isActive ? "Đang áp dụng" : isFuture ? "Sắp áp dụng" : "Đã thay thế"}
                        </StatusLabel>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-border px-6 py-4">
            <span className="text-xs text-muted-foreground">
              Trang {page} / {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="size-4" />
                Trước
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Sau
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}

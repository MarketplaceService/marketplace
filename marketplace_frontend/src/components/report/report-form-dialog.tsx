"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCreateReport } from "@/hooks/use-reports";
import { cn } from "@/lib/utils";
import {
  BOOKING_REPORT_REASONS,
  PROVIDER_REPORT_REASONS,
} from "@/types/report.types";
import { Flag, Loader2, Send } from "lucide-react";
import { useState } from "react";

const OTHER_REASON_VALUE = "__OTHER__";

export interface ReportFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bookingId?: string;
  bookingCode?: string;
  reportedProviderId?: string;
  providerName?: string;
}

export function ReportFormDialog({
  open,
  onOpenChange,
  bookingId,
  bookingCode,
  reportedProviderId,
  providerName,
}: ReportFormDialogProps) {
  const isBookingReport = Boolean(bookingId);
  const presetReasons = isBookingReport
    ? BOOKING_REPORT_REASONS
    : PROVIDER_REPORT_REASONS;

  const [selectedReason, setSelectedReason] = useState<string>(presetReasons[0]);
  const [customReason, setCustomReason] = useState("");
  const [description, setDescription] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const { mutate: createReport, isPending } = useCreateReport();

  const resetForm = () => {
    setSelectedReason(presetReasons[0]);
    setCustomReason("");
    setDescription("");
    setFormError(null);
  };

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen && !isPending) {
      resetForm();
      onOpenChange(false);
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const resolvedReason =
      selectedReason === OTHER_REASON_VALUE
        ? customReason.trim()
        : selectedReason.trim();
    const cleanDesc = description.trim();

    if (!resolvedReason) {
      setFormError("Vui lòng nhập lý do báo cáo");
      return;
    }
    if (!cleanDesc) {
      setFormError("Vui lòng nhập mô tả chi tiết sự cố hoặc vi phạm");
      return;
    }

    setFormError(null);
    createReport(
      {
        ...(bookingId ? { bookingId } : {}),
        ...(reportedProviderId ? { reportedProviderId } : {}),
        reason: resolvedReason,
        description: cleanDesc,
      },
      {
        onSuccess: () => {
          resetForm();
          onOpenChange(false);
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Flag className="size-4 text-destructive" />
            {isBookingReport
              ? "Gửi khiếu nại đơn hàng"
              : "Báo cáo vi phạm thợ"}
          </DialogTitle>
          <DialogDescription>
            {isBookingReport ? (
              <>
                Báo cáo sẽ được liên kết với đơn{" "}
                <strong className="font-mono text-foreground">
                  #{bookingCode}
                </strong>
                {providerName ? (
                  <>
                    {" "}
                    và thợ{" "}
                    <strong className="text-foreground">{providerName}</strong>
                  </>
                ) : null}
                .
              </>
            ) : (
              <>
                Phản ánh trực tiếp hồ sơ thợ{" "}
                <strong className="text-foreground">
                  {providerName ?? "đã chọn"}
                </strong>{" "}
                đến ban quản trị Servigo.
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-1">
          <div className="space-y-1.5">
            <Label htmlFor="dialog-report-reason">
              Lý do báo cáo <span className="text-destructive">*</span>
            </Label>
            <select
              id="dialog-report-reason"
              value={selectedReason}
              onChange={(e) => {
                setSelectedReason(e.target.value);
                if (formError) setFormError(null);
              }}
              className="w-full h-11 rounded-xl border border-input bg-background px-3 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
            >
              {presetReasons.map((reason) => (
                <option key={reason} value={reason}>
                  {reason}
                </option>
              ))}
              <option value={OTHER_REASON_VALUE}>Lý do khác...</option>
            </select>
          </div>

          {selectedReason === OTHER_REASON_VALUE && (
            <div className="space-y-1.5">
              <Label htmlFor="dialog-report-custom-reason">
                Nhập lý do cụ thể <span className="text-destructive">*</span>
              </Label>
              <Input
                id="dialog-report-custom-reason"
                value={customReason}
                maxLength={200}
                onChange={(e) => {
                  setCustomReason(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="Ví dụ: Phát sinh sự cố khác..."
                className="h-11"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="dialog-report-description">
              Mô tả chi tiết <span className="text-destructive">*</span>
            </Label>
            <textarea
              id="dialog-report-description"
              rows={4}
              maxLength={2000}
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder="Vui lòng mô tả cụ thể thời điểm phát hiện, hiện tượng sự cố hoặc hành vi vi phạm để ban quản trị đối soát..."
              className={cn(
                "w-full rounded-xl border bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none resize-none",
                formError ? "border-destructive" : "border-input",
              )}
            />
          </div>

          {isBookingReport && (
            <p className="text-xs leading-relaxed text-muted-foreground">
              Ảnh hiện trạng và ảnh nghiệm thu của đơn sẽ được gửi kèm. Admin sẽ tiếp nhận và xác minh trong vòng 24 giờ làm việc.
            </p>
          )}
          {formError && (
            <p className="text-xs font-medium text-destructive">{formError}</p>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => handleClose(false)}
              className="min-h-[44px]"
            >
              Hủy bỏ
            </Button>
            <Button
              type="submit"
              disabled={isPending}
              className="min-h-[44px] gap-2"
            >
              {isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Đang gửi...
                </>
              ) : (
                <>
                  <Send className="size-4" />
                  {isBookingReport ? "Gửi khiếu nại" : "Gửi báo cáo"}
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

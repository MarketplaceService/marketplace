"use client";

import { Button } from "@/components/ui/button";
import { useMyReports } from "@/hooks/use-reports";
import { formatVnDateTime } from "@/lib/vn-time";
import Link from "next/link";
import { useState } from "react";
import { ReportStatusBadge } from "./report-status-badge";

export function MyReportsPanel() {
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, isPlaceholderData, refetch } = useMyReports({
    page,
    limit: 10,
  });

  if (isLoading) {
    return <p role="status" className="py-8 text-center text-muted-foreground">Đang tải khiếu nại…</p>;
  }

  if (isError) {
    return (
      <div className="space-y-3 py-8 text-center">
        <p role="alert">Không tải được lịch sử khiếu nại.</p>
        <Button type="button" variant="outline" onClick={() => void refetch()}>
          Thử lại
        </Button>
      </div>
    );
  }

  if (!data?.items.length) {
    return <p className="py-8 text-center text-muted-foreground">Bạn chưa gửi khiếu nại nào.</p>;
  }

  return (
    <section aria-label="Khiếu nại đã gửi" aria-busy={isPlaceholderData}>
      <h2 className="mb-3 font-medium text-muted-foreground">{data.total} khiếu nại đã gửi</h2>
      <ul className="divide-y divide-border rounded-xl border border-border bg-card px-4 sm:px-6">
        {data.items.map((report) => (
          <li key={report.id} className="space-y-3 py-5 wrap-anywhere">
            <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
              <h3 className="text-base font-semibold">{report.reason}</h3>
              <ReportStatusBadge status={report.status} audience="customer" />
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-muted-foreground">
              <span>#{report.reportCode}</span>
              {report.booking && (
                <Link
                  href={`/bookings/${report.booking.id}`}
                  className="font-medium text-primary hover:underline"
                >
                  Đơn #{report.booking.bookingCode}
                </Link>
              )}
              {report.provider && <span>Thợ: {report.provider.displayName}</span>}
            </div>
            {report.description && (
              <p className="max-w-3xl leading-relaxed whitespace-pre-line">{report.description}</p>
            )}
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground tabular-nums">
              <span>Đã gửi {formatVnDateTime(report.createdAt)}</span>
              {report.resolvedAt && <span>Có kết quả {formatVnDateTime(report.resolvedAt)}</span>}
            </div>
          </li>
        ))}
      </ul>
      {data.totalPages > 1 && (
        <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
          <span aria-live="polite">Trang {data.page} / {data.totalPages}</span>
          <Button
            type="button"
            variant="outline"
            disabled={isPlaceholderData || page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Trước
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={isPlaceholderData || page >= data.totalPages}
            onClick={() => setPage(page + 1)}
          >
            Sau
          </Button>
        </div>
      )}
    </section>
  );
}

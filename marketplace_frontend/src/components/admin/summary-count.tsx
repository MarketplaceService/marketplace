import { cn } from "@/lib/utils";

export function SummaryCount({
  label,
  value,
  detail,
  className,
}: {
  label: string;
  value: number;
  detail?: string;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5", className)}>
      <p className="text-sm text-muted-foreground">{label}</p>
      <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-2xl font-semibold tabular-nums wrap-anywhere">{value}</span>
        {detail && <span className="text-xs text-muted-foreground">{detail}</span>}
      </div>
    </div>
  );
}

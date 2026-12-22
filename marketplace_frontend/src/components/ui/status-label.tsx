import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const dotColor = {
  neutral: "bg-muted-foreground",
  success: "bg-success",
  attention: "bg-amber-700 dark:bg-amber-400",
  error: "bg-destructive",
};

export type StatusTone = keyof typeof dotColor;

export function StatusLabel({
  tone = "neutral",
  className,
  children,
}: {
  tone?: StatusTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex min-w-0 items-center gap-2 text-xs font-medium text-foreground",
        className,
      )}
    >
      <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", dotColor[tone])} />
      {children}
    </span>
  );
}

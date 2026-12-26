import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const toneStyles = {
  neutral: "bg-muted text-muted-foreground",
  success: "bg-success-subtle text-success",
  attention: "bg-warning-subtle text-warning",
  error: "bg-destructive-subtle text-destructive",
};

export type StatusTone = keyof typeof toneStyles;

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
        "inline-flex max-w-full min-w-0 flex-wrap items-center rounded-md px-2 py-0.5 text-xs font-medium whitespace-normal wrap-anywhere",
        toneStyles[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

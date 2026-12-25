import Link from "next/link";
import { cn } from "@/lib/utils";

export interface ServigoMarkProps {
  className?: string;
}

/** Biểu tượng Waypoint S (Rêu Rừng & Hổ Phách) dựng thuần vector path */
export function ServigoMark({ className }: ServigoMarkProps) {
  return (
    <svg
      viewBox="0 0 256 256"
      fill="none"
      aria-hidden="true"
      className={cn("shrink-0", className)}
    >
      <path
        className="fill-[#1F513F] dark:fill-[#5BB38E]"
        d="M 94 32 H 153.97 A 47 47 0 0 0 153.97 72 H 94 A 18 18 0 0 0 94 108 H 162 A 58 58 0 0 1 162 224 H 56 A 20 20 0 0 1 56 184 H 162 A 18 18 0 0 0 162 148 H 94 A 58 58 0 0 1 94 32 Z"
      />
      <path
        className="fill-[#D97B29] dark:fill-[#F2A541]"
        d="M 173 52 A 23.5 23.5 0 1 1 220 52 A 23.5 23.5 0 1 1 173 52 Z"
      />
    </svg>
  );
}

export interface BrandLogoProps {
  href?: string;
  badge?: string;
  size?: "sm" | "md";
  className?: string;
  onClick?: () => void;
}

export function BrandLogo({
  href = "/",
  badge,
  size = "md",
  className,
  onClick,
}: BrandLogoProps) {
  const isSm = size === "sm";

  return (
    <Link
      href={href}
      onClick={onClick}
      className={cn("group inline-flex items-center gap-1 select-none", className)}
    >
      <ServigoMark
        className={cn(
          "transition-transform duration-150 ease-out group-hover:scale-[1.04]",
          isSm ? "h-7 w-7" : "h-8 w-8",
        )}
      />
      <svg
        viewBox="244 0 672 256"
        fill="none"
        aria-hidden="true"
        className={cn(
          "w-auto shrink-0 fill-foreground",
          isSm ? "h-8" : "h-9",
        )}
      >
        <path d="M 332 83 L 312 91 C 307 79 298 74 287 74 C 275 74 268 80 268 89 C 268 98 276 103 294 109 C 319 117 335 128 335 151 C 335 175 316 189 290 189 C 266 189 251 177 246 158 L 267 151 C 271 164 279 170 291 170 C 304 170 312 163 312 153 C 312 143 304 138 285 131 C 262 123 246 112 246 90 C 246 68 264 55 288 55 C 310 55 326 66 332 83 Z" />
        <path
          fillRule="evenodd"
          d="M 440.45 166.96 A 50 50 0 1 1 448.96 141 H 371.07 A 28 28 0 0 0 422.21 154.66 Z M 376.02 123 A 28 28 0 0 1 421.98 123 Z"
        />
        <path d="M 464 92 H 487 V 96.02 A 48 48 0 0 1 529.98 92.5 L 521.37 113.82 A 25 25 0 0 0 487 137 V 186 H 464 Z" />
        <path d="M 542 92 H 566 L 590.98 153.82 L 615.96 92 H 639.96 L 601.98 186 H 579.98 Z" />
        <path d="M 653.96 92 H 676.96 V 186 H 653.96 Z M 651.96 65 A 13.5 13.5 0 1 1 678.96 65 A 13.5 13.5 0 1 1 651.96 65 Z" />
        <path
          fillRule="evenodd"
          d="M 772.96 92 H 795.96 V 182 A 49 49 0 0 1 704.52 206.5 L 724.44 195 A 26 26 0 0 0 772.96 182 V 180.53 A 49 49 0 1 1 772.96 97.47 Z M 719.96 139 A 27 27 0 1 1 773.96 139 A 27 27 0 1 1 719.96 139 Z"
        />
        <path
          fillRule="evenodd"
          d="M 813.96 139 A 50 50 0 1 1 913.96 139 A 50 50 0 1 1 813.96 139 Z M 836.96 139 A 27 29 0 1 0 890.96 139 A 27 29 0 1 0 836.96 139 Z"
        />
      </svg>
      <span className="sr-only">Servigo</span>
      {badge && (
        <span className="ml-0.5 rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground uppercase">
          {badge}
        </span>
      )}
    </Link>
  );
}

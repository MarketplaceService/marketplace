"use client";

import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
  useNotificationsRealtime,
} from "@/hooks/use-notifications";
import {
  getNotificationSoundMutedServerSnapshot,
  isNotificationSoundMuted,
  playNotificationSound,
  setNotificationSoundMuted,
  subscribeNotificationSoundMuted,
  unlockNotificationAudio,
} from "@/lib/notifications/notification-sound";
import { cn } from "@/lib/utils";
import { formatVnDateTime } from "@/lib/vn-time";
import type { User } from "@/types/api.types";
import type {
  NotificationItem,
  NotificationReadStatus,
} from "@/types/notification.types";
import {
  Bell,
  CalendarClock,
  CheckCheck,
  Loader2,
  MessageSquare,
  ShieldCheck,
  Volume2,
  VolumeX,
} from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

function resolveNotificationTarget(
  notification: NotificationItem,
  user: User,
  pathname: string,
): string | null {
  const { referenceType, referenceId, title, type } = notification;
  if (!referenceType) {
    if (type === "SYSTEM" && title.toLowerCase().includes("hoa hồng")) {
      return user.role === "provider" ? "/provider/wallet" : "/admin/commission";
    }
    return null;
  }

  switch (referenceType) {
    case "BOOKING": {
      if (!referenceId) {
        return pathname.startsWith("/provider") ? "/provider/bookings" : "/bookings";
      }
      if (user.role === "admin") {
        if (title.includes("cần xác minh")) return "/admin/cases";
        if (title.startsWith("Yêu cầu hoàn")) return "/admin/refunds";
        // Trang đơn chỉ rõ việc đang chờ và mở tới màn xử lý tương ứng
        return `/bookings/${referenceId}`;
      }
      const isProviderTarget =
        title.includes("đơn đặt lịch mới") ||
        title.includes("đã hoàn tất") ||
        title.includes("bị khách hủy") ||
        (user.role === "provider" && pathname.startsWith("/provider"));
      return isProviderTarget
        ? `/provider/bookings/${referenceId}`
        : `/bookings/${referenceId}`;
    }
    case "CONVERSATION": {
      const base =
        user.role === "provider" && pathname.startsWith("/provider")
          ? "/provider/messages"
          : "/messages";
      return referenceId ? `${base}?conversationId=${referenceId}` : base;
    }
    case "PROVIDER_PROFILE": {
      if (user.role === "admin") {
        return referenceId
          ? `/admin/providers/${referenceId}`
          : "/admin/providers";
      }
      if (user.role === "provider") {
        return "/provider";
      }
      return "/provider/register";
    }
    case "REPORT": {
      if (user.role === "admin") {
        return referenceId
          ? `/admin/reports?reportId=${referenceId}`
          : "/admin/reports";
      }
      return "/bookings#my-reports";
    }
    default:
      return null;
  }
}

function NotificationTypeIcon({ type }: { type: NotificationItem["type"] }) {
  if (type === "MESSAGE") {
    return (
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
        <MessageSquare className="size-4" />
      </span>
    );
  }
  if (type === "SYSTEM") {
    return (
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
        <ShieldCheck className="size-4" />
      </span>
    );
  }
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
      <CalendarClock className="size-4" />
    </span>
  );
}

const FILTER_TABS: Array<{ key: NotificationReadStatus; label: string }> = [
  { key: "all", label: "Tất cả" },
  { key: "unread", label: "Chưa đọc" },
  { key: "read", label: "Đã đọc" },
];

const EMPTY_STATE_COPY: Record<
  NotificationReadStatus,
  { title: string; subtitle: string }
> = {
  all: {
    title: "Chưa có thông báo nào",
    subtitle: "Thông báo về đơn đặt lịch, tin nhắn mới và hồ sơ sẽ hiển thị tại đây.",
  },
  unread: {
    title: "Không còn thông báo chưa đọc",
    subtitle: "Bạn đã xem hết các thông báo mới nhất.",
  },
  read: {
    title: "Chưa có thông báo đã đọc",
    subtitle: "Các thông báo bạn đã xem sẽ được giữ lại tại đây.",
  },
};

export function NotificationBell({ user }: { user?: User | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const containerRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<NotificationReadStatus>("all");
  const [limit, setLimit] = useState(12);
  const isSoundMuted = useSyncExternalStore(
    subscribeNotificationSoundMuted,
    isNotificationSoundMuted,
    getNotificationSoundMutedServerSnapshot,
  );

  const isAuthenticated = Boolean(user && !user.isAnonymous);

  useNotificationsRealtime(isAuthenticated, user?.id);

  const { data, isLoading } = useNotifications(
    { page: 1, limit, status: statusFilter },
    isAuthenticated,
  );
  const { mutate: markRead } = useMarkNotificationRead();
  const { mutate: markAllRead, isPending: isMarkingAll } =
    useMarkAllNotificationsRead();

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  if (!isAuthenticated || !user) {
    return null;
  }

  const unreadCount = data?.unreadCount ?? 0;
  const items = data?.items ?? [];
  const hasMore = Boolean(data && items.length < data.total);

  const handleNotificationClick = (item: NotificationItem) => {
    if (!item.isRead) {
      markRead(item.id);
    }
    setOpen(false);
    const target = resolveNotificationTarget(item, user, pathname);
    if (target) {
      router.push(target);
    }
  };

  const handleToggleSound = () => {
    const nextMuted = !isSoundMuted;
    setNotificationSoundMuted(nextMuted);
    if (!nextMuted) {
      unlockNotificationAudio();
      playNotificationSound(true);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={`Thông báo${unreadCount > 0 ? ` (${unreadCount} chưa đọc)` : ""}`}
        aria-expanded={open}
        onClick={() => {
          unlockNotificationAudio();
          setOpen((prev) => !prev);
        }}
        className="relative inline-flex size-10 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
      >
        <Bell className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground tabular-nums shadow-xs">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Trung tâm thông báo"
          className="absolute right-0 z-50 mt-2 w-[340px] sm:w-[390px] overflow-hidden rounded-2xl border border-border bg-card shadow-xl"
        >
          {/* Header popover */}
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div className="flex items-center gap-2">
              <h3 className="font-display text-sm font-bold text-foreground">
                Thông báo
              </h3>
              {unreadCount > 0 && (
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary tabular-nums">
                  {unreadCount} mới
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleSound}
                aria-label={
                  isSoundMuted ? "Bật âm thanh thông báo" : "Tắt âm thanh thông báo"
                }
                title={
                  isSoundMuted ? "Bật âm thanh thông báo" : "Tắt âm thanh thông báo"
                }
                className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                {isSoundMuted ? (
                  <VolumeX className="size-4" />
                ) : (
                  <Volume2 className="size-4" />
                )}
              </button>

              {unreadCount > 0 && (
                <button
                  type="button"
                  disabled={isMarkingAll}
                  onClick={() => markAllRead()}
                  className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-primary transition-colors hover:text-primary/80 disabled:opacity-50"
                >
                  {isMarkingAll ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <CheckCheck className="size-3.5" />
                  )}
                  Đánh dấu tất cả đã đọc
                </button>
              )}
            </div>
          </div>

          {/* Bộ lọc Tất cả / Chưa đọc / Đã đọc */}
          <div className="flex gap-1.5 border-b border-border bg-muted/30 px-4 py-2">
            {FILTER_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setStatusFilter(tab.key);
                  setLimit(12);
                }}
                className={cn(
                  "cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors",
                  statusFilter === tab.key
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Danh sách thông báo */}
          <div className="max-h-[400px] overflow-y-auto divide-y divide-border">
            {isLoading ? (
              <div className="space-y-3 p-4">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="flex items-start gap-3">
                    <div className="size-9 animate-pulse rounded-full bg-muted" />
                    <div className="flex-1 space-y-1.5">
                      <div className="h-3.5 w-3/4 animate-pulse rounded bg-muted" />
                      <div className="h-3 w-full animate-pulse rounded bg-muted" />
                    </div>
                  </div>
                ))}
              </div>
            ) : items.length === 0 ? (
              <div className="px-6 py-10 text-center space-y-2">
                <Bell className="mx-auto size-8 text-muted-foreground/50" />
                <p className="text-sm font-semibold text-foreground">
                  {EMPTY_STATE_COPY[statusFilter].title}
                </p>
                <p className="text-xs text-muted-foreground">
                  {EMPTY_STATE_COPY[statusFilter].subtitle}
                </p>
              </div>
            ) : (
              items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNotificationClick(item)}
                  className={cn(
                    "flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/60",
                    !item.isRead && "bg-primary/5",
                  )}
                >
                  <NotificationTypeIcon type={item.type} />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <p
                        className={cn(
                          "text-xs leading-snug",
                          item.isRead
                            ? "font-medium text-foreground"
                            : "font-bold text-foreground",
                        )}
                      >
                        {item.title}
                      </p>
                      {!item.isRead && (
                        <span className="mt-1 size-2 shrink-0 rounded-full bg-primary" />
                      )}
                    </div>
                    <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                      {item.body}
                    </p>
                    <p className="text-[11px] text-muted-foreground/80">
                      {formatVnDateTime(item.createdAt)}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>

          {hasMore && (
            <div className="border-t border-border p-2 text-center">
              <button
                type="button"
                onClick={() => setLimit((prev) => Math.min(50, prev + 15))}
                className="w-full cursor-pointer rounded-xl py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-muted"
              >
                Xem thêm thông báo
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

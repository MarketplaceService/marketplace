"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { formatVnd } from "@/lib/travel-fee";
import { cn } from "@/lib/utils";
import { todayInVietnam } from "@/lib/vn-time";
import type { ConversationItem } from "@/types/chat.types";
import { MessageSquare, Search } from "lucide-react";

function formatShortConversationTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";

  const vnDateStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

  const today = todayInVietnam();
  if (vnDateStr === today) {
    return new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(date);
  }

  const yesterdayDate = new Date(`${today}T00:00:00+07:00`);
  yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);
  const yesterday = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(yesterdayDate);

  if (vnDateStr === yesterday) {
    return "Hôm qua";
  }

  const [, month, day] = vnDateStr.split("-");
  return `${day}/${month}`;
}

export function ConversationListSidebar({
  conversations,
  counts,
  activeConversationId,
  filter,
  search,
  isLoading,
  onFilterChange,
  onSearchChange,
  onSelectConversation,
  className,
}: {
  conversations: ConversationItem[];
  counts: { all: number; unread: number; totalUnreadMessages: number };
  activeConversationId: string | null;
  filter: "all" | "unread";
  search: string;
  isLoading: boolean;
  onFilterChange: (next: "all" | "unread") => void;
  onSearchChange: (next: string) => void;
  onSelectConversation: (conversationId: string) => void;
  className?: string;
}) {
  return (
    <aside
      className={cn(
        "flex h-full w-full shrink-0 flex-col border-r border-border bg-card md:w-80 lg:w-96",
        className,
      )}
    >
      {/* Header cột trái */}
      <div className="space-y-3 border-b border-border p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <h1 className="truncate font-serif text-xl font-semibold text-foreground sm:text-2xl">
              Tin nhắn
            </h1>
            <span className="shrink-0 rounded-md bg-muted px-2 py-0.5 font-mono text-xs font-medium text-foreground tabular-nums">
              {counts.totalUnreadMessages > 0
                ? `${counts.totalUnreadMessages} tin mới`
                : "Đã đọc hết"}
            </span>
          </div>
        </div>

        {/* Ô tìm kiếm */}
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Tìm theo tên đối tác, mã đơn #SV-..."
            className="w-full rounded-md border border-input bg-background py-2 pr-3 pl-9 text-sm text-foreground placeholder:text-muted-foreground transition-colors focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary/20"
          />
        </div>

        {/* Segmented filter */}
        <div className="grid grid-cols-2 gap-1 rounded-md bg-muted p-1">
          <button
            type="button"
            onClick={() => onFilterChange("all")}
            className={cn(
              "cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs transition-colors",
              filter === "all"
                ? "border border-border bg-card font-semibold text-primary"
                : "border border-transparent font-medium text-muted-foreground hover:text-foreground",
            )}
          >
            Tất cả (<span className="font-mono tabular-nums">{counts.all}</span>)
          </button>
          <button
            type="button"
            onClick={() => onFilterChange("unread")}
            className={cn(
              "cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs transition-colors",
              filter === "unread"
                ? "border border-border bg-card font-semibold text-primary"
                : "border border-transparent font-medium text-muted-foreground hover:text-foreground",
            )}
          >
            Chưa đọc (<span className="font-mono tabular-nums">{counts.unread}</span>)
          </button>
        </div>
      </div>

      {/* Danh sách hội thoại */}
      <div className="flex-1 divide-y divide-border/70 overflow-y-auto">
        {isLoading ? (
          <div className="space-y-3 p-4">
            {[1, 2, 3].map((idx) => (
              <div key={idx} className="flex gap-3 p-2">
                <div className="size-11 shrink-0 animate-pulse rounded-md bg-muted" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-2/3 animate-pulse rounded-md bg-muted" />
                  <div className="h-3 w-full animate-pulse rounded-md bg-muted" />
                </div>
              </div>
            ))}
          </div>
        ) : conversations.length === 0 ? (
          <div className="flex flex-col items-center justify-center space-y-2 p-8 text-center text-muted-foreground">
            <MessageSquare className="size-10 text-muted-foreground/40" />
            <p className="text-sm font-medium text-foreground">
              {filter === "unread"
                ? "Không có tin nhắn chưa đọc"
                : search.trim()
                  ? "Không tìm thấy cuộc trò chuyện phù hợp"
                  : "Chưa có cuộc trò chuyện nào"}
            </p>
            <p className="max-w-xs text-xs leading-relaxed">
              {search.trim()
                ? "Thử tìm với tên đối tác, mã đơn hàng hoặc tên dịch vụ khác."
                : "Bạn có thể bắt đầu nhắn tin từ trang chi tiết đơn đặt lịch hoặc hồ sơ thợ."}
            </p>
          </div>
        ) : (
          conversations.map((item) => {
            const isActive = item.id === activeConversationId;
            const hasUnread = item.unreadCount > 0;
            const previewText = item.lastMessage
              ? item.lastMessage.messageType === "IMAGE"
                ? "Đã gửi ảnh"
                : item.lastMessage.content
              : item.booking?.serviceTitle ?? "Chưa có tin nhắn";

            const timestampIso =
              item.lastMessage?.createdAt ?? item.updatedAt;

            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? "true" : undefined}
                title={
                  item.booking
                    ? `#${item.booking.bookingCode} — ${item.booking.serviceTitle} (${formatVnd(item.booking.totalPrice)})`
                    : item.partner.subtitle
                }
                onClick={() => onSelectConversation(item.id)}
                className={cn(
                  "flex w-full cursor-pointer items-start gap-3 border-l-2 p-4 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                  isActive
                    ? "border-primary bg-accent/40"
                    : "border-transparent hover:bg-muted/60",
                )}
              >
                <div className="relative size-11 shrink-0">
                  <Avatar className="size-11 rounded-md border border-border">
                    {item.partner.avatarUrl && (
                      <AvatarImage
                        src={item.partner.avatarUrl}
                        alt=""
                        className="rounded-md object-cover"
                      />
                    )}
                    <AvatarFallback className="rounded-md bg-muted text-sm font-semibold text-foreground">
                      {item.partner.displayName.charAt(0).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <span
                    title={item.partner.isOnline ? "Đang hoạt động" : "Ngoại tuyến"}
                    className={cn(
                      "absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-card",
                      item.partner.isOnline
                        ? "bg-primary"
                        : "bg-muted-foreground/35",
                    )}
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-[15px] font-semibold text-foreground">
                      {item.partner.displayName}
                    </span>
                    <time
                      dateTime={timestampIso}
                      className={cn(
                        "shrink-0 font-mono text-xs tabular-nums",
                        hasUnread
                          ? "font-semibold text-primary"
                          : "text-muted-foreground",
                      )}
                    >
                      {formatShortConversationTime(timestampIso)}
                    </time>
                  </div>

                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={cn(
                        "line-clamp-2 min-w-0 wrap-anywhere text-sm leading-5",
                        hasUnread ? "font-medium text-foreground" : "text-muted-foreground",
                      )}
                    >
                      {previewText}
                    </span>
                    {hasUnread && (
                      <span
                        aria-label={`${item.unreadCount} tin chưa đọc`}
                        className="inline-flex min-w-5 shrink-0 justify-center rounded-md bg-primary px-1.5 py-0.5 font-mono text-xs font-semibold text-primary-foreground tabular-nums"
                      >
                        {item.unreadCount > 99 ? "99+" : item.unreadCount}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}

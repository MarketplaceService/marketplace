"use client";

import { ADMIN_DASHBOARD_KEYS } from "@/hooks/use-admin-dashboard";
import { useAuthSession, useRefreshAuthSession } from "@/hooks/use-auth";
import { BOOKING_KEYS } from "@/hooks/use-bookings";
import { PAYMENT_KEYS } from "@/hooks/use-payment";
import { PROVIDER_KEYS } from "@/hooks/use-provider";
import { REFUND_KEYS } from "@/hooks/use-refunds";
import { SCHEDULE_KEYS } from "@/hooks/use-schedule";
import { SETTLEMENT_KEYS } from "@/hooks/use-settlements";
import {
  disconnectRealtimeSocket,
  ensureRealtimeSocket,
  getActiveRealtimeSocket,
  isAnonymousRealtimeSocket,
  REALTIME_EVENTS,
  type RealtimeEventEnvelope,
  subscribeProviderSlots,
  subscribeRealtimeSocketChange,
} from "@/lib/realtime/realtime-socket";
import { type Query, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useSyncExternalStore } from "react";

const MAX_SEEN_EVENT_IDS = 250;
const COALESCE_DELAY_MS = 150;

const LISTEN_EVENTS = [
  REALTIME_EVENTS.SLOTS_UPDATED,
  REALTIME_EVENTS.PROVIDER_AVAILABILITY_UPDATED,
  REALTIME_EVENTS.BOOKING_UPDATED,
  REALTIME_EVENTS.PAYMENT_UPDATED,
  REALTIME_EVENTS.WALLET_UPDATED,
  REALTIME_EVENTS.PROVIDER_APPROVAL_UPDATED,
  REALTIME_EVENTS.REPORT_UPDATED,
  REALTIME_EVENTS.REFUND_UPDATED,
  REALTIME_EVENTS.SETTLEMENT_UPDATED,
] as const;

type InvalidationScope =
  | "bookings_my"
  | "provider_bookings"
  | "provider_schedule"
  | "provider_wallet"
  | "provider_me"
  | "booking_preview"
  | "reports_my"
  | "reports_admin"
  | "admin_bookings"
  | "admin_cases"
  | "admin_pending"
  | "admin_providers"
  | "admin_refunds"
  | "admin_settlements_eligible"
  | "admin_settlements_recorded"
  | "admin_wallets";

/**
 * Xác định các query thuộc phạm vi realtime cần đồng bộ lại sau khi mất mạng & kết nối lại.
 * Loại trừ rõ ràng danh mục, hồ sơ tĩnh và biểu đồ KPI tổng hợp theo giới hạn issue #167.
 */
function isReconnectSyncQuery(query: Query): boolean {
  const [root, scope, third] = query.queryKey;

  if (root === "bookings") {
    return scope === "my" || scope === "detail" || scope === "preview";
  }
  if (root === "payments") {
    return scope === "detail" || scope === "refunds";
  }
  if (root === "provider") {
    return (
      scope === "bookings" ||
      scope === "wallet" ||
      scope === "settlement" ||
      scope === "availability" ||
      scope === "time-off" ||
      scope === "me"
    );
  }
  if (root === "providers") {
    return third === "slots";
  }
  if (root === "reports") {
    return scope === "my" || scope === "admin";
  }
  if (root === "admin") {
    if (scope === "dashboard") return third === "pending";
    return (
      scope === "bookings" ||
      scope === "cases" ||
      scope === "providers" ||
      scope === "refunds" ||
      scope === "settlements" ||
      scope === "wallets" ||
      scope === "wallet"
    );
  }
  return false;
}

/**
 * Cầu nối đồng bộ dữ liệu realtime duy nhất ở tầng gốc ứng dụng.
 * - Tách hoàn toàn khỏi chuông thông báo / toast.
 * - Chỉ invalidate các query đang active (không reload toàn app, giữ bộ lọc/trang/cuộn/nháp).
 * - Chống sự kiện lặp (`eventId`), gom nhịp invalidate (150ms), đồng bộ lại khi reconnect.
 */
export function useRealtimeSync() {
  const queryClient = useQueryClient();
  const { data: session } = useAuthSession();
  const refreshAuthSession = useRefreshAuthSession();

  const user =
    session?.isAuthenticated && !session.isGuest ? session.user : null;
  const userId = user?.id ?? null;
  const userRole = user?.role ?? null;

  const activeSocket = useSyncExternalStore(
    subscribeRealtimeSocketChange,
    getActiveRealtimeSocket,
    () => null,
  );

  // Giữ ref cho role/userId để handler không bị đăng ký lại liên tục
  const userRef = useRef<{ id: string | null; role: string | null }>({
    id: userId,
    role: userRole,
  });
  useEffect(() => {
    userRef.current = { id: userId, role: userRole };
  }, [userId, userRole]);

  // Quản lý vòng đời kết nối theo phiên đăng nhập hiện tại
  useEffect(() => {
    if (userId && userRole) {
      ensureRealtimeSocket(`${userId}:${userRole}`);
      return;
    }

    // Chỉ ngắt nếu đang giữ socket của một tài khoản đã đăng nhập trước đó;
    // tuyệt đối không cắt socket công khai (`anon:guest`) đang theo dõi lịch trống.
    const current = getActiveRealtimeSocket();
    if (
      current &&
      !isAnonymousRealtimeSocket() &&
      session &&
      (!session.isAuthenticated || session.isGuest)
    ) {
      disconnectRealtimeSocket(false);
    }
  }, [userId, userRole, session]);

  // Đăng ký listener nhận sự kiện và đồng bộ lại sau khi mất kết nối
  useEffect(() => {
    if (!activeSocket) return;

    const seenEventIds = new Set<string>();
    const seenQueue: string[] = [];
    const lastOccurredByEntity = new Map<string, number>();

    const pendingScopes = new Set<InvalidationScope>();
    const pendingBookingDetails = new Set<string>();
    const pendingPaymentDetails = new Set<string>();
    const pendingRefundBookings = new Set<string>();
    const pendingSettlementBookings = new Set<string>();
    const pendingProviderPublic = new Set<string>();
    const pendingAdminProviderDetail = new Set<string>();
    const pendingAdminWalletDetail = new Set<string>();
    const pendingSlotUpdates = new Map<
      string,
      { allDates: boolean; dates: Set<string> }
    >();

    let flushTimer: ReturnType<typeof setTimeout> | null = null;
    let hasConnectedOnce = activeSocket.connected;
    let needsReconnectResync = false;

    const flushInvalidations = () => {
      flushTimer = null;

      const scopes = Array.from(pendingScopes);
      pendingScopes.clear();

      for (const scope of scopes) {
        switch (scope) {
          case "bookings_my":
            void queryClient.invalidateQueries({
              queryKey: ["bookings", "my"],
              refetchType: "active",
            });
            break;
          case "provider_bookings":
            void queryClient.invalidateQueries({
              queryKey: ["provider", "bookings"],
              refetchType: "active",
            });
            break;
          case "provider_schedule":
            void queryClient.invalidateQueries({
              queryKey: SCHEDULE_KEYS.availability,
              refetchType: "active",
            });
            void queryClient.invalidateQueries({
              queryKey: SCHEDULE_KEYS.timeOffs,
              refetchType: "active",
            });
            break;
          case "provider_wallet":
            void queryClient.invalidateQueries({
              queryKey: ["provider", "wallet"],
              refetchType: "active",
            });
            break;
          case "provider_me":
            void queryClient.invalidateQueries({
              queryKey: PROVIDER_KEYS.myProfile,
              refetchType: "active",
            });
            break;
          case "booking_preview":
            void queryClient.invalidateQueries({
              queryKey: ["bookings", "preview"],
              refetchType: "active",
            });
            break;
          case "reports_my":
            void queryClient.invalidateQueries({
              queryKey: ["reports", "my"],
              refetchType: "active",
            });
            break;
          case "reports_admin":
            void queryClient.invalidateQueries({
              queryKey: ["reports", "admin"],
              refetchType: "active",
            });
            break;
          case "admin_bookings":
            void queryClient.invalidateQueries({
              queryKey: ["admin", "bookings"],
              refetchType: "active",
            });
            break;
          case "admin_cases":
            void queryClient.invalidateQueries({
              queryKey: ["admin", "cases"],
              refetchType: "active",
            });
            break;
          case "admin_pending":
            void queryClient.invalidateQueries({
              queryKey: ADMIN_DASHBOARD_KEYS.pending,
              refetchType: "active",
            });
            break;
          case "admin_providers":
            void queryClient.invalidateQueries({
              queryKey: ["admin", "providers"],
              refetchType: "active",
            });
            break;
          case "admin_refunds":
            void queryClient.invalidateQueries({
              queryKey: ["admin", "refunds"],
              refetchType: "active",
            });
            break;
          case "admin_settlements_eligible":
            void queryClient.invalidateQueries({
              queryKey: ["admin", "settlements", "eligible"],
              refetchType: "active",
            });
            break;
          case "admin_settlements_recorded":
            void queryClient.invalidateQueries({
              queryKey: ["admin", "settlements", "recorded"],
              refetchType: "active",
            });
            break;
          case "admin_wallets":
            void queryClient.invalidateQueries({
              queryKey: ["admin", "wallets"],
              refetchType: "active",
            });
            break;
        }
      }

      for (const bookingId of pendingBookingDetails) {
        void queryClient.invalidateQueries({
          queryKey: BOOKING_KEYS.detail(bookingId),
          exact: true,
          refetchType: "active",
        });
        if (userRef.current.role === "admin") {
          void queryClient.invalidateQueries({
            queryKey: ADMIN_DASHBOARD_KEYS.bookingDetail(bookingId),
            exact: true,
            refetchType: "active",
          });
        }
      }
      pendingBookingDetails.clear();

      for (const paymentId of pendingPaymentDetails) {
        void queryClient.invalidateQueries({
          queryKey: PAYMENT_KEYS.detail(paymentId),
          exact: true,
          refetchType: "active",
        });
      }
      pendingPaymentDetails.clear();

      for (const bookingId of pendingRefundBookings) {
        void queryClient.invalidateQueries({
          queryKey: REFUND_KEYS.booking(bookingId),
          exact: true,
          refetchType: "active",
        });
      }
      pendingRefundBookings.clear();

      for (const bookingId of pendingSettlementBookings) {
        void queryClient.invalidateQueries({
          queryKey: SETTLEMENT_KEYS.provider(bookingId),
          exact: true,
          refetchType: "active",
        });
      }
      pendingSettlementBookings.clear();

      for (const providerId of pendingProviderPublic) {
        void queryClient.invalidateQueries({
          queryKey: PROVIDER_KEYS.publicProfile(providerId),
          exact: true,
          refetchType: "active",
        });
      }
      pendingProviderPublic.clear();

      for (const providerId of pendingAdminProviderDetail) {
        void queryClient.invalidateQueries({
          queryKey: PROVIDER_KEYS.adminDetail(providerId),
          exact: true,
          refetchType: "active",
        });
      }
      pendingAdminProviderDetail.clear();

      for (const providerId of pendingAdminWalletDetail) {
        void queryClient.invalidateQueries({
          queryKey: ["admin", "wallet", providerId],
          refetchType: "active",
        });
      }
      pendingAdminWalletDetail.clear();

      for (const [providerId, spec] of pendingSlotUpdates.entries()) {
        void queryClient.invalidateQueries({
          predicate: (query) => {
            const [root, id, scope, date] = query.queryKey;
            if (root !== "providers" || id !== providerId || scope !== "slots") {
              return false;
            }
            if (spec.allDates || spec.dates.size === 0) return true;
            return typeof date === "string" && spec.dates.has(date);
          },
          refetchType: "active",
        });
      }
      pendingSlotUpdates.clear();
    };

    const scheduleFlush = () => {
      if (flushTimer !== null) return;
      flushTimer = setTimeout(flushInvalidations, COALESCE_DELAY_MS);
    };

    const recordEventIfFresh = (payload: RealtimeEventEnvelope): boolean => {
      if (payload.eventId) {
        if (seenEventIds.has(payload.eventId)) return false;
        seenEventIds.add(payload.eventId);
        seenQueue.push(payload.eventId);
        if (seenQueue.length > MAX_SEEN_EVENT_IDS) {
          const oldest = seenQueue.shift();
          if (oldest) seenEventIds.delete(oldest);
        }
      }

      const entityKey = payload.entityId
        ? `${payload.domain}:${payload.entityId}`
        : null;
      const occurredMs = Date.parse(payload.occurredAt);
      if (entityKey && !Number.isNaN(occurredMs)) {
        const prevMs = lastOccurredByEntity.get(entityKey);
        if (prevMs !== undefined && occurredMs < prevMs) {
          return false;
        }
        lastOccurredByEntity.set(entityKey, occurredMs);
      }

      return true;
    };

    const handleRealtimeEvent = (payload: RealtimeEventEnvelope) => {
      if (!payload || typeof payload !== "object") return;
      if (!recordEventIfFresh(payload)) return;

      const role = userRef.current.role;

      switch (payload.domain) {
        case "slots": {
          if (payload.providerId) {
            const entry = pendingSlotUpdates.get(payload.providerId) ?? {
              allDates: false,
              dates: new Set<string>(),
            };
            if (payload.allDates || !payload.dates?.length) {
              entry.allDates = true;
            } else {
              for (const date of payload.dates) entry.dates.add(date);
            }
            pendingSlotUpdates.set(payload.providerId, entry);
          }
          pendingScopes.add("booking_preview");
          if (role === "provider") {
            pendingScopes.add("provider_schedule");
          }
          break;
        }

        case "provider_availability": {
          if (payload.providerId) {
            pendingProviderPublic.add(payload.providerId);
          }
          pendingScopes.add("booking_preview");
          if (role === "provider") {
            pendingScopes.add("provider_me");
          }
          break;
        }

        case "booking": {
          if (role === "customer" || role === "provider") {
            pendingScopes.add("bookings_my");
          }
          if (role === "provider") {
            pendingScopes.add("provider_bookings");
            // Thu nhập tính theo đơn hoàn tất và khoản tiền mặt đã xác nhận
            pendingScopes.add("provider_wallet");
          }
          if (payload.bookingId) {
            pendingBookingDetails.add(payload.bookingId);
          }
          if (role === "admin") {
            pendingScopes.add("admin_bookings");
            pendingScopes.add("admin_cases");
            pendingScopes.add("admin_pending");
            if (
              payload.status === "COMPLETED" ||
              payload.status === "CANCELLED"
            ) {
              pendingScopes.add("admin_settlements_eligible");
            }
          }
          break;
        }

        case "payment": {
          if (payload.entityId) {
            pendingPaymentDetails.add(payload.entityId);
          }
          if (payload.bookingId) {
            pendingBookingDetails.add(payload.bookingId);
          }
          if (role === "customer" || role === "provider") {
            pendingScopes.add("bookings_my");
          }
          if (role === "provider") {
            pendingScopes.add("provider_bookings");
          }
          if (role === "admin") {
            pendingScopes.add("admin_bookings");
            pendingScopes.add("admin_pending");
            // Tiền về làm đổi thao tác được phép trên hồ sơ xác minh
            pendingScopes.add("admin_cases");
            if (payload.manualReviewRequired) {
              pendingScopes.add("admin_refunds");
            }
          }
          break;
        }

        case "wallet": {
          if (role === "provider") {
            pendingScopes.add("provider_wallet");
          }
          if (role === "customer" || role === "provider") {
            pendingScopes.add("booking_preview");
          }
          if (role === "admin") {
            pendingScopes.add("admin_wallets");
            if (payload.providerId) {
              pendingAdminWalletDetail.add(payload.providerId);
            }
          }
          break;
        }

        case "provider_approval": {
          if (role === "admin") {
            pendingScopes.add("admin_providers");
            pendingScopes.add("admin_pending");
            if (payload.providerId) {
              pendingAdminProviderDetail.add(payload.providerId);
            }
          } else {
            pendingScopes.add("provider_me");
            if (payload.status === "APPROVED" && role !== "provider") {
              // Nâng quyền customer -> provider ngay lập tức mà không cần F5
              void refreshAuthSession(0);
            }
          }
          break;
        }

        case "report": {
          if (role === "admin") {
            pendingScopes.add("reports_admin");
            pendingScopes.add("admin_pending");
          } else {
            pendingScopes.add("reports_my");
            if (payload.bookingId) {
              pendingBookingDetails.add(payload.bookingId);
              // Khiếu nại làm hạn của đơn tạm dừng hoặc chạy tiếp, danh sách cũng hiện điều này
              pendingScopes.add("bookings_my");
              if (role === "provider") pendingScopes.add("provider_bookings");
            }
          }
          break;
        }

        case "refund": {
          if (payload.bookingId) {
            pendingRefundBookings.add(payload.bookingId);
            pendingBookingDetails.add(payload.bookingId);
          }
          if (role === "customer") pendingScopes.add("bookings_my");
          if (role === "provider") pendingScopes.add("provider_bookings");
          if (role === "admin") {
            pendingScopes.add("admin_refunds");
            pendingScopes.add("admin_settlements_eligible");
            pendingScopes.add("admin_pending");
          }
          break;
        }

        case "settlement": {
          if (payload.bookingId) {
            pendingSettlementBookings.add(payload.bookingId);
            pendingBookingDetails.add(payload.bookingId);
          }
          if (role === "provider") {
            pendingScopes.add("provider_wallet");
            pendingScopes.add("provider_bookings");
          }
          if (role === "admin") {
            pendingScopes.add("admin_settlements_eligible");
            pendingScopes.add("admin_settlements_recorded");
            pendingScopes.add("admin_pending");
            pendingScopes.add("admin_wallets");
            if (payload.providerId) {
              pendingAdminWalletDetail.add(payload.providerId);
            }
          }
          break;
        }
      }

      scheduleFlush();
    };

    const handleConnect = () => {
      if (hasConnectedOnce && needsReconnectResync) {
        needsReconnectResync = false;
        void queryClient.invalidateQueries({
          predicate: isReconnectSyncQuery,
          refetchType: "active",
        });
        if (userRef.current.role === "customer") {
          void refreshAuthSession(0);
        }
      }
      hasConnectedOnce = true;
    };

    const handleDisconnect = () => {
      if (hasConnectedOnce) {
        needsReconnectResync = true;
      }
    };

    const handleOnline = () => {
      if (!activeSocket.connected) {
        needsReconnectResync = true;
        activeSocket.connect();
      }
    };

    activeSocket.on("connect", handleConnect);
    activeSocket.on("disconnect", handleDisconnect);
    for (const eventName of LISTEN_EVENTS) {
      activeSocket.on(eventName, handleRealtimeEvent);
    }
    window.addEventListener("online", handleOnline);

    return () => {
      if (flushTimer !== null) {
        clearTimeout(flushTimer);
      }
      activeSocket.off("connect", handleConnect);
      activeSocket.off("disconnect", handleDisconnect);
      for (const eventName of LISTEN_EVENTS) {
        activeSocket.off(eventName, handleRealtimeEvent);
      }
      window.removeEventListener("online", handleOnline);
    };
  }, [activeSocket, queryClient, refreshAuthSession]);
}

/**
 * Đăng ký theo dõi lịch trống realtime của đúng thợ đang xem (trang hồ sơ công khai & checkout).
 * Tự dọn listener & rời room khi đổi thợ hoặc rời trang.
 */
export function useProviderSlotsRealtime(providerId?: string | null) {
  useEffect(() => {
    if (!providerId) return;
    return subscribeProviderSlots(providerId);
  }, [providerId]);
}

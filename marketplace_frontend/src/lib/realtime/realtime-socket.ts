"use client";

import { getPublicApiRoot } from "@/lib/api/api-url";
import { socketAuth } from "@/lib/realtime/socket-auth";
import { useSyncExternalStore } from "react";
import { io, type Socket } from "socket.io-client";

export const REALTIME_NAMESPACE = "/realtime";

export const REALTIME_EVENTS = {
  SLOTS_UPDATED: "realtime:slots_updated",
  PROVIDER_AVAILABILITY_UPDATED: "realtime:provider_availability_updated",
  BOOKING_UPDATED: "realtime:booking_updated",
  PAYMENT_UPDATED: "realtime:payment_updated",
  WALLET_UPDATED: "realtime:wallet_updated",
  PROVIDER_APPROVAL_UPDATED: "realtime:provider_approval_updated",
  REPORT_UPDATED: "realtime:report_updated",
  REFUND_UPDATED: "realtime:refund_updated",
  SETTLEMENT_UPDATED: "realtime:settlement_updated",
  SUBSCRIBE_SLOTS: "realtime:subscribe_slots",
  UNSUBSCRIBE_SLOTS: "realtime:unsubscribe_slots",
} as const;

export type RealtimeDomain =
  | "slots"
  | "provider_availability"
  | "booking"
  | "payment"
  | "wallet"
  | "provider_approval"
  | "report"
  | "refund"
  | "settlement";

export interface RealtimeEventEnvelope {
  eventId: string;
  domain: RealtimeDomain;
  action: string;
  occurredAt: string;
  entityId?: string;
  bookingId?: string;
  providerId?: string;
  dates?: string[];
  allDates?: boolean;
  status?: string;
  targetType?: string;
  isOnline?: boolean;
  manualReviewRequired?: boolean;
  updatedAt?: string;
}

const ANONYMOUS_IDENTITY = "anon:guest";

let realtimeSocket: Socket | null = null;
let realtimeIdentityKey: string | null = null;
let isConnected = false;
let anonymousTeardownTimer: ReturnType<typeof setTimeout> | null = null;

const statusListeners = new Set<() => void>();
const socketChangeListeners = new Set<() => void>();
const slotSubscriptionCounts = new Map<string, number>();

function notifyStatusChange() {
  for (const listener of statusListeners) {
    listener();
  }
}

function notifySocketChange() {
  for (const listener of socketChangeListeners) {
    listener();
  }
}

function setConnected(next: boolean) {
  if (isConnected === next) return;
  isConnected = next;
  notifyStatusChange();
}

function syncSlotSubscriptions(socket: Socket) {
  for (const providerId of slotSubscriptionCounts.keys()) {
    socket.emit(REALTIME_EVENTS.SUBSCRIBE_SLOTS, { providerId });
  }
}

function tearDownSocket() {
  if (anonymousTeardownTimer !== null) {
    clearTimeout(anonymousTeardownTimer);
    anonymousTeardownTimer = null;
  }
  if (realtimeSocket) {
    realtimeSocket.removeAllListeners();
    realtimeSocket.disconnect();
    realtimeSocket = null;
  }
  realtimeIdentityKey = null;
  setConnected(false);
  notifySocketChange();
}

export function getRealtimeIdentityKey(): string | null {
  return realtimeIdentityKey;
}

export function isAnonymousRealtimeSocket(): boolean {
  return realtimeIdentityKey === ANONYMOUS_IDENTITY;
}

export function getActiveRealtimeSocket(): Socket | null {
  return realtimeSocket;
}

export function subscribeRealtimeSocketChange(listener: () => void) {
  socketChangeListeners.add(listener);
  return () => {
    socketChangeListeners.delete(listener);
  };
}

export function getRealtimeConnectionStatus(): boolean {
  return isConnected;
}

export function subscribeRealtimeStatus(listener: () => void) {
  statusListeners.add(listener);
  return () => {
    statusListeners.delete(listener);
  };
}

export function useRealtimeConnectionStatus(): boolean {
  return useSyncExternalStore(
    subscribeRealtimeStatus,
    getRealtimeConnectionStatus,
    () => false,
  );
}

/**
 * Đảm bảo có đúng 1 kết nối `/realtime` khớp với identity (`userId:role` hoặc `anon:guest`).
 * Nếu người dùng đăng nhập, đổi tài khoản, hoặc được duyệt từ customer -> provider,
 * kết nối cũ sẽ được đóng sạch và tạo mới để server cập nhật room & quyền mới nhất.
 */
export function ensureRealtimeSocket(identityKey: string): Socket {
  if (anonymousTeardownTimer !== null) {
    clearTimeout(anonymousTeardownTimer);
    anonymousTeardownTimer = null;
  }

  if (realtimeSocket && realtimeIdentityKey !== identityKey) {
    tearDownSocket();
  }

  if (!realtimeSocket) {
    const apiRoot = getPublicApiRoot();
    const socket = io(`${apiRoot}${REALTIME_NAMESPACE}`, {
      withCredentials: true,
      auth: socketAuth,
      autoConnect: false,
      forceNew: true,
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1500,
      reconnectionDelayMax: 10_000,
    });

    socket.on("connect", () => {
      setConnected(true);
      syncSlotSubscriptions(socket);
    });

    socket.on("disconnect", () => {
      setConnected(false);
    });

    socket.on("connect_error", () => {
      setConnected(false);
    });

    realtimeSocket = socket;
    realtimeIdentityKey = identityKey;
    notifySocketChange();
  }

  if (!realtimeSocket.connected && !realtimeSocket.active) {
    realtimeSocket.connect();
  } else if (!realtimeSocket.connected) {
    realtimeSocket.connect();
  }

  return realtimeSocket;
}

/**
 * Đăng ký theo dõi kênh lịch trống công khai của một thợ (ref-counted).
 * Dùng được cho cả khách chưa đăng nhập; tự đăng ký lại khi reconnect và tự hủy khi rời trang.
 */
export function subscribeProviderSlots(providerId: string): () => void {
  const cleanId = providerId.trim();
  if (!cleanId) return () => {};

  if (anonymousTeardownTimer !== null) {
    clearTimeout(anonymousTeardownTimer);
    anonymousTeardownTimer = null;
  }

  const currentCount = slotSubscriptionCounts.get(cleanId) ?? 0;
  slotSubscriptionCounts.set(cleanId, currentCount + 1);

  const socket = ensureRealtimeSocket(
    realtimeIdentityKey ?? ANONYMOUS_IDENTITY,
  );

  if (currentCount === 0 && socket.connected) {
    socket.emit(REALTIME_EVENTS.SUBSCRIBE_SLOTS, { providerId: cleanId });
  }

  return () => {
    const count = slotSubscriptionCounts.get(cleanId) ?? 0;
    if (count <= 1) {
      slotSubscriptionCounts.delete(cleanId);
      if (realtimeSocket?.connected) {
        realtimeSocket.emit(REALTIME_EVENTS.UNSUBSCRIBE_SLOTS, {
          providerId: cleanId,
        });
      }
      // Nếu là khách vãng lai và không còn xem lịch thợ nào thì ngắt socket sau một khoảng ngắn
      // (tránh StrictMode unmount/remount tức thời cắt ngang handshake WebSocket).
      if (
        realtimeIdentityKey === ANONYMOUS_IDENTITY &&
        slotSubscriptionCounts.size === 0 &&
        anonymousTeardownTimer === null
      ) {
        anonymousTeardownTimer = setTimeout(() => {
          anonymousTeardownTimer = null;
          if (
            realtimeIdentityKey === ANONYMOUS_IDENTITY &&
            slotSubscriptionCounts.size === 0
          ) {
            tearDownSocket();
          }
        }, 250);
      }
    } else {
      slotSubscriptionCounts.set(cleanId, count - 1);
    }
  };
}

export function disconnectRealtimeSocket(clearSlotSubscriptions = true) {
  if (clearSlotSubscriptions) {
    slotSubscriptionCounts.clear();
  }
  tearDownSocket();
}

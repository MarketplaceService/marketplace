import { getPublicApiRoot } from "@/lib/api/api-url";
import { socketAuth } from "@/lib/realtime/socket-auth";
import { io, type Socket } from "socket.io-client";

let notificationSocket: Socket | null = null;
let notificationSocketUserId: string | null = null;

/**
 * Kết nối trực tiếp tới Socket.IO namespace `/notifications` của NestJS.
 * Handshake gửi session token qua `auth` (xem `socketAuth`), vì khi deploy frontend và backend khác site
 * nên cookie phiên không đi theo; ở local, `withCredentials: true` vẫn đính kèm cookie.
 */
export function getNotificationSocket(userId?: string): Socket {
  if (
    userId &&
    notificationSocket &&
    notificationSocketUserId &&
    notificationSocketUserId !== userId
  ) {
    notificationSocket.removeAllListeners();
    notificationSocket.disconnect();
    notificationSocket = null;
    notificationSocketUserId = null;
  }

  if (!notificationSocket) {
    const apiRoot = getPublicApiRoot();
    notificationSocket = io(`${apiRoot}/notifications`, {
      withCredentials: true,
      auth: socketAuth,
      autoConnect: false,
      forceNew: true,
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: 15,
      reconnectionDelay: 1500,
    });
  }

  if (userId) {
    notificationSocketUserId = userId;
  }

  return notificationSocket;
}

export function disconnectNotificationSocket() {
  if (notificationSocket) {
    notificationSocket.removeAllListeners();
    notificationSocket.disconnect();
    notificationSocket = null;
  }
  notificationSocketUserId = null;
}

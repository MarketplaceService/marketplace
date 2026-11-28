import { getPublicApiRoot } from "@/lib/api/api-url";
import { io, type Socket } from "socket.io-client";

let notificationSocket: Socket | null = null;
let notificationSocketUserId: string | null = null;

/**
 * Kết nối trực tiếp tới Socket.IO namespace `/notifications` của NestJS
 * kèm `withCredentials: true` để trình duyệt tự đính kèm cookie phiên Better Auth.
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

import { getPublicApiRoot } from "@/lib/api/api-url";
import { socketAuth } from "@/lib/realtime/socket-auth";
import { io, type Socket } from "socket.io-client";

let chatSocket: Socket | null = null;
let chatSocketUserId: string | null = null;

/**
 * Kết nối trực tiếp tới Socket.IO namespace `/chat` của NestJS (Next.js `/api/nest` không proxy WebSocket).
 * Handshake gửi session token qua `auth` (xem `socketAuth`), vì khi deploy frontend và backend khác site
 * nên cookie phiên không đi theo; ở local, `withCredentials: true` vẫn đính kèm cookie.
 * Khi đổi tài khoản (`userId` thay đổi), tự động ngắt kết nối cũ để handshake lại bằng phiên mới.
 */
export function getChatSocket(userId?: string): Socket {
  if (userId && chatSocket && chatSocketUserId && chatSocketUserId !== userId) {
    chatSocket.removeAllListeners();
    chatSocket.disconnect();
    chatSocket = null;
    chatSocketUserId = null;
  }

  if (!chatSocket) {
    const apiRoot = getPublicApiRoot();
    chatSocket = io(`${apiRoot}/chat`, {
      withCredentials: true,
      auth: socketAuth,
      autoConnect: false,
      forceNew: true,
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1500,
    });
  }

  if (userId) {
    chatSocketUserId = userId;
  }

  return chatSocket;
}

export function disconnectChatSocket() {
  if (chatSocket) {
    chatSocket.removeAllListeners();
    chatSocket.disconnect();
    chatSocket = null;
  }
  chatSocketUserId = null;
}

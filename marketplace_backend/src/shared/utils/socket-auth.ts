type HandshakeHeaders = Record<string, string | string[] | undefined>;

interface HandshakeLike {
  headers: HandshakeHeaders;
  auth?: Record<string, unknown>;
}

/**
 * Header dùng để xác thực một kết nối socket.
 * - Local: frontend và backend cùng là localhost, nên trình duyệt gửi cookie better-auth trong handshake.
 * - Khi deploy: frontend (vercel.app) và backend (onrender.com) khác site, nên cookie không đi theo.
 *   Client đọc session token qua better-auth rồi gửi trong `auth.token`. Hàm này đổi token đó thành
 *   header Bearer, để SessionAuthService xử lý giống một request REST.
 */
export function socketAuthHeaders(handshake: HandshakeLike): HandshakeHeaders {
  const token = handshake.auth?.token;
  if (typeof token === 'string' && token.trim()) {
    return { ...handshake.headers, authorization: `Bearer ${token.trim()}` };
  }
  return handshake.headers;
}

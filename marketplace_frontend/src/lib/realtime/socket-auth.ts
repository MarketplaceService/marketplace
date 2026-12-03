import { getAuthClient } from "@/lib/auth/auth-client";

/**
 * Dùng làm option `auth` của `io()`. Socket nối thẳng tới backend chứ không đi qua `/api/nest`.
 * Khi deploy, frontend (vercel.app) và backend (onrender.com) là hai site khác nhau, nên trình duyệt
 * không gửi cookie phiên kèm handshake. Vì vậy ở mỗi lần kết nối hoặc kết nối lại, hàm này đọc
 * session token qua better-auth và gửi trong `auth.token`; backend đổi nó thành header Bearer.
 * Endpoint get-session của better-auth vốn trả token này cho trình duyệt, nên không lộ thêm gì.
 * Ở local, cookie vẫn đi theo như trước.
 */
export function socketAuth(callback: (data: Record<string, string>) => void) {
  void getAuthClient()
    .getSession()
    .then(({ data }) => {
      const token = data?.session?.token;
      callback(token ? { token } : {});
    })
    .catch(() => callback({}));
}

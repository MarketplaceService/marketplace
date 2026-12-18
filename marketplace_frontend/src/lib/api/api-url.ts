export function getPublicApiRoot(): string {
  const raw = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080").trim();
  return raw.replace(/\/+$/, "");
}

export function getPublicApiV1Base(): string {
  return `${getPublicApiRoot()}/api/v1`;
}

/**
 * URL dùng từ Next.js server (/api/nest proxy & server-only internal API).
 * Trong Docker Compose, INTERNAL_API_URL trỏ tới http://backend:8080 trong khi trình duyệt vẫn dùng NEXT_PUBLIC_API_URL.
 */
export function getServerApiRoot(): string {
  const raw = (
    process.env.INTERNAL_API_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    "http://localhost:8080"
  ).trim();
  return raw.replace(/\/+$/, "");
}

export function getServerApiV1Base(): string {
  return `${getServerApiRoot()}/api/v1`;
}

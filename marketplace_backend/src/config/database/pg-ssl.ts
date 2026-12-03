import type { TlsOptions } from 'tls';

/**
 * Cấu hình SSL cho driver pg. Postgres trong Docker không dùng SSL; Supabase pooler và các
 * Postgres trên cloud thì cần.
 * - DB_SSL=true: mã hóa kết nối.
 * - DB_SSL_CA (nội dung PEM, có thể viết xuống dòng thành \n): có giá trị thì kiểm thêm chứng chỉ
 *   của server, không có thì chỉ mã hóa.
 */
export function buildPgSsl(
  flag: string | undefined,
  ca: string | undefined,
): false | TlsOptions {
  if (flag?.trim().toLowerCase() !== 'true') return false;

  const pem = ca?.trim();
  if (pem) {
    return { ca: pem.replace(/\\n/g, '\n'), rejectUnauthorized: true };
  }
  return { rejectUnauthorized: false };
}

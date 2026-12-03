import { z } from 'zod';

// .env.dev để trống nhiều biến chưa dùng (ví dụ PAYOS_CLIENT_ID=), nên chuỗi rỗng coi như chưa đặt
const emptyAsUndefined = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

// Cờ bật/tắt dạng chuỗi "true" hoặc "false" (không phân biệt hoa thường), bỏ trống là false
const booleanFlag = z
  .preprocess(
    (value) =>
      typeof value === 'string'
        ? value.trim().toLowerCase() || undefined
        : value,
    z.enum(['true', 'false']).optional(),
  )
  .transform((value) => value === 'true');

export const envSchema = z
  .looseObject({
    NODE_ENV: z
      .enum(['development', 'production', 'test'])
      .default('development'),
    PORT: z.coerce.number().default(8080),

    //* Cors
    CLIENT_URL: z.string().trim().min(1),
    CORS_OTHER_URL: z.string().trim().optional(),

    //* Database
    DB_HOST: z.string().trim().min(1), //localhost
    DB_PORT: z.coerce.number().int().min(1).max(65535), //5432
    DB_USERNAME: z.string().trim().min(1), //postgres
    DB_PASSWORD: z.string().min(1), //postgres
    DB_NAME: z.string().trim().min(1), //ecommerce
    DB_POOL_MAX: z.coerce.number().default(20),
    DB_POOL_MIN: z.coerce.number().default(2),
    DB_POOL_CONNECTION_TIMEOUT_MS: z.coerce.number().default(5000),
    DB_POOL_IDLE_TIMEOUT_MS: z.coerce.number().default(30000),
    // Postgres trên cloud (Supabase pooler) cần SSL; DB_SSL_CA là chứng chỉ PEM để kiểm server, có thể bỏ trống
    DB_SSL: booleanFlag,
    DB_SSL_CA: z.preprocess(emptyAsUndefined, z.string().optional()),
    // true: chạy migration còn thiếu lúc khởi động (production trên Render). Local để false
    DB_RUN_MIGRATIONS: booleanFlag,

    //* Throttler
    THROTTLE_TTL_MS: z.coerce.number().default(1000),
    THROTTLE_LIMIT: z.coerce.number().default(60),

    //* Email
    //  smtp (mặc định): Gmail SMTP, dùng ở local.
    //  apps_script: gọi Web App của Google Apps Script qua HTTPS. Dùng khi deploy lên Render free,
    //  vì gói này chặn các cổng SMTP 25, 465 và 587
    EMAIL_PROVIDER: z.preprocess(
      emptyAsUndefined,
      z.enum(['smtp', 'apps_script']).default('smtp'),
    ),
    SMTP_USER: z.preprocess(emptyAsUndefined, z.email().optional()),
    SMTP_PASS: z.preprocess(emptyAsUndefined, z.string().optional()),
    SMTP_FROM: z.preprocess(emptyAsUndefined, z.email().optional()),
    // URL /exec của Web App (mã ở scripts/apps-script/mail-relay.gs)
    APPS_SCRIPT_MAIL_URL: z.preprocess(
      emptyAsUndefined,
      z
        .url()
        .refine((url) => url.startsWith('https://script.google.com/'), {
          message:
            'Phải là URL Web App dạng https://script.google.com/macros/s/.../exec',
        })
        .optional(),
    ),
    // Phải trùng MAIL_SECRET trong Script Properties của Apps Script
    APPS_SCRIPT_MAIL_SECRET: z.preprocess(
      emptyAsUndefined,
      z.string().min(32).optional(),
    ),

    BETTER_AUTH_SECRET: z.string().min(32),

    //* Internal API
    INTERNAL_API_SECRET: z.string().min(32),

    //* Supabase Storage
    SUPABASE_URL: z.url(), //https://<project-ref>.supabase.co, không kèm /rest/v1/
    SUPABASE_SECRET_KEY: z.string().trim().min(1),
    SUPABASE_BUCKET_NAME: z.string().trim().min(1),
    // Bucket riêng tư cho bookings/ và providers/. Bỏ trống thì dùng private-files
    SUPABASE_PRIVATE_BUCKET_NAME: z.string().trim().min(1).optional(),
    SUPABASE_ANON_KEY: z.string().trim().optional(),

    //* MapVina (REST API key cho tìm địa chỉ). Bỏ trống thì app vẫn chạy, chỉ không có gợi ý địa chỉ
    MAPVINA_API_KEY: z.string().trim().optional(),

    //* Chế độ thanh toán cho giao dịch mới (chỉ đặt ở server):
    //  PAYOS_LIVE (mặc định) tạo link PayOS thật, quét QR là chuyển tiền thật.
    //  DEMO giả lập kết quả ở backend, không gọi PayOS và không cần ba khóa bên dưới
    PAYMENT_MODE: z.preprocess(
      emptyAsUndefined,
      z.enum(['DEMO', 'PAYOS_LIVE']).default('PAYOS_LIVE'),
    ),

    //* PayOS. Ở PAYOS_LIVE mà thiếu một trong ba khóa thì thanh toán online báo lỗi cấu hình, tiền mặt vẫn chạy
    PAYOS_CLIENT_ID: z.preprocess(
      emptyAsUndefined,
      z.string().trim().optional(),
    ),
    PAYOS_API_KEY: z.preprocess(emptyAsUndefined, z.string().trim().optional()),
    PAYOS_CHECKSUM_KEY: z.preprocess(
      emptyAsUndefined,
      z.string().trim().optional(),
    ),
    // Đường dẫn gốc trang kết quả trên frontend, ví dụ http://localhost:3000/payments/result.
    // Mỗi giao dịch nối thêm /<paymentId>, dấu / ở cuối bị bỏ. Bỏ trống thì dùng <CLIENT_URL>/payments/result
    PAYOS_RETURN_URL: z.preprocess(emptyAsUndefined, z.url().optional()),
    // Bỏ trống thì dùng PAYOS_RETURN_URL, vì cùng một trang xử lý cả trường hợp bị hủy
    PAYOS_CANCEL_URL: z.preprocess(emptyAsUndefined, z.url().optional()),
    // Hạn của link thanh toán, tính bằng phút
    PAYOS_LINK_TTL_MINUTES: z.preprocess(
      emptyAsUndefined,
      z.coerce.number().int().min(5).max(60).default(15),
    ),
  })
  .superRefine((env, ctx) => {
    const required =
      env.EMAIL_PROVIDER === 'smtp'
        ? (['SMTP_USER', 'SMTP_PASS', 'SMTP_FROM'] as const)
        : (['APPS_SCRIPT_MAIL_URL', 'APPS_SCRIPT_MAIL_SECRET'] as const);

    for (const key of required) {
      if (!env[key]) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: `Bắt buộc khi EMAIL_PROVIDER=${env.EMAIL_PROVIDER}`,
        });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(config);

  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => ` - ${i.path.join('.')} : ${i.message}`)
      .join('\n');

    throw new Error(`Invalid environment configuration:\n${issues}`);
  }

  return parsed.data;
}

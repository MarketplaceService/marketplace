import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { anonymous, bearer } from "better-auth/plugins";
import { nextCookies } from "better-auth/next-js";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { sendPasswordResetEmail, sendVerificationEmail } from "./send-auth-email";

function getAppUrl(): string {
  const raw =
    process.env.BETTER_AUTH_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "http://localhost:3000";

  return raw.replace(/\/+$/, "");
}

const appUrl = getAppUrl();

/**
 * SSL cho Postgres trên cloud. Supabase pooler cần SSL; Postgres trong Docker thì không.
 * DB_SSL=true thì mã hóa kết nối; có thêm DB_SSL_CA (PEM, xuống dòng viết thành \n) thì kiểm chứng chỉ server.
 */
function poolSsl() {
  if (process.env.DB_SSL?.trim().toLowerCase() !== "true") return undefined;
  const ca = process.env.DB_SSL_CA?.trim();
  return ca
    ? { ca: ca.replace(/\\n/g, "\n"), rejectUnauthorized: true }
    : { rejectUnauthorized: false };
}

// Trên Vercel mỗi instance có pool riêng, nên production đặt DB_POOL_MAX nhỏ (5)
// và nối qua transaction pooler của Supabase (cổng 6543)
const pool = new Pool({
  host: process.env.DB_HOST || "localhost",
  port: parseInt(process.env.DB_PORT || "5432", 10),
  user: process.env.DB_USERNAME || "postgres",
  password: process.env.DB_PASSWORD || "postgres",
  database: process.env.DB_NAME || "ecommerce",
  ssl: poolSsl(),
  max: parseInt(process.env.DB_POOL_MAX || "20", 10), //* Số kết nối tối đa mà pool có thể giữ cùng 1 lúc
  idleTimeoutMillis: 30000, //* Thời gian 1 kết nối rãnh trước khi pool đóng lại
  //* Thời gian tối đa mà pool chờ để lấy kết nối trước khi báo lỗi
  connectionTimeoutMillis: parseInt(process.env.DB_POOL_CONNECTION_TIMEOUT_MS || "2000", 10),
});

export const auth = betterAuth({
  database: pool,
  plugins: [
    bearer(),
    anonymous({
      emailDomainName: "temp.local",
      generateName: () => "Guest User",
      schema: {
        user: {
          fields: {
            isAnonymous: "is_anonymous",
          },
        },
      },
    }),
    nextCookies(),
  ],

  rateLimit: {
    customRules: {
      "/sign-in/anonymous": { window: 60, max: 30 },
    },
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    sendResetPassword: async ({ user, token }) => {
      const resetPasswordUrl = `${appUrl}/auth/reset-password?token=${encodeURIComponent(token)}`;
      await sendPasswordResetEmail(user.email, user.name, resetPasswordUrl);
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: false,
    expiresIn: 24 * 60 * 60,
    sendVerificationEmail: async ({ user, token }) => {
      const verifyUrl = `${appUrl}/auth/verify-email?token=${encodeURIComponent(token)}&email=${encodeURIComponent(user.email)}`;
      await sendVerificationEmail(user.email, user.name, verifyUrl);
    },
  },
  secret: process.env.BETTER_AUTH_SECRET || "",
  baseURL: process.env.BETTER_AUTH_URL || "http://localhost:3000",
  basePath: "/api/auth",
  user: {
    fields: {
      emailVerified: "email_verified",
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: "customer",
        input: false,
      },
    },
  },

  databaseHooks: {
    user: {
      create: {
        before: async (user) => {
          if (user.isAnonymous) {
            return {
              data: {
                ...user,
                role: "unregistered",
              },
            };
          }
        },
      },
      update: {
        after: async (user) => {
          if (!user.isAnonymous && user.role === "unregistered") {
            await pool.query(`UPDATE "user" SET role = 'customer' WHERE id = $1`, [
              user.id,
            ]);
          }
        },
      },
    },
    session: {
      create: {
        before: async (session) => {
          const { rows } = await pool.query<{ deleted_at: Date | null }>(
            `SELECT deleted_at FROM "user" WHERE id = $1`,
            [session.userId],
          );

          if (rows[0]?.deleted_at) {
            throw new APIError("FORBIDDEN", {
              message: "Tài khoản này đã bị xóa",
            });
          }
        },
      },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7, //* Thời gian sống của 1 session
    updateAge: 60 * 60 * 24, //* Phiên đăng nhập sẽ tự động gia hạn thêm sau 1 ngày
    fields: {
      userId: "user_id",
      expiresAt: "expires_at",
      ipAddress: "ip_address",
      userAgent: "user_agent",
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
  account: {
    fields: {
      userId: "user_id",
      accountId: "account_id",
      providerId: "provider_id",
      accessToken: "access_token",
      refreshToken: "refresh_token",
      accessTokenExpiresAt: "access_token_expires_at",
      refreshTokenExpiresAt: "refresh_token_expires_at",
      idToken: "id_token",
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },

  verification: {
    fields: {
      expiresAt: "expires_at",
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
  advanced: {
    database: {
      generateId: () => uuidv7(),
    },
  },
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID || "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
    },
  },
});

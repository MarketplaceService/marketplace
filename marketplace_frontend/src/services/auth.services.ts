import { getAuthClient } from "@/lib/auth/auth-client";
import {
  AuthResponse,
  ChangePasswordDto,
  ForgotPasswordDto,
  ForgotPasswordResponse,
  ResetPasswordDto,
  ResetPasswordResponse,
  SignInDto,
  SignUpDto,
  User,
} from "@/types/api.types";

function mapAuthUser(u: {
  id: string;
  email: string;
  name: string;
  image?: string | null;
  emailVerified: boolean;
  createdAt: Date;
  updatedAt: Date;
}): User {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    image: u.image ?? undefined,
    emailVerified: u.emailVerified,
    createdAt:
      u.createdAt instanceof Date ? u.createdAt.toISOString() : String(u.createdAt),
    updatedAt:
      u.updatedAt instanceof Date ? u.updatedAt.toISOString() : String(u.updatedAt),
  };
}

async function readSessionToken(): Promise<string> {
  const s = await getAuthClient().getSession();
  return s.data?.session?.token ?? "";
}

export const authSerivce = {
  signUp: async (data: SignUpDto): Promise<AuthResponse> => {
    const res = await getAuthClient().signUp.email({
      email: data.email,
      password: data.password,
      name: data.name,
    });
    if (res.error) {
      throw Object.assign(new Error(res.error.message || "Đăng ký thất bại!"), {
        response: {
          data: {
            message: res.error.message,
          },
        },
      });
    }
    const raw = res.data?.user;

    if (!raw) {
      throw Object.assign(new Error("Đăng ký thất bại!"), {
        response: {
          data: {
            message: "Không lấy được thông tin user",
          },
        },
      });
    }
    const user = mapAuthUser(raw);
    const token = await readSessionToken();

    return {
      success: true,
      user,
      token,
    };
  },

  resendVerificationEmail: async (email: string): Promise<void> => {
    const res = await getAuthClient().sendVerificationEmail({ email });

    if (res.error) {
      const msg = res.error.message || "Gửi email xác thực thất bại!";
      throw Object.assign(new Error(msg), {
        response: {
          data: {
            message: msg,
          },
        },
      });
    }
  },

  signIn: async (
    data: SignInDto & { rememberMe?: boolean },
  ): Promise<AuthResponse> => {
    const res = await getAuthClient().signIn.email({
      email: data.email,
      password: data.password,
      rememberMe: data.rememberMe,
    });

    if (res.error) {
      throw Object.assign(new Error(res.error.message || "Đăng nhập thất bại!"), {
        response: { data: { message: res.error.message } },
      });
    }

    const raw = res.data?.user;

    if (!raw) {
      throw Object.assign(new Error("Đăng nhập thất bại"), {
        response: { data: { message: "Không lấy được thông tin user" } },
      });
    }

    const user = mapAuthUser(raw);

    if (user.emailVerified === false) {
      throw Object.assign(
        new Error(
          "Vui lòng xác thực email trước khi đăng nhập. Kiểm tra hộp thư của bạn.",
        ),
        {
          response: {
            data: {
              message:
                "Vui lòng xác thực email trước khi đăng nhập. Kiểm tra hộp thư của bạn.",
            },
          },
        },
      );
    }

    const token = await readSessionToken();

    return { success: true, user, token };
  },

  forgotPassword: async (
    data: ForgotPasswordDto,
  ): Promise<ForgotPasswordResponse> => {
    const res = await getAuthClient().requestPasswordReset({
      email: data.email,
      redirectTo: `/auth/reset-password`,
    });

    if (res.error) {
      const msg = res.error.message || "Gửi email thất bại";
      throw Object.assign(new Error(msg), {
        response: { data: { message: msg } },
      });
    }

    return { success: true, message: "Đã gửi email đặt lại mật khẩu" };
  },

  resetPassword: async (data: ResetPasswordDto): Promise<ResetPasswordResponse> => {
    const res = await getAuthClient().resetPassword({
      token: data.token,
      newPassword: data.newPassword,
    });

    if (res.error) {
      const msg = res.error.message;
      throw Object.assign(
        new Error(res.error.message || "Đặt lại mật khẩu thất bại"),
        {
          response: { data: { message: msg } },
        },
      );
    }

    return { success: true };
  },

  signInWithGoogle: async (redirectPath?: string): Promise<void> => {
    if (typeof window === "undefined") return;

    const callbackURL =
      redirectPath !== undefined && redirectPath !== ""
        ? `/auth/callback/google?redirect=${encodeURIComponent(
            redirectPath.startsWith("/") ? redirectPath : `/${redirectPath}`,
          )}`
        : "/auth/callback/google";

    const res = await getAuthClient().signIn.social({
      provider: "google",
      callbackURL,
    });

    if (res.error) {
      throw new Error(res.error.message || "Khởi tạo đăng nhập Google thất bại");
    }

    if (res.data?.url) {
      window.location.href = res.data.url;
    }
  },

  signOut: async (): Promise<void> => {
    await getAuthClient().signOut();
  },

  /** Tài khoản có mật khẩu đăng nhập hay không (tài khoản chỉ dùng Google thì không có) */
  hasPassword: async (): Promise<boolean> => {
    const res = await getAuthClient().listAccounts();
    if (res.error) throw toAuthError(res.error, "Không kiểm tra được phương thức đăng nhập");
    return (res.data ?? []).some((account) => account.providerId === "credential");
  },

  /** Đổi mật khẩu và thu hồi mọi phiên khác; phiên hiện tại được cấp lại cookie mới */
  changePassword: async (data: ChangePasswordDto): Promise<void> => {
    const res = await getAuthClient().changePassword({
      currentPassword: data.currentPassword,
      newPassword: data.newPassword,
      revokeOtherSessions: true,
    });
    if (res.error) throw toAuthError(res.error, "Đổi mật khẩu thất bại");
  },

  revokeOtherSessions: async (): Promise<void> => {
    const res = await getAuthClient().revokeOtherSessions();
    if (res.error) throw toAuthError(res.error, "Không đăng xuất được các thiết bị khác");
  },
};

/** Lỗi từ better-auth, giữ lại `code` và `status` để giao diện xử lý từng trường hợp */
export class AuthActionError extends Error {
  constructor(
    message: string,
    readonly code?: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "AuthActionError";
  }
}

function toAuthError(
  error: { message?: string; code?: string; status?: number },
  fallback: string,
): AuthActionError {
  return new AuthActionError(error.message || fallback, error.code, error.status);
}

import { AuthActionError, authSerivce } from "@/services/auth.services";
import { ChangePasswordDto } from "@/types/api.types";
import { useMutation, useQuery } from "@tanstack/react-query";

/** Thông báo tiếng Việt cho các mã lỗi better-auth hay gặp khi đổi mật khẩu hoặc thu hồi phiên */
const AUTH_ERROR_MESSAGES: Record<string, string> = {
  INVALID_PASSWORD: "Mật khẩu hiện tại không đúng",
  CREDENTIAL_ACCOUNT_NOT_FOUND: "Tài khoản này chưa có mật khẩu đăng nhập",
  PASSWORD_TOO_SHORT: "Mật khẩu mới quá ngắn",
  PASSWORD_TOO_LONG: "Mật khẩu mới quá dài",
  UNAUTHORIZED: "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại",
};

export function authActionErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof AuthActionError) {
    if (error.code && AUTH_ERROR_MESSAGES[error.code]) {
      return AUTH_ERROR_MESSAGES[error.code];
    }
    if (error.status === 429) return "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút";
  }
  return fallback;
}

export function authErrorCode(error: unknown): string | undefined {
  return error instanceof AuthActionError ? error.code : undefined;
}

export const useHasPassword = () =>
  useQuery({
    queryKey: ["auth", "has-password"],
    queryFn: authSerivce.hasPassword,
    staleTime: 5 * 60 * 1000,
  });

export const useChangePassword = () =>
  useMutation({
    mutationFn: (data: ChangePasswordDto) => authSerivce.changePassword(data),
  });

export const useRevokeOtherSessions = () =>
  useMutation({
    mutationFn: () => authSerivce.revokeOtherSessions(),
  });

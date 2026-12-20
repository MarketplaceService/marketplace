"use client";

import {
  authActionErrorMessage,
  authErrorCode,
  useChangePassword,
} from "@/hooks/use-account-security";
import { useForgotPassword } from "@/hooks/use-auth";
import { newPasswordSchema } from "@/lib/auth/password-rules";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { Info, Loader2, Mail, ShieldAlert } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import * as z from "zod";
import { Button } from "../../ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "../../ui/field";
import { Input } from "../../ui/input";

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Vui lòng nhập mật khẩu hiện tại"),
    newPassword: newPasswordSchema,
    confirmPassword: z.string().min(1, "Vui lòng nhập lại mật khẩu mới"),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Mật khẩu xác nhận không khớp",
    path: ["confirmPassword"],
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: "Mật khẩu mới phải khác mật khẩu hiện tại",
    path: ["newPassword"],
  });

type ChangePasswordValues = z.infer<typeof changePasswordSchema>;

const EMPTY_VALUES: ChangePasswordValues = {
  currentPassword: "",
  newPassword: "",
  confirmPassword: "",
};

interface ChangePasswordDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  email: string;
  /** false: tài khoản chỉ đăng nhập bằng Google, chưa có mật khẩu để xác minh */
  hasPassword: boolean;
}

export function ChangePasswordDialog({
  open,
  onOpenChange,
  email,
  hasPassword,
}: ChangePasswordDialogProps) {
  const queryClient = useQueryClient();
  const changePassword = useChangePassword();

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: EMPTY_VALUES,
    mode: "onTouched",
  });

  // Đóng hộp thoại (hủy hoặc thành công) luôn xóa mật khẩu đã nhập khỏi bộ nhớ biểu mẫu
  const handleOpenChange = (next: boolean) => {
    if (changePassword.isPending) return;
    if (!next) reset(EMPTY_VALUES);
    onOpenChange(next);
  };

  const onSubmit = (data: ChangePasswordValues) => {
    if (changePassword.isPending) return;
    changePassword.mutate(
      { currentPassword: data.currentPassword, newPassword: data.newPassword },
      {
        onSuccess: () => {
          reset(EMPTY_VALUES);
          onOpenChange(false);
          toast.success("Đã đổi mật khẩu. Các thiết bị khác đã được đăng xuất.");
        },
        onError: (error) => {
          const code = authErrorCode(error);
          if (code === "INVALID_PASSWORD") {
            setError("currentPassword", { message: "Mật khẩu hiện tại không đúng" });
            return;
          }
          if (code === "CREDENTIAL_ACCOUNT_NOT_FOUND") {
            // Trạng thái mật khẩu đã cũ: tải lại để hộp thoại chuyển sang hướng dẫn cho tài khoản Google
            void queryClient.invalidateQueries({ queryKey: ["auth", "has-password"] });
          }
          toast.error(authActionErrorMessage(error, "Đổi mật khẩu thất bại, vui lòng thử lại"));
        },
      },
    );
  };

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
    >
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"
        showCloseButton={!changePassword.isPending}
      >
        {hasPassword ? (
          <form
            onSubmit={handleSubmit(onSubmit)}
            noValidate
            className="grid gap-4"
          >
            <DialogHeader>
              <DialogTitle>Đổi mật khẩu</DialogTitle>
              <DialogDescription>
                Mật khẩu mới tối thiểu 8 ký tự, có ít nhất 1 chữ hoa và 1 chữ số.
              </DialogDescription>
            </DialogHeader>

            {/* Trình quản lý mật khẩu cần biết tài khoản nào đang được đổi mật khẩu */}
            <input
              type="text"
              name="username"
              autoComplete="username"
              value={email}
              readOnly
              hidden
            />

            <PasswordField
              id="current-password"
              label="Mật khẩu hiện tại"
              autoComplete="current-password"
              error={errors.currentPassword?.message}
              disabled={changePassword.isPending}
              {...register("currentPassword")}
            />
            <PasswordField
              id="new-password"
              label="Mật khẩu mới"
              autoComplete="new-password"
              error={errors.newPassword?.message}
              disabled={changePassword.isPending}
              {...register("newPassword")}
            />
            <PasswordField
              id="confirm-password"
              label="Nhập lại mật khẩu mới"
              autoComplete="new-password"
              error={errors.confirmPassword?.message}
              disabled={changePassword.isPending}
              {...register("confirmPassword")}
            />

            <p className="flex items-start gap-2 rounded-lg border border-amber-300/70 bg-amber-50 p-3 text-sm leading-relaxed text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
              <ShieldAlert className="mt-0.5 size-4 shrink-0" />
              <span>
                Đổi mật khẩu sẽ đăng xuất tất cả thiết bị khác. Bạn vẫn đăng nhập trên thiết bị
                này.
              </span>
            </p>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={changePassword.isPending}
                onClick={() => handleOpenChange(false)}
              >
                Hủy
              </Button>
              <Button
                type="submit"
                disabled={changePassword.isPending}
              >
                {changePassword.isPending && <Loader2 className="animate-spin" />}
                Đổi mật khẩu
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <GooglePasswordGuide
            email={email}
            onClose={() => handleOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

interface PasswordFieldProps extends React.ComponentProps<"input"> {
  id: string;
  label: string;
  error?: string;
}

function PasswordField({ id, label, error, ...inputProps }: PasswordFieldProps) {
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        type="password"
        aria-invalid={!!error}
        {...inputProps}
      />
      {error && <FieldError className="text-destructive">{error}</FieldError>}
    </Field>
  );
}

/**
 * Tài khoản chỉ đăng nhập bằng Google không có mật khẩu hiện tại để xác minh. Better Auth tạo
 * mật khẩu cho tài khoản này qua liên kết đặt lại mật khẩu gửi tới email đăng nhập.
 */
function GooglePasswordGuide({ email, onClose }: { email: string; onClose: () => void }) {
  const forgotPassword = useForgotPassword({
    success: "Đã gửi email tạo mật khẩu, vui lòng kiểm tra hộp thư",
    error: "Không gửi được email, vui lòng thử lại",
  });

  return (
    <div className="grid gap-4">
      <DialogHeader>
        <DialogTitle>Tạo mật khẩu đăng nhập</DialogTitle>
        <DialogDescription>
          Tài khoản này đang đăng nhập bằng Google và chưa có mật khẩu, nên không cần nhập mật
          khẩu hiện tại.
        </DialogDescription>
      </DialogHeader>

      <p className="flex items-start gap-2 rounded-lg border border-border bg-muted/60 p-3 text-sm leading-relaxed text-foreground">
        <Info className="mt-0.5 size-4 shrink-0 text-primary" />
        <span>
          Hệ thống sẽ gửi liên kết tạo mật khẩu tới <strong className="break-all">{email}</strong>.
          Mở liên kết, đặt mật khẩu mới, sau đó bạn có thể đăng nhập bằng Google hoặc bằng email và
          mật khẩu, đồng thời đổi mật khẩu ngay tại trang này.
        </span>
      </p>
      <FieldDescription>Liên kết chỉ có hiệu lực trong thời gian ngắn.</FieldDescription>

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
        >
          Đóng
        </Button>
        <Button
          type="button"
          disabled={forgotPassword.isPending || forgotPassword.isSuccess}
          onClick={() => forgotPassword.mutate({ email })}
        >
          {forgotPassword.isPending ? <Loader2 className="animate-spin" /> : <Mail />}
          {forgotPassword.isSuccess ? "Đã gửi email" : "Gửi email tạo mật khẩu"}
        </Button>
      </DialogFooter>
    </div>
  );
}

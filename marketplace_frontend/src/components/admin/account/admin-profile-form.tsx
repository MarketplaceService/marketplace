"use client";

import { useUpdateProfile } from "@/hooks/use-profile";
import { getApiErrorMessage, toastApiError } from "@/lib/api/api-error";
import { roleLabel } from "@/lib/user-role";
import { UserProfile } from "@/types/api.types";
import { zodResolver } from "@hookform/resolvers/zod";
import { isAxiosError } from "axios";
import { Loader2, Save } from "lucide-react";
import { Controller, useForm, useWatch } from "react-hook-form";
import * as z from "zod";
import { PHONE_PATTERN } from "../../account/address-utils";
import { Button } from "../../ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "../../ui/field";
import { Input } from "../../ui/input";

const NAME_REQUIRED = "Vui lòng nhập họ và tên";
const NAME_TOO_LONG = "Họ và tên tối đa 100 ký tự";
const PHONE_INVALID = "Số điện thoại không hợp lệ";

const profileSchema = z.object({
  name: z.string().trim().min(1, NAME_REQUIRED).max(100, NAME_TOO_LONG),
  phone: z
    .string()
    .trim()
    .refine((value) => value === "" || PHONE_PATTERN.test(value), PHONE_INVALID),
});

type ProfileFormInput = z.input<typeof profileSchema>;
type ProfileFormOutput = z.output<typeof profileSchema>;

function toFormValues(profile: UserProfile): ProfileFormInput {
  return { name: profile.name, phone: profile.phone ?? "" };
}

/**
 * Biểu mẫu chỉ gửi name và phone. Ngày sinh, giới tính, email và vai trò không có trong payload
 * nên backend giữ nguyên giá trị đã lưu.
 */
export function AdminProfileForm({ profile }: { profile: UserProfile }) {
  const updateProfile = useUpdateProfile({ toastOnError: false });

  // Ô nhập dùng Controller: Input của Base UI không nhận giá trị reset() gán qua ref,
  // nên phải điều khiển giá trị để nút Hủy hiển thị lại đúng dữ liệu đã lưu
  const {
    handleSubmit,
    control,
    reset,
    setError,
    formState: { errors },
  } = useForm<ProfileFormInput, unknown, ProfileFormOutput>({
    resolver: zodResolver(profileSchema),
    defaultValues: toFormValues(profile),
    mode: "onTouched",
  });

  // So với dữ liệu đã lưu sau khi đã trim, để chỉ thêm khoảng trắng thì không tính là thay đổi
  const values = useWatch({ control });
  const parsed = profileSchema.safeParse(values);
  const hasValidChange =
    parsed.success &&
    (parsed.data.name !== profile.name ||
      (parsed.data.phone || null) !== (profile.phone || null));
  const isDirty =
    (values.name ?? "") !== profile.name || (values.phone ?? "") !== (profile.phone ?? "");

  const applyServerError = (error: unknown) => {
    if (isAxiosError<{ message?: string | string[] }>(error) && error.response?.status === 400) {
      const raw = error.response.data?.message;
      const messages = Array.isArray(raw) ? raw : raw ? [raw] : [];
      let matched = false;
      for (const message of messages) {
        if (message.startsWith("phone")) {
          setError("phone", { message: PHONE_INVALID });
          matched = true;
        } else if (message.startsWith("name")) {
          setError("name", {
            message: message.includes("longer") ? NAME_TOO_LONG : NAME_REQUIRED,
          });
          matched = true;
        }
      }
      if (matched) return;
      toastApiError(error, getApiErrorMessage(error, "Không thể lưu thông tin cá nhân"));
      return;
    }
    // Lỗi mạng đã có toast chung từ axios; nội dung đang sửa vẫn giữ nguyên để thử lại
    toastApiError(error, "Không thể lưu thông tin cá nhân");
  };

  const onSubmit = (data: ProfileFormOutput) => {
    if (updateProfile.isPending || !hasValidChange) return;
    updateProfile.mutate(
      { name: data.name, phone: data.phone || null },
      {
        onSuccess: (saved) => reset(toFormValues(saved)),
        onError: applyServerError,
      },
    );
  };

  return (
    <section
      aria-labelledby="admin-personal-heading"
      className="rounded-[10px] border border-border bg-card p-6"
    >
      <div className="mb-6 border-b border-border pb-4">
        <h2
          id="admin-personal-heading"
          className="font-serif text-lg font-semibold text-foreground"
        >
          Thông tin cá nhân
        </h2>
        <p className="text-sm text-muted-foreground">
          Họ tên hiển thị trên cổng quản trị và số điện thoại liên hệ.
        </p>
      </div>

      <form
        onSubmit={handleSubmit(onSubmit)}
        noValidate
        className="space-y-6"
      >
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field data-invalid={!!errors.name}>
            <FieldLabel htmlFor="admin-profile-name">
              Họ và tên <span className="text-destructive">*</span>
            </FieldLabel>
            <Controller
              control={control}
              name="name"
              render={({ field }) => (
                <Input
                  id="admin-profile-name"
                  autoComplete="name"
                  maxLength={120}
                  aria-invalid={!!errors.name}
                  readOnly={updateProfile.isPending}
                  {...field}
                />
              )}
            />
            {errors.name && (
              <FieldError className="text-destructive">{errors.name.message}</FieldError>
            )}
          </Field>

          <Field data-invalid={!!errors.phone}>
            <FieldLabel htmlFor="admin-profile-phone">Số điện thoại</FieldLabel>
            <Controller
              control={control}
              name="phone"
              render={({ field }) => (
                <Input
                  id="admin-profile-phone"
                  type="tel"
                  autoComplete="tel"
                  aria-invalid={!!errors.phone}
                  readOnly={updateProfile.isPending}
                  className="font-mono tabular-nums"
                  {...field}
                />
              )}
            />
            {errors.phone && (
              <FieldError className="text-destructive">{errors.phone.message}</FieldError>
            )}
          </Field>

          <Field>
            <FieldLabel htmlFor="admin-profile-email">Email đăng nhập</FieldLabel>
            <Input
              id="admin-profile-email"
              value={profile.email}
              disabled
              readOnly
            />
            <FieldDescription>Email đăng nhập không thể thay đổi tại đây.</FieldDescription>
          </Field>

          <Field>
            <FieldLabel htmlFor="admin-profile-role">Vai trò</FieldLabel>
            <Input
              id="admin-profile-role"
              value={roleLabel(profile.role)}
              disabled
              readOnly
            />
          </Field>
        </div>

        <div className="flex flex-col-reverse gap-3 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={() => reset(toFormValues(profile))}
            disabled={!isDirty || updateProfile.isPending}
          >
            Hủy
          </Button>
          <Button
            type="submit"
            disabled={!hasValidChange || updateProfile.isPending}
          >
            {updateProfile.isPending ? <Loader2 className="animate-spin" /> : <Save />}
            Lưu thay đổi
          </Button>
        </div>
      </form>
    </section>
  );
}

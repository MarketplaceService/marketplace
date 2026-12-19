import * as z from "zod";

/** Quy tắc mật khẩu mới, dùng chung cho đặt lại mật khẩu và đổi mật khẩu */
export const newPasswordSchema = z
  .string()
  .min(8, "Mật khẩu phải có ít nhất 8 ký tự")
  .regex(/[A-Z]/, "Mật khẩu phải có ít nhất 1 chữ hoa")
  .regex(/[0-9]/, "Mật khẩu phải có ít nhất 1 chữ số");

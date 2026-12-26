"use client";

import { useHasPassword } from "@/hooks/use-account-security";
import { KeyRound, Loader2, MonitorSmartphone } from "lucide-react";
import { useState } from "react";
import { Button } from "../../ui/button";
import { ChangePasswordDialog } from "./change-password-dialog";
import { RevokeSessionsDialog } from "./revoke-sessions-dialog";

export function AdminSecurityCard({ email }: { email: string }) {
  const { data: hasPassword, isLoading: checkingPassword } = useHasPassword();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [revokeOpen, setRevokeOpen] = useState(false);

  return (
    <section
      aria-labelledby="admin-security-heading"
      className="rounded-[10px] border border-border bg-card p-6"
    >
      <div className="mb-2 border-b border-border pb-4">
        <h2
          id="admin-security-heading"
          className="font-serif text-lg font-semibold text-foreground"
        >
          Bảo mật
        </h2>
        <p className="text-sm text-muted-foreground">
          Mật khẩu đăng nhập và các thiết bị đang đăng nhập tài khoản này.
        </p>
      </div>

      <ul className="divide-y divide-border">
        <li className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <KeyRound className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">Mật khẩu đăng nhập</p>
              <p className="text-sm text-muted-foreground">
                {hasPassword === false
                  ? "Tài khoản đăng nhập bằng Google, chưa có mật khẩu."
                  : "Đổi mật khẩu sẽ đăng xuất các thiết bị khác."}
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            className="shrink-0"
            disabled={checkingPassword}
            onClick={() => setPasswordOpen(true)}
          >
            {checkingPassword && <Loader2 className="animate-spin" />}
            {hasPassword === false ? "Tạo mật khẩu" : "Đổi mật khẩu"}
          </Button>
        </li>

        <li className="flex flex-col gap-3 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <MonitorSmartphone className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">Thiết bị khác</p>
              <p className="text-sm text-muted-foreground">
                Kết thúc mọi phiên đăng nhập trừ thiết bị này, mật khẩu giữ nguyên.
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            className="shrink-0 border-destructive/40 text-destructive hover:bg-destructive-subtle hover:text-destructive"
            onClick={() => setRevokeOpen(true)}
          >
            Đăng xuất các thiết bị khác
          </Button>
        </li>
      </ul>

      <ChangePasswordDialog
        open={passwordOpen}
        onOpenChange={setPasswordOpen}
        email={email}
        hasPassword={hasPassword !== false}
      />
      <RevokeSessionsDialog
        open={revokeOpen}
        onOpenChange={setRevokeOpen}
      />
    </section>
  );
}

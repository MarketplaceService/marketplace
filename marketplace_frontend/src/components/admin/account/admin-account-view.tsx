"use client";

import { useProfile } from "@/hooks/use-profile";
import { AlertCircle, Loader2, RotateCw } from "lucide-react";
import { Button } from "../../ui/button";
import { AdminProfileCard } from "./admin-profile-card";
import { AdminProfileForm } from "./admin-profile-form";
import { AdminSecurityCard } from "./admin-security-card";

/** Trang Tài khoản của tôi trong cổng quản trị (#160) */
export function AdminAccountView() {
  const { data: profile, isLoading, isError, refetch, isRefetching } = useProfile();

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-8">
      <div className="mb-6">
        <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Tài khoản của tôi
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Cập nhật hồ sơ quản trị viên, đổi mật khẩu và quản lý các phiên đăng nhập.
        </p>
      </div>

      {isLoading && (
        <div className="flex justify-center py-24 text-muted-foreground">
          <Loader2 className="size-6 animate-spin" />
        </div>
      )}

      {!isLoading && isError && !profile && (
        <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed border-border bg-card p-10 text-center">
          <AlertCircle className="size-8 text-destructive" />
          <p className="text-sm text-muted-foreground">Không tải được hồ sơ tài khoản.</p>
          <Button
            variant="outline"
            onClick={() => void refetch()}
            disabled={isRefetching}
          >
            {isRefetching ? <Loader2 className="animate-spin" /> : <RotateCw />}
            Thử lại
          </Button>
        </div>
      )}

      {profile && (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
          <AdminProfileCard profile={profile} />
          <div className="min-w-0 space-y-6 lg:col-span-2">
            <AdminProfileForm profile={profile} />
            <AdminSecurityCard email={profile.email} />
          </div>
        </div>
      )}
    </main>
  );
}

"use client";

import { authActionErrorMessage, useRevokeOtherSessions } from "@/hooks/use-account-security";
import { Loader2, LogOut } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../../ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../ui/dialog";

interface RevokeSessionsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Chỉ gọi revokeOtherSessions sau khi người dùng bấm xác nhận; hủy thì mọi phiên giữ nguyên */
export function RevokeSessionsDialog({ open, onOpenChange }: RevokeSessionsDialogProps) {
  const revoke = useRevokeOtherSessions();

  const handleOpenChange = (next: boolean) => {
    if (revoke.isPending) return;
    onOpenChange(next);
  };

  const confirm = () => {
    if (revoke.isPending) return;
    revoke.mutate(undefined, {
      onSuccess: () => {
        onOpenChange(false);
        toast.success("Đã đăng xuất tất cả thiết bị khác. Thiết bị này vẫn đăng nhập.");
      },
      onError: (error) => {
        toast.error(authActionErrorMessage(error, "Không đăng xuất được các thiết bị khác"));
      },
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
    >
      <DialogContent
        className="sm:max-w-md"
        showCloseButton={!revoke.isPending}
      >
        <DialogHeader>
          <DialogTitle className="font-serif text-lg">Đăng xuất các thiết bị khác?</DialogTitle>
          <DialogDescription>
            Mọi trình duyệt và thiết bị khác đang đăng nhập tài khoản này sẽ phải đăng nhập lại.
            Bạn vẫn đăng nhập trên thiết bị này và mật khẩu không thay đổi.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            variant="outline"
            disabled={revoke.isPending}
            onClick={() => handleOpenChange(false)}
          >
            Hủy
          </Button>
          <Button
            variant="destructive"
            disabled={revoke.isPending}
            onClick={confirm}
          >
            {revoke.isPending ? <Loader2 className="animate-spin" /> : <LogOut />}
            Đăng xuất thiết bị khác
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

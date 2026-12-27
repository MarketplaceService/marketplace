"use client";

import { useDeleteAccount } from "@/hooks/use-profile";
import { AlertTriangle } from "lucide-react";
import { useState } from "react";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";

export function DeleteAccountSection() {
  const [open, setOpen] = useState(false);
  const deleteAccount = useDeleteAccount();

  return (
    <div className="flex flex-col items-start justify-between gap-4 rounded-[10px] border border-destructive/25 bg-destructive-subtle/40 p-5 sm:flex-row sm:items-center sm:p-6">
      <div>
        <h4 className="flex items-center gap-2 font-serif text-base font-semibold text-destructive">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          Xóa tài khoản
        </h4>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Tài khoản của bạn sẽ bị vô hiệu hóa và đăng xuất khỏi hệ thống. Bạn không thể
          xóa tài khoản khi đang có đơn đặt lịch đã xác nhận hoặc đang thực hiện.
        </p>
      </div>
      <Button
        variant="outline"
        className="shrink-0 rounded-md border-destructive/40 text-destructive hover:bg-destructive-subtle hover:text-destructive"
        onClick={() => setOpen(true)}
      >
        Yêu cầu xóa tài khoản
      </Button>

      <Dialog
        open={open}
        onOpenChange={setOpen}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-serif text-lg font-semibold">Xác nhận xóa tài khoản</DialogTitle>
            <DialogDescription>
              Tài khoản sẽ bị vô hiệu hóa và bạn sẽ được đăng xuất ngay lập tức. Bạn
              không thể đăng ký lại bằng email này.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              className="rounded-md"
              onClick={() => setOpen(false)}
            >
              Hủy bỏ
            </Button>
            <Button
              variant="destructive"
              className="rounded-md"
              disabled={deleteAccount.isPending}
              onClick={() =>
                deleteAccount.mutate(undefined, { onSettled: () => setOpen(false) })
              }
            >
              Xác nhận xóa tài khoản
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

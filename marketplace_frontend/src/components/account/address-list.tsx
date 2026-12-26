"use client";

import { useDeleteAddress, useSetDefaultAddress } from "@/hooks/use-addresses";
import { cn } from "@/lib/utils";
import { ProfileAddress } from "@/types/api.types";
import {
  Check,
  CheckCircle2,
  Loader2,
  LocateFixed,
  MapPinOff,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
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
import { AddressFormDialog } from "./address-form-dialog";
import { formatAddress } from "./address-utils";

interface AddressListProps {
  addresses: ProfileAddress[];
  isLoading: boolean;
}

export function AddressList({ addresses, isLoading }: AddressListProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ProfileAddress | null>(null);
  const [deleting, setDeleting] = useState<ProfileAddress | null>(null);
  const setDefault = useSetDefaultAddress();
  const deleteAddress = useDeleteAddress();

  const openForm = (address: ProfileAddress | null) => {
    setEditing(address);
    setFormOpen(true);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h3 className="font-serif text-lg font-semibold text-foreground">Địa chỉ nhận dịch vụ</h3>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Quản lý danh sách địa chỉ và tọa độ GPS để hệ thống tìm thợ gần bạn nhất.
          </p>
        </div>
        {addresses.length > 0 && (
          <Button
            className="shrink-0 rounded-md"
            onClick={() => openForm(null)}
          >
            <Plus />
            Thêm địa chỉ mới
          </Button>
        )}
      </div>

      {isLoading && (
        <div className="flex justify-center py-12 text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      )}

      {!isLoading && addresses.length === 0 && (
        <div className="rounded-[10px] border border-dashed border-border bg-card p-8 text-center sm:p-10">
          <div className="mx-auto mb-3 flex size-10 items-center justify-center rounded-md bg-muted text-muted-foreground">
            <MapPinOff className="size-5" />
          </div>
          <h4 className="font-serif text-lg font-semibold text-foreground">Bạn chưa có địa chỉ nào</h4>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
            Thêm địa chỉ nhận dịch vụ để kỹ thuật viên dễ dàng tìm đến phục vụ nhanh chóng.
          </p>
          <Button
            className="mt-5 rounded-md"
            onClick={() => openForm(null)}
          >
            <Plus />
            Thêm địa chỉ đầu tiên
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3.5">
        {addresses.map((address) => (
          <div
            key={address.id}
            className={cn(
              "flex flex-col justify-between gap-4 rounded-[10px] border p-5 md:flex-row md:items-start",
              address.isDefault
                ? "border-primary/50 bg-accent/25"
                : "border-border bg-card",
            )}
          >
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <span className="font-semibold text-foreground">{address.fullName}</span>
                <span className="font-mono text-sm text-muted-foreground tabular-nums">{address.phone}</span>
                {address.isDefault && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground">
                    <CheckCircle2 className="h-3 w-3" />
                    Mặc định
                  </span>
                )}
              </div>
              <p className="text-sm text-foreground">
                {formatAddress(address)}
                {address.postalCode && (
                  <span className="text-xs text-muted-foreground">
                    {" "}
                    (Mã bưu chính: <span className="font-mono tabular-nums">{address.postalCode}</span>)
                  </span>
                )}
              </p>
              <span className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-1 font-mono text-xs text-muted-foreground tabular-nums">
                <LocateFixed className="h-3.5 w-3.5" />
                GPS: {address.latitude}, {address.longitude}
              </span>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {!address.isDefault && (
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-md"
                  disabled={setDefault.isPending}
                  onClick={() => setDefault.mutate(address.id)}
                >
                  <Check />
                  Đặt làm mặc định
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                className="rounded-md"
                onClick={() => openForm(address)}
              >
                <Pencil />
                Chỉnh sửa
              </Button>
              {!address.isDefault && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="rounded-md text-destructive hover:bg-destructive-subtle hover:text-destructive"
                  onClick={() => setDeleting(address)}
                >
                  <Trash2 />
                  Xóa
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>

      <AddressFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        address={editing}
      />

      <Dialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-serif text-lg font-semibold">Xác nhận xóa địa chỉ</DialogTitle>
            <DialogDescription>
              Bạn có chắc chắn muốn xóa địa chỉ này? Lịch sử các đơn đặt lịch cũ có sử dụng
              địa chỉ này vẫn được giữ nguyên.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              className="rounded-md"
              onClick={() => setDeleting(null)}
            >
              Hủy
            </Button>
            <Button
              variant="destructive"
              className="rounded-md"
              disabled={deleteAddress.isPending}
              onClick={() =>
                deleting &&
                deleteAddress.mutate(deleting.id, {
                  onSettled: () => setDeleting(null),
                })
              }
            >
              Xóa địa chỉ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

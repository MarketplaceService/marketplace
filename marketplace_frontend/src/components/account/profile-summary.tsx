import { roleLabel } from "@/lib/user-role";
import { ProfileAddress, UserProfile } from "@/types/api.types";
import {
  ArrowRight,
  Camera,
  LayoutDashboard,
  Mail,
  MapPin,
  Phone,
  ShieldUser,
} from "lucide-react";
import { notifyComingSoon } from "../header/header-nav-link";
import { Avatar, AvatarFallback, AvatarImage } from "../ui/avatar";
import { Button } from "../ui/button";
import { formatAddress } from "./address-utils";
import { AvatarUploadTrigger } from "./avatar-upload-trigger";

interface ProfileSummaryProps {
  profile: UserProfile;
  defaultAddress?: ProfileAddress;
  showAddress: boolean;
  onViewAddresses: () => void;
}

export function ProfileSummary({
  profile,
  defaultAddress,
  showAddress,
  onViewAddresses,
}: ProfileSummaryProps) {
  const isAdmin = profile.role === "admin";

  return (
    <section className="mb-6 flex flex-col justify-between gap-5 rounded-[10px] border border-border bg-card p-5 sm:p-6 lg:flex-row lg:items-center">
      <div className="flex min-w-0 flex-col items-start gap-4 sm:flex-row sm:items-center">
        <div className="relative shrink-0">
          <Avatar className="h-20 w-20 rounded-[10px] border border-border">
            {profile.image && (
              <AvatarImage
                src={profile.image}
                alt={profile.name}
                className="rounded-[10px] object-cover"
              />
            )}
            <AvatarFallback className="rounded-[10px] bg-muted text-2xl font-semibold text-foreground">
              {profile.name.charAt(0).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <AvatarUploadTrigger
            className="absolute -right-1 -bottom-1 cursor-pointer rounded-md border border-card bg-primary p-1.5 text-primary-foreground transition-colors hover:bg-primary/90"
            icon={<Camera className="h-3.5 w-3.5" />}
          />
        </div>

        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-serif text-xl font-semibold text-foreground">{profile.name}</h2>
            {isAdmin ? (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted px-2 py-0.5 text-xs font-medium text-foreground">
                <ShieldUser className="h-3.5 w-3.5" />
                {roleLabel(profile.role)}
              </span>
            ) : (
              <span className="text-xs text-muted-foreground">
                {roleLabel(profile.role)}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Mail className="h-4 w-4" />
              {profile.email}
            </span>
            {profile.phone && (
              <span className="flex items-center gap-1.5 font-mono tabular-nums">
                <Phone className="h-4 w-4" />
                {profile.phone}
              </span>
            )}
          </div>
        </div>
      </div>

      {showAddress ? (
        <div className="flex flex-col items-start gap-3 border-t border-border pt-4 sm:flex-row sm:items-center lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
          <div className="flex items-start gap-2.5">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                Địa chỉ mặc định hiện tại
              </p>
              <p className="mt-0.5 text-sm font-semibold text-foreground">
                {defaultAddress ? formatAddress(defaultAddress) : "Chưa thiết lập"}
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="shrink-0 rounded-md"
            onClick={onViewAddresses}
          >
            Địa chỉ
            <ArrowRight />
          </Button>
        </div>
      ) : (
        <div className="flex flex-col items-start gap-3 border-t border-border pt-4 sm:flex-row sm:items-center lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
          <div className="flex items-start gap-2.5">
            <ShieldUser className="mt-0.5 h-4 w-4 shrink-0 text-foreground" />
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                Tài khoản quản trị hệ thống
              </p>
              <p className="mt-0.5 text-sm font-semibold text-foreground">
                Toàn quyền vận hành &amp; kiểm duyệt
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="shrink-0 rounded-md sm:ml-3"
            onClick={notifyComingSoon}
          >
            Về trang quản trị
            <LayoutDashboard />
          </Button>
        </div>
      )}
    </section>
  );
}

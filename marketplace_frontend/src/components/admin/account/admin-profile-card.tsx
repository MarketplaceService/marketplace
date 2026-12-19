import { roleLabel } from "@/lib/user-role";
import { cn } from "@/lib/utils";
import { UserProfile } from "@/types/api.types";
import { Camera, Mail, ShieldUser } from "lucide-react";
import { AvatarUploadTrigger } from "../../account/avatar-upload-trigger";
import { Avatar, AvatarFallback, AvatarImage } from "../../ui/avatar";
import { buttonVariants } from "../../ui/button";

export function AdminProfileCard({ profile }: { profile: UserProfile }) {
  return (
    <section
      aria-labelledby="admin-profile-heading"
      className="min-w-0 rounded-xl border border-border bg-card p-6 shadow-2xs"
    >
      <h2
        id="admin-profile-heading"
        className="mb-5 text-sm font-semibold text-muted-foreground"
      >
        Hồ sơ
      </h2>

      <div className="flex flex-col items-center text-center">
        <Avatar className="size-24 border-2 border-primary/20">
          {profile.image && (
            <AvatarImage
              src={profile.image}
              alt={profile.name}
            />
          )}
          <AvatarFallback className="bg-primary text-3xl font-bold text-primary-foreground">
            {profile.name.charAt(0).toUpperCase() || "A"}
          </AvatarFallback>
        </Avatar>

        <p className="mt-4 max-w-full text-lg font-bold break-words text-foreground">
          {profile.name}
        </p>
        <span className="mt-1.5 inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
          <ShieldUser className="size-3.5" />
          {roleLabel(profile.role)}
        </span>
        <p className="mt-3 flex max-w-full items-center gap-1.5 text-sm text-muted-foreground">
          <Mail className="size-4 shrink-0" />
          <span className="truncate">{profile.email}</span>
        </p>

        <div className="mt-6 w-full border-t border-border pt-5">
          <AvatarUploadTrigger
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "w-full")}
            icon={<Camera className="size-3.5" />}
            label="Đổi ảnh"
            showLabel
          />
          <p className="mt-2 text-xs text-muted-foreground">JPG/PNG tối đa 2 MB</p>
        </div>
      </div>
    </section>
  );
}

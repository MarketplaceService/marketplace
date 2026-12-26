"use client";

import { useCurrentUser, useSignOut } from "@/hooks/use-auth";
import { useChatInboxRealtime, useConversations } from "@/hooks/use-chat";
import { Handshake } from "lucide-react";
import { usePathname } from "next/navigation";
import { BrandLogo } from "./brand-logo";
import { HeaderMobileNav } from "./header-mobile-nav";
import { BECOME_PROVIDER_ITEM, HEADER_NAV_ITEMS } from "./header-nav-items";
import { HeaderAction, NavLink } from "./header-nav-link";
import { UserMenu } from "./header-user-menu";
import { NotificationBell } from "./notification-bell";

export function Header() {
  const pathname = usePathname();
  const { data: user, isLoading: loading } = useCurrentUser();
  const { mutate: signOut, isPending: isSigningOut } = useSignOut({
    success: "Đã đăng xuất",
  });
  const showBecomeProvider = user?.role === "customer";
  const canUseChat = Boolean(
    user &&
      !user.isAnonymous &&
      (user.role === "customer" || user.role === "provider"),
  );
  const { data: customerConversations } = useConversations(
    { scope: "customer" },
    canUseChat,
  );
  useChatInboxRealtime(canUseChat, user?.id);

  const unreadChatCount =
    customerConversations?.counts?.totalUnreadMessages ?? 0;

  // Trang chủ (/) dành cho khách vãng lai dùng Guest Header thiết kế riêng
  if (pathname === "/" && !user) {
    return null;
  }

  return (
    <header className="sticky top-0 z-40 h-16 w-full shrink-0 border-b border-border bg-card">
      <div className="flex h-full w-full items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-1">
          <HeaderMobileNav
            showBecomeProvider={showBecomeProvider}
            unreadChatCount={unreadChatCount}
          />
          <BrandLogo href="/" size="md" />

        </div>

        <nav className="hidden items-center gap-5 lg:flex xl:gap-8">
          {HEADER_NAV_ITEMS.map((item) => (
            <NavLink
              key={item.label}
              item={item}
              badge={item.href === "/messages" ? unreadChatCount : undefined}
            />
          ))}
        </nav>

        <div className="flex items-center gap-2 sm:gap-4">
          {showBecomeProvider && (
            <HeaderAction
              href={BECOME_PROVIDER_ITEM.href}
              className="hidden items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-sm font-medium whitespace-nowrap text-foreground transition-colors duration-150 hover:bg-muted lg:inline-flex"
            >
              <Handshake className="h-4 w-4 text-muted-foreground" />
              {BECOME_PROVIDER_ITEM.label}
            </HeaderAction>
          )}

          {user && !user.isAnonymous && (
            <>
              <NotificationBell user={user} />
              <div className="hidden h-6 w-px bg-border sm:block" />
            </>
          )}

          <UserMenu
            user={user}
            loading={loading}
            isSigningOut={isSigningOut}
            onSignOut={() => signOut()}
            signInHref="/auth/signin"
            accountHref="/account"
          />
        </div>
      </div>
    </header>
  );
}

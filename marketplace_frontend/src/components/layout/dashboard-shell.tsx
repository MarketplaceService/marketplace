"use client";

import { BrandLogo } from "@/components/header/brand-logo";
import { UserMenu } from "@/components/header/header-user-menu";
import { NotificationBell } from "@/components/header/notification-bell";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useCurrentUser, useSignOut } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { ChevronRight, Menu, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

export interface DashboardNavItem {
  label: string;
  href?: string;
  icon: LucideIcon;
  disabled?: boolean;
  badge?: number;
  badgeVariant?: "primary" | "destructive";
  exact?: boolean;
}

export interface DashboardShellProps {
  portalLabel: string;
  portalHomeHref: string;
  logoBadge?: string;
  navItems: DashboardNavItem[];
  headerExtra?: React.ReactNode;
  notificationMessage?: string;
  /** Trang tài khoản mở từ menu avatar */
  accountHref?: string;
  children: React.ReactNode;
}

export function DashboardShell({
  portalLabel,
  portalHomeHref,
  logoBadge,
  navItems,
  headerExtra,
  accountHref = "/account",
  children,
}: DashboardShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { data: user, isLoading: loading } = useCurrentUser();
  const { mutate: signOut, isPending: isSigningOut } = useSignOut({
    success: "Đã đăng xuất",
  });

  const isItemActive = (item: DashboardNavItem) => {
    if (item.disabled || !item.href) return false;
    if (item.exact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  };

  const activeItem = navItems.find(isItemActive);

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* 1. Desktop Left Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:z-40 lg:flex lg:w-64 lg:flex-col border-r border-sidebar-border bg-sidebar select-none">
        <div className="px-6 py-4 border-b border-sidebar-border">
          <BrandLogo href={portalHomeHref} size="sm" badge={logoBadge} />
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isItemActive(item);

            if (item.disabled || !item.href) {
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() =>
                    toast.info(`Tính năng ${item.label} đang được phát triển`)
                  }
                  className="flex w-full items-center justify-between rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <Icon className="h-[18px] w-[18px] text-muted-foreground shrink-0" />
                    <span>{item.label}</span>
                  </div>
                  {item.badge !== undefined && (
                    <span
                      className={cn(
                        "rounded px-1.5 py-0.5 text-xs font-medium tabular-nums font-mono",
                        item.badgeVariant === "destructive"
                          ? "bg-destructive-subtle text-destructive font-semibold"
                          : item.badgeVariant === "primary"
                            ? "bg-primary text-primary-foreground font-semibold"
                            : "bg-muted text-foreground",
                      )}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            }

            return (
              <Link
                key={item.label}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center justify-between rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  active
                    ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <div className="flex items-center gap-3">
                  <Icon
                    className={cn(
                      "h-[18px] w-[18px] shrink-0",
                      active ? "text-sidebar-primary" : "text-muted-foreground",
                    )}
                  />
                  <span>{item.label}</span>
                </div>
                {item.badge !== undefined && (
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 text-xs font-medium tabular-nums font-mono",
                      item.badgeVariant === "destructive"
                        ? "bg-destructive-subtle text-destructive font-semibold"
                        : item.badgeVariant === "primary"
                          ? "bg-primary text-primary-foreground font-semibold"
                          : "bg-muted text-foreground",
                    )}
                  >
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* 2. Topbar & Main Content Area */}
      <div className="min-w-0 flex-1 flex flex-col lg:pl-64 min-h-screen">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-border bg-card px-3 sm:px-8">
          {/* Cánh trái: Mobile drawer & Breadcrumb */}
          <div className="flex items-center gap-3 sm:gap-4">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Mở menu"
                    className="lg:hidden"
                  />
                }
              >
                <Menu className="h-5 w-5" />
              </SheetTrigger>
              <SheetContent side="left" className="p-0 flex flex-col w-72">
                <SheetHeader className="px-6 py-4 border-b border-border text-left">
                  <SheetTitle>
                    <BrandLogo
                      href={portalHomeHref}
                      size="sm"
                      badge={logoBadge}
                      onClick={() => setMobileOpen(false)}
                    />
                  </SheetTitle>
                </SheetHeader>
                <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const active = isItemActive(item);

                    if (item.disabled || !item.href) {
                      return (
                        <button
                          key={item.label}
                          type="button"
                          onClick={() => {
                            setMobileOpen(false);
                            toast.info(
                              `Tính năng ${item.label} đang được phát triển`,
                            );
                          }}
                          className="flex w-full items-center justify-between rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-3">
                            <Icon className="h-[18px] w-[18px] text-muted-foreground shrink-0" />
                            <span>{item.label}</span>
                          </div>
                          {item.badge !== undefined && (
                            <span
                              className={cn(
                                "rounded px-1.5 py-0.5 text-xs font-medium tabular-nums font-mono",
                                item.badgeVariant === "destructive"
                                  ? "bg-destructive-subtle text-destructive font-semibold"
                                  : item.badgeVariant === "primary"
                                    ? "bg-primary text-primary-foreground font-semibold"
                                    : "bg-muted text-foreground",
                              )}
                            >
                              {item.badge}
                            </span>
                          )}
                        </button>
                      );
                    }

                    return (
                      <Link
                        key={item.label}
                        href={item.href}
                        onClick={() => setMobileOpen(false)}
                        className={cn(
                          "flex items-center justify-between rounded-md px-3 py-2 text-sm font-medium transition-colors",
                          active
                            ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
                            : "text-muted-foreground hover:bg-muted hover:text-foreground",
                        )}
                      >
                        <div className="flex items-center gap-3">
                          <Icon
                            className={cn(
                              "h-[18px] w-[18px] shrink-0",
                              active ? "text-sidebar-primary" : "text-muted-foreground",
                            )}
                          />
                          <span>{item.label}</span>
                        </div>
                        {item.badge !== undefined && (
                          <span
                            className={cn(
                              "rounded px-1.5 py-0.5 text-xs font-medium tabular-nums font-mono",
                              item.badgeVariant === "destructive"
                                ? "bg-destructive-subtle text-destructive font-semibold"
                                : item.badgeVariant === "primary"
                                  ? "bg-primary text-primary-foreground font-semibold"
                                  : "bg-muted text-foreground",
                            )}
                          >
                            {item.badge}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </nav>
              </SheetContent>
            </Sheet>

            <nav
              aria-label="Breadcrumb"
              className="hidden min-[370px]:flex items-center gap-2 text-xs sm:text-sm"
            >
              <span className="hidden font-semibold text-foreground sm:inline">{portalLabel}</span>
              <ChevronRight className="hidden h-3.5 w-3.5 text-muted-foreground sm:block" />
              <span className="text-muted-foreground">
                {activeItem?.label ?? "Tổng quan vận hành"}
              </span>
            </nav>
          </div>

          {/* Cánh phải: extra, chuông, user */}
          <div className="flex items-center gap-2 sm:gap-4">
            {headerExtra}
            <NotificationBell user={user} />

            <div className="hidden sm:block h-6 w-px bg-border" />

            <UserMenu
              user={user ?? null}
              loading={loading}
              isSigningOut={isSigningOut}
              onSignOut={() => signOut()}
              signInHref="/auth/signin"
              accountHref={accountHref}
            />
          </div>
        </header>

        <main className="flex-1">{children}</main>
      </div>
    </div>
  );
}

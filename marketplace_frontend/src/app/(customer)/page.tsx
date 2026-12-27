"use client";

import { AnonymousSessionProvider } from "@/components/auth/anonymous-session-provider";
import { CustomerDashboardView } from "@/components/discovery/customer-dashboard-view";
import { GuestLandingView } from "@/components/discovery/guest-landing-view";
import { useCurrentUser } from "@/hooks/use-auth";

export default function HomePage() {
  const { data: user, isLoading } = useCurrentUser();

  return (
    <AnonymousSessionProvider>
      {isLoading ? (
        // Skeleton gọn theo bố cục Xưởng Kỹ Thuật Tối Giản
        <div className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5 animate-pulse">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="space-y-2">
              <div className="h-7 w-60 bg-muted rounded-md" />
              <div className="h-4 w-36 bg-muted rounded" />
            </div>
            <div className="h-9 w-40 bg-muted rounded-md" />
          </div>
          <div className="h-32 bg-card border border-border rounded-[10px]" />
          <div className="flex gap-2 overflow-hidden">
            {[...Array(7)].map((_, i) => (
              <div key={i} className="h-9 w-28 shrink-0 bg-muted rounded-md" />
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="h-56 bg-card border border-border rounded-[10px]" />
            ))}
          </div>
        </div>
      ) : user ? (
        // Khách hàng đã đăng nhập tài khoản thực tế
        <CustomerDashboardView user={user} />
      ) : (
        // Khách vãng lai (Guest) hoặc chưa đăng nhập
        <GuestLandingView />
      )}
    </AnonymousSessionProvider>
  );
}


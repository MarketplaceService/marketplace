"use client";

import { useAddresses } from "@/hooks/use-addresses";
import { useProfile } from "@/hooks/use-profile";
import { ChevronRight, Loader2, MapPin, User } from "lucide-react";
import { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import { AddressList } from "./address-list";
import { DeleteAccountSection } from "./delete-account-section";
import { ProfileForm } from "./profile-form";
import { ProfileSummary } from "./profile-summary";

const ADDRESS_ROLES = ["customer", "provider"];

export function AccountView() {
  const { data: profile, isLoading, isError } = useProfile();
  const isAdmin = profile?.role === "admin";
  const canManageAddresses = !!profile && ADDRESS_ROLES.includes(profile.role);
  const { data: addresses = [], isLoading: isLoadingAddresses } =
    useAddresses(canManageAddresses);
  const [tab, setTab] = useState("personal");

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
      <div className="mb-6">
        <div className="mb-1.5 flex items-center gap-1.5 text-sm text-muted-foreground">
          <span>Tài khoản</span>
          <ChevronRight className="h-3.5 w-3.5" />
          <span className="font-medium text-foreground">
            {isAdmin ? "Hồ sơ Quản trị viên" : "Hồ sơ & Địa chỉ"}
          </span>
        </div>
        <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          Tài khoản của tôi
        </h1>
      </div>

      {isLoading && (
        <div className="flex justify-center py-24 text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      )}

      {isError && (
        <div className="rounded-[10px] border border-destructive/25 bg-destructive-subtle/40 px-6 py-10 text-center text-sm text-destructive">
          Không tải được hồ sơ, vui lòng thử lại sau.
        </div>
      )}

      {profile && (
        <>
          <ProfileSummary
            profile={profile}
            defaultAddress={addresses.find((address) => address.isDefault)}
            showAddress={canManageAddresses}
            onViewAddresses={() => setTab("addresses")}
          />

          {!isAdmin && (
            <Tabs
              value={tab}
              onValueChange={setTab}
              className="gap-6"
            >
              <TabsList
                variant="line"
                className="w-full justify-start border-b border-border"
              >
                <TabsTrigger
                  value="personal"
                  className="flex-none px-3"
                >
                  <User />
                  Thông tin cá nhân
                </TabsTrigger>
                {canManageAddresses && (
                  <TabsTrigger
                    value="addresses"
                    className="flex-none px-3"
                  >
                    <MapPin />
                    Địa chỉ
                    <span className="ml-1 rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs font-medium tabular-nums">
                      {addresses.length}
                    </span>
                  </TabsTrigger>
                )}
              </TabsList>

              <TabsContent
                value="personal"
                className="space-y-6"
              >
                <ProfileForm profile={profile} />
                <DeleteAccountSection />
              </TabsContent>

              {canManageAddresses && (
                <TabsContent value="addresses">
                  <AddressList
                    addresses={addresses}
                    isLoading={isLoadingAddresses}
                  />
                </TabsContent>
              )}
            </Tabs>
          )}
        </>
      )}
    </main>
  );
}

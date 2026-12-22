import type { Metadata } from "next";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Không có quyền truy cập",
};

export default function ForbiddenPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-24 text-center">
      <h1 className="text-2xl font-semibold">Bạn không có quyền truy cập trang này</h1>
      <Link
        href="/"
        className={buttonVariants()}
      >
        Về trang chủ
      </Link>
    </main>
  );
}

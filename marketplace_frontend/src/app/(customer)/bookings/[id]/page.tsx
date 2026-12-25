import { BookingDetailView } from "@/components/booking/booking-detail-view";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Tiến độ & Nghiệm thu đơn hàng | Servigo",
  description: "Theo dõi trạng thái đơn đặt lịch và đối chiếu ảnh Before/After",
};

export default async function BookingDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const [{ id }, { from }] = await Promise.all([params, searchParams]);
  return <BookingDetailView bookingId={id} from={typeof from === "string" ? from : undefined} />;
}

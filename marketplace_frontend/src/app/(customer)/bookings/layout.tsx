import { BookingLiveSync } from "@/components/booking/booking-live-sync";

// Danh sách và chi tiết đơn của khách tự làm mới khi thợ xác nhận, gửi ảnh nghiệm thu, hủy...
export default function CustomerBookingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <BookingLiveSync />
      {children}
    </>
  );
}

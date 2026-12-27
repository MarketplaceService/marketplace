import type { BookingSummaryItem } from "@/types/booking.types";

type BookingAddress = Pick<
  BookingSummaryItem["addressSummary"],
  "addressLine1" | "ward" | "district" | "city"
> & { addressLine2?: string | null };

// Địa chỉ chọn từ bản đồ có thể đã chứa phường và thành phố trong dòng đầu.
export function formatBookingAddress(address: BookingAddress) {
  const areas = [address.ward, address.district, address.city]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part));
  const names = new Set(areas.map((part) => part.toLocaleLowerCase("vi")));
  const lines = [address.addressLine1, address.addressLine2]
    .flatMap((line) => line?.split(",") ?? [])
    .map((part) => part.trim())
    .filter((part) => part && !names.has(part.toLocaleLowerCase("vi")));
  return [...lines, ...areas].join(", ");
}

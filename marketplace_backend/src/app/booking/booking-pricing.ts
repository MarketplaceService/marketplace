import { calculateDistanceFee } from 'src/app/service/service.service';
import { PriceUnit } from 'src/shared/types/price-unit.enum';
import type {
  BookingAddressSnapshot,
  ExtraMaterialItem,
} from './booking.types';

export interface CalculateBookingPriceInput {
  basePrice: number;
  priceUnit: PriceUnit;
  durationMinutes: number;
  distanceKm: number;
}

export interface BookingPriceBreakdown {
  basePrice: number;
  priceUnit: PriceUnit;
  durationMinutes: number;
  serviceSubtotal: number;
  distanceKm: number;
  distanceFee: number;
  isFreeShipping: boolean;
  totalPrice: number;
}

export function calculateExtraMaterialsTotal(
  extraMaterials?: ExtraMaterialItem[] | null,
): number {
  if (!extraMaterials?.length) return 0;
  return Math.round(
    extraMaterials.reduce((sum, item) => {
      const qty = Number(item.quantity);
      const unitPrice = Number(item.unitPrice);
      if (!Number.isFinite(qty) || !Number.isFinite(unitPrice)) return sum;
      return sum + Math.max(0, qty) * Math.max(0, unitPrice);
    }, 0),
  );
}

/**
 * Tổng tiền gốc của đơn (giá dịch vụ + phí di chuyển) trước khi cộng vật tư phát sinh.
 * Luôn tính từ snapshot bất biến lúc tạo đơn để việc chỉnh sửa và nộp lại biên bản nghiệm thu nhiều lần
 * không bao giờ cộng dồn vật tư nhiều lần.
 */
export function calculateBaseTotalFromSnapshot(
  snapshot?: Partial<BookingAddressSnapshot> | null,
  fallbackTotalPrice = 0,
  previousExtraMaterials?: ExtraMaterialItem[] | null,
): number {
  if (
    snapshot &&
    snapshot.basePriceSnapshot !== undefined &&
    snapshot.basePriceSnapshot !== null &&
    Number.isFinite(Number(snapshot.basePriceSnapshot))
  ) {
    const basePrice = Math.round(Number(snapshot.basePriceSnapshot));
    const durationMinutes = Number(snapshot.durationMinutesSnapshot ?? 60);
    const serviceSubtotal =
      snapshot.priceUnitSnapshot === PriceUnit.HOURLY
        ? Math.round(basePrice * (durationMinutes / 60))
        : basePrice;
    const distanceFee = Math.round(Number(snapshot.distanceFee ?? 0));
    return Math.max(0, serviceSubtotal + distanceFee);
  }

  const prevExtra = calculateExtraMaterialsTotal(previousExtraMaterials);
  return Math.max(0, Math.round(Number(fallbackTotalPrice) - prevExtra));
}

export function calculateBookingPrice({
  basePrice,
  priceUnit,
  durationMinutes,
  distanceKm,
}: CalculateBookingPriceInput): BookingPriceBreakdown {
  const normalizedBasePrice = Math.round(Number(basePrice));
  const roundedDistanceKm = Math.max(0, Math.round(distanceKm * 10) / 10);

  const serviceSubtotal =
    priceUnit === PriceUnit.HOURLY
      ? Math.round(normalizedBasePrice * (durationMinutes / 60))
      : normalizedBasePrice;

  const { distanceFee, isFreeShipping } =
    calculateDistanceFee(roundedDistanceKm);

  return {
    basePrice: normalizedBasePrice,
    priceUnit,
    durationMinutes,
    serviceSubtotal,
    distanceKm: roundedDistanceKm,
    distanceFee,
    isFreeShipping,
    totalPrice: serviceSubtotal + distanceFee,
  };
}

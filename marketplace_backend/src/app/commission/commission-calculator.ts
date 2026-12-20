import {
  calculateBaseTotalFromSnapshot,
  calculateExtraMaterialsTotal,
} from 'src/app/booking/booking-pricing';
import type {
  BookingAddressSnapshot,
  BookingInspectionData,
} from 'src/app/booking/booking.types';

export const DEFAULT_COMMISSION_RATE = 10;
export const MIN_COMMISSION_RATE = 0;
export const MAX_COMMISSION_RATE = 30;
export const MIN_COMMISSION_NOTICE_DAYS = 7;

export interface BookingFeeParts {
  serviceSubtotal: number;
  distanceFee: number;
  extraMaterialsTotal: number;
}

export interface SettlementCommissionBreakdown extends BookingFeeParts {
  onlinePaidAmount: number;
  directCashAmount: number;
  grossAmount: number;
  commissionRate: number;
  commissionAmount: number;
  netAmount: number;
}

/**
 * Tách tiền công dịch vụ, phí di chuyển và vật tư phát sinh từ dữ liệu đơn đặt lịch.
 * Hoa hồng sàn chỉ tính trên tiền công dịch vụ, loại trừ phí di chuyển và vật tư phát sinh.
 */
export function extractBookingFeeParts(booking: {
  totalPrice: number;
  serviceAddressSnapshot?: Partial<BookingAddressSnapshot> | null;
  inspectionImages?: BookingInspectionData | null;
}): BookingFeeParts {
  const distanceFee = Math.max(
    0,
    Math.round(Number(booking.serviceAddressSnapshot?.distanceFee ?? 0)),
  );
  const extraMaterialsTotal = calculateExtraMaterialsTotal(
    booking.inspectionImages?.extraMaterials,
  );
  const baseTotal = calculateBaseTotalFromSnapshot(
    booking.serviceAddressSnapshot,
    booking.totalPrice,
    booking.inspectionImages?.extraMaterials,
  );
  const serviceSubtotal = Math.max(0, baseTotal - distanceFee);

  return {
    serviceSubtotal,
    distanceFee,
    extraMaterialsTotal,
  };
}

/**
 * Làm tròn đến đồng: round(serviceSubtotal * (commissionRate / 100)).
 */
export function calculateCommissionAmount(
  serviceSubtotal: number,
  commissionRate: number,
): number {
  const safeSubtotal = Math.max(0, Math.round(Number(serviceSubtotal) || 0));
  const safeRate = Math.max(0, Number(commissionRate) || 0);
  return Math.round((safeSubtotal * safeRate) / 100);
}

/**
 * Tính các khoản quyết toán mô phỏng khi Admin ghi nhận quyết toán cho đơn PayOS:
 * - Hoa hồng sàn = round(tiền công * tỷ lệ)
 * - Tiền quyết toán cho Thợ = số tiền khách đã thanh toán online - hoa hồng sàn
 * - Khoản khách trả trực tiếp cho Thợ (ví dụ vật tư phát sinh sau khi đã trả online) không cộng vào quyết toán.
 */
export function calculateSettlementBreakdown(input: {
  totalPrice: number;
  serviceAddressSnapshot?: Partial<BookingAddressSnapshot> | null;
  inspectionImages?: BookingInspectionData | null;
  onlinePaidAmount: number;
  commissionRate: number;
}): SettlementCommissionBreakdown {
  const parts = extractBookingFeeParts({
    totalPrice: input.totalPrice,
    serviceAddressSnapshot: input.serviceAddressSnapshot,
    inspectionImages: input.inspectionImages,
  });

  const onlinePaidAmount = Math.max(
    0,
    Math.round(Number(input.onlinePaidAmount) || 0),
  );
  const totalPrice = Math.max(0, Math.round(Number(input.totalPrice) || 0));
  const directCashAmount = Math.max(0, totalPrice - onlinePaidAmount);
  const commissionRate = Math.max(0, Number(input.commissionRate) || 0);
  const rawCommission = calculateCommissionAmount(
    parts.serviceSubtotal,
    commissionRate,
  );
  const commissionAmount = Math.min(onlinePaidAmount, rawCommission);
  const netAmount = Math.max(0, onlinePaidAmount - commissionAmount);

  return {
    ...parts,
    onlinePaidAmount,
    directCashAmount,
    grossAmount: onlinePaidAmount,
    commissionRate,
    commissionAmount,
    netAmount,
  };
}

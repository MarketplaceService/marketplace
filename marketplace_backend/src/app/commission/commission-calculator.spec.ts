import { PriceUnit } from 'src/shared/types/price-unit.enum';
import {
  calculateCommissionAmount,
  calculateSettlementBreakdown,
  extractBookingFeeParts,
} from './commission-calculator';

describe('commission-calculator', () => {
  it('tính đúng hoa hồng 10% trên tiền công và loại trừ phí di chuyển + vật tư (ví dụ S31.5)', () => {
    const result = calculateSettlementBreakdown({
      totalPrice: 630_000,
      serviceAddressSnapshot: {
        basePriceSnapshot: 500_000,
        priceUnitSnapshot: PriceUnit.FIXED,
        durationMinutesSnapshot: 60,
        distanceFee: 30_000,
      },
      inspectionImages: {
        before: [],
        after: [],
        extraMaterials: [{ name: 'Ống đồng', quantity: 1, unitPrice: 100_000 }],
      },
      onlinePaidAmount: 630_000,
      commissionRate: 10,
    });

    expect(result.serviceSubtotal).toBe(500_000);
    expect(result.distanceFee).toBe(30_000);
    expect(result.extraMaterialsTotal).toBe(100_000);
    expect(result.commissionRate).toBe(10);
    expect(result.commissionAmount).toBe(50_000);
    expect(result.grossAmount).toBe(630_000);
    expect(result.netAmount).toBe(580_000);
    expect(result.directCashAmount).toBe(0);
  });

  it('không cộng khoản khách trả trực tiếp cho vật tư vào tiền quyết toán online', () => {
    const result = calculateSettlementBreakdown({
      totalPrice: 630_000,
      serviceAddressSnapshot: {
        basePriceSnapshot: 500_000,
        priceUnitSnapshot: PriceUnit.FIXED,
        durationMinutesSnapshot: 60,
        distanceFee: 30_000,
      },
      inspectionImages: {
        before: [],
        after: [],
        extraMaterials: [{ name: 'Gas lạnh', quantity: 1, unitPrice: 100_000 }],
      },
      onlinePaidAmount: 530_000,
      commissionRate: 10,
    });

    expect(result.serviceSubtotal).toBe(500_000);
    expect(result.directCashAmount).toBe(100_000);
    expect(result.commissionAmount).toBe(50_000);
    expect(result.grossAmount).toBe(530_000);
    expect(result.netAmount).toBe(480_000);
  });

  it('làm tròn hoa hồng đến đồng khi có số lẻ', () => {
    expect(calculateCommissionAmount(112_505, 10)).toBe(11_251);
    expect(calculateCommissionAmount(112_504, 10)).toBe(11_250);
    expect(calculateCommissionAmount(333_333, 12.5)).toBe(41_667);
  });

  it('tách đúng tiền công cho đơn cũ không có basePriceSnapshot', () => {
    const parts = extractBookingFeeParts({
      totalPrice: 350_000,
      serviceAddressSnapshot: { distanceFee: 30_000 },
      inspectionImages: {
        before: [],
        after: [],
        extraMaterials: [{ name: 'Keo', quantity: 2, unitPrice: 10_000 }],
      },
    });

    expect(parts.distanceFee).toBe(30_000);
    expect(parts.extraMaterialsTotal).toBe(20_000);
    expect(parts.serviceSubtotal).toBe(300_000);
  });
});

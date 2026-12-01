import { registerAs } from '@nestjs/config';
import { PaymentMode } from 'src/shared/types/payment-mode.enum';

export const PAYMENT_CONFIG = 'payment';

export type PaymentConfig = {
  /**
   * Chế độ cho giao dịch mới. Chỉ đặt ở server, frontend không chọn được.
   * Giao dịch đã tạo giữ chế độ lúc tạo, không đổi theo cấu hình này.
   */
  mode: PaymentMode;
};

export default registerAs(PAYMENT_CONFIG, (): PaymentConfig => ({
  mode:
    process.env.PAYMENT_MODE?.trim() === 'DEMO'
      ? PaymentMode.DEMO
      : PaymentMode.PAYOS_LIVE,
}));

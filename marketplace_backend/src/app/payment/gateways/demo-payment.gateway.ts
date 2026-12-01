import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PAYOS_CONFIG, PayosConfig } from 'src/config/payos/payos.config';
import { PaymentMode } from 'src/shared/types/payment-mode.enum';
import {
  CheckoutRequest,
  CheckoutResult,
  GatewayLinkState,
  PaymentGateway,
} from './payment-gateway';

/**
 * Cổng mô phỏng: không gọi PayOS, không tạo QR ngân hàng, không có tiền thật.
 * Kết quả thành công hay thất bại chỉ được ghi qua endpoint /demo/payments của backend.
 */
@Injectable()
export class DemoPaymentGateway extends PaymentGateway {
  readonly mode = PaymentMode.DEMO;
  private readonly ttlMinutes: number;

  constructor(config: ConfigService) {
    super();
    // Dùng chung hạn với link PayOS để luồng demo giống luồng thật (hết hạn thì tạo lần mới)
    this.ttlMinutes =
      config.getOrThrow<PayosConfig>(PAYOS_CONFIG).linkTtlMinutes;
  }

  isReady(): boolean {
    return true;
  }

  unavailableReason(): string | null {
    return null;
  }

  get checkoutTtlMinutes(): number {
    return this.ttlMinutes;
  }

  createCheckout(request: CheckoutRequest): Promise<CheckoutResult> {
    return Promise.resolve({
      paymentLinkId: null,
      checkoutUrl: null,
      expiresAt: new Date(Date.now() + this.ttlMinutes * 60_000),
      details: { demo: true, demoAmount: request.amount },
    });
  }

  fetchState(): Promise<GatewayLinkState | null> {
    return Promise.resolve(null);
  }

  cancelCheckout(): Promise<void> {
    return Promise.resolve();
  }
}

import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PinoLogger } from 'nestjs-pino';
import {
  PAYMENT_CONFIG,
  PaymentConfig,
} from 'src/config/payment/payment.config';
import { PaymentMode } from 'src/shared/types/payment-mode.enum';
import { PayosService } from '../payos/payos.service';
import { DemoPaymentGateway } from './demo-payment.gateway';
import { PaymentGateway } from './payment-gateway';

/** Chọn cổng theo PAYMENT_MODE cho giao dịch mới, và theo payment.mode cho giao dịch đã có */
@Injectable()
export class PaymentGatewayRegistry implements OnModuleInit {
  readonly currentMode: PaymentMode;

  constructor(
    config: ConfigService,
    private readonly demo: DemoPaymentGateway,
    private readonly payos: PayosService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(PaymentGatewayRegistry.name);
    this.currentMode = config.getOrThrow<PaymentConfig>(PAYMENT_CONFIG).mode;
  }

  onModuleInit(): void {
    if (this.currentMode === PaymentMode.DEMO) {
      this.logger.info({
        msg: 'payment.mode',
        mode: this.currentMode,
        note: 'DEMO: không gọi PayOS, không có tiền thật',
      });
      return;
    }
    if (!this.payos.isReady()) {
      // Không chặn khởi động: thanh toán online báo 503 với lý do rõ ràng, tiền mặt vẫn chạy
      this.logger.warn({
        msg: 'payment.mode.misconfigured',
        mode: this.currentMode,
        reason: this.payos.unavailableReason(),
      });
      return;
    }
    this.logger.info({
      msg: 'payment.mode',
      mode: this.currentMode,
      note: 'PAYOS_LIVE: link PayOS thật, quét QR là chuyển tiền thật',
    });
  }

  current(): PaymentGateway {
    return this.forMode(this.currentMode);
  }

  forMode(mode: PaymentMode): PaymentGateway {
    return mode === PaymentMode.DEMO ? this.demo : this.payos;
  }

  get payosGateway(): PayosService {
    return this.payos;
  }
}

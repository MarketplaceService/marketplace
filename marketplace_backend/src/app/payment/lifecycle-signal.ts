import { Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';

/**
 * Báo cho bộ xử lý thời hạn đánh giá lại một đơn ngay khi tiền, khiếu nại hoặc hoàn tiền thay đổi.
 * Nằm ở PaymentModule vì module này không import được BookingModule.
 */
@Injectable()
export class LifecycleSignal {
  private handler?: (bookingId: string) => Promise<void>;

  constructor(private readonly logger: PinoLogger) {}

  register(handler: (bookingId: string) => Promise<void>) {
    this.handler = handler;
  }

  /** Gọi sau khi transaction đã commit. Không ném lỗi: tác vụ định kỳ sẽ thử lại */
  async emit(bookingId: string): Promise<void> {
    try {
      await this.handler?.(bookingId);
    } catch (error) {
      this.logger.error({
        msg: 'lifecycle.signal.failed',
        bookingId,
        error: error instanceof Error ? error.message : 'unknown',
      });
    }
  }
}

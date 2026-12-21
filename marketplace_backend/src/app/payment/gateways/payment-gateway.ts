import { PaymentMode } from 'src/shared/types/payment-mode.enum';

export interface CheckoutRequest {
  paymentId: string;
  /** Mã đơn ở cổng. DEMO không dùng */
  orderCode: number | null;
  amount: number;
  bookingCode: string;
  purpose?: 'debt';
}

export interface CheckoutResult {
  paymentLinkId: string | null;
  checkoutUrl: string | null;
  expiresAt: Date;
  /** Ghi vào payment_details (dữ liệu vẽ QR, thông tin tài khoản nhận tiền...) */
  details: Record<string, unknown>;
}

export interface GatewayTransaction {
  reference: string | null;
  amount: number;
  paidAt: Date | null;
}

/** Trạng thái link ở cổng thanh toán, đã chuẩn hóa */
export type GatewayLinkState =
  | {
      status: 'PAID' | 'PROCESSING' | 'UNDERPAID';
      paymentLinkId: string;
      amountPaid: number;
      transactions: GatewayTransaction[];
    }
  | { status: 'PENDING'; paymentLinkId: string }
  | { status: 'CANCELLED'; paymentLinkId: string; reason: string | null }
  | { status: 'EXPIRED' | 'FAILED'; paymentLinkId: string }
  | { status: 'NOT_FOUND' };

/**
 * Cổng trả lỗi hoặc không phản hồi.
 * uncertain: không biết yêu cầu đã được cổng xử lý hay chưa (mất kết nối, timeout, lỗi 5xx,
 * phản hồi sai chữ ký). Khi đó phải tra cứu lại trước khi kết luận thất bại hay tạo link mới.
 */
export class PaymentGatewayError extends Error {
  constructor(
    message: string,
    readonly code: string | null,
    readonly uncertain: boolean,
  ) {
    super(message);
    this.name = 'PaymentGatewayError';
  }
}

/**
 * Một cổng thanh toán. DEMO giả lập ở backend, PAYOS_LIVE gọi PayOS thật.
 * Mỗi giao dịch dùng cổng theo payment.mode lúc tạo, không theo cấu hình hiện tại.
 */
export abstract class PaymentGateway {
  abstract readonly mode: PaymentMode;

  abstract isReady(): boolean;

  /** Lý do cổng chưa dùng được, null khi đã sẵn sàng */
  abstract unavailableReason(): string | null;

  abstract get checkoutTtlMinutes(): number;

  abstract createCheckout(request: CheckoutRequest): Promise<CheckoutResult>;

  /** Trạng thái ở cổng. null khi cổng không giữ trạng thái riêng (DEMO: trạng thái nằm trong DB) */
  abstract fetchState(
    orderCode: number | null,
  ): Promise<GatewayLinkState | null>;

  /** Hủy link ở cổng. Ném PaymentGatewayError khi cổng từ chối hoặc không phản hồi */
  abstract cancelCheckout(
    orderCode: number | null,
    reason: string,
  ): Promise<void>;
}

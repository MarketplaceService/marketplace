import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  APIError,
  InvalidSignatureError,
  PayOS,
  WebhookError,
  type PaymentLink,
  type Webhook,
  type WebhookData,
} from '@payos/node';
import { PinoLogger } from 'nestjs-pino';
import { PAYOS_CONFIG, PayosConfig } from 'src/config/payos/payos.config';
import {
  apiBadRequest,
  apiServiceUnavailable,
} from 'src/shared/helpers/api-i18n';
import { PaymentMode } from 'src/shared/types/payment-mode.enum';
import {
  CheckoutRequest,
  CheckoutResult,
  GatewayLinkState,
  GatewayTransaction,
  PaymentGateway,
  PaymentGatewayError,
} from '../gateways/payment-gateway';

const REQUEST_TIMEOUT_MS = 10_000;

// Mã lỗi của PayOS (trả kèm HTTP 200)
const PAYOS_CODE_NOT_FOUND = '101'; // Mã thanh toán không tồn tại
const PAYOS_CODE_ORDER_EXISTS = '231'; // Đơn thanh toán đã tồn tại

export const PAYOS_NOT_CONFIGURED_REASON =
  'Chưa cấu hình PayOS: PAYMENT_MODE=PAYOS_LIVE cần PAYOS_CLIENT_ID, PAYOS_API_KEY và PAYOS_CHECKSUM_KEY';

export type PayosWebhookData = WebhookData;

/** Nội dung chuyển khoản gửi PayOS: tối đa 9 ký tự với tài khoản không liên kết qua PayOS */
export function toPayosDescription(bookingCode: string): string {
  const suffix = bookingCode
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(-6)
    .toUpperCase();
  return `SV${suffix}`;
}

/** PayOS gửi giờ giao dịch theo giờ Việt Nam, dạng "2026-11-27 14:05:00" */
export function parsePayosDateTime(value?: string | null): Date | null {
  if (!value) return null;
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(:\d{2})?$/.exec(
    value.trim(),
  );
  const date = match
    ? new Date(`${match[1]}T${match[2]}${match[3] ?? ':00'}+07:00`)
    : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function toTransactions(link: PaymentLink): GatewayTransaction[] {
  return (link.transactions ?? []).map((tx) => ({
    reference: tx.reference || null,
    amount: Number(tx.amount) || 0,
    paidAt: parsePayosDateTime(tx.transactionDateTime),
  }));
}

/** Chuẩn hóa thông tin link của PayOS */
export function toGatewayLinkState(link: PaymentLink): GatewayLinkState {
  const status = String(link.status ?? '').toUpperCase();
  switch (status) {
    case 'PAID':
    case 'PROCESSING':
    case 'UNDERPAID':
      return {
        status,
        paymentLinkId: link.id,
        amountPaid: Number(link.amountPaid) || 0,
        transactions: toTransactions(link),
      };
    case 'CANCELLED':
      return {
        status: 'CANCELLED',
        paymentLinkId: link.id,
        reason: link.cancellationReason ?? null,
      };
    case 'EXPIRED':
    case 'FAILED':
      return { status, paymentLinkId: link.id };
    default:
      return { status: 'PENDING', paymentLinkId: link.id };
  }
}

/**
 * Cổng PAYOS_LIVE, gọi PayOS qua SDK chính thức @payos/node bằng ba khóa của kênh thanh toán.
 * PayOS không có môi trường test: mọi link đều là link thật, quét QR là chuyển tiền thật.
 */
@Injectable()
export class PayosService extends PaymentGateway {
  readonly mode = PaymentMode.PAYOS_LIVE;
  private readonly config: PayosConfig;
  private readonly client: PayOS | null;

  constructor(
    config: ConfigService,
    private readonly logger: PinoLogger,
  ) {
    super();
    this.logger.setContext(PayosService.name);
    this.config = config.getOrThrow<PayosConfig>(PAYOS_CONFIG);
    const { clientId, apiKey, checksumKey } = this.config;
    // Luôn truyền khóa tường minh: SDK tự đọc biến môi trường PAYOS_* nếu thiếu tham số
    this.client =
      clientId && apiKey && checksumKey
        ? new PayOS({
            clientId,
            apiKey,
            checksumKey,
            baseURL: this.config.baseUrl,
            timeout: REQUEST_TIMEOUT_MS,
            // Không để SDK tự thử lại: tạo link lặp có thể sinh link thứ hai, service tự đối soát
            maxRetries: 0,
            // SDK ghi log ra console; lỗi đã được service ghi qua pino, không kèm khóa
            logLevel: 'off',
          })
        : null;
  }

  isReady(): boolean {
    return this.client !== null;
  }

  unavailableReason(): string | null {
    return this.client ? null : PAYOS_NOT_CONFIGURED_REASON;
  }

  get checkoutTtlMinutes(): number {
    return this.config.linkTtlMinutes;
  }

  /** PayOS gắn thêm ?code=…&id=…&cancel=…&status=…&orderCode=… vào hai địa chỉ này */
  buildResultUrls(paymentId: string): { returnUrl: string; cancelUrl: string } {
    return {
      returnUrl: `${this.config.returnUrl}/${paymentId}`,
      cancelUrl: `${this.config.cancelUrl}/${paymentId}`,
    };
  }

  async createCheckout(request: CheckoutRequest): Promise<CheckoutResult> {
    const client = this.requireClient();
    if (!request.orderCode) {
      throw new Error('PayOS cần orderCode để tạo link');
    }
    const walletUrl = new URL('/provider/wallet', this.config.returnUrl);
    walletUrl.searchParams.set('repayment', request.paymentId);
    const { returnUrl, cancelUrl } =
      request.purpose === 'debt'
        ? { returnUrl: walletUrl.href, cancelUrl: walletUrl.href }
        : this.buildResultUrls(request.paymentId);
    const expiredAt =
      Math.floor(Date.now() / 1000) + this.config.linkTtlMinutes * 60;

    try {
      const link = await client.paymentRequests.create({
        orderCode: request.orderCode,
        amount: request.amount,
        description: toPayosDescription(request.bookingCode),
        returnUrl,
        cancelUrl,
        expiredAt,
      });
      return {
        paymentLinkId: link.paymentLinkId,
        checkoutUrl: link.checkoutUrl,
        expiresAt: new Date((link.expiredAt ?? expiredAt) * 1000),
        details: {
          qrCode: link.qrCode,
          bin: link.bin,
          accountNumber: link.accountNumber,
          accountName: link.accountName,
          description: link.description,
        },
      };
    } catch (error) {
      throw this.toGatewayError(error, 'create', request.orderCode);
    }
  }

  async fetchState(orderCode: number | null): Promise<GatewayLinkState> {
    const client = this.requireClient();
    if (!orderCode) return { status: 'NOT_FOUND' };
    try {
      return toGatewayLinkState(await client.paymentRequests.get(orderCode));
    } catch (error) {
      if (error instanceof APIError && error.code === PAYOS_CODE_NOT_FOUND) {
        return { status: 'NOT_FOUND' };
      }
      throw this.toGatewayError(error, 'get', orderCode);
    }
  }

  async cancelCheckout(
    orderCode: number | null,
    reason: string,
  ): Promise<void> {
    const client = this.requireClient();
    if (!orderCode) return;
    try {
      await client.paymentRequests.cancel(orderCode, reason.slice(0, 200));
    } catch (error) {
      throw this.toGatewayError(error, 'cancel', orderCode);
    }
  }

  /**
   * Kiểm tra webhook bằng SDK: kiểm dữ liệu, rồi so chữ ký HMAC trên object data (so sánh hằng thời gian).
   * Body phải giữ nguyên mọi field PayOS gửi, vì chữ ký được tính trên toàn bộ data.
   * code, desc, success ở ngoài data không được ký nên không dùng để quyết định.
   */
  async verifyWebhook(body: unknown): Promise<PayosWebhookData> {
    if (!this.client) {
      apiServiceUnavailable('errors.payment.payosNotConfigured');
    }
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      apiBadRequest('errors.payment.invalidWebhook');
    }
    try {
      return await this.client.webhooks.verify(body as Webhook);
    } catch (error) {
      if (error instanceof WebhookError) {
        this.logger.warn({
          msg: 'payos.webhook.rejected',
          reason: error.message,
        });
        const badSignature = /signature|integrity/i.test(error.message);
        apiBadRequest(
          badSignature
            ? 'errors.payment.invalidSignature'
            : 'errors.payment.invalidWebhook',
        );
      }
      throw error;
    }
  }

  private requireClient(): PayOS {
    if (!this.client) {
      apiServiceUnavailable('errors.payment.payosNotConfigured');
    }
    return this.client;
  }

  private toGatewayError(
    error: unknown,
    operation: 'create' | 'get' | 'cancel',
    orderCode: number,
  ): PaymentGatewayError {
    if (error instanceof PaymentGatewayError) return error;

    let result: PaymentGatewayError;
    if (error instanceof InvalidSignatureError) {
      // Không tin được dữ liệu trả về, nhưng PayOS có thể đã xử lý yêu cầu
      result = new PaymentGatewayError('Phản hồi PayOS sai chữ ký', null, true);
    } else if (error instanceof APIError) {
      // instanceof thu hẹp về APIError<any>: đọc status qua kiểm tra kiểu
      const status: number | undefined =
        typeof error.status === 'number' ? error.status : undefined;
      const code = typeof error.code === 'string' ? error.code : null;
      const uncertain =
        status === undefined ||
        status === 408 ||
        status >= 500 ||
        (operation === 'create' && code === PAYOS_CODE_ORDER_EXISTS);
      result = new PaymentGatewayError(
        error.desc ??
          (status === undefined ? 'PayOS không phản hồi' : error.message),
        code,
        uncertain,
      );
    } else {
      throw error;
    }

    // Chỉ ghi mã và mô tả lỗi của PayOS, không ghi header (chứa khóa) hay body
    this.logger.error({
      msg: 'payos.request.failed',
      operation,
      orderCode,
      code: result.code,
      uncertain: result.uncertain,
      reason: result.message,
    });
    return result;
  }
}

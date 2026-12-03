import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHmac } from 'crypto';
import { PaymentGatewayError } from '../gateways/payment-gateway';
import {
  parsePayosDateTime,
  PayosService,
  toPayosDescription,
} from './payos.service';

const CHECKSUM_KEY = 'test-checksum-key';

const makeService = (keys: { checksumKey?: string | null } = {}) =>
  new PayosService(
    {
      getOrThrow: () => ({
        clientId: 'client-id',
        apiKey: 'api-key',
        checksumKey:
          keys.checksumKey === undefined ? CHECKSUM_KEY : keys.checksumKey,
        baseUrl: 'https://api-merchant.payos.vn',
        returnUrl: 'http://localhost:3000/payments/result',
        cancelUrl: 'http://localhost:3000/payments/result',
        linkTtlMinutes: 15,
      }),
    } as never,
    { setContext: jest.fn(), error: jest.fn(), warn: jest.fn() } as never,
  );

const hmac = (payload: string) =>
  createHmac('sha256', CHECKSUM_KEY).update(payload).digest('hex');

/**
 * Chuỗi ký của object theo tài liệu PayOS: key alphabet, null thành chuỗi rỗng, không encode,
 * mảng thì JSON với key của từng phần tử đã sắp
 */
const signedStringOf = (data: Record<string, unknown>) =>
  Object.keys(data)
    .sort()
    .map((key) => {
      const value = data[key];
      if (Array.isArray(value)) return `${key}=${JSON.stringify(value)}`;
      if (value === null || value === undefined) return `${key}=`;
      return `${key}=${typeof value === 'number' ? String(value) : (value as string)}`;
    })
    .join('&');

// Payload mẫu theo tài liệu webhook của PayOS
const sampleData = {
  orderCode: 123,
  amount: 3000,
  description: 'VQRIO123',
  accountNumber: '12345678',
  reference: 'TF230204212323',
  transactionDateTime: '2023-02-04 18:25:00',
  currency: 'VND',
  paymentLinkId: '124c33293c43417ab7879e14c8d9eb18',
  code: '00',
  desc: 'Thành công',
  counterAccountBankId: '',
  counterAccountBankName: '',
  counterAccountName: null,
  counterAccountNumber: null,
  virtualAccountName: '',
  virtualAccountNumber: '',
};

// Viết tay theo thuật toán của PayOS, độc lập với SDK, để chắc SDK ký đúng như tài liệu
const sampleSignedString =
  'accountNumber=12345678&amount=3000&code=00&counterAccountBankId=&counterAccountBankName=' +
  '&counterAccountName=&counterAccountNumber=&currency=VND&desc=Thành công&description=VQRIO123' +
  '&orderCode=123&paymentLinkId=124c33293c43417ab7879e14c8d9eb18&reference=TF230204212323' +
  '&transactionDateTime=2023-02-04 18:25:00&virtualAccountName=&virtualAccountNumber=';

/** Phản hồi PayOS có chữ ký trên data, như API thật (SDK từ chối phản hồi thiếu hoặc sai chữ ký) */
const signedResponse = (
  data: Record<string, unknown>,
  options: { tamper?: boolean } = {},
) =>
  new Response(
    JSON.stringify({
      code: '00',
      desc: 'success',
      data: options.tamper ? { ...data, amount: 1 } : data,
      signature: hmac(signedStringOf(data)),
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );

const errorResponse = (code: string, desc: string, status = 200) =>
  new Response(JSON.stringify({ code, desc, data: null }), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const createdLink = {
  bin: '970422',
  accountNumber: '0123456789',
  accountName: 'NGUYEN VAN A',
  amount: 2000,
  description: 'SVA1B2C3',
  orderCode: 1795777480086123,
  currency: 'VND',
  paymentLinkId: 'link-abc',
  status: 'PENDING',
  expiredAt: 1795778380,
  checkoutUrl: 'https://pay.payos.vn/web/link-abc',
  qrCode: '00020101021238570010A000000727',
};

const checkoutRequest = {
  paymentId: 'p1',
  orderCode: 1795777480086123,
  amount: 2000,
  bookingCode: 'SV-20261127-A1B2C3',
};

describe('PayosService', () => {
  let fetchMock: jest.SpiedFunction<typeof fetch>;

  beforeEach(() => {
    fetchMock = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    fetchMock.mockRestore();
  });

  describe('hàm phụ', () => {
    it('nội dung chuyển khoản tối đa 9 ký tự, chỉ chữ và số', () => {
      expect(toPayosDescription('SV-20261127-AABBCC')).toBe('SVAABBCC');
      expect(toPayosDescription('SV-20261127-a1b2c3')).toHaveLength(8);
    });

    it('đọc giờ giao dịch PayOS theo giờ Việt Nam', () => {
      expect(parsePayosDateTime('2026-11-27 14:05:00')?.toISOString()).toBe(
        '2026-11-27T07:05:00.000Z',
      );
      expect(parsePayosDateTime('không phải ngày')).toBeNull();
      expect(parsePayosDateTime(null)).toBeNull();
    });
  });

  describe('chưa cấu hình', () => {
    it('báo lỗi cấu hình rõ ràng và không gọi PayOS', async () => {
      const service = makeService({ checksumKey: null });

      expect(service.isReady()).toBe(false);
      expect(service.unavailableReason()).toContain('PAYOS_CHECKSUM_KEY');
      await expect(service.createCheckout(checkoutRequest)).rejects.toThrow(
        ServiceUnavailableException,
      );
      await expect(service.verifyWebhook({})).rejects.toThrow(
        ServiceUnavailableException,
      );
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('verifyWebhook', () => {
    it('nhận payload mẫu của PayOS có chữ ký đúng', async () => {
      const data = await makeService().verifyWebhook({
        code: '00',
        desc: 'success',
        success: true,
        data: sampleData,
        signature: hmac(sampleSignedString),
      });

      expect(data).toMatchObject({ orderCode: 123, amount: 3000, code: '00' });
    });

    it('từ chối payload bị sửa số tiền (chữ ký không khớp)', async () => {
      await expect(
        makeService().verifyWebhook({
          code: '00',
          desc: 'success',
          success: true,
          data: { ...sampleData, amount: 1 },
          signature: hmac(sampleSignedString),
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('từ chối payload thiếu trường hoặc thiếu chữ ký', async () => {
      const service = makeService();
      const { reference: _omit, ...missingReference } = sampleData;
      void _omit;

      await expect(
        service.verifyWebhook({
          data: missingReference,
          signature: hmac(sampleSignedString),
        }),
      ).rejects.toThrow(BadRequestException);
      await expect(service.verifyWebhook({ data: sampleData })).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.verifyWebhook('not-an-object')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('gọi API qua SDK', () => {
    it('tạo link: ký đúng năm trường, hết hạn theo TTL, trả dữ liệu QR', async () => {
      fetchMock.mockResolvedValue(signedResponse(createdLink));

      const result = await makeService().createCheckout(checkoutRequest);

      expect(result).toMatchObject({
        paymentLinkId: 'link-abc',
        checkoutUrl: 'https://pay.payos.vn/web/link-abc',
        details: {
          qrCode: createdLink.qrCode,
          bin: '970422',
          accountNumber: '0123456789',
          description: 'SVA1B2C3',
        },
      });
      expect(result.expiresAt.getTime()).toBe(1795778380 * 1000);

      const [url, init] = fetchMock.mock.calls[0];
      expect(url as string).toBe(
        'https://api-merchant.payos.vn/v2/payment-requests',
      );
      const body = JSON.parse(init?.body as string) as Record<string, unknown>;
      expect(body.description).toBe('SVA1B2C3');
      expect(body.returnUrl).toBe('http://localhost:3000/payments/result/p1');
      expect(body.signature).toBe(
        hmac(
          'amount=2000&cancelUrl=http://localhost:3000/payments/result/p1&description=SVA1B2C3' +
            '&orderCode=1795777480086123&returnUrl=http://localhost:3000/payments/result/p1',
        ),
      );
    });

    it('phản hồi tạo link sai chữ ký: lỗi chưa rõ kết quả, phải đối soát', async () => {
      fetchMock.mockResolvedValue(
        signedResponse(createdLink, { tamper: true }),
      );

      await expect(
        makeService().createCheckout(checkoutRequest),
      ).rejects.toMatchObject({ uncertain: true });
    });

    it('mất kết nối khi tạo link: lỗi chưa rõ kết quả', async () => {
      fetchMock.mockRejectedValue(new TypeError('fetch failed'));

      const error = await makeService()
        .createCheckout(checkoutRequest)
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(PaymentGatewayError);
      expect(error).toMatchObject({ uncertain: true });
    });

    it('PayOS báo đơn đã tồn tại khi tạo link: coi là chưa rõ', async () => {
      fetchMock.mockResolvedValue(
        errorResponse('231', 'Đơn thanh toán đã tồn tại'),
      );

      await expect(
        makeService().createCheckout(checkoutRequest),
      ).rejects.toMatchObject({ uncertain: true, code: '231' });
    });

    it('PayOS từ chối dứt khoát (mã lỗi khác): lỗi đã rõ', async () => {
      fetchMock.mockResolvedValue(
        errorResponse('20', 'Thông tin không hợp lệ'),
      );

      await expect(
        makeService().createCheckout(checkoutRequest),
      ).rejects.toMatchObject({ uncertain: false, code: '20' });
    });

    it('tra cứu: chuẩn hóa link đã trả và giao dịch kèm theo', async () => {
      fetchMock.mockResolvedValue(
        signedResponse({
          id: 'link-abc',
          orderCode: 1795777480086123,
          amount: 2000,
          amountPaid: 2000,
          amountRemaining: 0,
          status: 'PAID',
          createdAt: '2026-11-27T14:00:00+07:00',
          transactions: [],
          cancellationReason: null,
          canceledAt: null,
        }),
      );

      const state = await makeService().fetchState(1795777480086123);
      expect(state).toEqual({
        status: 'PAID',
        paymentLinkId: 'link-abc',
        amountPaid: 2000,
        transactions: [],
      });
    });

    it('tra cứu orderCode chưa từng tạo (mã 101): NOT_FOUND', async () => {
      fetchMock.mockResolvedValue(
        errorResponse('101', 'Mã thanh toán không tồn tại'),
      );

      await expect(makeService().fetchState(1795777480086123)).resolves.toEqual(
        { status: 'NOT_FOUND' },
      );
    });

    it('hủy link gửi lý do tới đúng orderCode', async () => {
      fetchMock.mockResolvedValue(
        signedResponse({
          id: 'link-abc',
          orderCode: 1795777480086123,
          amount: 2000,
          amountPaid: 0,
          amountRemaining: 2000,
          status: 'CANCELLED',
          createdAt: '2026-11-27T14:00:00+07:00',
          transactions: [],
          cancellationReason: 'Khách đổi phương thức',
          canceledAt: '2026-11-27T14:01:00+07:00',
        }),
      );

      await makeService().cancelCheckout(
        1795777480086123,
        'Khách đổi phương thức',
      );

      const [url, init] = fetchMock.mock.calls[0];
      expect(url as string).toBe(
        'https://api-merchant.payos.vn/v2/payment-requests/1795777480086123/cancel',
      );
      expect(JSON.parse(init?.body as string)).toEqual({
        cancellationReason: 'Khách đổi phương thức',
      });
    });
  });
});

import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PinoLogger } from 'nestjs-pino';
import { EmailService } from './email.service';

const mockCreateTransport = jest.fn();

jest.mock('nodemailer', () => ({
  createTransport: (...args: unknown[]): unknown =>
    mockCreateTransport(...args),
}));

const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/test-deploy/exec';
const SECRET = 's'.repeat(40);

const APPS_SCRIPT_ENV = {
  EMAIL_PROVIDER: 'apps_script',
  APPS_SCRIPT_MAIL_URL: APPS_SCRIPT_URL,
  APPS_SCRIPT_MAIL_SECRET: SECRET,
};

async function createService(env: Record<string, string>) {
  const logger = { setContext: jest.fn(), info: jest.fn(), error: jest.fn() };
  const module = await Test.createTestingModule({
    providers: [
      EmailService,
      {
        provide: ConfigService,
        useValue: { get: jest.fn((key: string) => env[key]) },
      },
      { provide: PinoLogger, useValue: logger },
    ],
  }).compile();
  return { service: module.get(EmailService), logger };
}

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  } as unknown as Response;
}

type FetchSpy = jest.SpiedFunction<typeof fetch>;

function sentPayload(fetchMock: FetchSpy, call = 0): unknown {
  const init = fetchMock.mock.calls[call][1];
  return JSON.parse(init?.body as string) as unknown;
}

describe('EmailService', () => {
  let fetchMock: FetchSpy;

  beforeEach(() => {
    mockCreateTransport.mockReset();
    mockCreateTransport.mockReturnValue({
      verify: jest.fn().mockResolvedValue(true),
      sendMail: jest.fn().mockResolvedValue({ messageId: 'smtp-1' }),
    });
    fetchMock = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    fetchMock.mockRestore();
  });

  it('mặc định gửi qua Gmail SMTP và không gọi Apps Script', async () => {
    const { service } = await createService({
      SMTP_USER: 'sender@gmail.com',
      SMTP_PASS: 'app-password',
      SMTP_FROM: 'sender@gmail.com',
    });

    await expect(
      service.sendEmail({
        to: 'a@example.com',
        subject: 'S',
        html: '<p>x</p>',
      }),
    ).resolves.toBe(true);
    expect(mockCreateTransport).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  describe('EMAIL_PROVIDER=apps_script', () => {
    it('không tạo SMTP transporter và POST JSON kèm secret tới Web App', async () => {
      fetchMock.mockResolvedValue(
        jsonResponse(200, { ok: true, remaining: 99 }),
      );
      const { service } = await createService(APPS_SCRIPT_ENV);

      const sent = await service.sendEmail({
        to: 'a@example.com',
        subject: 'Xác thực email',
        html: '<p>Xin chào</p>',
      });

      expect(sent).toBe(true);
      expect(mockCreateTransport).not.toHaveBeenCalled();
      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe(APPS_SCRIPT_URL);
      expect(init.method).toBe('POST');
      expect(init.redirect).toBe('follow');
      expect(sentPayload(fetchMock)).toEqual({
        secret: SECRET,
        to: 'a@example.com',
        subject: 'Xác thực email',
        html: '<p>Xin chào</p>',
        text: '',
        name: 'Servigo',
      });
    });

    it('gửi mỗi người nhận một request', async () => {
      fetchMock.mockResolvedValue(jsonResponse(200, { ok: true }));
      const { service } = await createService(APPS_SCRIPT_ENV);

      const sent = await service.sendEmail({
        to: ['a@example.com', 'b@example.com'],
        subject: 'S',
        text: 't',
      });

      expect(sent).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(sentPayload(fetchMock, 1)).toMatchObject({ to: 'b@example.com' });
    });

    it('script từ chối thì trả false, log không chứa secret', async () => {
      fetchMock.mockResolvedValue(
        jsonResponse(200, { ok: false, error: 'unauthorized' }),
      );
      const { service, logger } = await createService(APPS_SCRIPT_ENV);

      await expect(
        service.sendEmail({ to: 'a@example.com', subject: 'S', text: 't' }),
      ).resolves.toBe(false);
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({
          msg: 'email.sentFailed',
          error: 'unauthorized',
        }),
      );
      expect(JSON.stringify(logger.error.mock.calls)).not.toContain(SECRET);
    });

    it('trang lỗi HTML của Google (không phải JSON) tính là gửi lỗi', async () => {
      const htmlPage = {
        ok: true,
        status: 200,
        json: () => Promise.reject(new SyntaxError('Unexpected token <')),
      };
      fetchMock.mockResolvedValue(htmlPage as unknown as Response);
      const { service, logger } = await createService(APPS_SCRIPT_ENV);

      await expect(
        service.sendEmail({ to: 'a@example.com', subject: 'S', text: 't' }),
      ).resolves.toBe(false);
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ error: 'invalid_response' }),
      );
    });

    it('lỗi mạng hoặc quá thời gian thì trả false', async () => {
      fetchMock.mockRejectedValue(new Error('The operation was aborted'));
      const { service } = await createService(APPS_SCRIPT_ENV);

      await expect(
        service.sendEmail({ to: 'a@example.com', subject: 'S', text: 't' }),
      ).resolves.toBe(false);
    });
  });
});

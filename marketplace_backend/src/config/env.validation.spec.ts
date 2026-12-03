import { validateEnv } from './env.validation';

const SECRET_32 = 'x'.repeat(32);

const BASE_ENV: Record<string, string> = {
  CLIENT_URL: 'http://localhost:3000',
  DB_HOST: 'localhost',
  DB_PORT: '5432',
  DB_USERNAME: 'postgres',
  DB_PASSWORD: 'postgres',
  DB_NAME: 'marketplace',
  BETTER_AUTH_SECRET: SECRET_32,
  INTERNAL_API_SECRET: SECRET_32,
  SUPABASE_URL: 'https://project.supabase.co',
  SUPABASE_SECRET_KEY: 'secret-key',
  SUPABASE_BUCKET_NAME: 'avatars',
};

const SMTP_ENV = {
  SMTP_USER: 'sender@gmail.com',
  SMTP_PASS: 'app-password',
  SMTP_FROM: 'sender@gmail.com',
};

const APPS_SCRIPT_ENV = {
  EMAIL_PROVIDER: 'apps_script',
  APPS_SCRIPT_MAIL_URL: 'https://script.google.com/macros/s/abc/exec',
  APPS_SCRIPT_MAIL_SECRET: SECRET_32,
};

describe('validateEnv', () => {
  it('mặc định dùng SMTP, không bật SSL và không tự chạy migration', () => {
    const env = validateEnv({ ...BASE_ENV, ...SMTP_ENV });

    expect(env.EMAIL_PROVIDER).toBe('smtp');
    expect(env.DB_SSL).toBe(false);
    expect(env.DB_RUN_MIGRATIONS).toBe(false);
  });

  it('SMTP thiếu tài khoản thì báo rõ biến còn thiếu', () => {
    expect(() =>
      validateEnv({ ...BASE_ENV, SMTP_FROM: 'a@gmail.com' }),
    ).toThrow(/SMTP_USER : Bắt buộc khi EMAIL_PROVIDER=smtp/);
  });

  it('Apps Script không cần biến SMTP', () => {
    const env = validateEnv({ ...BASE_ENV, ...APPS_SCRIPT_ENV, SMTP_USER: '' });

    expect(env.EMAIL_PROVIDER).toBe('apps_script');
    expect(env.SMTP_USER).toBeUndefined();
  });

  it('Apps Script thiếu URL hoặc secret thì báo lỗi', () => {
    expect(() =>
      validateEnv({ ...BASE_ENV, EMAIL_PROVIDER: 'apps_script' }),
    ).toThrow(/APPS_SCRIPT_MAIL_URL[\s\S]*APPS_SCRIPT_MAIL_SECRET/);
  });

  it.each([
    ['không phải Google', 'https://evil.example/macros/s/abc/exec'],
    ['http thường', 'http://script.google.com/macros/s/abc/exec'],
  ])('từ chối URL Apps Script %s', (_, url) => {
    expect(() =>
      validateEnv({
        ...BASE_ENV,
        ...APPS_SCRIPT_ENV,
        APPS_SCRIPT_MAIL_URL: url,
      }),
    ).toThrow(/APPS_SCRIPT_MAIL_URL/);
  });

  it('secret Apps Script ngắn hơn 32 ký tự thì báo lỗi', () => {
    expect(() =>
      validateEnv({
        ...BASE_ENV,
        ...APPS_SCRIPT_ENV,
        APPS_SCRIPT_MAIL_SECRET: 'short',
      }),
    ).toThrow(/APPS_SCRIPT_MAIL_SECRET/);
  });

  it.each([
    ['true', true],
    ['TRUE', true],
    [' true ', true],
    ['false', false],
    ['', false],
  ])('DB_SSL và DB_RUN_MIGRATIONS đọc "%s" thành %s', (raw, expected) => {
    const env = validateEnv({
      ...BASE_ENV,
      ...SMTP_ENV,
      DB_SSL: raw,
      DB_RUN_MIGRATIONS: raw,
    });

    expect(env.DB_SSL).toBe(expected);
    expect(env.DB_RUN_MIGRATIONS).toBe(expected);
  });

  it('cờ viết sai thì báo lỗi thay vì âm thầm coi là false', () => {
    expect(() =>
      validateEnv({ ...BASE_ENV, ...SMTP_ENV, DB_SSL: 'yes' }),
    ).toThrow(/DB_SSL/);
  });
});

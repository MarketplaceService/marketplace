import { buildPgSsl } from './pg-ssl';

describe('buildPgSsl', () => {
  it.each([undefined, '', 'false', 'no'])(
    'không bật SSL khi DB_SSL=%s',
    (flag) => {
      expect(buildPgSsl(flag, undefined)).toBe(false);
    },
  );

  it('bật SSL nhưng không kiểm chứng chỉ khi chưa có CA', () => {
    expect(buildPgSsl('true', undefined)).toEqual({
      rejectUnauthorized: false,
    });
    expect(buildPgSsl(' TRUE ', '  ')).toEqual({ rejectUnauthorized: false });
  });

  it('có CA thì kiểm chứng chỉ, đổi \\n thành xuống dòng thật', () => {
    const ssl = buildPgSsl(
      'true',
      '-----BEGIN CERTIFICATE-----\\nABC\\n-----END CERTIFICATE-----',
    );

    expect(ssl).toEqual({
      ca: '-----BEGIN CERTIFICATE-----\nABC\n-----END CERTIFICATE-----',
      rejectUnauthorized: true,
    });
  });
});

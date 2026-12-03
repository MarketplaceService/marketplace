import { extractSessionTokenFromHeaders } from './request-session.ulti';
import { socketAuthHeaders } from './socket-auth';

const COOKIE = 'better-auth.session_token=cookie-token.signature';

describe('socketAuthHeaders', () => {
  it('đổi auth.token thành header Bearer và giữ các header khác', () => {
    const headers = socketAuthHeaders({
      headers: { cookie: COOKIE, origin: 'https://servigo.vercel.app' },
      auth: { token: ' session-token ' },
    });

    expect(headers.authorization).toBe('Bearer session-token');
    expect(headers.origin).toBe('https://servigo.vercel.app');
    expect(extractSessionTokenFromHeaders(headers)).toBe('session-token');
  });

  it('không có token thì dùng cookie như trước', () => {
    const original = { cookie: COOKIE };

    const headers = socketAuthHeaders({ headers: original, auth: {} });

    expect(headers).toBe(original);
    expect(extractSessionTokenFromHeaders(headers)).toBe('cookie-token');
  });

  it.each([
    ['chuỗi rỗng', ''],
    ['khoảng trắng', '   '],
    ['không phải chuỗi', 123],
    ['null', null],
  ])('bỏ qua token là %s', (_, token) => {
    const original = { cookie: COOKIE };

    expect(socketAuthHeaders({ headers: original, auth: { token } })).toBe(
      original,
    );
  });

  it('token trong auth thắng header authorization có sẵn', () => {
    const headers = socketAuthHeaders({
      headers: { authorization: 'Bearer old-token' },
      auth: { token: 'new-token' },
    });

    expect(extractSessionTokenFromHeaders(headers)).toBe('new-token');
  });
});

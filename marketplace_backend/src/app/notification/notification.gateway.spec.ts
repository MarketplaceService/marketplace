import { PinoLogger } from 'nestjs-pino';
import { SessionAuthService } from 'src/app/auth/session-auth/session-auth.service';
import { UserRole } from 'src/shared/types/user-role.enum';
import { NotificationRealtimePublisher } from './notification-realtime.publisher';
import { NotificationGateway } from './notification.gateway';

describe('NotificationGateway (S28.4)', () => {
  const USER_ID = '01950000-0000-7000-8000-000000000001';

  let sessionAuthService: { resolveAuthenticatedUser: jest.Mock };
  let realtimePublisher: { attachServer: jest.Mock };
  let logger: { setContext: jest.Mock; warn: jest.Mock };
  let gateway: NotificationGateway;

  beforeEach(() => {
    sessionAuthService = {
      resolveAuthenticatedUser: jest.fn(),
    };
    realtimePublisher = {
      attachServer: jest.fn(),
    };
    logger = {
      setContext: jest.fn(),
      warn: jest.fn(),
    };

    gateway = new NotificationGateway(
      sessionAuthService as unknown as SessionAuthService,
      realtimePublisher as unknown as NotificationRealtimePublisher,
      logger as unknown as PinoLogger,
    );
  });

  it('từ chối và ngắt kết nối khi thiếu session hoặc là tài khoản ẩn danh', async () => {
    sessionAuthService.resolveAuthenticatedUser.mockResolvedValueOnce(null);
    const client = {
      handshake: { headers: {} },
      data: {},
      emit: jest.fn(),
      disconnect: jest.fn(),
      join: jest.fn(),
    };

    await gateway.handleConnection(client as never);
    expect(client.emit).toHaveBeenCalledWith(
      'notification:error',
      expect.objectContaining({ status: 401 }),
    );
    expect(client.disconnect).toHaveBeenCalledWith(true);
    expect(client.join).not.toHaveBeenCalled();
  });

  it('cho phép CUSTOMER, PROVIDER, ADMIN hợp lệ join vào room cá nhân theo userId', async () => {
    for (const role of [UserRole.CUSTOMER, UserRole.PROVIDER, UserRole.ADMIN]) {
      sessionAuthService.resolveAuthenticatedUser.mockResolvedValueOnce({
        id: USER_ID,
        role,
        isAnonymous: false,
      });

      const client = {
        handshake: { headers: { cookie: 'better-auth.session_token=abc' } },
        data: {},
        emit: jest.fn(),
        disconnect: jest.fn(),
        join: jest.fn().mockResolvedValue(undefined),
      };

      await gateway.handleConnection(client as never);
      expect(client.join).toHaveBeenCalledWith(`notification_user_${USER_ID}`);
      expect(client.disconnect).not.toHaveBeenCalled();
    }
  });
});

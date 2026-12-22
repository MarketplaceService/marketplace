import { PinoLogger } from 'nestjs-pino';
import type { Server, Socket } from 'socket.io';
import { SessionAuthService } from 'src/app/auth/session-auth/session-auth.service';
import { ProviderProfile } from 'src/app/provider/entities/provider-profile.entity';
import { UserRole } from 'src/shared/types/user-role.enum';
import { VerificationStatus } from 'src/shared/types/verification-status.enum';
import { IsNull, Repository } from 'typeorm';
import { RealtimeGateway } from './realtime.gateway';
import { RealtimePublisher } from './realtime.publisher';
import {
  REALTIME_ADMIN_OPS_ROOM,
  realtimeProviderSlotsRoom,
  realtimeUserRoom,
} from './realtime.types';

const VALID_PROVIDER_ID = '01950000-0000-7000-8000-000000000001';

function createMockSocket() {
  return {
    id: 'sock-1',
    handshake: { headers: {}, auth: {} },
    data: {} as Record<string, unknown>,
    join: jest.fn().mockResolvedValue(undefined),
    leave: jest.fn().mockResolvedValue(undefined),
    emit: jest.fn(),
    disconnect: jest.fn(),
  } as unknown as Socket & {
    join: jest.Mock;
    leave: jest.Mock;
    emit: jest.Mock;
    disconnect: jest.Mock;
    data: Record<string, unknown>;
  };
}

describe('RealtimeGateway', () => {
  let gateway: RealtimeGateway;
  let sessionAuthService: { resolveAuthenticatedUser: jest.Mock };
  let realtimePublisher: { attachServer: jest.Mock };
  let providerRepo: { exists: jest.Mock };
  let logger: { setContext: jest.Mock; warn: jest.Mock };

  beforeEach(() => {
    sessionAuthService = { resolveAuthenticatedUser: jest.fn() };
    realtimePublisher = { attachServer: jest.fn() };
    providerRepo = { exists: jest.fn() };
    logger = { setContext: jest.fn(), warn: jest.fn() };

    gateway = new RealtimeGateway(
      sessionAuthService as unknown as SessionAuthService,
      realtimePublisher as unknown as RealtimePublisher,
      providerRepo as unknown as Repository<ProviderProfile>,
      logger as unknown as PinoLogger,
    );
  });

  it('gắn server vào publisher khi afterInit', () => {
    const server = {} as Server;
    gateway.afterInit(server);
    expect(realtimePublisher.attachServer).toHaveBeenCalledWith(server);
  });

  it('customer đã đăng nhập chỉ vào room user, không vào room admin', async () => {
    const client = createMockSocket();
    sessionAuthService.resolveAuthenticatedUser.mockResolvedValue({
      id: 'user-customer',
      role: UserRole.CUSTOMER,
      isAnonymous: false,
    });

    await gateway.handleConnection(client);

    expect(client.join).toHaveBeenCalledTimes(1);
    expect(client.join).toHaveBeenCalledWith(realtimeUserRoom('user-customer'));
    expect(client.join).not.toHaveBeenCalledWith(REALTIME_ADMIN_OPS_ROOM);
  });

  it('admin vào cả room user và room admin:ops', async () => {
    const client = createMockSocket();
    sessionAuthService.resolveAuthenticatedUser.mockResolvedValue({
      id: 'user-admin',
      role: UserRole.ADMIN,
      isAnonymous: false,
    });

    await gateway.handleConnection(client);

    expect(client.join).toHaveBeenCalledWith(realtimeUserRoom('user-admin'));
    expect(client.join).toHaveBeenCalledWith(REALTIME_ADMIN_OPS_ROOM);
  });

  it('khách ẩn danh hoặc chưa đăng nhập không vào bất kỳ room riêng tư nào nhưng vẫn giữ kết nối public', async () => {
    const client = createMockSocket();
    sessionAuthService.resolveAuthenticatedUser.mockResolvedValue({
      id: 'anon-1',
      role: UserRole.CUSTOMER,
      isAnonymous: true,
    });

    await gateway.handleConnection(client);

    expect(client.join).not.toHaveBeenCalled();
    expect(client.disconnect).not.toHaveBeenCalled();
    expect(client.data.user).toBeNull();
  });

  it('cho phép khách vãng lai subscribe lịch trống của thợ đã duyệt và chặn thợ chưa duyệt', async () => {
    const client = createMockSocket();
    sessionAuthService.resolveAuthenticatedUser.mockResolvedValue(null);
    await gateway.handleConnection(client);

    const invalidResp = await gateway.handleSubscribeSlots(client, {
      providerId: 'not-a-uuid',
    });
    expect(invalidResp).toMatchObject({ ok: false, status: 400 });

    providerRepo.exists.mockResolvedValueOnce(false);
    const missingResp = await gateway.handleSubscribeSlots(client, {
      providerId: VALID_PROVIDER_ID,
    });
    expect(missingResp).toMatchObject({ ok: false, status: 404 });
    expect(providerRepo.exists).toHaveBeenCalledWith({
      where: {
        id: VALID_PROVIDER_ID,
        verificationStatus: VerificationStatus.APPROVED,
        user: { deletedAt: IsNull() },
      },
    });

    providerRepo.exists.mockResolvedValueOnce(true);
    const okResp = await gateway.handleSubscribeSlots(client, {
      providerId: VALID_PROVIDER_ID,
    });
    expect(okResp).toEqual({ ok: true, providerId: VALID_PROVIDER_ID });
    expect(client.join).toHaveBeenCalledWith(
      realtimeProviderSlotsRoom(VALID_PROVIDER_ID),
    );

    const unsubResp = await gateway.handleUnsubscribeSlots(client, {
      providerId: VALID_PROVIDER_ID,
    });
    expect(unsubResp).toEqual({ ok: true, providerId: VALID_PROVIDER_ID });
    expect(client.leave).toHaveBeenCalledWith(
      realtimeProviderSlotsRoom(VALID_PROVIDER_ID),
    );
  });
});

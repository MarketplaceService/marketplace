import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { isUUID } from 'class-validator';
import { PinoLogger } from 'nestjs-pino';
import type { Server, Socket } from 'socket.io';
import { SessionAuthService } from 'src/app/auth/session-auth/session-auth.service';
import { ProviderProfile } from 'src/app/provider/entities/provider-profile.entity';
import { User } from 'src/app/user/entities/user.entity';
import { UserRole } from 'src/shared/types/user-role.enum';
import { VerificationStatus } from 'src/shared/types/verification-status.enum';
import { socketAuthHeaders } from 'src/shared/utils/socket-auth';
import { IsNull, Repository } from 'typeorm';
import { RealtimePublisher } from './realtime.publisher';
import {
  REALTIME_ADMIN_OPS_ROOM,
  REALTIME_EVENTS,
  REALTIME_NAMESPACE,
  realtimeProviderSlotsRoom,
  realtimeUserRoom,
} from './realtime.types';

const ALLOWED_REALTIME_ROLES = new Set<UserRole>([
  UserRole.CUSTOMER,
  UserRole.PROVIDER,
  UserRole.ADMIN,
]);

const MAX_SLOT_ROOMS_PER_SOCKET = 8;

interface RealtimeSocket extends Socket {
  data: {
    user?: User | null;
    slotSubscriptions?: Set<string>;
  };
}

interface SlotSubscriptionPayload {
  providerId?: string;
}

@Injectable()
@WebSocketGateway({ namespace: REALTIME_NAMESPACE })
export class RealtimeGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  constructor(
    private readonly sessionAuthService: SessionAuthService,
    private readonly realtimePublisher: RealtimePublisher,
    @InjectRepository(ProviderProfile)
    private readonly providerRepo: Repository<ProviderProfile>,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(RealtimeGateway.name);
  }

  afterInit(server: Server) {
    this.realtimePublisher.attachServer(server);
  }

  async handleConnection(client: RealtimeSocket) {
    client.data.slotSubscriptions = new Set<string>();

    try {
      const user = await this.sessionAuthService.resolveAuthenticatedUser(
        socketAuthHeaders(client.handshake),
      );

      if (
        user &&
        !user.isAnonymous &&
        ALLOWED_REALTIME_ROLES.has(user.role)
      ) {
        client.data.user = user;
        await client.join(realtimeUserRoom(user.id));

        if (user.role === UserRole.ADMIN) {
          await client.join(REALTIME_ADMIN_OPS_ROOM);
        }
        return;
      }

      // Khách chưa đăng nhập hoặc phiên ẩn danh chỉ được dùng kênh lịch trống công khai.
      client.data.user = null;
    } catch (error: unknown) {
      this.logger.warn({
        msg: 'realtime.socket.auth_failed',
        error:
          error instanceof Error
            ? error.message
            : typeof error === 'string'
              ? error
              : 'Unknown error',
      });
      client.data.user = null;
    }
  }

  handleDisconnect(client: RealtimeSocket) {
    client.data.slotSubscriptions?.clear();
  }

  @SubscribeMessage(REALTIME_EVENTS.SUBSCRIBE_SLOTS)
  async handleSubscribeSlots(
    @ConnectedSocket() client: RealtimeSocket,
    @MessageBody() body: SlotSubscriptionPayload,
  ) {
    const providerId =
      typeof body?.providerId === 'string' ? body.providerId.trim() : '';

    if (!isUUID(providerId)) {
      return {
        ok: false,
        status: 400,
        message: 'Mã thợ không hợp lệ',
      };
    }

    const subscriptions =
      client.data.slotSubscriptions ??
      (client.data.slotSubscriptions = new Set<string>());

    if (subscriptions.has(providerId)) {
      return { ok: true, providerId };
    }

    if (subscriptions.size >= MAX_SLOT_ROOMS_PER_SOCKET) {
      return {
        ok: false,
        status: 429,
        message: 'Đã vượt quá giới hạn theo dõi lịch trống đồng thời',
      };
    }

    const exists = await this.providerRepo.exists({
      where: {
        id: providerId,
        verificationStatus: VerificationStatus.APPROVED,
        user: { deletedAt: IsNull() },
      },
    });

    if (!exists) {
      return {
        ok: false,
        status: 404,
        message: 'Không tìm thấy thợ hợp lệ để theo dõi lịch trống',
      };
    }

    await client.join(realtimeProviderSlotsRoom(providerId));
    subscriptions.add(providerId);
    return { ok: true, providerId };
  }

  @SubscribeMessage(REALTIME_EVENTS.UNSUBSCRIBE_SLOTS)
  async handleUnsubscribeSlots(
    @ConnectedSocket() client: RealtimeSocket,
    @MessageBody() body: SlotSubscriptionPayload,
  ) {
    const providerId =
      typeof body?.providerId === 'string' ? body.providerId.trim() : '';

    if (!isUUID(providerId)) {
      return { ok: false, status: 400 };
    }

    await client.leave(realtimeProviderSlotsRoom(providerId));
    client.data.slotSubscriptions?.delete(providerId);
    return { ok: true, providerId };
  }
}

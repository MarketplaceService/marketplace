import { Injectable } from '@nestjs/common';
import {
  OnGatewayConnection,
  OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { PinoLogger } from 'nestjs-pino';
import type { Server, Socket } from 'socket.io';
import { SessionAuthService } from 'src/app/auth/session-auth/session-auth.service';
import { User } from 'src/app/user/entities/user.entity';
import { UserRole } from 'src/shared/types/user-role.enum';
import { socketAuthHeaders } from 'src/shared/utils/socket-auth';
import {
  NotificationRealtimePublisher,
  notificationUserRoom,
} from './notification-realtime.publisher';

const ALLOWED_NOTIFICATION_ROLES = new Set<UserRole>([
  UserRole.CUSTOMER,
  UserRole.PROVIDER,
  UserRole.ADMIN,
]);

interface AuthenticatedSocket extends Socket {
  data: {
    user?: User;
  };
}

@Injectable()
@WebSocketGateway({ namespace: '/notifications' })
export class NotificationGateway implements OnGatewayInit, OnGatewayConnection {
  @WebSocketServer()
  server: Server;

  constructor(
    private readonly sessionAuthService: SessionAuthService,
    private readonly realtimePublisher: NotificationRealtimePublisher,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(NotificationGateway.name);
  }

  afterInit(server: Server) {
    this.realtimePublisher.attachServer(server);
  }

  async handleConnection(client: AuthenticatedSocket) {
    try {
      const user = await this.sessionAuthService.resolveAuthenticatedUser(
        socketAuthHeaders(client.handshake),
      );

      if (
        !user ||
        user.isAnonymous ||
        !ALLOWED_NOTIFICATION_ROLES.has(user.role)
      ) {
        client.emit('notification:error', {
          status: 401,
          message: 'Bạn cần đăng nhập để nhận thông báo realtime',
        });
        client.disconnect(true);
        return;
      }

      client.data.user = user;
      await client.join(notificationUserRoom(user.id));
    } catch (error: unknown) {
      this.logger.warn({
        msg: 'notification.socket.auth_failed',
        error:
          error instanceof Error
            ? error.message
            : typeof error === 'string'
              ? error
              : 'Unknown error',
      });
      client.disconnect(true);
    }
  }
}

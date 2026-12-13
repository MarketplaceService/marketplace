import { HttpException, Injectable } from '@nestjs/common';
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
import { PinoLogger } from 'nestjs-pino';
import type { Server, Socket } from 'socket.io';
import { SessionAuthService } from 'src/app/auth/session-auth/session-auth.service';
import { User } from 'src/app/user/entities/user.entity';
import { UserRole } from 'src/shared/types/user-role.enum';
import { socketAuthHeaders } from 'src/shared/utils/socket-auth';
import {
  ChatRealtimePublisher,
  conversationRoom,
  userRoom,
} from './chat-realtime.publisher';
import { ChatService } from './chat.service';

const ALLOWED_CHAT_ROLES = new Set<UserRole>([
  UserRole.CUSTOMER,
  UserRole.PROVIDER,
]);

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface AuthenticatedSocket extends Socket {
  data: {
    user?: User;
  };
}

function toSocketError(error: unknown): { status: number; message: string } {
  if (error instanceof HttpException) {
    const res = error.getResponse();
    const msg =
      typeof res === 'string'
        ? res
        : typeof (res as { message?: unknown })?.message === 'string'
          ? (res as { message: string }).message
          : error.message;
    return { status: error.getStatus(), message: msg };
  }
  return { status: 500, message: 'Không thể xử lý yêu cầu tin nhắn' };
}

@Injectable()
@WebSocketGateway({ namespace: '/chat' })
export class ChatGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  constructor(
    private readonly sessionAuthService: SessionAuthService,
    private readonly chatService: ChatService,
    private readonly realtimePublisher: ChatRealtimePublisher,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(ChatGateway.name);
  }

  afterInit(server: Server) {
    this.realtimePublisher.attachServer(server);
  }

  async handleConnection(client: AuthenticatedSocket) {
    try {
      const user = await this.sessionAuthService.resolveAuthenticatedUser(
        socketAuthHeaders(client.handshake),
      );

      if (!user || user.isAnonymous || !ALLOWED_CHAT_ROLES.has(user.role)) {
        client.emit('chat:error', {
          status: 401,
          message: 'Bạn cần đăng nhập để sử dụng tính năng nhắn tin',
        });
        client.disconnect(true);
        return;
      }

      client.data.user = user;
      await client.join(userRoom(user.id));

      const becameOnline = this.realtimePublisher.markUserSocketConnected(
        user.id,
        client.id,
      );
      if (becameOnline) {
        const partnerIds = await this.chatService.getChatPartnerUserIds(
          user.id,
        );
        this.realtimePublisher.emitPresenceChange(user.id, true, partnerIds);
      }
    } catch (error: unknown) {
      this.logger.warn({
        msg: 'chat.socket.auth_failed',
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

  async handleDisconnect(client: AuthenticatedSocket) {
    const user = client.data.user;
    if (!user) return;

    const becameOffline = this.realtimePublisher.markUserSocketDisconnected(
      user.id,
      client.id,
    );
    if (!becameOffline) {
      return;
    }

    try {
      const partnerIds = await this.chatService.getChatPartnerUserIds(user.id);
      this.realtimePublisher.emitPresenceChange(user.id, false, partnerIds);
    } catch (error: unknown) {
      this.logger.warn({
        msg: 'chat.presence.disconnect_notify_failed',
        error:
          error instanceof Error
            ? error.message
            : typeof error === 'string'
              ? error
              : 'Unknown error',
      });
    }
  }

  @SubscribeMessage('chat:join')
  async handleJoinConversation(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() body: { conversationId?: string },
  ) {
    const user = client.data.user;
    if (!user) {
      client.disconnect(true);
      return { ok: false, status: 401, message: 'Chưa xác thực' };
    }

    const conversationId = body?.conversationId;
    if (!conversationId || !UUID_REGEX.test(conversationId)) {
      return {
        ok: false,
        status: 400,
        message: 'Mã cuộc trò chuyện không hợp lệ',
      };
    }

    try {
      await this.chatService.assertMembership(user.id, conversationId);
      await client.join(conversationRoom(conversationId));
      return { ok: true, conversationId };
    } catch (error) {
      const err = toSocketError(error);
      client.emit('chat:error', err);
      return { ok: false, ...err };
    }
  }

  @SubscribeMessage('chat:leave')
  async handleLeaveConversation(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() body: { conversationId?: string },
  ) {
    const conversationId = body?.conversationId;
    if (conversationId && UUID_REGEX.test(conversationId)) {
      await client.leave(conversationRoom(conversationId));
    }
    return { ok: true };
  }

  @SubscribeMessage('chat:send_message')
  async handleSendMessage(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody()
    body: {
      conversationId?: string;
      content?: string;
      messageType?: string;
      clientTempId?: string;
    },
  ) {
    const user = client.data.user;
    if (!user) {
      client.disconnect(true);
      return { ok: false, status: 401, message: 'Chưa xác thực' };
    }

    const conversationId = body?.conversationId;
    if (!conversationId || !UUID_REGEX.test(conversationId)) {
      return {
        ok: false,
        status: 400,
        message: 'Mã cuộc trò chuyện không hợp lệ',
      };
    }

    try {
      const message = await this.chatService.sendTextMessage(
        user.id,
        conversationId,
        {
          content: body.content ?? '',
          messageType: body.messageType,
          clientTempId: body.clientTempId,
        },
      );
      return { ok: true, data: message };
    } catch (error) {
      const err = toSocketError(error);
      client.emit('chat:error', err);
      return { ok: false, ...err };
    }
  }

  @SubscribeMessage('chat:mark_read')
  async handleMarkRead(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() body: { conversationId?: string },
  ) {
    const user = client.data.user;
    if (!user) {
      client.disconnect(true);
      return { ok: false, status: 401, message: 'Chưa xác thực' };
    }

    const conversationId = body?.conversationId;
    if (!conversationId || !UUID_REGEX.test(conversationId)) {
      return {
        ok: false,
        status: 400,
        message: 'Mã cuộc trò chuyện không hợp lệ',
      };
    }

    try {
      const result = await this.chatService.markAsRead(user.id, conversationId);
      return { ok: true, data: result };
    } catch (error) {
      const err = toSocketError(error);
      return { ok: false, ...err };
    }
  }
}

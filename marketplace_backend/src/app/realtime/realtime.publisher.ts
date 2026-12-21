import { Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import type { Server } from 'socket.io';
import { v7 as uuidv7 } from 'uuid';
import {
  REALTIME_ADMIN_OPS_ROOM,
  REALTIME_EVENTS,
  type RealtimeDomain,
  type RealtimeEventEnvelope,
  realtimeProviderSlotsRoom,
  realtimeUserRoom,
  vnDatesCoveringRange,
} from './realtime.types';

export interface EmitSlotsUpdatedInput {
  providerId: string;
  providerUserId?: string;
  action: string;
  dates?: string[];
  allDates?: boolean;
}

export interface EmitProviderAvailabilityUpdatedInput {
  providerId: string;
  providerUserId?: string;
  action: string;
  isOnline?: boolean;
}

export interface EmitBookingUpdatedInput {
  bookingId: string;
  customerId: string;
  providerId: string;
  providerUserId: string;
  action: string;
  status: string;
  updatedAt?: Date | string;
  includeAdmin?: boolean;
  /** Truyền vào khi thay đổi đơn làm giữ/khóa/mở lại khung giờ của thợ */
  affectedSlotRange?: {
    startAt: Date;
    endAt: Date;
  };
}

export interface EmitPaymentUpdatedInput {
  paymentId: string;
  bookingId: string;
  customerId: string;
  providerUserId?: string;
  action: string;
  status: string;
  manualReviewRequired?: boolean;
  includeAdmin?: boolean;
}

export interface EmitWalletUpdatedInput {
  providerId: string;
  providerUserId: string;
  action: string;
  includeAdmin?: boolean;
  /** Các khách có đơn COD bị ảnh hưởng hạn mức khi ví thợ đổi (chỉ gửi tín hiệu làm mới, không lộ số dư) */
  affectedCustomerIds?: string[];
}

export interface EmitProviderApprovalUpdatedInput {
  providerId: string;
  userId: string;
  action: string;
  status: string;
}

export interface EmitReportUpdatedInput {
  reportId: string;
  targetType: string;
  status: string;
  action: string;
  bookingId?: string | null;
  reporterId?: string;
  relatedUserIds?: string[];
  includeAdmin?: boolean;
}

export interface EmitRefundUpdatedInput {
  refundId: string;
  bookingId: string;
  customerId: string;
  providerUserId?: string;
  action: string;
  status: string;
  includeAdmin?: boolean;
}

export interface EmitSettlementUpdatedInput {
  settlementId: string;
  bookingId: string;
  providerId: string;
  providerUserId: string;
  action: string;
  includeAdmin?: boolean;
}

@Injectable()
export class RealtimePublisher {
  private server: Server | null = null;

  constructor(private readonly logger: PinoLogger) {
    this.logger.setContext(RealtimePublisher.name);
  }

  attachServer(server: Server) {
    this.server = server;
  }

  private buildEnvelope<TDomain extends RealtimeDomain>(
    domain: TDomain,
    action: string,
    extra: Omit<
      RealtimeEventEnvelope<TDomain>,
      'eventId' | 'domain' | 'action' | 'occurredAt'
    >,
  ): RealtimeEventEnvelope<TDomain> {
    return {
      eventId: uuidv7(),
      domain,
      action,
      occurredAt: new Date().toISOString(),
      ...extra,
    };
  }

  private emitToRooms(
    rooms: Array<string | null | undefined>,
    eventName: string,
    payload: RealtimeEventEnvelope,
  ) {
    if (!this.server) return;

    const uniqueRooms = [
      ...new Set(rooms.filter((room): room is string => Boolean(room))),
    ];
    if (uniqueRooms.length === 0) return;

    try {
      let target = this.server.to(uniqueRooms[0]);
      for (let i = 1; i < uniqueRooms.length; i += 1) {
        target = target.to(uniqueRooms[i]);
      }
      target.emit(eventName, payload);
    } catch (error: unknown) {
      this.logger.warn({
        msg: 'realtime.emit_failed',
        eventName,
        rooms: uniqueRooms,
        error:
          error instanceof Error
            ? error.message
            : typeof error === 'string'
              ? error
              : 'Unknown error',
      });
    }
  }

  /**
   * Kênh lịch trống công khai: tuyệt đối chỉ chứa providerId + danh sách ngày ảnh hưởng,
   * không bao giờ kèm bookingId, customerId hay thông tin cá nhân.
   */
  emitSlotsUpdated(input: EmitSlotsUpdatedInput) {
    const payload = this.buildEnvelope('slots', input.action, {
      providerId: input.providerId,
      dates: input.allDates ? undefined : input.dates,
      allDates: input.allDates ? true : undefined,
    });
    this.emitToRooms(
      [
        realtimeProviderSlotsRoom(input.providerId),
        input.providerUserId ? realtimeUserRoom(input.providerUserId) : null,
      ],
      REALTIME_EVENTS.SLOTS_UPDATED,
      payload,
    );
  }

  emitProviderAvailabilityUpdated(input: EmitProviderAvailabilityUpdatedInput) {
    const payload = this.buildEnvelope('provider_availability', input.action, {
      providerId: input.providerId,
      isOnline: input.isOnline,
    });
    this.emitToRooms(
      [
        realtimeProviderSlotsRoom(input.providerId),
        input.providerUserId ? realtimeUserRoom(input.providerUserId) : null,
      ],
      REALTIME_EVENTS.PROVIDER_AVAILABILITY_UPDATED,
      payload,
    );
  }

  /**
   * Sự kiện cập nhật đơn hàng & nghiệm thu.
   * Thiết kế dùng chung cho cả thao tác người dùng và luồng tự hoàn tất (#166 sau khi tích hợp).
   */
  emitBookingUpdated(input: EmitBookingUpdatedInput) {
    const payload = this.buildEnvelope('booking', input.action, {
      entityId: input.bookingId,
      bookingId: input.bookingId,
      providerId: input.providerId,
      status: input.status,
      updatedAt:
        input.updatedAt instanceof Date
          ? input.updatedAt.toISOString()
          : input.updatedAt,
    });

    this.emitToRooms(
      [
        realtimeUserRoom(input.customerId),
        realtimeUserRoom(input.providerUserId),
        input.includeAdmin !== false ? REALTIME_ADMIN_OPS_ROOM : null,
      ],
      REALTIME_EVENTS.BOOKING_UPDATED,
      payload,
    );

    if (input.affectedSlotRange) {
      const range = vnDatesCoveringRange(
        input.affectedSlotRange.startAt,
        input.affectedSlotRange.endAt,
      );
      this.emitSlotsUpdated({
        providerId: input.providerId,
        action: `booking_${input.action}`,
        dates: range.dates,
        allDates: range.allDates,
      });
    }
  }

  emitPaymentUpdated(input: EmitPaymentUpdatedInput) {
    const payload = this.buildEnvelope('payment', input.action, {
      entityId: input.paymentId,
      bookingId: input.bookingId,
      status: input.status,
      manualReviewRequired: input.manualReviewRequired || undefined,
    });

    this.emitToRooms(
      [
        realtimeUserRoom(input.customerId),
        input.providerUserId ? realtimeUserRoom(input.providerUserId) : null,
        input.includeAdmin ? REALTIME_ADMIN_OPS_ROOM : null,
      ],
      REALTIME_EVENTS.PAYMENT_UPDATED,
      payload,
    );
  }

  emitWalletUpdated(input: EmitWalletUpdatedInput) {
    const payload = this.buildEnvelope('wallet', input.action, {
      entityId: input.providerId,
      providerId: input.providerId,
    });

    this.emitToRooms(
      [
        realtimeUserRoom(input.providerUserId),
        input.includeAdmin !== false ? REALTIME_ADMIN_OPS_ROOM : null,
      ],
      REALTIME_EVENTS.WALLET_UPDATED,
      payload,
    );

    if (input.affectedCustomerIds && input.affectedCustomerIds.length > 0) {
      const customerPayload = this.buildEnvelope('wallet', 'cod_limit_changed', {
        providerId: input.providerId,
      });
      this.emitToRooms(
        input.affectedCustomerIds.map((id) => realtimeUserRoom(id)),
        REALTIME_EVENTS.WALLET_UPDATED,
        customerPayload,
      );
    }
  }

  emitProviderApprovalUpdated(input: EmitProviderApprovalUpdatedInput) {
    const payload = this.buildEnvelope('provider_approval', input.action, {
      entityId: input.providerId,
      providerId: input.providerId,
      status: input.status,
    });

    this.emitToRooms(
      [realtimeUserRoom(input.userId), REALTIME_ADMIN_OPS_ROOM],
      REALTIME_EVENTS.PROVIDER_APPROVAL_UPDATED,
      payload,
    );
  }

  /**
   * Payload tối giản: không bao giờ gửi resolutionNote hay resolvedBy qua socket,
   * đảm bảo người báo cáo / khách / thợ không thể nhận lọt ghi chú nội bộ của Admin.
   */
  emitReportUpdated(input: EmitReportUpdatedInput) {
    const basePayload = this.buildEnvelope('report', input.action, {
      entityId: input.reportId,
      bookingId: input.bookingId ?? undefined,
      targetType: input.targetType,
      status: input.status,
    });

    const targetRooms: Array<string | null | undefined> = [
      input.includeAdmin !== false ? REALTIME_ADMIN_OPS_ROOM : null,
      input.reporterId ? realtimeUserRoom(input.reporterId) : null,
      ...(input.relatedUserIds ?? []).map((id) => realtimeUserRoom(id)),
    ];

    this.emitToRooms(targetRooms, REALTIME_EVENTS.REPORT_UPDATED, basePayload);
  }

  emitRefundUpdated(input: EmitRefundUpdatedInput) {
    const payload = this.buildEnvelope('refund', input.action, {
      entityId: input.refundId,
      bookingId: input.bookingId,
      status: input.status,
    });

    this.emitToRooms(
      [
        realtimeUserRoom(input.customerId),
        input.providerUserId ? realtimeUserRoom(input.providerUserId) : null,
        input.includeAdmin !== false ? REALTIME_ADMIN_OPS_ROOM : null,
      ],
      REALTIME_EVENTS.REFUND_UPDATED,
      payload,
    );
  }

  emitSettlementUpdated(input: EmitSettlementUpdatedInput) {
    const payload = this.buildEnvelope('settlement', input.action, {
      entityId: input.settlementId,
      bookingId: input.bookingId,
      providerId: input.providerId,
    });

    this.emitToRooms(
      [
        realtimeUserRoom(input.providerUserId),
        input.includeAdmin !== false ? REALTIME_ADMIN_OPS_ROOM : null,
      ],
      REALTIME_EVENTS.SETTLEMENT_UPDATED,
      payload,
    );
  }
}

import { PinoLogger } from 'nestjs-pino';
import type { Server } from 'socket.io';
import { RealtimePublisher } from './realtime.publisher';
import {
  REALTIME_ADMIN_OPS_ROOM,
  REALTIME_EVENTS,
  realtimeProviderSlotsRoom,
  realtimeUserRoom,
  vnDatesCoveringRange,
} from './realtime.types';

describe('RealtimePublisher', () => {
  let publisher: RealtimePublisher;
  let emitted: Array<{ rooms: string[]; event: string; payload: unknown }>;
  let logger: { setContext: jest.Mock; warn: jest.Mock };

  beforeEach(() => {
    emitted = [];
    logger = { setContext: jest.fn(), warn: jest.fn() };
    publisher = new RealtimePublisher(logger as unknown as PinoLogger);

    const createBroadcaster = (rooms: string[]) => ({
      to: (room: string) => createBroadcaster([...rooms, room]),
      emit: (event: string, payload: unknown) => {
        emitted.push({ rooms, event, payload });
      },
    });

    const server = {
      to: (room: string) => createBroadcaster([room]),
    } as unknown as Server;

    publisher.attachServer(server);
  });

  it('emitBookingUpdated gửi đúng đối tượng và tách riêng payload lịch trống không lộ PII', () => {
    publisher.emitBookingUpdated({
      bookingId: 'bk-1',
      customerId: 'cust-1',
      providerId: 'prov-1',
      providerUserId: 'prov-user-1',
      action: 'created',
      status: 'PENDING',
      affectedSlotRange: {
        startAt: new Date('2026-12-22T02:00:00Z'), // 09:00 VN
        endAt: new Date('2026-12-22T03:00:00Z'), // 10:00 VN
      },
    });

    expect(emitted).toHaveLength(2);
    expect(emitted[0].event).toBe(REALTIME_EVENTS.BOOKING_UPDATED);
    expect(emitted[0].rooms).toEqual([
      realtimeUserRoom('cust-1'),
      realtimeUserRoom('prov-user-1'),
      REALTIME_ADMIN_OPS_ROOM,
    ]);
    expect(emitted[0].payload).toMatchObject({
      domain: 'booking',
      action: 'created',
      bookingId: 'bk-1',
      providerId: 'prov-1',
      status: 'PENDING',
    });

    // Kênh slots chỉ có providerId + dates, tuyệt đối không có bookingId / customerId
    expect(emitted[1].event).toBe(REALTIME_EVENTS.SLOTS_UPDATED);
    expect(emitted[1].rooms).toEqual([realtimeProviderSlotsRoom('prov-1')]);
    const slotPayload = emitted[1].payload as Record<string, unknown>;
    expect(slotPayload).toMatchObject({
      domain: 'slots',
      providerId: 'prov-1',
      dates: ['2026-12-22'],
    });
    expect(slotPayload.bookingId).toBeUndefined();
    expect(slotPayload.customerId).toBeUndefined();
  });

  it('emitReportUpdated không bao giờ gửi resolutionNote hay resolvedBy qua socket', () => {
    publisher.emitReportUpdated({
      reportId: 'rep-1',
      targetType: 'BOOKING',
      status: 'RESOLVED',
      action: 'resolved',
      bookingId: 'bk-1',
      reporterId: 'cust-1',
      relatedUserIds: ['prov-user-1'],
      includeAdmin: true,
    });

    expect(emitted).toHaveLength(1);
    const payload = emitted[0].payload as Record<string, unknown>;
    expect(payload).toMatchObject({
      domain: 'report',
      entityId: 'rep-1',
      status: 'RESOLVED',
    });
    expect(payload.resolutionNote).toBeUndefined();
    expect(payload.resolvedBy).toBeUndefined();
  });

  it('vnDatesCoveringRange tính đúng ngày theo giờ Việt Nam và tự chuyển allDates khi quá 31 ngày', () => {
    expect(
      vnDatesCoveringRange(
        new Date('2026-12-22T16:30:00Z'), // 23:30 VN ngày 22
        new Date('2026-12-22T17:30:00Z'), // 00:30 VN ngày 23
      ),
    ).toEqual({ dates: ['2026-12-22', '2026-12-23'] });

    expect(
      vnDatesCoveringRange(
        new Date('2026-01-01T00:00:00Z'),
        new Date('2026-03-01T00:00:00Z'),
      ),
    ).toEqual({ allDates: true });
  });
});

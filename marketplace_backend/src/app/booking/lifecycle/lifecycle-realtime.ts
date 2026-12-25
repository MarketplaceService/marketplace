import { Injectable, Optional } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { RealtimePublisher } from 'src/app/realtime/realtime.publisher';
import { BookingStatus } from 'src/shared/types/booking-status.enum';
import { PaymentStatus } from 'src/shared/types/payment-status.enum';
import { DataSource } from 'typeorm';

const SNAPSHOT_SQL = `
  SELECT b.status, b.updated_at, b.customer_id, b.provider_id, pp.user_id AS provider_user_id,
    b.scheduled_start_at, b.scheduled_end_at,
    concat_ws('|', b.status, extract(epoch FROM b.updated_at),
      (SELECT count(*) || ':' || count(c.resolved_at) FROM booking_case c WHERE c.booking_id=b.id),
      (SELECT string_agg(t.status::text, ',' ORDER BY t.id) FROM report t WHERE t.booking_id=b.id)
    ) AS booking_key,
    concat_ws('|', b.status, b.cash_confirmed_at,
      (SELECT w.state || ':' || w.outstanding FROM wallet_cod w WHERE w.booking_id=b.id),
      (SELECT max(e.id) FROM wallet_entry e WHERE e.booking_id=b.id)
    ) AS wallet_key,
    (SELECT json_agg(json_build_object('id', p.id, 'status', p.status, 'review', p.manual_review_required,
       'key', concat_ws('|', p.status, p.amount, p.manual_review_required, extract(epoch FROM p.updated_at))))
       FROM payment p WHERE p.booking_id=b.id) AS payments,
    (SELECT json_agg(json_build_object('id', r.id, 'status', r.status,
       'key', concat_ws('|', r.status, r.amount)))
       FROM payment_refund r WHERE r.booking_id=b.id) AS refunds
  FROM booking b JOIN provider_profile pp ON pp.id=b.provider_id WHERE b.id=$1`;

interface Item {
  id: string;
  status: string;
  key: string;
  review?: boolean;
}

interface Snapshot {
  status: BookingStatus;
  updated_at: Date;
  customer_id: string;
  provider_id: string;
  provider_user_id: string;
  scheduled_start_at: Date;
  scheduled_end_at: Date;
  booking_key: string;
  wallet_key: string;
  payments: Item[] | null;
  refunds: Item[] | null;
}

export interface BookingWatch {
  /** Phát sự kiện cho những gì đã đổi kể từ lần gọi trước. Gọi sau khi transaction đã commit */
  flush(
    action: string,
    options?: { affectedCustomerIds?: string[] },
  ): Promise<void>;
}

const NO_WATCH: BookingWatch = { flush: () => Promise.resolve() };

/**
 * Phát realtime cho các bước không có người bấm hoặc kéo theo nhiều thay đổi cùng lúc. Trang đang mở
 * không hỏi lại máy chủ khi socket còn kết nối, nên thay đổi không được phát sẽ không hiện ra.
 * So sánh dữ liệu đã commit trước và sau để bước mới thêm về sau không bị quên phát sự kiện.
 */
@Injectable()
export class LifecycleRealtime {
  constructor(
    private readonly dataSource: DataSource,
    private readonly logger: PinoLogger,
    @Optional() private readonly publisher?: RealtimePublisher,
  ) {}

  /** Không ném lỗi: mất tín hiệu làm mới không được làm hỏng nghiệp vụ */
  async watch(bookingId: string): Promise<BookingWatch> {
    const publisher = this.publisher;
    if (!publisher) return NO_WATCH;
    let before = await this.read(bookingId);
    return {
      flush: async (action, options = {}) => {
        const after = await this.read(bookingId);
        if (!before || !after) return;
        const from = before;
        before = after;
        try {
          this.publish(publisher, bookingId, action, from, after, options);
        } catch (error) {
          this.warn(bookingId, error);
        }
      },
    };
  }

  private async read(bookingId: string): Promise<Snapshot | null> {
    try {
      const [row] = await this.dataSource.query<Snapshot[]>(SNAPSHOT_SQL, [
        bookingId,
      ]);
      return row ?? null;
    } catch (error) {
      this.warn(bookingId, error);
      return null;
    }
  }

  private warn(bookingId: string, error: unknown) {
    this.logger.warn({
      msg: 'lifecycle.realtime.failed',
      bookingId,
      error: error instanceof Error ? error.message : 'unknown',
    });
  }

  private publish(
    publisher: RealtimePublisher,
    bookingId: string,
    action: string,
    before: Snapshot,
    after: Snapshot,
    options: { affectedCustomerIds?: string[] },
  ) {
    const parties = {
      customerId: after.customer_id,
      providerUserId: after.provider_user_id,
    };
    const changed = (from: Item[] | null, to: Item[] | null) =>
      (to ?? []).filter(
        (item) =>
          (from ?? []).find((old) => old.id === item.id)?.key !== item.key,
      );

    if (before.booking_key !== after.booking_key) {
      const moved = before.status !== after.status;
      const freesSlot =
        moved &&
        (after.status === BookingStatus.CANCELLED ||
          (after.status === BookingStatus.COMPLETED &&
            after.scheduled_end_at > new Date()));
      publisher.emitBookingUpdated({
        ...parties,
        bookingId,
        providerId: after.provider_id,
        action,
        status: after.status,
        updatedAt: after.updated_at,
        affectedSlotRange: freesSlot
          ? { startAt: after.scheduled_start_at, endAt: after.scheduled_end_at }
          : undefined,
      });
    }
    for (const payment of changed(before.payments, after.payments)) {
      publisher.emitPaymentUpdated({
        ...parties,
        paymentId: payment.id,
        bookingId,
        action,
        status: payment.status,
        manualReviewRequired: payment.review,
        includeAdmin:
          payment.review === true ||
          payment.status === String(PaymentStatus.COMPLETED),
      });
    }
    for (const refund of changed(before.refunds, after.refunds)) {
      publisher.emitRefundUpdated({
        ...parties,
        refundId: refund.id,
        bookingId,
        action,
        status: refund.status,
      });
    }
    if (
      before.wallet_key !== after.wallet_key ||
      options.affectedCustomerIds?.length
    ) {
      publisher.emitWalletUpdated({
        providerId: after.provider_id,
        providerUserId: after.provider_user_id,
        action,
        affectedCustomerIds: options.affectedCustomerIds,
      });
    }
  }
}

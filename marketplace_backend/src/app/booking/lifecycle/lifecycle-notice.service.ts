import { Injectable } from '@nestjs/common';
import { NotificationService } from 'src/app/notification/notification.service';
import {
  type NotificationReferenceType,
  NotificationType,
} from 'src/shared/types/notification-type.enum';
import { toVnDisplay } from 'src/shared/utils/vn-time';
import { DataSource } from 'typeorm';
import {
  enqueueNotice,
  openHoldSql,
  SETTLEABLE_PAYMENT_SQL,
} from './booking-case';
import { HOUR } from './lifecycle-rules';

interface ReminderRow {
  id: string;
  code: string;
  mark: Date;
  customer_id: string;
  provider_user_id: string;
  online_unpaid: boolean;
  cash_unconfirmed: boolean;
}

interface Reminder {
  kind: string;
  /** Cột hạn của bước */
  mark: string;
  where: string;
  /** Nhắc từ lúc này; mặc định tính lùi từ hạn */
  from: string;
  build: (row: ReminderRow) => {
    to: string[] | 'ADMINS';
    title: string;
    body: string;
  }[];
}

const NO_PHOTOS = 'b.acceptance_deadline_at IS NULL';

const REMINDERS: Reminder[] = [
  {
    kind: 'accept',
    mark: 'accept_deadline_at',
    where: `b.status='PENDING'`,
    from: `b.accept_deadline_at - interval '10 minutes'`,
    build: (row) => [
      {
        to: [row.provider_user_id],
        title: `Đơn #${row.code} sắp hết hạn nhận`,
        body: `Hãy nhận hoặc từ chối trước ${toVnDisplay(row.mark)}. Quá hạn, đơn tự hủy vì thợ không phản hồi.`,
      },
    ],
  },
  {
    kind: 'appointment',
    mark: 'start_deadline_at',
    where: `b.status='CONFIRMED'`,
    from: 'b.scheduled_start_at',
    build: (row) => [
      {
        to: [row.provider_user_id],
        title: `Đơn #${row.code} đã đến giờ hẹn`,
        body: row.online_unpaid
          ? `Khách chưa thanh toán online nên chưa thể bắt đầu. Hạn bắt đầu: ${toVnDisplay(row.mark)}.`
          : `Hãy bấm Bắt đầu khi làm việc, chậm nhất ${toVnDisplay(row.mark)}.`,
      },
      {
        to: [row.customer_id],
        title: `Đơn #${row.code} đã đến giờ hẹn`,
        body: row.online_unpaid
          ? `Hãy thanh toán trước ${toVnDisplay(row.mark)} để thợ bắt đầu. Quá hạn, đơn tự hủy.`
          : `Nếu thợ đang làm mà đơn chưa chuyển trạng thái, hãy bấm "Thợ đang làm" trước ${toVnDisplay(row.mark)}.`,
      },
    ],
  },
  {
    kind: 'start',
    mark: 'start_deadline_at',
    where: `b.status='CONFIRMED'`,
    from: `b.start_deadline_at - interval '15 minutes'`,
    build: (row) => [
      {
        to: [row.customer_id, row.provider_user_id],
        title: `Đơn #${row.code} sắp bị hủy`,
        body: row.online_unpaid
          ? `Khách chưa thanh toán đủ. Đơn tự hủy lúc ${toVnDisplay(row.mark)}.`
          : `Chưa có xác nhận bắt đầu công việc. Đơn tự hủy lúc ${toVnDisplay(row.mark)}.`,
      },
    ],
  },
  {
    kind: 'evidence',
    mark: 'evidence_deadline_at',
    where: `b.status='IN_PROGRESS' AND ${NO_PHOTOS}`,
    from: 'b.work_due_at',
    build: (row) => [
      {
        to: [row.provider_user_id],
        title: `Đơn #${row.code} cần bổ sung ảnh nghiệm thu`,
        body: `Hãy nộp đủ ảnh Trước/Sau trước ${toVnDisplay(row.mark)}. Quá hạn, đơn bị đóng và không tính hoàn tất.`,
      },
      {
        to: [row.customer_id],
        title: `Đơn #${row.code} chưa có ảnh nghiệm thu`,
        body: `Bạn có thể xác nhận đã làm xong hoặc gửi khiếu nại trước ${toVnDisplay(row.mark)}.`,
      },
    ],
  },
  {
    kind: 'evidence-last',
    mark: 'evidence_deadline_at',
    where: `b.status='IN_PROGRESS' AND ${NO_PHOTOS}`,
    from: `b.evidence_deadline_at - interval '2 hours'`,
    build: (row) => [
      {
        to: [row.customer_id, row.provider_user_id],
        title: `Đơn #${row.code} sắp bị đóng vì thiếu ảnh`,
        body: `Hạn cuối: ${toVnDisplay(row.mark)}.`,
      },
    ],
  },
  {
    kind: 'acceptance',
    mark: 'acceptance_deadline_at',
    where: `b.status='IN_PROGRESS'`,
    from: `b.acceptance_deadline_at - interval '2 hours'`,
    build: (row) => [
      {
        to: [row.customer_id],
        title: `Đơn #${row.code} sắp tự hoàn tất`,
        body: `Hãy nghiệm thu hoặc gửi khiếu nại trước ${toVnDisplay(row.mark)}.`,
      },
      ...(row.cash_unconfirmed
        ? [
            {
              to: [row.provider_user_id],
              title: `Đơn #${row.code}: hãy xác nhận đã thu tiền`,
              body: `Bạn chưa xác nhận khoản thu trực tiếp. Đơn vẫn tự hoàn tất lúc ${toVnDisplay(row.mark)} và ghi "Tiền mặt chưa được xác nhận".`,
            },
          ]
        : []),
    ],
  },
  {
    kind: 'settlement',
    mark: 'settlement_due_at',
    where: `b.status='COMPLETED' AND ${SETTLEABLE_PAYMENT_SQL}
      AND NOT EXISTS (SELECT 1 FROM provider_settlement s WHERE s.booking_id=b.id)`,
    from: `b.settlement_due_at - interval '24 hours'`,
    build: (row) => [
      {
        to: 'ADMINS',
        title: `Đơn #${row.code} sắp hết hạn quyết toán`,
        body: `Sau ${toVnDisplay(row.mark)}, hệ thống tự ghi nhận quyết toán mô phỏng nếu đơn vẫn đủ điều kiện.`,
      },
    ],
  },
];

@Injectable()
export class LifecycleNoticeService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly notifications: NotificationService,
  ) {}

  /** Nhắc các bên khi cần phản hồi hoặc sắp hết hạn. Đơn đang xác minh không bị nhắc vì đã tạm dừng */
  async remind(now: Date): Promise<void> {
    const manager = this.dataSource.manager;
    for (const reminder of REMINDERS) {
      const mark = `b.${reminder.mark}`;
      const key = `'${reminder.kind}:'||b.id||':'||floor(extract(epoch FROM ${mark}))::bigint`;
      const rows = await manager.query<(ReminderRow & { key: string })[]>(
        `SELECT b.id, b.booking_code AS code, ${mark} AS mark, b.customer_id, pp.user_id AS provider_user_id,
           ${key} AS key,
           NOT EXISTS (SELECT 1 FROM payment p WHERE p.booking_id=b.id AND
             ((p.status='completed' AND NOT p.manual_review_required) OR (p.payment_method='cod' AND p.status='pending')))
             AND EXISTS (SELECT 1 FROM payment p WHERE p.booking_id=b.id) AS online_unpaid,
           b.cash_confirmed_at IS NULL AND (
             EXISTS (SELECT 1 FROM payment p WHERE p.booking_id=b.id AND p.payment_method='cod' AND p.status='pending')
             OR EXISTS (SELECT 1 FROM payment p WHERE p.booking_id=b.id AND p.payment_method='payos'
               AND p.status='completed' AND NOT p.manual_review_required AND p.amount < b.total_price)
           ) AS cash_unconfirmed
         FROM booking b JOIN provider_profile pp ON pp.id=b.provider_id
         WHERE ${reminder.where} AND ${reminder.from} <= $1 AND ${mark} > $1
           AND NOT ${openHoldSql('b.id')}
           AND NOT EXISTS (SELECT 1 FROM lifecycle_notice n WHERE n.event_key=${key})
         LIMIT 200`,
        [now],
      );
      for (const row of rows) {
        await this.dataSource.transaction(async (tx) => {
          for (const message of reminder.build(row)) {
            await enqueueNotice(tx, {
              ...message,
              key: row.key,
              bookingId: row.id,
            });
          }
        });
      }
    }
  }

  /** Hồ sơ quá 48 giờ: báo toàn bộ Admin và nhắc lại mỗi 24 giờ tới khi có kết quả */
  async remindOverdue(now: Date): Promise<void> {
    const rows = await this.dataSource.query<
      {
        kind: string;
        id: string;
        booking_id: string;
        code: string;
        due_at: Date;
      }[]
    >(
      `SELECT x.*, b.booking_code AS code FROM (
         SELECT 'case' AS kind, id, booking_id, due_at FROM booking_case WHERE status='OPEN'
         UNION ALL SELECT 'report', id, booking_id, due_at FROM report
           WHERE booking_id IS NOT NULL AND status IN ('OPEN','REVIEWING')
         UNION ALL SELECT 'refund', id, booking_id, due_at FROM payment_refund WHERE status='requested'
       ) x JOIN booking b ON b.id=x.booking_id
       WHERE x.due_at <= $1 AND NOT EXISTS (SELECT 1 FROM lifecycle_notice n WHERE n.event_key =
         'overdue:'||x.kind||':'||x.id||':'||floor(extract(epoch FROM ($1::timestamptz - x.due_at))/86400)::int)
       ORDER BY x.due_at LIMIT 200`,
      [now],
    );
    const names: Record<string, string> = {
      case: 'Hồ sơ xác minh',
      report: 'Khiếu nại',
      refund: 'Yêu cầu hoàn tiền',
    };
    for (const row of rows) {
      const cycle = Math.floor(
        (now.getTime() - row.due_at.getTime()) / (24 * HOUR),
      );
      await enqueueNotice(this.dataSource.manager, {
        key: `overdue:${row.kind}:${row.id}:${cycle}`,
        to: 'ADMINS',
        bookingId: row.booking_id,
        title: `Quá hạn cần xử lý: đơn #${row.code}`,
        body: `${names[row.kind]} đã quá hạn từ ${toVnDisplay(row.due_at)}. Hệ thống nhắc lại mỗi 24 giờ tới khi có kết quả.`,
      });
    }
  }

  /**
   * Gửi các thông báo đã ghi. Mã thông báo dùng lại mã trong hàng đợi nên gửi lại sau sự cố
   * không tạo bản ghi thứ hai.
   */
  async flush(): Promise<void> {
    const [rows] = await this.dataSource.query<
      [
        {
          id: string;
          user_id: string;
          title: string;
          body: string;
          reference_type: NotificationReferenceType | null;
          reference_id: string | null;
        }[],
        number,
      ]
    >(
      // clock_timestamp: hạn giữ chỗ gửi không phụ thuộc đồng hồ nghiệp vụ
      `UPDATE lifecycle_notice SET claimed_until=clock_timestamp()+interval '2 minutes', attempts=attempts+1
       WHERE id IN (SELECT id FROM lifecycle_notice WHERE sent_at IS NULL AND attempts < 10
         AND (claimed_until IS NULL OR claimed_until < clock_timestamp())
         ORDER BY created_at, id LIMIT 200 FOR UPDATE SKIP LOCKED)
       RETURNING id,user_id,title,body,reference_type,reference_id`,
    );
    for (const row of rows) {
      const sent = await this.notifications.createNotification({
        id: row.id,
        userId: row.user_id,
        title: row.title,
        body: row.body,
        type: NotificationType.BOOKING,
        referenceType: row.reference_type,
        referenceId: row.reference_id,
      });
      if (sent) {
        await this.dataSource.query(
          'UPDATE lifecycle_notice SET sent_at=clock_timestamp() WHERE id=$1',
          [row.id],
        );
      }
    }
  }
}

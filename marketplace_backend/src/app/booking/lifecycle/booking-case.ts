import { toVnDisplay } from 'src/shared/utils/vn-time';
import { BookingStatus } from 'src/shared/types/booking-status.enum';
import { EntityManager } from 'typeorm';
import { v7 as uuidv7 } from 'uuid';
import { BookingStatusHistory } from '../entities/booking-status-history.entity';
import {
  CASE_REASONS,
  CaseCode,
  LifecycleFacts,
  NO_FACTS,
  REVIEW_MS,
} from './lifecycle-rules';

/** Điều kiện SQL: đơn có khiếu nại hoặc hồ sơ xác minh đang mở. `id` là biểu thức mã đơn */
export const openHoldSql = (id: string) => `(
  EXISTS (SELECT 1 FROM booking_case hc WHERE hc.booking_id=${id} AND hc.status='OPEN')
  OR EXISTS (SELECT 1 FROM report hr WHERE hr.booking_id=${id} AND hr.status IN ('OPEN','REVIEWING')))`;

/**
 * Điều kiện SQL: yêu cầu hoàn `r` chặn quyết toán khoản `paymentId`. Hoàn khoản trả trùng đã duyệt
 * không ảnh hưởng tới khoản thu chính của đơn.
 */
export const blockingRefundSql = (bookingId: string, paymentId: string) =>
  `EXISTS (SELECT 1 FROM payment_refund r WHERE r.booking_id=${bookingId} AND (r.status='requested'
    OR (r.status='approved_simulated' AND r.payment_id=${paymentId})))`;

/** Điều kiện SQL: đơn `b` có khoản online đã thu và không vướng yêu cầu hoàn nào */
export const SETTLEABLE_PAYMENT_SQL = `EXISTS (SELECT 1 FROM payment p WHERE p.booking_id=b.id
  AND p.payment_method='payos' AND p.status='completed' AND NOT p.manual_review_required
  AND NOT ${blockingRefundSql('b.id', 'p.id')})`;

export async function hasOpenHold(manager: EntityManager, bookingId: string) {
  const [row] = await manager.query<{ held: boolean }[]>(
    `SELECT ${openHoldSql('$1::uuid')} AS held`,
    [bookingId],
  );
  return row?.held === true;
}

export async function loadLifecycleFacts(
  manager: EntityManager,
  bookingIds: string[],
): Promise<Map<string, LifecycleFacts>> {
  if (bookingIds.length === 0) return new Map();
  const rows = await manager.query<
    {
      id: string;
      hold_due: Date | null;
      codes: string[] | null;
      settled: boolean;
      refund_status: string | null;
      refund_due: Date;
      refund_system: boolean;
    }[]
  >(
    `SELECT b.id, h.hold_due, h.codes,
       EXISTS (SELECT 1 FROM provider_settlement s WHERE s.booking_id=b.id) AS settled,
       r.status AS refund_status, r.due_at AS refund_due, r.requested_by IS NULL AS refund_system
     FROM booking b
     LEFT JOIN LATERAL (
       SELECT min(x.due_at) AS hold_due, array_agg(x.code) AS codes FROM (
         SELECT due_at, code::text FROM booking_case WHERE booking_id=b.id AND status='OPEN'
         UNION ALL
         SELECT due_at, 'REPORT' FROM report WHERE booking_id=b.id AND status IN ('OPEN','REVIEWING')
       ) x
     ) h ON true
     LEFT JOIN LATERAL (
       SELECT status, due_at, requested_by FROM payment_refund WHERE booking_id=b.id AND (status='requested'
         OR (status='approved_simulated' AND NOT (b.status='COMPLETED' AND EXISTS (
           SELECT 1 FROM payment p WHERE p.id=payment_id AND p.manual_review_required))))
       ORDER BY (status='requested') DESC, created_at DESC LIMIT 1
     ) r ON true
     WHERE b.id = ANY($1)`,
    [bookingIds],
  );
  return new Map(
    rows
      .filter((row) => row.id)
      .map((row) => [
        row.id,
        {
          ...NO_FACTS,
          holdDueAt: row.hold_due,
          holdCodes: row.codes ?? [],
          settled: row.settled,
          refund: row.refund_status
            ? {
                status: row.refund_status,
                dueAt: row.refund_due,
                bySystem: row.refund_system,
              }
            : null,
        },
      ]),
  );
}

const CLOSED_STATUSES = [BookingStatus.CANCELLED, BookingStatus.REJECTED];

export interface NoticeInput {
  /** Mỗi người chỉ nhận một thông báo cho một khóa */
  key: string;
  to: string[] | 'ADMINS';
  title: string;
  body: string;
  bookingId: string;
}

/** Ghi thông báo vào hàng đợi trong cùng giao dịch với thay đổi nghiệp vụ */
export async function enqueueNotice(
  manager: EntityManager,
  notice: NoticeInput,
): Promise<void> {
  const users =
    notice.to === 'ADMINS'
      ? (
          await manager.query<{ id: string }[]>(
            `SELECT id FROM "user" WHERE role='admin' AND deleted_at IS NULL`,
          )
        ).map((row) => row.id)
      : [...new Set(notice.to)];
  for (const userId of users) {
    await manager.query(
      `INSERT INTO lifecycle_notice(id,event_key,user_id,title,body,reference_type,reference_id)
       VALUES ($1,$2,$3,$4,$5,'BOOKING',$6) ON CONFLICT (event_key,user_id) DO NOTHING`,
      [
        uuidv7(),
        notice.key,
        userId,
        notice.title.slice(0, 200),
        notice.body,
        notice.bookingId,
      ],
    );
  }
}

export interface HistoryInput {
  bookingId: string;
  oldStatus: BookingStatus | null;
  newStatus: BookingStatus;
  /** null: tác nhân là hệ thống */
  userId: string | null;
  event?: string;
  reason: string;
  deadlineAt?: Date | null;
}

export async function recordHistory(
  manager: EntityManager,
  input: HistoryInput,
): Promise<void> {
  const repo = manager.getRepository(BookingStatusHistory);
  await repo.save(
    repo.create({
      bookingId: input.bookingId,
      oldStatus: input.oldStatus,
      newStatus: input.newStatus,
      changedBy: input.userId,
      actor: input.userId ? 'USER' : 'SYSTEM',
      event: input.event ?? null,
      reason: input.reason,
      deadlineAt: input.deadlineAt ?? null,
    }),
  );
}

export async function bookingParties(
  manager: EntityManager,
  bookingId: string,
) {
  const [row] = await manager.query<
    {
      code: string;
      status: BookingStatus;
      customer_id: string;
      provider_user_id: string;
    }[]
  >(
    `SELECT b.booking_code AS code, b.status, b.customer_id, p.user_id AS provider_user_id
     FROM booking b JOIN provider_profile p ON p.id=b.provider_id WHERE b.id=$1`,
    [bookingId],
  );
  return row;
}

/**
 * Mở hồ sơ xác minh có hạn 48 giờ. Người gọi đã khóa đơn.
 * `once`: khoản có cùng `sourceKey` đã từng được xử lý thì không mở lại.
 */
export async function openCase(
  manager: EntityManager,
  input: {
    bookingId: string;
    code: CaseCode;
    sourceKey?: string;
    once?: boolean;
    detail?: string;
    now: Date;
  },
): Promise<boolean> {
  const reason =
    CASE_REASONS[input.code] + (input.detail ? `. ${input.detail}` : '');
  const dueAt = new Date(input.now.getTime() + REVIEW_MS);
  const [created] = await manager.query<{ id: string }[]>(
    `INSERT INTO booking_case(booking_id,code,source_key,reason,opened_at,due_at)
     SELECT $1,$2::varchar,$3::text,$4,$5,$6
     WHERE NOT ($7 AND EXISTS (SELECT 1 FROM booking_case WHERE booking_id=$1 AND code=$2 AND source_key=$3))
     ON CONFLICT (booking_id,code) WHERE status='OPEN' DO NOTHING RETURNING id`,
    [
      input.bookingId,
      input.code,
      input.sourceKey ?? null,
      reason,
      input.now,
      dueAt,
      input.once ?? false,
    ],
  );
  if (!created) return false;

  const booking = await bookingParties(manager, input.bookingId);
  await recordHistory(manager, {
    bookingId: input.bookingId,
    oldStatus: booking.status,
    newStatus: booking.status,
    userId: null,
    event: 'CASE_OPENED',
    reason,
    deadlineAt: dueAt,
  });
  await enqueueNotice(manager, {
    key: `case:${created.id}`,
    to: 'ADMINS',
    bookingId: input.bookingId,
    title: `Đơn #${booking.code} cần xác minh`,
    body: `${reason}. Hạn xử lý: ${toVnDisplay(dueAt)}.`,
  });
  await enqueueNotice(manager, {
    key: `case:${created.id}`,
    to: [booking.customer_id, booking.provider_user_id],
    bookingId: input.bookingId,
    title: `Đơn #${booking.code} đang được xác minh`,
    body: `Các bước tự động tạm dừng để quản trị viên đối chiếu. Hạn xử lý: ${toVnDisplay(dueAt)}.`,
  });
  return true;
}

export async function resolveCases(
  manager: EntityManager,
  input: {
    bookingId: string;
    codes: readonly CaseCode[];
    adminId: string | null;
    resolution: string;
    note: string;
    now: Date;
  },
): Promise<number> {
  const [rows] = await manager.query<[{ id: string; code: string }[], number]>(
    `UPDATE booking_case SET status='RESOLVED',resolved_at=$3,resolved_by=$4,resolution=$5,resolution_note=$6
     WHERE booking_id=$1 AND status='OPEN' AND code=ANY($2) RETURNING id,code`,
    [
      input.bookingId,
      input.codes,
      input.now,
      input.adminId,
      input.resolution,
      input.note,
    ],
  );
  if (rows.length === 0) return 0;
  const booking = await bookingParties(manager, input.bookingId);
  await recordHistory(manager, {
    bookingId: input.bookingId,
    oldStatus: booking.status,
    newStatus: booking.status,
    userId: input.adminId,
    event: 'CASE_RESOLVED',
    // Ghi chú của Admin là nội bộ, chỉ lưu trong hồ sơ
    reason: input.adminId
      ? 'Quản trị viên đã xử lý hồ sơ xác minh'
      : `Đã gỡ xác minh: ${input.note}`,
  });
  // Đơn đã đóng thì có thông báo riêng; còn hồ sơ khác thì đơn vẫn đang tạm dừng
  if (
    input.resolution !== 'CANCEL' &&
    !CLOSED_STATUSES.includes(booking.status) &&
    (input.adminId !== null || booking.status !== BookingStatus.COMPLETED) &&
    !(await hasOpenHold(manager, input.bookingId))
  ) {
    await enqueueNotice(manager, {
      key: `resumed:${rows[0].id}`,
      to: [booking.customer_id, booking.provider_user_id],
      bookingId: input.bookingId,
      title: `Đơn #${booking.code} đã xác minh xong và chạy tiếp`,
      body: `${input.adminId ? 'Quản trị viên đã xử lý hồ sơ' : 'Thông tin của đơn đã được đối chiếu'}. Đơn tiếp tục theo các thời hạn cũ, mốc nào đã qua thì được áp dụng ngay. Mở đơn để xem bước hiện tại.`,
    });
  }
  return rows.length;
}

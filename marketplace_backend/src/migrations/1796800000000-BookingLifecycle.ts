import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Thời hạn cho từng bước của đơn, hồ sơ xác minh, lịch sử sửa biên bản và hàng đợi thông báo.
 *
 * Đơn cũ: chỉ đơn có mốc còn ở tương lai được gán hạn. Đơn đang mở mà giờ hẹn đã qua (hoặc đang làm)
 * không có mốc tin cậy nên được đưa vào hồ sơ LEGACY_REVIEW để Admin rà soát, hệ thống không tự đóng.
 */
export class BookingLifecycle1796800000000 implements MigrationInterface {
  name = 'BookingLifecycle1796800000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE booking
        ADD accept_deadline_at timestamptz,
        ADD start_deadline_at timestamptz,
        ADD started_at timestamptz,
        ADD work_reported_at timestamptz,
        ADD work_reported_by uuid REFERENCES "user"(id) ON DELETE SET NULL,
        ADD work_due_at timestamptz,
        ADD evidence_deadline_at timestamptz,
        ADD inspection_revision integer NOT NULL DEFAULT 0,
        ADD acceptance_deadline_at timestamptz,
        ADD completed_at timestamptz,
        ADD settlement_due_at timestamptz,
        ADD close_code varchar(40),
        ADD cash_confirmed_at timestamptz,
        ADD cash_confirmed_by uuid REFERENCES "user"(id) ON DELETE SET NULL,
        ADD cash_confirmed_amount bigint CHECK (cash_confirmed_amount > 0),
        -- Chỉ tác vụ nền dùng: lùi lịch thử lại khi chưa xử lý được
        ADD lifecycle_next_run_at timestamptz,
        ADD lifecycle_attempts integer NOT NULL DEFAULT 0,
        ADD lifecycle_error text;
      CREATE INDEX idx_booking_accept_deadline ON booking(accept_deadline_at) WHERE status='PENDING';
      CREATE INDEX idx_booking_start_deadline ON booking(start_deadline_at) WHERE status='CONFIRMED';
      CREATE INDEX idx_booking_work_deadline ON booking(evidence_deadline_at, acceptance_deadline_at) WHERE status='IN_PROGRESS';
      CREATE INDEX idx_booking_settlement_due ON booking(settlement_due_at) WHERE status='COMPLETED';

      ALTER TABLE booking_status_history
        ADD actor varchar(10) NOT NULL DEFAULT 'USER' CHECK (actor IN ('USER','SYSTEM')),
        ADD event varchar(40),
        ADD deadline_at timestamptz;

      CREATE TABLE booking_case (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        booking_id uuid NOT NULL REFERENCES booking ON DELETE CASCADE,
        code varchar(40) NOT NULL,
        -- Định danh nguồn phát sinh (vd payment id) để một khoản đã xử lý không mở lại hồ sơ
        source_key text,
        reason text NOT NULL,
        status varchar(10) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','RESOLVED')),
        opened_at timestamptz NOT NULL,
        due_at timestamptz NOT NULL,
        resolved_at timestamptz,
        resolved_by uuid REFERENCES "user"(id) ON DELETE SET NULL,
        resolution varchar(20),
        resolution_note text,
        CHECK ((status = 'RESOLVED') = (resolved_at IS NOT NULL))
      );
      CREATE UNIQUE INDEX uq_booking_case_open ON booking_case(booking_id, code) WHERE status='OPEN';
      CREATE INDEX idx_booking_case_booking ON booking_case(booking_id);
      CREATE INDEX idx_booking_case_due ON booking_case(due_at) WHERE status='OPEN';

      CREATE TABLE booking_inspection_revision (
        booking_id uuid NOT NULL REFERENCES booking ON DELETE CASCADE,
        revision integer NOT NULL,
        content jsonb NOT NULL,
        total_price numeric(18,2) NOT NULL,
        submitted_by uuid REFERENCES "user"(id) ON DELETE SET NULL,
        submitted_at timestamptz NOT NULL,
        deadline_at timestamptz,
        PRIMARY KEY (booking_id, revision)
      );

      -- Thông báo ghi cùng giao dịch nghiệp vụ rồi gửi sau; khóa duy nhất chống gửi trùng
      CREATE TABLE lifecycle_notice (
        id uuid PRIMARY KEY,
        event_key text NOT NULL,
        user_id uuid NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
        title varchar(200) NOT NULL,
        body text NOT NULL,
        reference_type varchar(30),
        reference_id uuid,
        created_at timestamptz NOT NULL DEFAULT now(),
        claimed_until timestamptz,
        attempts integer NOT NULL DEFAULT 0,
        sent_at timestamptz,
        UNIQUE (event_key, user_id)
      );
      CREATE INDEX idx_lifecycle_notice_unsent ON lifecycle_notice(created_at) WHERE sent_at IS NULL;

      ALTER TABLE report ADD due_at timestamptz;
      UPDATE report SET due_at = created_at + interval '48 hours';
      ALTER TABLE report ALTER due_at SET NOT NULL;

      ALTER TABLE payment_refund ADD due_at timestamptz, ADD auto_approved boolean NOT NULL DEFAULT false;
      UPDATE payment_refund SET due_at = created_at + interval '48 hours';
      ALTER TABLE payment_refund ALTER due_at SET NOT NULL;
      -- NULL: do hệ thống thực hiện, không ghi tên người dùng thay cho hệ thống
      ALTER TABLE payment_refund ALTER requested_by DROP NOT NULL;
      ALTER TABLE provider_settlement ALTER recorded_by DROP NOT NULL;

      UPDATE booking b SET completed_at = h.at
        FROM (SELECT booking_id, min(created_at) AS at FROM booking_status_history
              WHERE new_status='COMPLETED' GROUP BY booking_id) h
        WHERE h.booking_id = b.id AND b.status='COMPLETED';
      -- Đơn cũ được chờ thêm trọn 72 giờ kể từ lúc triển khai để Admin kịp xem
      UPDATE booking SET settlement_due_at = GREATEST(completed_at, now()) + interval '72 hours'
        WHERE status='COMPLETED' AND completed_at IS NOT NULL;
      UPDATE booking SET
          accept_deadline_at = CASE WHEN status='PENDING' THEN scheduled_start_at END,
          start_deadline_at = scheduled_start_at + interval '60 minutes'
        WHERE status IN ('PENDING','CONFIRMED') AND scheduled_start_at > now();

      INSERT INTO booking_case(booking_id, code, reason, opened_at, due_at)
        SELECT b.id, 'LEGACY_REVIEW',
          'Đơn tạo trước khi có thời hạn tự động và thiếu mốc tin cậy, cần Admin rà soát',
          now(), now() + interval '48 hours'
        FROM booking b
        WHERE b.status='IN_PROGRESS'
          OR (b.status IN ('PENDING','CONFIRMED') AND b.scheduled_start_at <= now())
          OR (b.status='COMPLETED' AND b.completed_at IS NULL
              AND NOT EXISTS (SELECT 1 FROM provider_settlement s WHERE s.booking_id=b.id)
              AND EXISTS (SELECT 1 FROM payment p WHERE p.booking_id=b.id
                AND p.payment_method='payos' AND p.status='completed' AND NOT p.manual_review_required));
    `);
  }

  /** Không lùi được nếu đã có bản ghi do hệ thống thực hiện: không có người dùng nào để gán thay. */
  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE provider_settlement ALTER recorded_by SET NOT NULL;
      ALTER TABLE payment_refund ALTER requested_by SET NOT NULL, DROP due_at, DROP auto_approved;
      ALTER TABLE report DROP due_at;
      DROP TABLE lifecycle_notice, booking_inspection_revision, booking_case;
      ALTER TABLE booking_status_history DROP actor, DROP event, DROP deadline_at;
      ALTER TABLE booking
        DROP accept_deadline_at, DROP start_deadline_at, DROP started_at, DROP work_reported_at,
        DROP work_reported_by, DROP work_due_at, DROP evidence_deadline_at, DROP inspection_revision,
        DROP acceptance_deadline_at, DROP completed_at, DROP settlement_due_at, DROP close_code,
        DROP cash_confirmed_at, DROP cash_confirmed_by, DROP cash_confirmed_amount,
        DROP lifecycle_next_run_at, DROP lifecycle_attempts, DROP lifecycle_error;
    `);
  }
}

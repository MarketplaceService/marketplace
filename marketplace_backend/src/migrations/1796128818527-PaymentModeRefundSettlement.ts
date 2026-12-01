import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * E34: chế độ DEMO/PAYOS_LIVE cho payment, cờ cần admin xử lý, ràng buộc một khoản đã thu mỗi đơn,
 * bảng yêu cầu hoàn tiền và bảng quyết toán thợ (cả hai chỉ là ghi nhận mô phỏng).
 */
export class PaymentModeRefundSettlement1796128818527 implements MigrationInterface {
  name = 'PaymentModeRefundSettlement1796128818527';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."payment_mode_enum" AS ENUM('DEMO', 'PAYOS_LIVE')`,
    );
    // Giao dịch có từ trước đều tạo khi chưa có chế độ DEMO: PayOS thật hoặc tiền mặt
    await queryRunner.query(
      `ALTER TABLE "payment" ADD "mode" "public"."payment_mode_enum" NOT NULL DEFAULT 'PAYOS_LIVE'`,
    );
    await queryRunner.query(
      `ALTER TABLE "payment" ALTER COLUMN "mode" DROP DEFAULT`,
    );
    await queryRunner.query(
      `ALTER TABLE "payment" ADD "manual_review_required" boolean NOT NULL DEFAULT false`,
    );
    // Phòng hờ dữ liệu cũ có hai khoản completed trong một đơn: giữ khoản sớm nhất, gắn cờ các khoản sau
    await queryRunner.query(
      `UPDATE "payment" p SET "manual_review_required" = true
       WHERE p."status" = 'completed' AND EXISTS (
         SELECT 1 FROM "payment" q
         WHERE q."booking_id" = p."booking_id" AND q."status" = 'completed'
           AND (q."created_at", q."id") < (p."created_at", p."id")
       )`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_payment_booking_completed" ON "payment" ("booking_id") WHERE status = 'completed' AND manual_review_required = false`,
    );

    await queryRunner.query(
      `CREATE TYPE "public"."refund_request_status_enum" AS ENUM('requested', 'rejected', 'approved_simulated')`,
    );
    await queryRunner.query(
      `CREATE TABLE "payment_refund" (
        "id" uuid NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "booking_id" uuid NOT NULL,
        "payment_id" uuid NOT NULL,
        "requested_by" uuid NOT NULL,
        "amount" numeric(18,2) NOT NULL,
        "reason" text NOT NULL,
        "status" "public"."refund_request_status_enum" NOT NULL DEFAULT 'requested',
        "reviewed_by" uuid,
        "review_note" text,
        "reviewed_at" TIMESTAMP WITH TIME ZONE,
        "is_real_transfer" boolean NOT NULL DEFAULT false,
        CONSTRAINT "chk_payment_refund_not_real_transfer" CHECK (is_real_transfer = false),
        CONSTRAINT "chk_payment_refund_amount_positive" CHECK (amount > 0),
        CONSTRAINT "PK_payment_refund" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_payment_refund_open_booking" ON "payment_refund" ("booking_id") WHERE status = 'requested'`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_payment_refund_approved_payment" ON "payment_refund" ("payment_id") WHERE status = 'approved_simulated'`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_payment_refund_booking" ON "payment_refund" ("booking_id", "created_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_payment_refund_status" ON "payment_refund" ("status", "created_at")`,
    );
    await queryRunner.query(
      `ALTER TABLE "payment_refund" ADD CONSTRAINT "FK_payment_refund_booking" FOREIGN KEY ("booking_id") REFERENCES "booking"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "payment_refund" ADD CONSTRAINT "FK_payment_refund_payment" FOREIGN KEY ("payment_id") REFERENCES "payment"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "payment_refund" ADD CONSTRAINT "FK_payment_refund_requested_by" FOREIGN KEY ("requested_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "payment_refund" ADD CONSTRAINT "FK_payment_refund_reviewed_by" FOREIGN KEY ("reviewed_by") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );

    await queryRunner.query(
      `CREATE TYPE "public"."provider_settlement_status_enum" AS ENUM('recorded_simulated')`,
    );
    await queryRunner.query(
      `CREATE TABLE "provider_settlement" (
        "id" uuid NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "booking_id" uuid NOT NULL,
        "provider_id" uuid NOT NULL,
        "payment_id" uuid NOT NULL,
        "amount" numeric(18,2) NOT NULL,
        "status" "public"."provider_settlement_status_enum" NOT NULL DEFAULT 'recorded_simulated',
        "recorded_by" uuid NOT NULL,
        "is_simulated" boolean NOT NULL DEFAULT true,
        CONSTRAINT "uq_provider_settlement_booking" UNIQUE ("booking_id"),
        CONSTRAINT "chk_provider_settlement_simulated" CHECK (is_simulated = true),
        CONSTRAINT "chk_provider_settlement_amount_positive" CHECK (amount > 0),
        CONSTRAINT "PK_provider_settlement" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_provider_settlement_provider" ON "provider_settlement" ("provider_id", "created_at")`,
    );
    await queryRunner.query(
      `ALTER TABLE "provider_settlement" ADD CONSTRAINT "FK_provider_settlement_booking" FOREIGN KEY ("booking_id") REFERENCES "booking"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "provider_settlement" ADD CONSTRAINT "FK_provider_settlement_provider" FOREIGN KEY ("provider_id") REFERENCES "provider_profile"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "provider_settlement" ADD CONSTRAINT "FK_provider_settlement_payment" FOREIGN KEY ("payment_id") REFERENCES "payment"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "provider_settlement" ADD CONSTRAINT "FK_provider_settlement_recorded_by" FOREIGN KEY ("recorded_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "provider_settlement"`);
    await queryRunner.query(
      `DROP TYPE "public"."provider_settlement_status_enum"`,
    );
    await queryRunner.query(`DROP TABLE "payment_refund"`);
    await queryRunner.query(`DROP TYPE "public"."refund_request_status_enum"`);
    await queryRunner.query(
      `DROP INDEX "public"."uq_payment_booking_completed"`,
    );
    await queryRunner.query(
      `ALTER TABLE "payment" DROP COLUMN "manual_review_required"`,
    );
    await queryRunner.query(`ALTER TABLE "payment" DROP COLUMN "mode"`);
    await queryRunner.query(`DROP TYPE "public"."payment_mode_enum"`);
  }
}

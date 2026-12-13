import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * DB-09 (#137): Bảng report lưu báo cáo vi phạm & khiếu nại tranh chấp đơn hàng.
 * - Cột resolution_note lưu ghi chú kết luận nội bộ của Admin (không trả ra cho người báo cáo).
 * - Check constraint bắt buộc gắn booking_id hoặc reported_provider_id.
 * - Partial index idx_report_open_queue tối ưu hàng chờ admin cho trạng thái OPEN / REVIEWING.
 */
export class CreateReportTable1796500000000 implements MigrationInterface {
  name = 'CreateReportTable1796500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."report_status" AS ENUM('OPEN', 'REVIEWING', 'RESOLVED', 'REJECTED')`,
    );

    await queryRunner.query(`
      CREATE TABLE "report" (
        "id" uuid NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "reporter_id" uuid NOT NULL,
        "booking_id" uuid,
        "reported_provider_id" uuid,
        "reason" text NOT NULL,
        "description" text,
        "status" "public"."report_status" NOT NULL DEFAULT 'OPEN',
        "resolved_by" uuid,
        "resolution_note" text,
        "resolved_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "chk_report_target_present" CHECK (booking_id IS NOT NULL OR reported_provider_id IS NOT NULL),
        CONSTRAINT "PK_report" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(
      `CREATE INDEX "idx_report_reporter_recent" ON "report" ("reporter_id", "created_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_report_admin_queue" ON "report" ("status")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_report_open_queue" ON "report" ("created_at", "id") WHERE "status" IN ('OPEN', 'REVIEWING')`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_report_booking" ON "report" ("booking_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_report_provider" ON "report" ("reported_provider_id")`,
    );

    await queryRunner.query(
      `ALTER TABLE "report" ADD CONSTRAINT "FK_report_reporter" FOREIGN KEY ("reporter_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "report" ADD CONSTRAINT "FK_report_booking" FOREIGN KEY ("booking_id") REFERENCES "booking"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "report" ADD CONSTRAINT "FK_report_provider" FOREIGN KEY ("reported_provider_id") REFERENCES "provider_profile"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "report" ADD CONSTRAINT "FK_report_resolved_by" FOREIGN KEY ("resolved_by") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "report" DROP CONSTRAINT "FK_report_resolved_by"`,
    );
    await queryRunner.query(
      `ALTER TABLE "report" DROP CONSTRAINT "FK_report_provider"`,
    );
    await queryRunner.query(
      `ALTER TABLE "report" DROP CONSTRAINT "FK_report_booking"`,
    );
    await queryRunner.query(
      `ALTER TABLE "report" DROP CONSTRAINT "FK_report_reporter"`,
    );

    await queryRunner.query(`DROP INDEX "public"."idx_report_provider"`);
    await queryRunner.query(`DROP INDEX "public"."idx_report_booking"`);
    await queryRunner.query(`DROP INDEX "public"."idx_report_open_queue"`);
    await queryRunner.query(`DROP INDEX "public"."idx_report_admin_queue"`);
    await queryRunner.query(`DROP INDEX "public"."idx_report_reporter_recent"`);

    await queryRunner.query(`DROP TABLE "report"`);
    await queryRunner.query(`DROP TYPE "public"."report_status"`);
  }
}

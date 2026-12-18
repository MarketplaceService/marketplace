import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * S31.5 & S31.6:
 * - Tạo bảng commission_policy (chính sách hoa hồng theo phiên bản, mặc định 10%) và chèn bản ghi khởi tạo.
 * - Thêm booking.commission_rate (mặc định 10.00% cho các đơn đã tạo).
 * - Mở rộng provider_settlement lưu gross_amount, commission_rate, commission_amount, net_amount;
 *   các quyết toán đã ghi nhận trước đây giữ nguyên số tiền với hoa hồng = 0.
 */
export class AddCommissionPolicyAndSettlementBreakdown1796600000000 implements MigrationInterface {
  name = 'AddCommissionPolicyAndSettlementBreakdown1796600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "commission_policy" (
        "id" uuid NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "rate" numeric(5,2) NOT NULL,
        "previous_rate" numeric(5,2),
        "reason" text NOT NULL,
        "effective_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "published_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "published_by" uuid,
        CONSTRAINT "chk_commission_policy_rate" CHECK (rate >= 0 AND rate <= 30),
        CONSTRAINT "chk_commission_policy_previous_rate" CHECK (previous_rate IS NULL OR (previous_rate >= 0 AND previous_rate <= 30)),
        CONSTRAINT "PK_commission_policy" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(
      `CREATE INDEX "idx_commission_policy_effective" ON "commission_policy" ("effective_at", "published_at")`,
    );

    await queryRunner.query(
      `ALTER TABLE "commission_policy" ADD CONSTRAINT "FK_commission_policy_published_by" FOREIGN KEY ("published_by") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );

    // Chèn bản ghi khởi tạo 10% (S31.6)
    await queryRunner.query(`
      INSERT INTO "commission_policy" (
        "id", "rate", "previous_rate", "reason", "effective_at", "published_at", "published_by"
      )
      VALUES (
        '01950000-0000-7000-8000-000000000001',
        10.00,
        NULL,
        'Chính sách hoa hồng mặc định 10% khi khởi tạo hệ thống Servigo',
        now(),
        now(),
        NULL
      )
    `);

    // Booking: lưu tỷ lệ hoa hồng đã chốt tại thời điểm tạo đơn
    await queryRunner.query(
      `ALTER TABLE "booking" ADD "commission_rate" numeric(5,2) NOT NULL DEFAULT 10`,
    );
    await queryRunner.query(
      `ALTER TABLE "booking" ADD CONSTRAINT "chk_booking_commission_rate" CHECK (commission_rate >= 0 AND commission_rate <= 30)`,
    );

    // Provider settlement: lưu gross_amount, commission_rate, commission_amount, net_amount
    await queryRunner.query(
      `ALTER TABLE "provider_settlement" DROP CONSTRAINT "chk_provider_settlement_amount_positive"`,
    );
    await queryRunner.query(
      `ALTER TABLE "provider_settlement" ADD CONSTRAINT "chk_provider_settlement_amount_positive" CHECK (amount >= 0)`,
    );

    await queryRunner.query(
      `ALTER TABLE "provider_settlement" ADD "gross_amount" numeric(18,2)`,
    );
    await queryRunner.query(
      `ALTER TABLE "provider_settlement" ADD "commission_rate" numeric(5,2) NOT NULL DEFAULT 0`,
    );
    await queryRunner.query(
      `ALTER TABLE "provider_settlement" ADD "commission_amount" numeric(18,2) NOT NULL DEFAULT 0`,
    );
    await queryRunner.query(
      `ALTER TABLE "provider_settlement" ADD "net_amount" numeric(18,2)`,
    );

    // Giữ nguyên số tiền đã quyết toán trước đây với hoa hồng bằng 0
    await queryRunner.query(`
      UPDATE "provider_settlement"
      SET "gross_amount" = "amount",
          "commission_rate" = 0,
          "commission_amount" = 0,
          "net_amount" = "amount"
      WHERE "gross_amount" IS NULL OR "net_amount" IS NULL
    `);

    await queryRunner.query(
      `ALTER TABLE "provider_settlement" ALTER COLUMN "gross_amount" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "provider_settlement" ALTER COLUMN "net_amount" SET NOT NULL`,
    );

    await queryRunner.query(
      `ALTER TABLE "provider_settlement" ADD CONSTRAINT "chk_provider_settlement_gross_positive" CHECK (gross_amount > 0)`,
    );
    await queryRunner.query(
      `ALTER TABLE "provider_settlement" ADD CONSTRAINT "chk_provider_settlement_commission_rate" CHECK (commission_rate >= 0 AND commission_rate <= 30)`,
    );
    await queryRunner.query(
      `ALTER TABLE "provider_settlement" ADD CONSTRAINT "chk_provider_settlement_commission_non_negative" CHECK (commission_amount >= 0)`,
    );
    await queryRunner.query(
      `ALTER TABLE "provider_settlement" ADD CONSTRAINT "chk_provider_settlement_net_balance" CHECK (net_amount >= 0 AND net_amount = gross_amount - commission_amount)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "provider_settlement" DROP CONSTRAINT "chk_provider_settlement_net_balance"`,
    );
    await queryRunner.query(
      `ALTER TABLE "provider_settlement" DROP CONSTRAINT "chk_provider_settlement_commission_non_negative"`,
    );
    await queryRunner.query(
      `ALTER TABLE "provider_settlement" DROP CONSTRAINT "chk_provider_settlement_commission_rate"`,
    );
    await queryRunner.query(
      `ALTER TABLE "provider_settlement" DROP CONSTRAINT "chk_provider_settlement_gross_positive"`,
    );

    await queryRunner.query(
      `ALTER TABLE "provider_settlement" DROP COLUMN "net_amount"`,
    );
    await queryRunner.query(
      `ALTER TABLE "provider_settlement" DROP COLUMN "commission_amount"`,
    );
    await queryRunner.query(
      `ALTER TABLE "provider_settlement" DROP COLUMN "commission_rate"`,
    );
    await queryRunner.query(
      `ALTER TABLE "provider_settlement" DROP COLUMN "gross_amount"`,
    );

    await queryRunner.query(
      `ALTER TABLE "provider_settlement" DROP CONSTRAINT "chk_provider_settlement_amount_positive"`,
    );
    await queryRunner.query(
      `ALTER TABLE "provider_settlement" ADD CONSTRAINT "chk_provider_settlement_amount_positive" CHECK (amount > 0)`,
    );

    await queryRunner.query(
      `ALTER TABLE "booking" DROP CONSTRAINT "chk_booking_commission_rate"`,
    );
    await queryRunner.query(
      `ALTER TABLE "booking" DROP COLUMN "commission_rate"`,
    );

    await queryRunner.query(
      `ALTER TABLE "commission_policy" DROP CONSTRAINT "FK_commission_policy_published_by"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."idx_commission_policy_effective"`,
    );
    await queryRunner.query(`DROP TABLE "commission_policy"`);
  }
}

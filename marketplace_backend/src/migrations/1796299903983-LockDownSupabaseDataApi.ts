import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Supabase mở schema public qua Data API (PostgREST) cho hai role anon và authenticated.
 * Bảng của app nằm trong public (gồm user, account chứa hash mật khẩu, session), nên ai có anon key
 * cũng đọc được nếu để nguyên quyền mặc định.
 *
 * App không dùng Data API: backend và better-auth nối thẳng Postgres bằng role postgres (chủ của các
 * bảng), còn Storage chạy qua API riêng. Vì vậy thu hết quyền của anon và authenticated trên public,
 * kể cả bảng, sequence và function tạo sau này (ALTER DEFAULT PRIVILEGES áp cho các object do role
 * đang chạy migration tạo ra).
 *
 * Postgres local không có hai role này nên khối lệnh không làm gì. `down` cố ý để trống: trả lại quyền
 * sẽ mở dữ liệu ra ngoài lần nữa.
 */
export class LockDownSupabaseDataApi1796299903983 implements MigrationInterface {
  name = 'LockDownSupabaseDataApi1796299903983';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      DECLARE
        api_role text;
      BEGIN
        FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
          IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
            EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', api_role);
            EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', api_role);
            EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM %I', api_role);
            EXECUTE format(
              'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I',
              api_role
            );
            EXECUTE format(
              'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I',
              api_role
            );
            EXECUTE format(
              'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM %I',
              api_role
            );
          END IF;
        END LOOP;
      END
      $$;
    `);
  }

  public async down(): Promise<void> {
    // Cố ý không trả lại quyền cho anon và authenticated (xem chú thích của class)
  }
}

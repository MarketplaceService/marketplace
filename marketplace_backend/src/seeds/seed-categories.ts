/**
 * Seed danh mục dịch vụ: 8 danh mục gốc (khớp slug và icon ở frontend) và các danh mục con.
 * Thêm --with-samples thì ghi luôn 8 thợ mẫu và 10 dịch vụ mẫu của seed:discovery (discovery-data.ts),
 * kèm vùng phục vụ và lịch 08:00 đến 18:00 cả tuần cho thợ chưa có lịch.
 *
 * Chạy lại nhiều lần không sinh bản trùng. Danh mục khóa theo slug, thợ theo email, dịch vụ theo
 * (thợ, tiêu đề); dòng đã có giữ nguyên id và chỉ được cập nhật. Dữ liệu khác trong DB không bị đụng tới.
 * Mọi thứ chạy trong một transaction nên lỗi giữa chừng không để lại dữ liệu dở.
 *
 *   pnpm seed:categories [--with-samples]                ghi vào DB trong .env.dev
 *   pnpm seed:categories [--with-samples] --print-sql    chỉ in câu SQL, không kết nối DB
 *   NODE_ENV=production pnpm seed:categories             ghi vào DB trong .env.prod
 */
import { v7 as uuidv7 } from 'uuid';
import dataSource from '../config/database/data-source';
import { PROVIDERS_DATA, SERVICES_DATA } from './discovery-data';

interface CategorySeed {
  slug: string;
  name: string;
  children: Array<{ slug: string; name: string }>;
}

export const CATEGORY_TREE: CategorySeed[] = [
  {
    slug: 'sua-dien-lanh',
    name: 'Sửa điện lạnh',
    children: [
      { slug: 've-sinh-dieu-hoa', name: 'Vệ sinh điều hòa' },
      { slug: 'nap-gas-dieu-hoa', name: 'Nạp gas điều hòa' },
      { slug: 'lap-dat-thao-do-dieu-hoa', name: 'Lắp đặt & Tháo dỡ điều hòa' },
      { slug: 'sua-tu-lanh-tu-dong', name: 'Sửa tủ lạnh & Tủ đông' },
    ],
  },
  {
    slug: 'sua-dien-nuoc',
    name: 'Sửa điện nước',
    children: [
      { slug: 'sua-chap-dien-aptomat', name: 'Sửa chập điện & Aptomat' },
      { slug: 'lap-dat-den-o-cam', name: 'Lắp đặt đèn & Ổ cắm' },
      { slug: 'sua-ong-nuoc-ro-ri', name: 'Sửa ống nước rò rỉ' },
      {
        slug: 'lap-may-bom-binh-nong-lanh',
        name: 'Lắp máy bơm & Bình nóng lạnh',
      },
    ],
  },
  {
    slug: 'sua-khoa-cua-cuon',
    name: 'Sửa khóa & Cửa cuốn',
    children: [
      { slug: 'mo-khoa-lam-chia', name: 'Mở khóa & Làm chìa' },
      { slug: 'lap-khoa-van-tay-the-tu', name: 'Lắp khóa vân tay, thẻ từ' },
      { slug: 'sua-cua-cuon-motor', name: 'Sửa cửa cuốn & Motor' },
    ],
  },
  {
    slug: 'thong-tac-ve-sinh',
    name: 'Thông tắc vệ sinh',
    children: [
      { slug: 'thong-tac-bon-cau', name: 'Thông tắc bồn cầu' },
      { slug: 'thong-tac-cong-thoat-san', name: 'Thông tắc cống & Thoát sàn' },
      { slug: 'hut-ham-cau', name: 'Hút hầm cầu' },
    ],
  },
  {
    slug: 've-sinh-nha-cua',
    name: 'Vệ sinh nhà cửa',
    children: [
      { slug: 'don-nha-theo-gio', name: 'Dọn nhà theo giờ' },
      {
        slug: 'tong-ve-sinh-sau-xay-dung',
        name: 'Tổng vệ sinh sau xây dựng',
      },
      { slug: 'giat-sofa-nem-tham', name: 'Giặt sofa, nệm & Thảm' },
    ],
  },
  {
    slug: 'thiet-bi-gia-dung',
    name: 'Thiết bị gia dụng',
    children: [
      { slug: 'sua-may-giat', name: 'Sửa máy giặt' },
      { slug: 'sua-lo-vi-song-bep-tu', name: 'Sửa lò vi sóng & Bếp từ' },
      { slug: 'sua-may-loc-nuoc', name: 'Sửa máy lọc nước' },
      { slug: 'sua-tivi', name: 'Sửa tivi' },
    ],
  },
  {
    slug: 'son-sua-chong-tham',
    name: 'Sơn sửa & Chống thấm',
    children: [
      { slug: 'son-nha', name: 'Sơn nhà trong & Ngoài' },
      {
        slug: 'chong-tham-san-thuong-mai',
        name: 'Chống thấm sân thượng & Mái',
      },
      {
        slug: 'chong-tham-tuong-nha-ve-sinh',
        name: 'Chống thấm tường & Nhà vệ sinh',
      },
    ],
  },
  {
    slug: 'do-go-noi-that',
    name: 'Đồ gỗ & Nội thất',
    children: [
      { slug: 'sua-tu-bep-tu-quan-ao', name: 'Sửa tủ bếp & Tủ quần áo' },
      { slug: 'lap-rap-noi-that', name: 'Lắp ráp nội thất' },
      { slug: 'sua-ban-ghe-giuong-go', name: 'Sửa bàn ghế & Giường gỗ' },
    ],
  },
];

const literal = (value: string) => `'${value.replace(/'/g, "''")}'`;

const UPSERT_TAIL = `ON CONFLICT ("slug") DO UPDATE SET
  "name" = EXCLUDED."name",
  "parent_id" = EXCLUDED."parent_id",
  "is_active" = true,
  "updated_at" = now()`;

/** Danh mục gốc trước, danh mục con sau (parent_id tra theo slug của cha). */
function buildCategoryStatements(): string[] {
  const roots = CATEGORY_TREE.map(
    (root) =>
      `  (${literal(uuidv7())}, NULL, ${literal(root.name)}, ${literal(root.slug)}, true)`,
  );
  const children = CATEGORY_TREE.flatMap((root) =>
    root.children.map(
      (child) =>
        `  (${literal(uuidv7())}, (SELECT "id" FROM "service_category" WHERE "slug" = ${literal(root.slug)}), ${literal(child.name)}, ${literal(child.slug)}, true)`,
    ),
  );
  const columns = `INSERT INTO "service_category" ("id", "parent_id", "name", "slug", "is_active") VALUES`;

  return [
    `${columns}\n${roots.join(',\n')}\n${UPSERT_TAIL};`,
    `${columns}\n${children.join(',\n')}\n${UPSERT_TAIL};`,
  ];
}

const profileIdOf = (email: string) =>
  `(SELECT p."id" FROM "provider_profile" p JOIN "user" u ON u."id" = p."user_id" WHERE u."email" = ${literal(email)})`;

/** Thợ mẫu: user, provider_profile, vùng phục vụ và lịch tuần. */
function buildProviderStatements(): string[] {
  return PROVIDERS_DATA.flatMap((p) => {
    const email = literal(p.email);
    const profileId = profileIdOf(p.email);
    const area = `"area_name" = ${literal(p.areaName)}, "center_latitude" = ${p.centerLatitude}, "center_longitude" = ${p.centerLongitude}, "radius_km" = ${p.radiusKm}, "is_active" = true`;
    const week = Array.from(
      { length: 7 },
      (_, day) => `(${literal(uuidv7())}::uuid, ${day})`,
    ).join(', ');

    return [
      `INSERT INTO "user" ("id", "name", "email", "email_verified", "image", "role", "phone")
VALUES (${literal(uuidv7())}, ${literal(p.name)}, ${email}, true, ${literal(p.image)}, 'provider', ${literal(p.phone)})
ON CONFLICT ("email") DO UPDATE SET "name" = EXCLUDED."name", "image" = EXCLUDED."image",
  "phone" = EXCLUDED."phone", "role" = 'provider', "updated_at" = now();`,
      `INSERT INTO "provider_profile" ("id", "user_id", "display_name", "bio", "experience_years", "phone", "is_online", "verification_status", "approved_at")
SELECT ${literal(uuidv7())}, u."id", ${literal(p.name)}, ${literal(p.bio)}, ${p.experienceYears}, ${literal(p.phone)}, ${p.isOnline}, 'APPROVED', now()
FROM "user" u WHERE u."email" = ${email}
ON CONFLICT ("user_id") DO UPDATE SET "display_name" = EXCLUDED."display_name", "bio" = EXCLUDED."bio",
  "experience_years" = EXCLUDED."experience_years", "phone" = EXCLUDED."phone", "is_online" = EXCLUDED."is_online",
  "verification_status" = 'APPROVED', "approved_at" = COALESCE("provider_profile"."approved_at", now()), "updated_at" = now();`,
      `UPDATE "provider_service_area" SET ${area}, "updated_at" = now() WHERE "provider_id" = ${profileId};`,
      `INSERT INTO "provider_service_area" ("id", "provider_id", "area_name", "center_latitude", "center_longitude", "radius_km", "is_active")
SELECT ${literal(uuidv7())}, ${profileId}, ${literal(p.areaName)}, ${p.centerLatitude}, ${p.centerLongitude}, ${p.radiusKm}, true
WHERE NOT EXISTS (SELECT 1 FROM "provider_service_area" WHERE "provider_id" = ${profileId});`,
      `INSERT INTO "provider_availability" ("id", "provider_id", "day_of_week", "start_time", "end_time", "is_active")
SELECT v.id, ${profileId}, v.day, '08:00', '18:00', true FROM (VALUES ${week}) AS v(id, day)
WHERE NOT EXISTS (SELECT 1 FROM "provider_availability" WHERE "provider_id" = ${profileId});`,
    ];
  });
}

/** Dịch vụ mẫu, gắn vào danh mục gốc như seed:discovery. */
function buildServiceStatements(): string[] {
  return SERVICES_DATA.flatMap((s) => {
    const profileId = profileIdOf(s.providerEmail);
    const categoryId = `(SELECT "id" FROM "service_category" WHERE "slug" = ${literal(s.categorySlug)})`;
    const match = `"provider_id" = ${profileId} AND "title" = ${literal(s.title)}`;
    return [
      `UPDATE "service" SET "category_id" = ${categoryId}, "description" = ${literal(s.description)},
  "base_price" = ${s.basePrice}, "price_unit" = '${s.priceUnit}', "duration_minutes" = ${s.durationMinutes},
  "status" = '${s.status}', "updated_at" = now() WHERE ${match};`,
      `INSERT INTO "service" ("id", "provider_id", "category_id", "title", "description", "base_price", "price_unit", "duration_minutes", "status")
SELECT ${literal(uuidv7())}, ${profileId}, ${categoryId}, ${literal(s.title)}, ${literal(s.description)}, ${s.basePrice}, '${s.priceUnit}', ${s.durationMinutes}, '${s.status}'
WHERE NOT EXISTS (SELECT 1 FROM "service" WHERE ${match});`,
    ];
  });
}

export function buildSeedSql(withSamples: boolean): string {
  const statements = [
    ...buildCategoryStatements(),
    ...(withSamples
      ? [...buildProviderStatements(), ...buildServiceStatements()]
      : []),
  ];
  return ['BEGIN;', ...statements, 'COMMIT;'].join('\n');
}

async function main() {
  const withSamples = process.argv.includes('--with-samples');
  const sql = buildSeedSql(withSamples);
  if (process.argv.includes('--print-sql')) {
    console.log(sql);
    return;
  }

  await dataSource.initialize();
  try {
    await dataSource.query(sql);
    const [{ roots, children }] = await dataSource.query<
      { roots: number; children: number }[]
    >(
      `SELECT count(*) FILTER (WHERE "parent_id" IS NULL)::int AS roots,
              count(*) FILTER (WHERE "parent_id" IS NOT NULL)::int AS children
       FROM "service_category" WHERE "is_active"`,
    );
    const total = CATEGORY_TREE.reduce((n, r) => n + 1 + r.children.length, 0);
    console.log(
      `Đã đồng bộ ${total} danh mục. DB hiện có ${roots} danh mục gốc và ${children} danh mục con đang bật.`,
    );
    if (withSamples) {
      console.log(
        `Đã đồng bộ ${PROVIDERS_DATA.length} thợ mẫu và ${SERVICES_DATA.length} dịch vụ mẫu.`,
      );
    }
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error) => {
  console.error('Seed danh mục lỗi:', error);
  process.exit(1);
});

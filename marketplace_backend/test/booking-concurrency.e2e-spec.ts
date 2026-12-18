import {
  addDays,
  dayOfWeekOf,
  todayInVietnam,
  vnDateTime,
} from 'src/shared/utils/vn-time';
import request from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import {
  createE2EApp,
  createTestUserWithSession,
  type E2EContext,
} from './e2e-helpers';

describe('S32.2 - Booking Concurrency Stress Test (e2e)', () => {
  let ctx: E2EContext;
  const createdUserIds: string[] = [];
  const createdCategoryIds: string[] = [];
  let providerProfileId = '';
  let serviceId = '';
  let addressId = '';
  let customerToken = '';
  let scheduledStartAt = '';

  beforeAll(async () => {
    ctx = await createE2EApp();
    const { dataSource } = ctx;
    const suffix = Date.now();

    const customer = await createTestUserWithSession(dataSource, {
      name: 'Concurrency Customer',
      email: `e2e-conc-cust-${suffix}@test.local`,
      role: 'customer',
    });
    const providerUser = await createTestUserWithSession(dataSource, {
      name: 'Concurrency Provider',
      email: `e2e-conc-prov-${suffix}@test.local`,
      role: 'provider',
    });
    createdUserIds.push(customer.userId, providerUser.userId);
    customerToken = customer.token;

    providerProfileId = uuidv7();
    await dataSource.query(
      `INSERT INTO "provider_profile" ("id", "user_id", "display_name", "phone", "bio", "experience_years", "verification_status", "is_online")
       VALUES ($1, $2, 'Thợ Concurrency', '0911999888', 'Bio', 5, 'APPROVED', true)`,
      [providerProfileId, providerUser.userId],
    );

    await dataSource.query(
      `INSERT INTO "provider_service_area" ("id", "provider_id", "area_name", "center_latitude", "center_longitude", "radius_km", "is_active")
       VALUES ($1, $2, 'Quận 9', 10.8456000, 106.7719000, 15, true)`,
      [uuidv7(), providerProfileId],
    );

    const targetDate = addDays(todayInVietnam(), 3);
    const dow = dayOfWeekOf(targetDate);
    scheduledStartAt = vnDateTime(targetDate, '10:00').toISOString();

    await dataSource.query(
      `INSERT INTO "provider_availability" ("id", "provider_id", "day_of_week", "start_time", "end_time", "is_active")
       VALUES ($1, $2, $3, '08:00:00', '20:00:00', true)`,
      [uuidv7(), providerProfileId, dow],
    );

    const catRows = await dataSource.query<Array<{ id: string }>>(
      `SELECT id FROM "service_category" LIMIT 1`,
    );
    let categoryId = catRows[0]?.id;
    if (!categoryId) {
      categoryId = uuidv7();
      createdCategoryIds.push(categoryId);
      await dataSource.query(
        `INSERT INTO "service_category" ("id", "name", "slug") VALUES ($1, 'Concurrency Cat', $2)`,
        [categoryId, `e2e-conc-cat-${suffix}`],
      );
    }

    serviceId = uuidv7();
    await dataSource.query(
      `INSERT INTO "service" ("id", "provider_id", "category_id", "title", "description", "base_price", "price_unit", "duration_minutes", "status")
       VALUES ($1, $2, $3, 'Sửa điều hòa Concurrency', 'Mô tả', 300000, 'FIXED', 60, 'ACTIVE')`,
      [serviceId, providerProfileId, categoryId],
    );

    addressId = uuidv7();
    await dataSource.query(
      `INSERT INTO "address" ("id", "user_id", "full_name", "phone", "address_line1", "ward", "district", "city", "latitude", "longitude", "is_default")
       VALUES ($1, $2, 'Concurrency Customer', '0911999888', '123 Lê Văn Việt', 'Hiệp Phú', 'TP. Thủ Đức', 'TP.HCM', 10.8456000, 106.7719000, true)`,
      [addressId, customer.userId],
    );
  }, 30000);

  afterAll(async () => {
    if (!ctx) return;
    const { dataSource } = ctx;
    if (providerProfileId) {
      await dataSource.query(
        `DELETE FROM "payment" WHERE "booking_id" IN (SELECT "id" FROM "booking" WHERE "provider_id" = $1)`,
        [providerProfileId],
      );
      await dataSource.query(`DELETE FROM "booking" WHERE "provider_id" = $1`, [
        providerProfileId,
      ]);
      await dataSource.query(`DELETE FROM "service" WHERE "id" = $1`, [
        serviceId,
      ]);
      await dataSource.query(
        `DELETE FROM "provider_availability" WHERE "provider_id" = $1`,
        [providerProfileId],
      );
      await dataSource.query(
        `DELETE FROM "provider_service_area" WHERE "provider_id" = $1`,
        [providerProfileId],
      );
      await dataSource.query(`DELETE FROM "provider_profile" WHERE "id" = $1`, [
        providerProfileId,
      ]);
    }
    if (addressId) {
      await dataSource.query(`DELETE FROM "address" WHERE "id" = $1`, [
        addressId,
      ]);
    }
    if (createdUserIds.length > 0) {
      await dataSource.query(
        `DELETE FROM "notification" WHERE "user_id" = ANY($1)`,
        [createdUserIds],
      );
      await dataSource.query(
        `DELETE FROM "session" WHERE "user_id" = ANY($1)`,
        [createdUserIds],
      );
      await dataSource.query(`DELETE FROM "user" WHERE "id" = ANY($1)`, [
        createdUserIds,
      ]);
    }
    if (createdCategoryIds.length > 0) {
      await dataSource.query(
        `DELETE FROM "service_category" WHERE "id" = ANY($1)`,
        [createdCategoryIds],
      );
    }
    await ctx.close();
  });

  it('50 concurrent requests đặt cùng 1 khung giờ chỉ có duy nhất 1 thành công và 49 trả 409 Conflict', async () => {
    const server = ctx.app.getHttpServer();
    const totalRequests = 50;

    const responses = await Promise.all(
      Array.from({ length: totalRequests }, () =>
        request(server)
          .post('/api/v1/bookings')
          .set('Authorization', `Bearer ${customerToken}`)
          .send({
            serviceId,
            addressId,
            scheduledStartAt,
            paymentMethod: 'cod',
          }),
      ),
    );

    const created = responses.filter((r) => r.status === 201);
    const conflicts = responses.filter((r) => r.status === 409);

    expect(created).toHaveLength(1);
    expect(conflicts).toHaveLength(49);

    const dbCountRows = await ctx.dataSource.query<Array<{ cnt: number }>>(
      `SELECT COUNT(*)::int AS cnt FROM "booking" WHERE "provider_id" = $1 AND "scheduled_start_at" = $2`,
      [providerProfileId, new Date(scheduledStartAt)],
    );

    expect(dbCountRows[0]?.cnt).toBe(1);
  }, 60000);
});

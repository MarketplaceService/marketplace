import request from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import {
  createE2EApp,
  createTestUserWithSession,
  type E2EContext,
} from './e2e-helpers';

describe('S32.1 & S32.3 - Role Matrix, Ownership & Privacy Audit (e2e)', () => {
  let ctx: E2EContext;

  const createdUserIds: string[] = [];
  const createdCategoryIds: string[] = [];
  let customerA: { userId: string; token: string };
  let customerB: { userId: string; token: string };
  let providerA: { userId: string; token: string; profileId: string };
  let providerB: { userId: string; token: string; profileId: string };
  let adminUser: { userId: string; token: string };
  let unregisteredUser: { userId: string; token: string };

  let addressAId: string;
  let serviceAId: string;
  let bookingAId: string;

  beforeAll(async () => {
    ctx = await createE2EApp();
    const { dataSource } = ctx;
    const suffix = Date.now();

    customerA = await createTestUserWithSession(dataSource, {
      name: 'E2E Customer A',
      email: `e2e-cust-a-${suffix}@test.local`,
      role: 'customer',
      phone: '0911000001',
    });
    customerB = await createTestUserWithSession(dataSource, {
      name: 'E2E Customer B',
      email: `e2e-cust-b-${suffix}@test.local`,
      role: 'customer',
      phone: '0911000002',
    });
    const provAUser = await createTestUserWithSession(dataSource, {
      name: 'E2E Provider A',
      email: `e2e-prov-a-${suffix}@test.local`,
      role: 'provider',
      phone: '0911000003',
    });
    const provBUser = await createTestUserWithSession(dataSource, {
      name: 'E2E Provider B',
      email: `e2e-prov-b-${suffix}@test.local`,
      role: 'provider',
      phone: '0911000004',
    });
    adminUser = await createTestUserWithSession(dataSource, {
      name: 'E2E Admin',
      email: `e2e-admin-${suffix}@test.local`,
      role: 'admin',
      phone: '0911000005',
    });
    unregisteredUser = await createTestUserWithSession(dataSource, {
      name: 'E2E Unregistered',
      email: `e2e-unreg-${suffix}@temp.local`,
      role: 'unregistered',
    });

    createdUserIds.push(
      customerA.userId,
      customerB.userId,
      provAUser.userId,
      provBUser.userId,
      adminUser.userId,
      unregisteredUser.userId,
    );

    const providerAProfileId = uuidv7();
    const providerBProfileId = uuidv7();
    providerA = { ...provAUser, profileId: providerAProfileId };
    providerB = { ...provBUser, profileId: providerBProfileId };

    await dataSource.query(
      `INSERT INTO "provider_profile" ("id", "user_id", "display_name", "phone", "bio", "experience_years", "verification_status", "is_online")
       VALUES ($1, $2, 'Thợ E2E A', '0911000003', 'Bio A', 5, 'APPROVED', true),
              ($3, $4, 'Thợ E2E B', '0911000004', 'Bio B', 3, 'APPROVED', true)`,
      [
        providerAProfileId,
        providerA.userId,
        providerBProfileId,
        providerB.userId,
      ],
    );

    // Chèn tài liệu nhạy cảm để kiểm chứng không rò rỉ ra public API
    await dataSource.query(
      `INSERT INTO "provider_document" ("id", "provider_id", "document_type", "file_url")
       VALUES ($1, $2, 'CCCD_FRONT', 'providers/kyc/secret-cccd.png')`,
      [uuidv7(), providerAProfileId],
    );

    await dataSource.query(
      `INSERT INTO "provider_service_area" ("id", "provider_id", "area_name", "center_latitude", "center_longitude", "radius_km", "is_active")
       VALUES ($1, $2, 'Quận 9', 10.8456000, 106.7719000, 15, true)`,
      [uuidv7(), providerAProfileId],
    );

    const catRows = await dataSource.query<Array<{ id: string }>>(
      `SELECT id FROM "service_category" LIMIT 1`,
    );
    let categoryId = catRows[0]?.id;
    if (!categoryId) {
      categoryId = uuidv7();
      createdCategoryIds.push(categoryId);
      await dataSource.query(
        `INSERT INTO "service_category" ("id", "name", "slug") VALUES ($1, 'E2E Cat', $2)`,
        [categoryId, `e2e-cat-${suffix}`],
      );
    }

    serviceAId = uuidv7();
    await dataSource.query(
      `INSERT INTO "service" ("id", "provider_id", "category_id", "title", "description", "base_price", "price_unit", "duration_minutes", "status")
       VALUES ($1, $2, $3, 'Sửa máy lạnh E2E', 'Mô tả', 500000, 'FIXED', 60, 'ACTIVE')`,
      [serviceAId, providerAProfileId, categoryId],
    );

    addressAId = uuidv7();
    await dataSource.query(
      `INSERT INTO "address" ("id", "user_id", "full_name", "phone", "address_line1", "ward", "district", "city", "latitude", "longitude", "is_default")
       VALUES ($1, $2, 'Customer A', '0911000001', '123 Lê Văn Việt', 'Hiệp Phú', 'TP. Thủ Đức', 'TP.HCM', 10.8456000, 106.7719000, true)`,
      [addressAId, customerA.userId],
    );

    bookingAId = uuidv7();
    const startAt = new Date(Date.now() + 48 * 60 * 60 * 1000);
    const endAt = new Date(startAt.getTime() + 60 * 60 * 1000);
    await dataSource.query(
      `INSERT INTO "booking" ("id", "booking_code", "customer_id", "provider_id", "service_id", "address_id", "scheduled_start_at", "scheduled_end_at", "total_price", "commission_rate", "service_title_snapshot", "service_address_snapshot", "status")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 500000, 10, 'Sửa máy lạnh E2E', $9::jsonb, 'PENDING')`,
      [
        bookingAId,
        `SV-E2E-${suffix}`,
        customerA.userId,
        providerAProfileId,
        serviceAId,
        addressAId,
        startAt,
        endAt,
        JSON.stringify({
          addressId: addressAId,
          fullName: 'Customer A',
          phone: '0911000001',
          addressLine1: '123 Lê Văn Việt',
          ward: 'Hiệp Phú',
          district: 'TP. Thủ Đức',
          city: 'TP.HCM',
          latitude: 10.8456,
          longitude: 106.7719,
          distanceKm: 0,
          distanceFee: 0,
          basePriceSnapshot: 500000,
          priceUnitSnapshot: 'FIXED',
          durationMinutesSnapshot: 60,
        }),
      ],
    );
  }, 30000);

  afterAll(async () => {
    if (!ctx) return;
    const { dataSource } = ctx;
    if (bookingAId) {
      await dataSource.query(`DELETE FROM "payment" WHERE "booking_id" = $1`, [
        bookingAId,
      ]);
      await dataSource.query(`DELETE FROM "booking" WHERE "id" = $1`, [
        bookingAId,
      ]);
    }
    if (serviceAId) {
      await dataSource.query(`DELETE FROM "service" WHERE "id" = $1`, [
        serviceAId,
      ]);
    }
    if (addressAId) {
      await dataSource.query(`DELETE FROM "address" WHERE "id" = $1`, [
        addressAId,
      ]);
    }
    if (providerA?.profileId || providerB?.profileId) {
      const pids = [providerA.profileId, providerB.profileId];
      await dataSource.query(
        `DELETE FROM "provider_document" WHERE "provider_id" = ANY($1)`,
        [pids],
      );
      await dataSource.query(
        `DELETE FROM "provider_service_area" WHERE "provider_id" = ANY($1)`,
        [pids],
      );
      await dataSource.query(
        `DELETE FROM "provider_profile" WHERE "id" = ANY($1)`,
        [pids],
      );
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

  describe('1. Ma trận Role (Anonymous / Unregistered / Customer / Provider / Admin)', () => {
    it('Anonymous bị 401 ở mọi API private', async () => {
      const server = ctx.app.getHttpServer();
      await request(server).get('/api/v1/users/me').expect(401);
      await request(server).get('/api/v1/bookings/my').expect(401);
      await request(server).get('/api/v1/provider/bookings').expect(401);
      await request(server).get('/api/v1/admin/dashboard/kpi').expect(401);
      await request(server)
        .get('/api/v1/admin/commission-policies')
        .expect(401);
    });

    it('Unregistered bị 403 ở các route yêu cầu role CUSTOMER hoặc PROVIDER', async () => {
      const server = ctx.app.getHttpServer();
      await request(server)
        .get('/api/v1/bookings/my')
        .set('Authorization', `Bearer ${unregisteredUser.token}`)
        .expect(403);
      await request(server)
        .get('/api/v1/provider/bookings')
        .set('Authorization', `Bearer ${unregisteredUser.token}`)
        .expect(403);
    });

    it('Customer truy cập được route chung (CUSTOMER, PROVIDER) và bị 403 ở route riêng của Provider / Admin', async () => {
      const server = ctx.app.getHttpServer();
      await request(server)
        .get('/api/v1/bookings/my')
        .set('Authorization', `Bearer ${customerA.token}`)
        .expect(200);
      await request(server)
        .get('/api/v1/provider/me')
        .set('Authorization', `Bearer ${customerA.token}`)
        .expect(200);

      await request(server)
        .get('/api/v1/provider/bookings')
        .set('Authorization', `Bearer ${customerA.token}`)
        .expect(403);
      await request(server)
        .get('/api/v1/provider/wallet')
        .set('Authorization', `Bearer ${customerA.token}`)
        .expect(403);
      await request(server)
        .get('/api/v1/provider/commission-policy')
        .set('Authorization', `Bearer ${customerA.token}`)
        .expect(403);

      await request(server)
        .get('/api/v1/admin/dashboard/pending')
        .set('Authorization', `Bearer ${customerA.token}`)
        .expect(403);
      await request(server)
        .get('/api/v1/admin/dashboard/kpi')
        .set('Authorization', `Bearer ${customerA.token}`)
        .expect(403);
      await request(server)
        .get('/api/v1/admin/bookings')
        .set('Authorization', `Bearer ${customerA.token}`)
        .expect(403);
      await request(server)
        .post('/api/v1/admin/commission-policies')
        .set('Authorization', `Bearer ${customerA.token}`)
        .send({
          rate: 12,
          effectiveAt: new Date(Date.now() + 8 * 86400_000).toISOString(),
          reason: 'Hack',
        })
        .expect(403);
    });

    it('Provider truy cập được route Provider và route chung, nhưng bị 403 ở mọi route Admin', async () => {
      const server = ctx.app.getHttpServer();
      await request(server)
        .get('/api/v1/provider/bookings')
        .set('Authorization', `Bearer ${providerA.token}`)
        .expect(200);
      await request(server)
        .get('/api/v1/provider/wallet')
        .set('Authorization', `Bearer ${providerA.token}`)
        .expect(200);
      await request(server)
        .get('/api/v1/provider/commission-policy')
        .set('Authorization', `Bearer ${providerA.token}`)
        .expect(200);
      await request(server)
        .get('/api/v1/bookings/my')
        .set('Authorization', `Bearer ${providerA.token}`)
        .expect(200);

      await request(server)
        .get('/api/v1/admin/dashboard/kpi')
        .set('Authorization', `Bearer ${providerA.token}`)
        .expect(403);
      await request(server)
        .get('/api/v1/admin/provider-settlements/eligible')
        .set('Authorization', `Bearer ${providerA.token}`)
        .expect(403);
      await request(server)
        .get('/api/v1/admin/commission-policies')
        .set('Authorization', `Bearer ${providerA.token}`)
        .expect(403);
    });

    it('Admin truy cập đầy đủ các route /admin/*', async () => {
      const server = ctx.app.getHttpServer();
      await request(server)
        .get('/api/v1/admin/dashboard/pending')
        .set('Authorization', `Bearer ${adminUser.token}`)
        .expect(200);
      await request(server)
        .get('/api/v1/admin/dashboard/kpi?period=7d')
        .set('Authorization', `Bearer ${adminUser.token}`)
        .expect(200);
      await request(server)
        .get('/api/v1/admin/bookings')
        .set('Authorization', `Bearer ${adminUser.token}`)
        .expect(200);
      await request(server)
        .get('/api/v1/admin/commission-policies')
        .set('Authorization', `Bearer ${adminUser.token}`)
        .expect(200);
    });
  });

  describe('2. Ownership Isolation (Chống truy cập chéo)', () => {
    it('Thợ B không thao tác hoặc xem được đơn của Thợ A', async () => {
      const server = ctx.app.getHttpServer();
      await request(server)
        .post(`/api/v1/provider/bookings/${bookingAId}/confirm`)
        .set('Authorization', `Bearer ${providerB.token}`)
        .expect(403);
      await request(server)
        .get(`/api/v1/provider/bookings/${bookingAId}/settlement`)
        .set('Authorization', `Bearer ${providerB.token}`)
        .expect(403);
      await request(server)
        .get(`/api/v1/bookings/${bookingAId}`)
        .set('Authorization', `Bearer ${providerB.token}`)
        .expect(403);
    });

    it('Khách B không xem/hủy đơn của Khách A và không xem/sửa địa chỉ của Khách A', async () => {
      const server = ctx.app.getHttpServer();
      await request(server)
        .get(`/api/v1/bookings/${bookingAId}`)
        .set('Authorization', `Bearer ${customerB.token}`)
        .expect(403);
      await request(server)
        .post(`/api/v1/bookings/${bookingAId}/cancel`)
        .set('Authorization', `Bearer ${customerB.token}`)
        .send({ reason: 'Hủy trộm' })
        .expect(403);
      await request(server)
        .patch(`/api/v1/addresses/${addressAId}`)
        .set('Authorization', `Bearer ${customerB.token}`)
        .send({ fullName: 'Đổi tên' })
        .expect(404);
    });
  });

  describe('3. S32.3 - Pagination <= 50, Validation & Privacy Audit', () => {
    it('Từ chối limit > 50 với 400 Bad Request trên các API danh sách', async () => {
      const server = ctx.app.getHttpServer();
      await request(server).get('/api/v1/services/search?limit=51').expect(400);
      await request(server)
        .get('/api/v1/admin/bookings?limit=51')
        .set('Authorization', `Bearer ${adminUser.token}`)
        .expect(400);
      await request(server)
        .get('/api/v1/admin/providers?limit=51')
        .set('Authorization', `Bearer ${adminUser.token}`)
        .expect(400);
      await request(server)
        .get('/api/v1/provider/wallet?limit=51')
        .set('Authorization', `Bearer ${providerA.token}`)
        .expect(400);
    });

    it('Không rò rỉ provider_document, tọa độ riêng hay số điện thoại ra public profile', async () => {
      const res = await request(ctx.app.getHttpServer())
        .get(`/api/v1/providers/${providerA.profileId}`)
        .expect(200);

      const body = res.body as {
        documents?: unknown;
        providerDocuments?: unknown;
        phone?: unknown;
        serviceArea?: {
          centerLatitude?: unknown;
          centerLongitude?: unknown;
        } | null;
      };

      expect(body.documents).toBeUndefined();
      expect(body.providerDocuments).toBeUndefined();
      expect(body.phone).toBeUndefined();
      expect(body.serviceArea?.centerLatitude).toBeUndefined();
      expect(body.serviceArea?.centerLongitude).toBeUndefined();
    });

    it('Ẩn commissionBreakdown khỏi Customer nhưng hiển thị đầy đủ cho Provider/Admin', async () => {
      const server = ctx.app.getHttpServer();
      const customerRes = await request(server)
        .get(`/api/v1/bookings/${bookingAId}`)
        .set('Authorization', `Bearer ${customerA.token}`)
        .expect(200);
      const customerBody = customerRes.body as {
        commissionBreakdown?: unknown;
      };
      expect(customerBody.commissionBreakdown).toBeUndefined();

      const providerRes = await request(server)
        .get(`/api/v1/bookings/${bookingAId}`)
        .set('Authorization', `Bearer ${providerA.token}`)
        .expect(200);
      const providerBody = providerRes.body as {
        commissionBreakdown?: unknown;
      };
      expect(providerBody.commissionBreakdown).toMatchObject({
        serviceSubtotal: 500000,
        commissionRate: 10,
        estimatedCommission: 50000,
        estimatedNetIncome: 450000,
      });
    });
  });
});

import request from 'supertest';
import { createE2EApp, type E2EContext } from './e2e-helpers';

interface HealthResponse {
  status: string;
  database: string;
  uptimeSeconds: number;
  memory: {
    rssMb: number;
    heapUsedMb: number;
    heapTotalMb: number;
  };
}

describe('Health & App Bootstrap (e2e)', () => {
  let ctx: E2EContext;

  beforeAll(async () => {
    ctx = await createE2EApp();
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('/api/v1/health (GET) trả 200 với trạng thái database up, uptime và memory', async () => {
    const res = await request(ctx.app.getHttpServer())
      .get('/api/v1/health')
      .expect(200);

    const body = res.body as HealthResponse;
    expect(body).toMatchObject({
      status: 'ok',
      database: 'up',
    });
    expect(typeof body.uptimeSeconds).toBe('number');
    expect(typeof body.memory.rssMb).toBe('number');
    expect(typeof body.memory.heapUsedMb).toBe('number');
  });
});

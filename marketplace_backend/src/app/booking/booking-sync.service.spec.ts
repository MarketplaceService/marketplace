import type { DataSource } from 'typeorm';
import { BookingSyncService } from './booking-sync.service';

const USER_ID = '0196f000-0000-7000-8000-000000000001';

function createService(states: string[]) {
  const query = jest.fn<Promise<Array<{ state: string }>>, [string, unknown[]]>(
    () => Promise.resolve([{ state: states.shift() ?? '' }]),
  );
  const service = new BookingSyncService({ query } as unknown as DataSource);
  return { service, query };
}

describe('BookingSyncService', () => {
  it('lọc theo người dùng ở cả vai khách lẫn thợ và gồm đủ bốn bảng', async () => {
    const { service, query } = createService(['1:100|1:100|0:0|0:0']);

    await service.getRevision(USER_ID);

    expect(query).toHaveBeenCalledTimes(1);
    const [sql, params] = query.mock.calls[0];
    expect(params).toEqual([USER_ID]);
    expect(sql).toContain('b.customer_id = $1');
    expect(sql).toContain('pp.user_id = $1');
    for (const table of [
      'booking',
      'payment',
      'payment_refund',
      'provider_settlement',
    ]) {
      expect(sql).toMatch(new RegExp(`FROM ${table}\\b`));
    }
  });

  it('cùng dữ liệu thì cùng chuỗi, dữ liệu đổi thì chuỗi đổi', async () => {
    const { service } = createService([
      '2:3600.5|1:1800|0:0|0:0',
      '2:3600.5|1:1800|0:0|0:0',
      '2:3600.5|1:1801.25|0:0|0:0',
    ]);

    const first = await service.getRevision(USER_ID);
    const same = await service.getRevision(USER_ID);
    const changed = await service.getRevision(USER_ID);

    expect(first.revision).toMatch(/^[0-9a-f]{24}$/);
    expect(same.revision).toBe(first.revision);
    expect(changed.revision).not.toBe(first.revision);
  });

  it('không trả số đơn hay mốc thời gian thô ra ngoài', async () => {
    const { service } = createService(['5:9999|0:0|0:0|0:0']);

    const result = await service.getRevision(USER_ID);

    expect(Object.keys(result)).toEqual(['revision']);
    expect(result.revision).not.toContain('9999');
  });

  it('người chưa có đơn nào vẫn nhận một chuỗi ổn định', async () => {
    const { service } = createService([]);

    const first = await service.getRevision(USER_ID);
    const second = await service.getRevision(USER_ID);

    expect(first.revision).toMatch(/^[0-9a-f]{24}$/);
    expect(second.revision).toBe(first.revision);
  });
});

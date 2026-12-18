import { ServiceUnavailableException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { HealthController } from './health.controller';

function createController(query: jest.Mock) {
  return {
    controller: new HealthController({ query } as unknown as DataSource),
  };
}

describe('HealthController', () => {
  it('DB trả lời thì báo ok kèm uptime và memory', async () => {
    const query = jest.fn().mockResolvedValue([{ '?column?': 1 }]);
    const { controller } = createController(query);

    const result = await controller.check();
    expect(result).toMatchObject({
      status: 'ok',
      database: 'up',
    });
    expect(typeof result.uptimeSeconds).toBe('number');
    expect(typeof result.memory.rssMb).toBe('number');
    expect(typeof result.memory.heapUsedMb).toBe('number');
    expect(typeof result.memory.heapTotalMb).toBe('number');
    expect(typeof result.timestamp).toBe('string');
    expect(query).toHaveBeenCalledWith('SELECT 1');
  });

  it('DB lỗi thì trả 503', async () => {
    const query = jest.fn().mockRejectedValue(new Error('connection refused'));
    const { controller } = createController(query);

    await expect(controller.check()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});

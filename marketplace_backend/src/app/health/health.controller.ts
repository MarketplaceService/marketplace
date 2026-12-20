import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { InjectDataSource } from '@nestjs/typeorm';
import { apiServiceUnavailable } from 'src/shared/helpers/api-i18n';
import { DataSource } from 'typeorm';

function toMb(bytes: number): number {
  return Math.round((bytes / (1024 * 1024)) * 10) / 10;
}

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * Kiểm tra kết nối PostgreSQL, thời gian uptime và bộ nhớ tiến trình Node.js.
   */
  @Get()
  @SkipThrottle()
  @ApiOperation({
    summary: 'Kiểm tra server, kết nối PostgreSQL, uptime và memory',
  })
  async check() {
    try {
      await this.dataSource.query('SELECT 1');
    } catch {
      apiServiceUnavailable('errors.health.databaseDown');
    }

    const mem = process.memoryUsage();
    return {
      status: 'ok',
      database: 'up',
      uptimeSeconds: Math.floor(process.uptime()),
      memory: {
        rssMb: toMb(mem.rss),
        heapUsedMb: toMb(mem.heapUsed),
        heapTotalMb: toMb(mem.heapTotal),
      },
      timestamp: new Date().toISOString(),
    };
  }
}

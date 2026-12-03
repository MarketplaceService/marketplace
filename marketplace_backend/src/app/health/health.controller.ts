import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { InjectDataSource } from '@nestjs/typeorm';
import { apiServiceUnavailable } from 'src/shared/helpers/api-i18n';
import { DataSource } from 'typeorm';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * Render dùng endpoint này làm health check: deploy mới chỉ nhận traffic khi endpoint trả 200.
   * Workflow keep-alive gọi 10 phút một lần để backend không ngủ. Câu SELECT 1 còn giữ cho project
   * Supabase gói free không bị tạm dừng sau 7 ngày không hoạt động.
   */
  @Get()
  @SkipThrottle()
  @ApiOperation({ summary: 'Kiểm tra server và kết nối database' })
  async check() {
    try {
      await this.dataSource.query('SELECT 1');
    } catch {
      apiServiceUnavailable('errors.health.databaseDown');
    }
    return { status: 'ok', database: 'up' };
  }
}

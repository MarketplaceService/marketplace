import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireRoles } from 'src/core/decorators/role-with-guard.decorator';
import type { AuthenticatedRequest } from 'src/core/guards/auth.guard';
import { UserRole } from 'src/shared/types/user-role.enum';
import { CreateReportDto } from './dto/create-report.dto';
import { QueryMyReportsDto } from './dto/query-reports.dto';
import { ReportService } from './report.service';

@ApiTags('Báo cáo & Khiếu nại (reports)')
@ApiBearerAuth()
@Controller('reports')
@RequireRoles(UserRole.CUSTOMER, UserRole.PROVIDER)
export class ReportController {
  constructor(private readonly reportService: ReportService) {}

  @Post()
  @ApiOperation({
    summary: 'Gửi báo cáo vi phạm / khiếu nại gắn đơn đặt lịch hoặc hồ sơ thợ',
  })
  createReport(@Req() req: AuthenticatedRequest, @Body() dto: CreateReportDto) {
    return this.reportService.createReport(req.user.id, dto);
  }

  @Get('my')
  @ApiOperation({
    summary:
      'Xem danh sách và tiến độ xử lý khiếu nại của tôi (không lộ ghi chú nội bộ Admin)',
  })
  getMyReports(
    @Req() req: AuthenticatedRequest,
    @Query() query: QueryMyReportsDto,
  ) {
    return this.reportService.getMyReports(req.user.id, query);
  }
}

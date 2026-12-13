import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireRoles } from 'src/core/decorators/role-with-guard.decorator';
import type { AuthenticatedRequest } from 'src/core/guards/auth.guard';
import { UserRole } from 'src/shared/types/user-role.enum';
import { QueryAdminReportsDto } from './dto/query-reports.dto';
import { ResolveReportDto } from './dto/resolve-report.dto';
import { ReportService } from './report.service';

@ApiTags('Quản trị - Báo cáo vi phạm & Tranh chấp (admin/reports)')
@ApiBearerAuth()
@RequireRoles(UserRole.ADMIN)
@Controller('admin/reports')
export class AdminReportController {
  constructor(private readonly reportService: ReportService) {}

  @Get()
  @ApiOperation({
    summary:
      'Admin xem danh sách hàng chờ báo cáo vi phạm & tranh chấp (chỉ đọc)',
  })
  list(@Query() query: QueryAdminReportsDto) {
    return this.reportService.listForAdmin(query);
  }

  @Get(':id')
  @ApiOperation({
    summary:
      'Admin xem chi tiết báo cáo và bằng chứng đối chiếu (không lộ provider_document)',
  })
  getDetail(@Param('id', ParseUUIDPipe) id: string) {
    return this.reportService.getDetailForAdmin(id);
  }

  @Patch(':id/review')
  @ApiOperation({
    summary: 'Admin nhận xem xét báo cáo đang OPEN -> REVIEWING',
  })
  startReview(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.reportService.startReview(id, req.user.id);
  }

  @Post(':id/resolve')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Admin chốt kết luận báo cáo (screen21) hoặc phân xử tranh chấp & hoàn tiền (screen11)',
  })
  resolve(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResolveReportDto,
  ) {
    return this.reportService.resolveReport(
      id,
      { id: req.user.id, role: req.user.role },
      dto,
    );
  }
}

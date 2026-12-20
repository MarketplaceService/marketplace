import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireRoles } from 'src/core/decorators/role-with-guard.decorator';
import type { AuthenticatedRequest } from 'src/core/guards/auth.guard';
import { UserRole } from 'src/shared/types/user-role.enum';
import { CommissionService } from './commission.service';
import { CreateCommissionPolicyDto } from './dto/create-commission-policy.dto';
import { QueryCommissionHistoryDto } from './dto/query-commission-history.dto';

@ApiTags('Quản trị - Chính sách hoa hồng (admin/commission-policies)')
@ApiBearerAuth()
@RequireRoles(UserRole.ADMIN)
@Controller('admin/commission-policies')
export class AdminCommissionController {
  constructor(private readonly commissionService: CommissionService) {}

  @Get()
  @ApiOperation({
    summary: 'Xem tỷ lệ hoa hồng hiện hành, sắp áp dụng và lịch sử thay đổi',
  })
  listHistory(@Query() query: QueryCommissionHistoryDto) {
    return this.commissionService.listHistory(query);
  }

  @Post()
  @ApiOperation({
    summary:
      'Công bố phiên bản chính sách hoa hồng mới (0-30%, hiệu lực sau >= 7 ngày)',
  })
  publish(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateCommissionPolicyDto,
  ) {
    return this.commissionService.publishPolicy(req.user.id, dto);
  }
}

@ApiTags('Chính sách hoa hồng (provider)')
@ApiBearerAuth()
@RequireRoles(UserRole.PROVIDER)
@Controller('provider/commission-policy')
export class ProviderCommissionController {
  constructor(private readonly commissionService: CommissionService) {}

  @Get()
  @ApiOperation({
    summary: 'Thợ tra cứu tỷ lệ hoa hồng hiện hành và thay đổi sắp áp dụng',
  })
  getOverview() {
    return this.commissionService.getPolicyOverview();
  }
}

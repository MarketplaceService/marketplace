import {
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireRoles } from 'src/core/decorators/role-with-guard.decorator';
import type { AuthenticatedRequest } from 'src/core/guards/auth.guard';
import { UserRole } from 'src/shared/types/user-role.enum';
import { ListSettlementsQueryDto } from '../dto/refund.dto';
import { SettlementService } from './settlement.service';

@ApiTags('Quản trị - Quyết toán thợ mô phỏng (admin/provider-settlements)')
@ApiBearerAuth()
@RequireRoles(UserRole.ADMIN)
@Controller('admin/provider-settlements')
export class AdminSettlementController {
  constructor(private readonly settlementService: SettlementService) {}

  // Khai báo trước :bookingId để "eligible" không bị hiểu là id
  @Get('eligible')
  @ApiOperation({ summary: 'Đơn đủ điều kiện ghi nhận quyết toán' })
  eligible(@Query() query: ListSettlementsQueryDto) {
    return this.settlementService.listEligible(query);
  }

  @Get()
  @ApiOperation({ summary: 'Các quyết toán đã ghi nhận (mô phỏng)' })
  recorded(@Query() query: ListSettlementsQueryDto) {
    return this.settlementService.listRecorded(query);
  }

  @Post(':bookingId/record-simulated')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Ghi nhận quyết toán mô phỏng: ghi có ví sau khấu trừ hoa hồng, không chuyển khoản thật',
  })
  record(
    @Req() req: AuthenticatedRequest,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
  ) {
    return this.settlementService.recordSimulated(bookingId, {
      id: req.user.id,
      role: req.user.role,
    });
  }
}

@ApiTags('Quyết toán thợ mô phỏng (provider)')
@ApiBearerAuth()
@RequireRoles(UserRole.PROVIDER)
@Controller('provider/bookings/:bookingId/settlement')
export class ProviderSettlementController {
  constructor(private readonly settlementService: SettlementService) {}

  @Get()
  @ApiOperation({
    summary: 'Trạng thái quyết toán (mô phỏng) của đơn mình nhận',
  })
  get(
    @Req() req: AuthenticatedRequest,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
  ) {
    return this.settlementService.getForProvider(bookingId, {
      id: req.user.id,
      role: req.user.role,
    });
  }
}

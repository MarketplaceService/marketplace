import { Controller, Get, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireRoles } from 'src/core/decorators/role-with-guard.decorator';
import type { AuthenticatedRequest } from 'src/core/guards/auth.guard';
import { UserRole } from 'src/shared/types/user-role.enum';
import { BookingSyncService } from './booking-sync.service';

@ApiTags('Đặt lịch & Nghiệm thu (bookings)')
@ApiBearerAuth()
@Controller('bookings')
export class BookingSyncController {
  constructor(private readonly bookingSyncService: BookingSyncService) {}

  // Đường dẫn có hai đoạn nên không bị @Get(':id') của BookingController bắt nhầm
  @Get('my/revision')
  @RequireRoles(UserRole.CUSTOMER, UserRole.PROVIDER)
  @ApiOperation({
    summary:
      'Dấu vân tay các đơn của tôi (khách hoặc thợ), đổi khi đơn, thanh toán, hoàn tiền hay quyết toán thay đổi',
  })
  getMyRevision(@Req() req: AuthenticatedRequest) {
    return this.bookingSyncService.getRevision(req.user.id);
  }
}

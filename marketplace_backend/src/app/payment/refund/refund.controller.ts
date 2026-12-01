import {
  Body,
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
import {
  CreateRefundRequestDto,
  ListRefundRequestsQueryDto,
  ReviewRefundRequestDto,
} from '../dto/refund.dto';
import { RefundService } from './refund.service';

@ApiTags('Hoàn tiền mô phỏng (refunds)')
@ApiBearerAuth()
@Controller('bookings/:bookingId/refund-requests')
export class BookingRefundController {
  constructor(private readonly refundService: RefundService) {}

  @Post()
  @RequireRoles(UserRole.CUSTOMER, UserRole.PROVIDER)
  @ApiOperation({
    summary:
      'Khách yêu cầu hoàn toàn bộ tiền đã trả online (chỉ ghi nhận, không chuyển tiền)',
  })
  create(
    @Req() req: AuthenticatedRequest,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() dto: CreateRefundRequestDto,
  ) {
    return this.refundService.createRequest(
      bookingId,
      { id: req.user.id, role: req.user.role },
      dto.reason,
    );
  }

  @Get()
  @RequireRoles(UserRole.CUSTOMER, UserRole.PROVIDER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Các yêu cầu hoàn tiền của đơn' })
  list(
    @Req() req: AuthenticatedRequest,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
  ) {
    return this.refundService.listForBooking(bookingId, {
      id: req.user.id,
      role: req.user.role,
    });
  }
}

@ApiTags('Quản trị - Hoàn tiền mô phỏng (admin/refund-requests)')
@ApiBearerAuth()
@RequireRoles(UserRole.ADMIN)
@Controller('admin/refund-requests')
export class AdminRefundController {
  constructor(private readonly refundService: RefundService) {}

  @Get()
  @ApiOperation({
    summary: 'Danh sách yêu cầu hoàn tiền và khoản thu cần xử lý thủ công',
  })
  list(@Query() query: ListRefundRequestsQueryDto) {
    return this.refundService.adminList(query);
  }

  @Post(':id/approve-simulated')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Chấp thuận mô phỏng: không gọi ngân hàng hay PayOS, không đổi trạng thái payment',
  })
  approve(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewRefundRequestDto,
  ) {
    return this.refundService.approveSimulated(
      id,
      { id: req.user.id, role: req.user.role },
      dto.note,
    );
  }

  @Post(':id/reject')
  @HttpCode(200)
  @ApiOperation({ summary: 'Từ chối yêu cầu hoàn tiền kèm lý do' })
  reject(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewRefundRequestDto,
  ) {
    return this.refundService.reject(
      id,
      { id: req.user.id, role: req.user.role },
      dto.note,
    );
  }
}

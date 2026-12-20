import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireRoles } from 'src/core/decorators/role-with-guard.decorator';
import { UserRole } from 'src/shared/types/user-role.enum';
import { AdminBookingService } from './admin-booking.service';
import { AdminDashboardService } from './admin-dashboard.service';
import {
  AdminBookingsQueryDto,
  AdminKpiQueryDto,
} from './dto/admin-dashboard.dto';

@ApiTags('Quản trị - Tổng quan Dashboard (admin/dashboard)')
@ApiBearerAuth()
@RequireRoles(UserRole.ADMIN)
@Controller('admin/dashboard')
export class AdminDashboardController {
  constructor(private readonly dashboardService: AdminDashboardService) {}

  @Get('pending')
  @ApiOperation({
    summary:
      'Hàng chờ xử lý vận hành: hồ sơ thợ PENDING, khiếu nại OPEN/REVIEWING, hoàn tiền và quyết toán',
  })
  getPending() {
    return this.dashboardService.getPendingTasks();
  }

  @Get('kpi')
  @ApiOperation({
    summary:
      'Chỉ số KPI vận hành toàn sàn, doanh thu giao dịch, hoa hồng sàn, tỷ lệ tranh chấp và biểu đồ',
  })
  getKpi(@Query() query: AdminKpiQueryDto) {
    return this.dashboardService.getKpi(query);
  }
}

@ApiTags('Quản trị - Tra cứu đơn đặt lịch (admin/bookings)')
@ApiBearerAuth()
@RequireRoles(UserRole.ADMIN)
@Controller('admin/bookings')
export class AdminBookingController {
  constructor(private readonly bookingService: AdminBookingService) {}

  @Get()
  @ApiOperation({
    summary:
      'Tra cứu đơn đặt lịch đa tiêu chí phục vụ hỗ trợ vận hành (<= 50 bản ghi/trang)',
  })
  list(@Query() query: AdminBookingsQueryDto) {
    return this.bookingService.listBookings(query);
  }

  @Get(':id')
  @ApiOperation({
    summary:
      'Xem chi tiết đơn đặt lịch, lịch sử trạng thái, thanh toán, hoa hồng và khiếu nại',
  })
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.bookingService.getBookingDetail(id);
  }
}

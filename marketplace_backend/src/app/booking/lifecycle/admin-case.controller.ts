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
import { ListCasesQueryDto, ResolveCaseDto } from '../dto/booking-action.dto';
import { AdminCaseService } from './admin-case.service';

@ApiTags('Quản trị - Hồ sơ xác minh đơn (admin/booking-cases)')
@ApiBearerAuth()
@RequireRoles(UserRole.ADMIN)
@Controller('admin/booking-cases')
export class AdminCaseController {
  constructor(private readonly cases: AdminCaseService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách hồ sơ xác minh, quá hạn lên trước' })
  list(@Query() query: ListCasesQueryDto) {
    return this.cases.list(query);
  }

  @Post(':id/resolve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Xử lý hồ sơ và đánh giá lại các mốc của đơn' })
  resolve(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResolveCaseDto,
  ) {
    return this.cases.resolve(id, req.user.id, dto);
  }
}

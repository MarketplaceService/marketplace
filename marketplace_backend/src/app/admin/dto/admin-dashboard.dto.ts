import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { BookingStatus } from 'src/shared/types/booking-status.enum';

export const ADMIN_KPI_PERIODS = [
  'today',
  '7d',
  '30d',
  'month',
  'year',
  'custom',
] as const;

export const COMMISSION_CHART_GRANULARITIES = ['day', 'month', 'year'] as const;

export class AdminKpiQueryDto {
  @ApiPropertyOptional({ enum: ADMIN_KPI_PERIODS, default: '30d' })
  @IsOptional()
  @IsIn(ADMIN_KPI_PERIODS)
  period?: (typeof ADMIN_KPI_PERIODS)[number];

  @ApiPropertyOptional({
    description: 'Ngày bắt đầu (YYYY-MM-DD), bắt buộc nếu period=custom',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Định dạng ngày bắt đầu phải là YYYY-MM-DD',
  })
  from?: string;

  @ApiPropertyOptional({
    description: 'Ngày kết thúc (YYYY-MM-DD), bắt buộc nếu period=custom',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Định dạng ngày kết thúc phải là YYYY-MM-DD',
  })
  to?: string;

  @ApiPropertyOptional({
    enum: COMMISSION_CHART_GRANULARITIES,
    default: 'day',
    description: 'Độ chia biểu đồ hoa hồng theo ngày, tháng hoặc năm',
  })
  @IsOptional()
  @IsIn(COMMISSION_CHART_GRANULARITIES)
  chartGranularity?: (typeof COMMISSION_CHART_GRANULARITIES)[number];
}

export class AdminBookingsQueryDto {
  @ApiPropertyOptional({
    description: 'Tìm theo mã đơn, tên/SĐT khách hàng hoặc tên nhà cung cấp',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    description: 'Lọc theo danh mục dịch vụ (ID, slug hoặc tên)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string;

  @ApiPropertyOptional({ enum: BookingStatus })
  @IsOptional()
  @IsEnum(BookingStatus)
  status?: BookingStatus;

  @ApiPropertyOptional({ description: 'Từ ngày YYYY-MM-DD' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Định dạng ngày bắt đầu phải là YYYY-MM-DD',
  })
  from?: string;

  @ApiPropertyOptional({ description: 'Đến ngày YYYY-MM-DD' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Định dạng ngày kết thúc phải là YYYY-MM-DD',
  })
  to?: string;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 10, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ReportStatus } from 'src/shared/types/report-status.enum';

export const REPORT_FILTER_STATUSES = [
  'ALL',
  ReportStatus.OPEN,
  ReportStatus.REVIEWING,
  ReportStatus.RESOLVED,
  ReportStatus.REJECTED,
] as const;

export const REPORT_TARGET_TYPES = ['ALL', 'BOOKING', 'PROVIDER'] as const;
export const REPORT_SORT_ORDERS = ['NEWEST', 'OLDEST'] as const;

export class QueryMyReportsDto {
  @ApiPropertyOptional({ enum: REPORT_FILTER_STATUSES })
  @IsOptional()
  @IsIn(REPORT_FILTER_STATUSES)
  status?: (typeof REPORT_FILTER_STATUSES)[number];

  @ApiPropertyOptional({ description: 'Lọc theo mã đơn đặt lịch' })
  @IsOptional()
  @IsUUID()
  bookingId?: string;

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

export class QueryAdminReportsDto {
  @ApiPropertyOptional({ enum: REPORT_FILTER_STATUSES, default: 'ALL' })
  @IsOptional()
  @IsIn(REPORT_FILTER_STATUSES)
  status?: (typeof REPORT_FILTER_STATUSES)[number];

  @ApiPropertyOptional({ enum: REPORT_TARGET_TYPES, default: 'ALL' })
  @IsOptional()
  @IsIn(REPORT_TARGET_TYPES)
  targetType?: (typeof REPORT_TARGET_TYPES)[number];

  @ApiPropertyOptional({
    description:
      'Tìm kiếm theo mã báo cáo, lý do, mã đơn, người gửi hoặc nhà cung cấp',
  })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  search?: string;

  @ApiPropertyOptional({ enum: REPORT_SORT_ORDERS, default: 'NEWEST' })
  @IsOptional()
  @IsIn(REPORT_SORT_ORDERS)
  sort?: (typeof REPORT_SORT_ORDERS)[number];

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

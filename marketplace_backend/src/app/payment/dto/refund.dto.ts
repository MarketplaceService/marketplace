import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateRefundRequestDto {
  @ApiProperty({ description: 'Lý do khách yêu cầu hoàn toàn bộ tiền' })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập lý do yêu cầu hoàn tiền' })
  @MaxLength(1000)
  @Transform(trim)
  reason: string;
}

export class ReviewRefundRequestDto {
  @ApiProperty({
    description: 'Ghi chú bắt buộc của admin khi duyệt hoặc từ chối',
  })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập lý do xét duyệt' })
  @MaxLength(1000)
  @Transform(trim)
  note: string;
}

export const REFUND_LIST_STATUSES = [
  'all',
  'requested',
  'approved_simulated',
  'rejected',
] as const;

export class ListRefundRequestsQueryDto {
  @ApiPropertyOptional({ enum: REFUND_LIST_STATUSES, default: 'requested' })
  @IsOptional()
  @IsIn(REFUND_LIST_STATUSES)
  status?: (typeof REFUND_LIST_STATUSES)[number];

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

export class ListSettlementsQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

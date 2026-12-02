import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

export const NOTIFICATION_READ_STATUSES = ['all', 'unread', 'read'] as const;
export type NotificationReadStatus =
  (typeof NOTIFICATION_READ_STATUSES)[number];

export class QueryNotificationsDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 15, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 15;

  @ApiPropertyOptional({
    description: 'Chỉ lọc thông báo chưa đọc',
    example: false,
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (value === true || value === 'true') return true;
    if (value === false || value === 'false') return false;
    return undefined;
  })
  @IsBoolean()
  unreadOnly?: boolean;

  @ApiPropertyOptional({
    description: 'Lọc theo trạng thái đọc: all | unread | read',
    enum: NOTIFICATION_READ_STATUSES,
    default: 'all',
  })
  @IsOptional()
  @IsIn(NOTIFICATION_READ_STATUSES)
  status?: NotificationReadStatus;
}

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreateReportDto {
  @ApiPropertyOptional({
    description:
      'Mã đơn đặt lịch bị khiếu nại (bắt buộc có bookingId hoặc reportedProviderId)',
  })
  @IsOptional()
  @IsUUID()
  bookingId?: string;

  @ApiPropertyOptional({
    description:
      'Mã hồ sơ nhà cung cấp bị báo cáo (bắt buộc có bookingId hoặc reportedProviderId)',
  })
  @IsOptional()
  @IsUUID()
  reportedProviderId?: string;

  @ApiProperty({
    description: 'Lý do báo cáo / khiếu nại',
    example: 'Thu phí sai lệch so với giá niêm yết',
  })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng chọn hoặc nhập lý do báo cáo' })
  @MaxLength(200)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  reason: string;

  @ApiProperty({
    description: 'Mô tả chi tiết sự cố / vi phạm',
    example: 'Thiết bị tái phát lỗi chảy nước sau 24 giờ kể từ lúc bàn giao.',
  })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập mô tả chi tiết sự cố' })
  @MaxLength(2000)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  description: string;
}

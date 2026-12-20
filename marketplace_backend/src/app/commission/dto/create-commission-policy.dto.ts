import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsNotEmpty,
  IsNumber,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  MAX_COMMISSION_RATE,
  MIN_COMMISSION_RATE,
} from '../commission-calculator';

export class CreateCommissionPolicyDto {
  @ApiProperty({
    description: 'Tỷ lệ hoa hồng mới (%) trong khoảng 0 - 30',
    minimum: MIN_COMMISSION_RATE,
    maximum: MAX_COMMISSION_RATE,
    example: 12,
  })
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Tỷ lệ hoa hồng tối đa 2 chữ số thập phân' },
  )
  @Min(MIN_COMMISSION_RATE, {
    message: 'Tỷ lệ hoa hồng phải từ 0% đến 30%',
  })
  @Max(MAX_COMMISSION_RATE, {
    message: 'Tỷ lệ hoa hồng phải từ 0% đến 30%',
  })
  rate: number;

  @ApiProperty({
    description:
      'Thời điểm bắt đầu có hiệu lực (ISO-8601, phải sau thời điểm công bố ít nhất 7 ngày)',
    example: '2026-12-30T00:00:00+07:00',
  })
  @IsDateString({}, { message: 'Thời điểm hiệu lực không hợp lệ' })
  effectiveAt: string;

  @ApiProperty({
    description: 'Lý do thay đổi chính sách hoa hồng',
    maxLength: 1000,
    example: 'Điều chỉnh phí duy trì hệ thống đặt lịch và hỗ trợ vận hành.',
  })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập lý do thay đổi chính sách hoa hồng' })
  @MaxLength(1000)
  reason: string;
}

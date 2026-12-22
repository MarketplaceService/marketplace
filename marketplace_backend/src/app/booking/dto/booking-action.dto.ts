import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class BookingReasonDto {
  @ApiProperty({ description: 'Lý do từ chối hoặc hủy đơn' })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập lý do' })
  @MaxLength(500)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  reason: string;
}

export class CompleteBookingDto {
  @ApiPropertyOptional({
    description:
      'Khách xác nhận đã làm xong dù thiếu ảnh nghiệm thu. Cần kèm expectedTotal',
  })
  @IsOptional()
  @IsBoolean()
  acknowledgeMissingPhotos?: boolean;

  @ApiPropertyOptional({
    description: 'Tổng tiền khách đang thấy, phải khớp số tiền hiện tại',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  expectedTotal?: number;
}

export class ReportWorkDto {
  @ApiProperty({
    description:
      'true: khách báo thợ đang làm. false: phủ nhận lời báo của bên kia, mở hồ sơ xác minh',
  })
  @IsBoolean()
  working: boolean;
}

export class ConfirmCashDto {
  @ApiProperty({ description: 'Số tiền đã thu, phải khớp khoản đang phải thu' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  amount: number;
}

export const CASE_ACTIONS = ['RESUME', 'CANCEL', 'SWITCH_TO_CASH'] as const;
export type CaseAction = (typeof CASE_ACTIONS)[number];

export class ResolveCaseDto {
  @ApiProperty({
    enum: CASE_ACTIONS,
    description:
      'RESUME: tiếp tục theo mốc cũ. CANCEL: đóng đơn, mở yêu cầu hoàn nếu có tiền. SWITCH_TO_CASH: chuyển sang trả trực tiếp',
  })
  @IsIn(CASE_ACTIONS)
  action: CaseAction;

  @ApiProperty({ description: 'Căn cứ xử lý, chỉ Admin xem được' })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập căn cứ xử lý' })
  @MaxLength(1000)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  note: string;
}

export class ListCasesQueryDto {
  @ApiPropertyOptional({ enum: ['OPEN', 'OVERDUE', 'RESOLVED'] })
  @IsOptional()
  @IsIn(['OPEN', 'OVERDUE', 'RESOLVED'])
  status?: 'OPEN' | 'OVERDUE' | 'RESOLVED';

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
}

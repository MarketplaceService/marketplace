import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { ReportStatus } from 'src/shared/types/report-status.enum';

export const RESOLVE_REPORT_DECISIONS = [
  ReportStatus.RESOLVED,
  ReportStatus.REJECTED,
] as const;

export const DISPUTE_RESOLUTION_ACTIONS = [
  'NONE',
  'KEEP_FOR_PROVIDER',
  'REFUND_CUSTOMER',
] as const;

export class ResolveReportDto {
  @ApiProperty({
    enum: RESOLVE_REPORT_DECISIONS,
    description:
      'Kết luận báo cáo: RESOLVED (giải quyết/chấp nhận) hoặc REJECTED (từ chối/bác bỏ)',
  })
  @IsIn(RESOLVE_REPORT_DECISIONS)
  decision: (typeof RESOLVE_REPORT_DECISIONS)[number];

  @ApiProperty({
    description:
      'Ghi chú kết luận xử lý nội bộ của Quản trị viên (lưu vào report.resolution_note)',
  })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập ghi chú kết luận xử lý' })
  @MaxLength(2000)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  resolutionNote: string;

  @ApiPropertyOptional({
    enum: DISPUTE_RESOLUTION_ACTIONS,
    default: 'NONE',
    description:
      'Hành động phân xử tranh chấp đơn hàng (screen11): KEEP_FOR_PROVIDER (giữ đơn COMPLETED cho thợ) hoặc REFUND_CUSTOMER (chuyển COMPLETED -> CANCELLED và hoàn tiền qua BookingPaymentPort.cancelOrRefund)',
  })
  @IsOptional()
  @IsIn(DISPUTE_RESOLUTION_ACTIONS)
  disputeAction?: (typeof DISPUTE_RESOLUTION_ACTIONS)[number];
}

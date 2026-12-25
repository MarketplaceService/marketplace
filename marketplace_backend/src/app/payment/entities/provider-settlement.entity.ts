import { Booking } from 'src/app/booking/entities/booking.entity';
import { ProviderProfile } from 'src/app/provider/entities/provider-profile.entity';
import { User } from 'src/app/user/entities/user.entity';
import { BaseUuidEntity } from 'src/config/database/base-uuid.entity';
import { ProviderSettlementStatus } from 'src/shared/types/provider-settlement-status.enum';
import { decimalColumnTransformer } from 'src/shared/utils/decimal-column.transformer';
import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  Unique,
} from 'typeorm';
import { Payment } from './payment.entity';

/**
 * Ghi nhận quyết toán cho thợ, chỉ mô phỏng: không có tiền nào được chuyển.
 * Mỗi đơn tối đa một bản ghi (BR12), giữ bằng unique trên booking_id.
 */
@Entity('provider_settlement')
@Unique('uq_provider_settlement_booking', ['bookingId'])
@Index('idx_provider_settlement_provider', ['providerId', 'createdAt'])
@Check('chk_provider_settlement_amount_positive', 'amount >= 0')
@Check('chk_provider_settlement_gross_positive', 'gross_amount > 0')
@Check(
  'chk_provider_settlement_commission_rate',
  'commission_rate >= 0 AND commission_rate <= 30',
)
@Check(
  'chk_provider_settlement_commission_non_negative',
  'commission_amount >= 0',
)
@Check(
  'chk_provider_settlement_net_balance',
  'net_amount >= 0 AND net_amount = gross_amount - commission_amount',
)
@Check('chk_provider_settlement_simulated', 'is_simulated = true')
export class ProviderSettlement extends BaseUuidEntity {
  @Column({ type: 'uuid' })
  bookingId: string;

  @Column({ type: 'uuid' })
  providerId: string;

  // Khoản thanh toán online được quyết toán
  @Column({ type: 'uuid' })
  paymentId: string;

  // Số tiền thợ thực nhận quyết toán (= netAmount, giữ cột amount để tương thích ngược)
  @Column({
    type: 'decimal',
    precision: 18,
    scale: 2,
    transformer: decimalColumnTransformer,
  })
  amount: number;

  // Số tiền online gốc khách đã thanh toán qua PayOS
  @Column({
    type: 'decimal',
    precision: 18,
    scale: 2,
    transformer: decimalColumnTransformer,
  })
  grossAmount: number;

  // Tỷ lệ hoa hồng áp dụng theo đơn (0 - 30%)
  @Column({
    type: 'decimal',
    precision: 5,
    scale: 2,
    default: 0,
    transformer: decimalColumnTransformer,
  })
  commissionRate: number;

  // Số tiền hoa hồng nền tảng được hưởng
  @Column({
    type: 'decimal',
    precision: 18,
    scale: 2,
    default: 0,
    transformer: decimalColumnTransformer,
  })
  commissionAmount: number;

  // Số tiền quyết toán cho Thợ (= grossAmount - commissionAmount)
  @Column({
    type: 'decimal',
    precision: 18,
    scale: 2,
    transformer: decimalColumnTransformer,
  })
  netAmount: number;

  // Kiểu provider_settlement_status_enum trùng tên TypeORM tự đặt nên không khai báo enumName
  @Column({
    type: 'enum',
    enum: ProviderSettlementStatus,
    default: ProviderSettlementStatus.RECORDED_SIMULATED,
  })
  status: ProviderSettlementStatus;

  /** null: hệ thống tự ghi nhận khi quá hạn 72 giờ */
  @Column({ type: 'uuid', nullable: true })
  recordedBy: string | null;

  // Luôn true. CHECK trong DB giữ bất biến này
  @Column({ type: 'boolean', default: true })
  isSimulated: boolean;

  @ManyToOne(() => Booking, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'booking_id',
    foreignKeyConstraintName: 'FK_provider_settlement_booking',
  })
  booking: Booking;

  @ManyToOne(() => ProviderProfile, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'provider_id',
    foreignKeyConstraintName: 'FK_provider_settlement_provider',
  })
  provider: ProviderProfile;

  @ManyToOne(() => Payment, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'payment_id',
    foreignKeyConstraintName: 'FK_provider_settlement_payment',
  })
  payment: Payment;

  @ManyToOne(() => User, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'recorded_by',
    foreignKeyConstraintName: 'FK_provider_settlement_recorded_by',
  })
  recordedByUser: User | null;
}

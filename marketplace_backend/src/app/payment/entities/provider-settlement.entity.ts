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
@Check('chk_provider_settlement_amount_positive', 'amount > 0')
@Check('chk_provider_settlement_simulated', 'is_simulated = true')
export class ProviderSettlement extends BaseUuidEntity {
  @Column({ type: 'uuid' })
  bookingId: string;

  @Column({ type: 'uuid' })
  providerId: string;

  // Khoản thanh toán online được quyết toán
  @Column({ type: 'uuid' })
  paymentId: string;

  // MVP: thợ nhận 100% số tiền khách đã trả, chưa tính hoa hồng
  @Column({
    type: 'decimal',
    precision: 18,
    scale: 2,
    transformer: decimalColumnTransformer,
  })
  amount: number;

  // Kiểu provider_settlement_status_enum trùng tên TypeORM tự đặt nên không khai báo enumName
  @Column({
    type: 'enum',
    enum: ProviderSettlementStatus,
    default: ProviderSettlementStatus.RECORDED_SIMULATED,
  })
  status: ProviderSettlementStatus;

  @Column({ type: 'uuid' })
  recordedBy: string;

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

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'recorded_by',
    foreignKeyConstraintName: 'FK_provider_settlement_recorded_by',
  })
  recordedByUser: User;
}

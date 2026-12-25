import { Booking } from 'src/app/booking/entities/booking.entity';
import { User } from 'src/app/user/entities/user.entity';
import { BaseUuidEntity } from 'src/config/database/base-uuid.entity';
import { RefundRequestStatus } from 'src/shared/types/refund-request-status.enum';
import { decimalColumnTransformer } from 'src/shared/utils/decimal-column.transformer';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { Payment } from './payment.entity';

/**
 * Yêu cầu hoàn tiền của khách và quyết định của admin. Chỉ là nghiệp vụ mô phỏng:
 * duyệt yêu cầu không gọi ngân hàng hay PayOS, và không đổi trạng thái của payment.
 */
@Entity('payment_refund')
@Index('idx_payment_refund_booking', ['bookingId', 'createdAt'])
@Index('idx_payment_refund_status', ['status', 'createdAt'])
// Mỗi đơn chỉ có một yêu cầu đang chờ duyệt
@Index('uq_payment_refund_open_booking', ['bookingId'], {
  unique: true,
  where: "status = 'requested'",
})
// Mỗi khoản thanh toán chỉ được chấp thuận hoàn một lần
@Index('uq_payment_refund_approved_payment', ['paymentId'], {
  unique: true,
  where: "status = 'approved_simulated'",
})
@Check('chk_payment_refund_amount_positive', 'amount > 0')
@Check('chk_payment_refund_not_real_transfer', 'is_real_transfer = false')
export class PaymentRefund extends BaseUuidEntity {
  @Column({ type: 'uuid' })
  bookingId: string;

  @Column({ type: 'uuid' })
  paymentId: string;

  /** null: hệ thống mở yêu cầu khi đóng đơn */
  @Column({ type: 'uuid', nullable: true })
  requestedBy: string | null;

  // Luôn hoàn toàn bộ số tiền của khoản thanh toán
  @Column({
    type: 'decimal',
    precision: 18,
    scale: 2,
    transformer: decimalColumnTransformer,
  })
  amount: number;

  @Column({ type: 'text' })
  reason: string;

  @Column({
    type: 'enum',
    enum: RefundRequestStatus,
    enumName: 'refund_request_status_enum',
    default: RefundRequestStatus.REQUESTED,
  })
  status: RefundRequestStatus;

  @Column({ type: 'uuid', nullable: true })
  reviewedBy: string | null;

  @Column({ type: 'text', nullable: true })
  reviewNote: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  reviewedAt: Date | null;

  @Column({ type: 'timestamptz' })
  dueAt: Date;

  /** true: hệ thống tự duyệt mô phỏng sau khi quá hạn */
  @Column({ type: 'boolean', default: false })
  autoApproved: boolean;

  // Luôn false: hệ thống không chuyển tiền hoàn thật. CHECK trong DB giữ bất biến này
  @Column({ type: 'boolean', default: false })
  isRealTransfer: boolean;

  @ManyToOne(() => Booking, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'booking_id',
    foreignKeyConstraintName: 'FK_payment_refund_booking',
  })
  booking: Booking;

  @ManyToOne(() => Payment, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'payment_id',
    foreignKeyConstraintName: 'FK_payment_refund_payment',
  })
  payment: Payment;

  @ManyToOne(() => User, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'requested_by',
    foreignKeyConstraintName: 'FK_payment_refund_requested_by',
  })
  requestedByUser: User | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'reviewed_by',
    foreignKeyConstraintName: 'FK_payment_refund_reviewed_by',
  })
  reviewedByUser: User | null;
}

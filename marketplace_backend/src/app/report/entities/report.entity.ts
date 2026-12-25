import { Booking } from 'src/app/booking/entities/booking.entity';
import { ProviderProfile } from 'src/app/provider/entities/provider-profile.entity';
import { User } from 'src/app/user/entities/user.entity';
import { BaseUuidEntity } from 'src/config/database/base-uuid.entity';
import { ReportStatus } from 'src/shared/types/report-status.enum';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';

@Entity('report')
@Index('idx_report_reporter_recent', ['reporterId', 'createdAt'])
@Index('idx_report_admin_queue', ['status'])
@Index('idx_report_open_queue', ['createdAt', 'id'], {
  where: `"status" IN ('OPEN', 'REVIEWING')`,
})
@Index('idx_report_booking', ['bookingId'])
@Index('idx_report_provider', ['reportedProviderId'])
@Check(
  'chk_report_target_present',
  '(booking_id IS NOT NULL OR reported_provider_id IS NOT NULL)',
)
export class Report extends BaseUuidEntity {
  @Column({ type: 'uuid' })
  reporterId: string;

  @Column({ type: 'uuid', nullable: true })
  bookingId: string | null;

  @Column({ type: 'uuid', nullable: true })
  reportedProviderId: string | null;

  @Column({ type: 'text' })
  reason: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({
    type: 'enum',
    enum: ReportStatus,
    enumName: 'report_status',
    default: ReportStatus.OPEN,
  })
  status: ReportStatus;

  /** Hạn xử lý, tính từ lúc gửi và không đổi khi Admin nhận xem xét */
  @Column({ type: 'timestamptz' })
  dueAt: Date;

  @Column({ type: 'uuid', nullable: true })
  resolvedBy: string | null;

  @Column({ type: 'text', nullable: true })
  resolutionNote: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  resolvedAt: Date | null;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'reporter_id',
    foreignKeyConstraintName: 'FK_report_reporter',
  })
  reporter: User;

  @ManyToOne(() => Booking, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'booking_id',
    foreignKeyConstraintName: 'FK_report_booking',
  })
  booking: Booking | null;

  @ManyToOne(() => ProviderProfile, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'reported_provider_id',
    foreignKeyConstraintName: 'FK_report_provider',
  })
  reportedProvider: ProviderProfile | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'resolved_by',
    foreignKeyConstraintName: 'FK_report_resolved_by',
  })
  resolvedByUser: User | null;
}

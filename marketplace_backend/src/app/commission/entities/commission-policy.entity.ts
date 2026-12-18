import { User } from 'src/app/user/entities/user.entity';
import { BaseUuidEntity } from 'src/config/database/base-uuid.entity';
import { decimalColumnTransformer } from 'src/shared/utils/decimal-column.transformer';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';

@Entity('commission_policy')
@Index('idx_commission_policy_effective', ['effectiveAt', 'publishedAt'])
@Check('chk_commission_policy_rate', 'rate >= 0 AND rate <= 30')
@Check(
  'chk_commission_policy_previous_rate',
  'previous_rate IS NULL OR (previous_rate >= 0 AND previous_rate <= 30)',
)
export class CommissionPolicy extends BaseUuidEntity {
  @Column({
    type: 'decimal',
    precision: 5,
    scale: 2,
    transformer: decimalColumnTransformer,
  })
  rate: number;

  @Column({
    type: 'decimal',
    precision: 5,
    scale: 2,
    nullable: true,
    transformer: decimalColumnTransformer,
  })
  previousRate: number | null;

  @Column({ type: 'text' })
  reason: string;

  @Column({ type: 'timestamptz' })
  effectiveAt: Date;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  publishedAt: Date;

  @Column({ type: 'uuid', nullable: true })
  publishedBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'published_by',
    foreignKeyConstraintName: 'FK_commission_policy_published_by',
  })
  publishedByUser: User | null;
}

import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NotificationModule } from 'src/app/notification/notification.module';
import { ProviderProfile } from 'src/app/provider/entities/provider-profile.entity';
import {
  AdminCommissionController,
  ProviderCommissionController,
} from './commission.controller';
import { CommissionService } from './commission.service';
import { CommissionPolicy } from './entities/commission-policy.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([CommissionPolicy, ProviderProfile]),
    NotificationModule,
  ],
  controllers: [AdminCommissionController, ProviderCommissionController],
  providers: [CommissionService],
  exports: [CommissionService],
})
export class CommissionModule {}

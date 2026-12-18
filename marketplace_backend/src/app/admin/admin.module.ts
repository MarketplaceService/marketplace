import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Booking } from 'src/app/booking/entities/booking.entity';
import { PaymentRefund } from 'src/app/payment/entities/payment-refund.entity';
import { Payment } from 'src/app/payment/entities/payment.entity';
import { ProviderSettlement } from 'src/app/payment/entities/provider-settlement.entity';
import { PaymentModule } from 'src/app/payment/payment.module';
import { ProviderProfile } from 'src/app/provider/entities/provider-profile.entity';
import { Report } from 'src/app/report/entities/report.entity';
import { ServiceCategory } from 'src/app/service/entities/service-category.entity';
import { AdminBookingService } from './admin-booking.service';
import {
  AdminBookingController,
  AdminDashboardController,
} from './admin.controller';
import { AdminDashboardService } from './admin-dashboard.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ProviderProfile,
      Report,
      PaymentRefund,
      Booking,
      Payment,
      ProviderSettlement,
      ServiceCategory,
    ]),
    PaymentModule,
  ],
  controllers: [AdminDashboardController, AdminBookingController],
  providers: [AdminDashboardService, AdminBookingService],
})
export class AdminModule {}

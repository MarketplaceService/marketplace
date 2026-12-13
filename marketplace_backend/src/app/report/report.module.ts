import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BookingModule } from '../booking/booking.module';
import { Booking } from '../booking/entities/booking.entity';
import { ChatModule } from '../chat/chat.module';
import { NotificationModule } from '../notification/notification.module';
import { ProviderSettlement } from '../payment/entities/provider-settlement.entity';
import { PaymentModule } from '../payment/payment.module';
import { ProviderProfile } from '../provider/entities/provider-profile.entity';
import { User } from '../user/entities/user.entity';
import { AdminReportController } from './admin-report.controller';
import { Report } from './entities/report.entity';
import { ReportController } from './report.controller';
import { ReportService } from './report.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Report,
      Booking,
      ProviderProfile,
      ProviderSettlement,
      User,
    ]),
    BookingModule,
    PaymentModule,
    ChatModule,
    NotificationModule,
  ],
  controllers: [ReportController, AdminReportController],
  providers: [ReportService],
  exports: [ReportService],
})
export class ReportModule {}

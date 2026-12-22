import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Address } from '../address/entities/address.entity';
import { ProviderProfile } from '../provider/entities/provider-profile.entity';
import { ProviderServiceArea } from '../provider/entities/provider-service-area.entity';
import { ProviderAvailability } from '../scheduling/entities/provider-availability.entity';
import { ProviderTimeOff } from '../scheduling/entities/provider-time-off.entity';
import { Service } from '../service/entities/service.entity';
import { PaymentModule } from '../payment/payment.module';
import { StorageModule } from '../storage/storage.module';
import { BookingSyncController } from './booking-sync.controller';
import { BookingSyncService } from './booking-sync.service';
import { ReviewModule } from '../review/review.module';
import { ChatModule } from '../chat/chat.module';
import { CommissionModule } from '../commission/commission.module';
import { NotificationModule } from '../notification/notification.module';
import { BookingController } from './booking.controller';
import { BookingService } from './booking.service';
import { BookingStatusHistory } from './entities/booking-status-history.entity';
import { Booking } from './entities/booking.entity';
import { AdminCaseController } from './lifecycle/admin-case.controller';
import { AdminCaseService } from './lifecycle/admin-case.service';
import { BookingLifecycleService } from './lifecycle/booking-lifecycle.service';
import { LifecycleNoticeService } from './lifecycle/lifecycle-notice.service';
import { LifecycleRealtime } from './lifecycle/lifecycle-realtime';
import { ProviderBookingController } from './provider-booking.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Booking,
      BookingStatusHistory,
      Service,
      ProviderProfile,
      ProviderServiceArea,
      Address,
      ProviderAvailability,
      ProviderTimeOff,
    ]),
    StorageModule,
    // Cung cấp BookingPaymentPort (bản TypeOrmPaymentPort)
    PaymentModule,
    ReviewModule,
    ChatModule,
    CommissionModule,
    NotificationModule,
  ],
  controllers: [
    BookingController,
    ProviderBookingController,
    BookingSyncController,
    AdminCaseController,
  ],
  providers: [
    BookingService,
    BookingSyncService,
    BookingLifecycleService,
    LifecycleNoticeService,
    LifecycleRealtime,
    AdminCaseService,
  ],
  exports: [BookingService, LifecycleRealtime],
})
export class BookingModule {}

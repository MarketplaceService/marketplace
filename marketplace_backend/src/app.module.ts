import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env.validation';
import { allConfig } from './config/configuration';
import { PinoLoggerModule } from './config/logger/logger.module';
import { AppThrottlerModule } from './config/throttler/throttler.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TypeOrmConfigService } from './config/database/typeorm-config.service';
import { CorrelationIdMiddleware } from './core/middlewares/correlation-id.middleware';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard } from '@nestjs/throttler';
import { AllExceptionFilter } from './core/filters/all-exceptions.filter';
import { UserModule } from './app/user/user.module';
import { AuthModule } from './app/auth/auth.module';
import { EmailModule } from './app/email/email.module';
import { AddressModule } from './app/address/address.module';
import { ProviderModule } from './app/provider/provider.module';
import { ServiceModule } from './app/service/service.module';
import { SchedulingModule } from './app/scheduling/scheduling.module';
import { GeocodingModule } from './app/geocoding/geocoding.module';
import { BookingModule } from './app/booking/booking.module';
import { ReviewModule } from './app/review/review.module';
import { ChatModule } from './app/chat/chat.module';
import { NotificationModule } from './app/notification/notification.module';
import { RealtimeModule } from './app/realtime/realtime.module';
import { ReportModule } from './app/report/report.module';
import { CommissionModule } from './app/commission/commission.module';
import { AdminModule } from './app/admin/admin.module';
import { HealthModule } from './app/health/health.module';
import { ScheduleModule } from '@nestjs/schedule';

const envFile =
  process.env.NODE_ENV === 'production'
    ? ['.env.prod', '.env']
    : ['.env.dev', '.env'];

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true, // Khai báo để các hàm module khác có thể truy cập được mà không cần khai báo lại vào import
      cache: true, // Lưu vào bộ nhớ đệm các file đọc được
      validate: validateEnv,
      envFilePath: envFile,
      load: allConfig,
    }),
    PinoLoggerModule,
    AppThrottlerModule,
    TypeOrmModule.forRootAsync({ useClass: TypeOrmConfigService }),
    UserModule,
    AuthModule,
    EmailModule,
    AddressModule,
    ProviderModule,
    ServiceModule,
    SchedulingModule,
    GeocodingModule,
    BookingModule,
    ReviewModule,
    ChatModule,
    NotificationModule,
    RealtimeModule,
    ReportModule,
    CommissionModule,
    AdminModule,
    HealthModule,
    ScheduleModule.forRoot(),
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_FILTER,
      useClass: AllExceptionFilter,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(CorrelationIdMiddleware).forRoutes('*path');
  }
}

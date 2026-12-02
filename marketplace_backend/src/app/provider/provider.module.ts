import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { NotificationModule } from '../notification/notification.module';
import { ReviewModule } from '../review/review.module';
import { StorageModule } from '../storage/storage.module';
import { ServiceCategory } from '../service/entities/service-category.entity';
import { Service } from '../service/entities/service.entity';
import { User } from '../user/entities/user.entity';
import { AdminProviderController } from './admin-provider.controller';
import { ProviderDocument } from './entities/provider-document.entity';
import { ProviderProfile } from './entities/provider-profile.entity';
import { ProviderServiceArea } from './entities/provider-service-area.entity';
import { ProviderController } from './provider.controller';
import { ProviderService } from './provider.service';
import { PublicProviderController } from './public-provider.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ProviderProfile,
      ProviderDocument,
      ProviderServiceArea,
      Service,
      ServiceCategory,
      User,
    ]),
    AuthModule,
    StorageModule,
    NotificationModule,
    ReviewModule,
  ],
  controllers: [
    ProviderController,
    AdminProviderController,
    PublicProviderController,
  ],
  providers: [ProviderService],
  exports: [ProviderService],
})
export class ProviderModule {}

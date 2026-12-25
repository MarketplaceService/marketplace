import { NotificationModule } from '../notification/notification.module';
import { LifecycleSignal } from './lifecycle-signal';
import { WalletService } from './wallet/wallet.service';
import {
  WalletController,
  AdminWalletController,
} from './wallet/wallet.controller';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BookingPaymentPort } from 'src/app/booking/booking-payment.port';
import { Booking } from 'src/app/booking/entities/booking.entity';
import { PaymentRefund } from './entities/payment-refund.entity';
import { Payment } from './entities/payment.entity';
import { ProviderSettlement } from './entities/provider-settlement.entity';
import { DemoPaymentGateway } from './gateways/demo-payment.gateway';
import { PaymentGatewayRegistry } from './gateways/payment-gateway.registry';
import {
  BookingPaymentController,
  DemoPaymentController,
  PaymentController,
  PayosWebhookController,
} from './payment.controller';
import { PaymentService } from './payment.service';
import { PayosService } from './payos/payos.service';
import {
  AdminRefundController,
  BookingRefundController,
} from './refund/refund.controller';
import { RefundService } from './refund/refund.service';
import {
  AdminSettlementController,
  ProviderSettlementController,
} from './settlement/settlement.controller';
import { SettlementService } from './settlement/settlement.service';
import { TypeOrmPaymentPort } from './typeorm-payment.port';

// Không import BookingModule (BookingModule import module này), chỉ dùng repository Booking
@Module({
  imports: [
    NotificationModule,
    TypeOrmModule.forFeature([
      Payment,
      PaymentRefund,
      ProviderSettlement,
      Booking,
    ]),
  ],
  controllers: [
    WalletController,
    AdminWalletController,
    PaymentController,
    PayosWebhookController,
    BookingPaymentController,
    DemoPaymentController,
    BookingRefundController,
    AdminRefundController,
    AdminSettlementController,
    ProviderSettlementController,
  ],
  providers: [
    LifecycleSignal,
    WalletService,
    PayosService,
    DemoPaymentGateway,
    PaymentGatewayRegistry,
    PaymentService,
    RefundService,
    SettlementService,
    TypeOrmPaymentPort,
    { provide: BookingPaymentPort, useExisting: TypeOrmPaymentPort },
  ],
  exports: [
    BookingPaymentPort,
    WalletService,
    SettlementService,
    LifecycleSignal,
  ],
})
export class PaymentModule {}

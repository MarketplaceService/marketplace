import {
  capacity,
  CREDIT_LIMIT,
  LostCod,
  WalletLedger,
  walletFunds,
} from '../payment/wallet/wallet-ledger';
import { WalletService } from '../payment/wallet/wallet.service';
import { LifecycleSignal } from '../payment/lifecycle-signal';
import { Payment } from '../payment/entities/payment.entity';
import { ConflictException, Injectable, Optional } from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes } from 'crypto';
import { Address } from 'src/app/address/entities/address.entity';
import { ChatService } from 'src/app/chat/chat.service';
import {
  calculateCommissionAmount,
  DEFAULT_COMMISSION_RATE,
  extractBookingFeeParts,
} from 'src/app/commission/commission-calculator';
import { CommissionService } from 'src/app/commission/commission.service';
import { NotificationService } from 'src/app/notification/notification.service';
import { ProviderProfile } from 'src/app/provider/entities/provider-profile.entity';
import { RealtimePublisher } from 'src/app/realtime/realtime.publisher';
import { ProviderServiceArea } from 'src/app/provider/entities/provider-service-area.entity';
import { ProviderAvailability } from 'src/app/scheduling/entities/provider-availability.entity';
import { ProviderTimeOff } from 'src/app/scheduling/entities/provider-time-off.entity';
import { buildDaySlots } from 'src/app/scheduling/slot-calculator';
import { MAX_DAYS_AHEAD } from 'src/app/scheduling/slot.service';
import { Service } from 'src/app/service/entities/service.entity';
import { calculateHaversineKm } from 'src/app/service/service.service';
import { PrivateStorageService } from 'src/app/storage/private-storage.service';
import {
  apiBadRequest,
  apiConflict,
  apiForbidden,
  apiNotFound,
  translateApiMessage,
} from 'src/shared/helpers/api-i18n';
import { BookingStatus } from 'src/shared/types/booking-status.enum';
import { PaymentMethod } from 'src/shared/types/payment-method.enum';
import { PaymentStatus } from 'src/shared/types/payment-status.enum';
import { NotificationType } from 'src/shared/types/notification-type.enum';
import { ServiceStatus } from 'src/shared/types/service-status.enum';
import { UserRole } from 'src/shared/types/user-role.enum';
import { VerificationStatus } from 'src/shared/types/verification-status.enum';
import { getPgDriverErrorCode } from 'src/shared/utils/pg-error';
import {
  addDays,
  dayOfWeekOf,
  isValidDateOnly,
  todayInVietnam,
  toVnDisplay,
  toVnIsoString,
  vnDateTime,
} from 'src/shared/utils/vn-time';
import {
  DataSource,
  EntityManager,
  In,
  LessThan,
  MoreThan,
  Repository,
} from 'typeorm';
import { v7 as uuidv7 } from 'uuid';
import {
  BOOKING_IMAGE_EXTENSIONS,
  validateUploadedBookingImages,
} from './booking-image-upload';
import {
  BookingPaymentPort,
  BookingPaymentSummary,
} from './booking-payment.port';
import {
  calculateBaseTotalFromSnapshot,
  calculateBookingPrice,
  calculateExtraMaterialsTotal,
} from './booking-pricing';
import {
  assertBookingTransition,
  BookingActorRole,
  hasRequiredInspectionPhotos,
} from './booking-state-machine';
import {
  BookingAddressSnapshot,
  BookingInspectionData,
  InspectionPhoto,
} from './booking.types';
import { CompleteBookingDto } from './dto/booking-action.dto';
import { CreateBookingDto } from './dto/create-booking.dto';
import { PreviewBookingDto } from './dto/preview-booking.dto';
import {
  GetMyBookingsQueryDto,
  GetProviderBookingsQueryDto,
  GetProviderWalletQueryDto,
} from './dto/query-bookings.dto';
import { SubmitInspectionDto } from './dto/submit-inspection.dto';
import { loadAcceptDeadline } from './lifecycle/accept-deadline';
import {
  bookingParties,
  enqueueNotice,
  hasOpenHold,
  loadLifecycleFacts,
  openCase,
  openHoldSql,
  recordHistory,
} from './lifecycle/booking-case';
import { LifecycleRealtime } from './lifecycle/lifecycle-realtime';
import {
  ACCEPTANCE_MS,
  currentDeadline,
  describeLifecycle,
  directCash,
  isMoneyClear,
  LifecycleFacts,
  LifecycleViewer,
  markCompleted,
  markStarted,
  MAX_INSPECTION_EDITS,
  moneyState,
  NO_FACTS,
  START_GRACE_MS,
} from './lifecycle/lifecycle-rules';
import { BookingStatusHistory } from './entities/booking-status-history.entity';
import { Booking } from './entities/booking.entity';

const ACTIVE_BOOKING_STATUSES = [
  BookingStatus.PENDING,
  BookingStatus.CONFIRMED,
  BookingStatus.IN_PROGRESS,
];

// Mốc hoàn tất bất biến từ nhật ký trạng thái, tránh lệch tháng doanh thu khi booking.updated_at thay đổi sau này
const COMPLETED_AT_EXPR = `COALESCE(booking.completed_at, (SELECT MIN(h.created_at) FROM booking_status_history h WHERE h.booking_id = booking.id AND h.new_status = 'COMPLETED'), booking.updated_at)`;

type ProviderSettlementLabel =
  | 'RECORDED_SIMULATED'
  | 'PENDING'
  | 'CASH_DIRECT'
  | 'REFUND_BLOCKED'
  | 'UNDER_REVIEW';

/** Thao tác tới khi bước đã hết hạn. Kết quả do bộ xử lý thời hạn quyết định, không theo ai bấm trước */
class DeadlinePassedError extends ConflictException {
  constructor() {
    super(translateApiMessage('errors.booking.deadlinePassed'));
  }
}

interface AreaEvaluation {
  inServiceArea: boolean;
  distanceKm: number | null;
  matchedAreaName: string | null;
  matchedRadiusKm: number | null;
}

function buildMonthSequence(endMonth: string, count: number): string[] {
  const [yearStr, monthStr] = endMonth.split('-');
  const year = Number(yearStr);
  const monthIndex = Number(monthStr) - 1;
  const result: string[] = [];

  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(year, monthIndex - i, 1));
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    result.push(`${y}-${m}`);
  }

  return result;
}

function monthRangeInVn(month: string): { start: Date; end: Date } {
  const [yearStr, monthStr] = month.split('-');
  const year = Number(yearStr);
  const monthNum = Number(monthStr);
  const startDate = `${yearStr}-${monthStr}-01`;
  const nextDateObj = new Date(Date.UTC(year, monthNum, 1));
  const nextYear = nextDateObj.getUTCFullYear();
  const nextMonth = String(nextDateObj.getUTCMonth() + 1).padStart(2, '0');
  const endDate = `${nextYear}-${nextMonth}-01`;

  return {
    start: vnDateTime(startDate, '00:00'),
    end: vnDateTime(endDate, '00:00'),
  };
}

@Injectable()
export class BookingService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Booking)
    private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(BookingStatusHistory)
    private readonly historyRepo: Repository<BookingStatusHistory>,
    @InjectRepository(Service)
    private readonly serviceRepo: Repository<Service>,
    @InjectRepository(ProviderProfile)
    private readonly profileRepo: Repository<ProviderProfile>,
    @InjectRepository(ProviderServiceArea)
    private readonly areaRepo: Repository<ProviderServiceArea>,
    @InjectRepository(Address)
    private readonly addressRepo: Repository<Address>,
    @InjectRepository(ProviderAvailability)
    private readonly availabilityRepo: Repository<ProviderAvailability>,
    @InjectRepository(ProviderTimeOff)
    private readonly timeOffRepo: Repository<ProviderTimeOff>,
    private readonly privateStorage: PrivateStorageService,
    private readonly bookingPaymentPort: BookingPaymentPort,
    private readonly wallets: WalletService,
    @Optional() private readonly chatService?: ChatService,
    @Optional() private readonly notificationService?: NotificationService,
    @Optional() private readonly commissionService?: CommissionService,
    @Optional() private readonly realtimePublisher?: RealtimePublisher,
    @Optional() private readonly signal?: LifecycleSignal,
    @Optional() private readonly realtime?: LifecycleRealtime,
  ) {}

  async previewBooking(userId: string, dto: PreviewBookingDto) {
    const now = new Date();
    const startAt = new Date(dto.scheduledStartAt);
    if (Number.isNaN(startAt.getTime())) {
      apiBadRequest('errors.booking.invalidScheduleTime');
    }

    const service = await this.serviceRepo.findOne({
      where: { id: dto.serviceId },
      relations: {
        category: true,
        provider: {
          user: true,
          serviceAreas: true,
        },
      },
    });

    if (!service) {
      apiNotFound('errors.booking.serviceInactive');
    }

    if (
      !service.provider?.user ||
      service.provider.user.deletedAt ||
      service.provider.verificationStatus !== VerificationStatus.APPROVED
    ) {
      apiNotFound('errors.provider.notFound');
    }

    if (service.status !== ServiceStatus.ACTIVE) {
      apiBadRequest('errors.booking.serviceInactive');
    }

    const address = await this.addressRepo.findOne({
      where: { id: dto.addressId },
    });
    if (!address) {
      apiNotFound('errors.booking.addressNotFound');
    }
    if (address.userId !== userId) {
      apiForbidden('errors.booking.forbidden');
    }

    const activeAreas = (service.provider.serviceAreas ?? []).filter(
      (area) => area.isActive,
    );
    const areaEval = this.evaluateServiceArea(
      activeAreas,
      Number(address.latitude),
      Number(address.longitude),
    );

    const slotStatus = await this.evaluateSlotStatus(
      this.dataSource.manager,
      service.provider.id,
      service.durationMinutes,
      startAt,
      now,
    );

    const pricing = calculateBookingPrice({
      basePrice: Number(service.basePrice),
      priceUnit: service.priceUnit,
      durationMinutes: service.durationMinutes,
      distanceKm: areaEval.distanceKm ?? 0,
    });

    const isSelfBooking = service.provider.userId === userId;
    const providerIsOnline = service.provider.isOnline ?? true;

    let unavailableReason: string | null = null;
    if (isSelfBooking) {
      unavailableReason = translateApiMessage('errors.booking.selfBooking');
    } else if (!providerIsOnline) {
      unavailableReason = translateApiMessage('errors.booking.providerOffline');
    } else if (!areaEval.inServiceArea) {
      unavailableReason = translateApiMessage(
        'errors.booking.outOfServiceArea',
      );
    } else if (slotStatus !== 'AVAILABLE') {
      unavailableReason =
        slotStatus === 'HELD' || slotStatus === 'BOOKED'
          ? translateApiMessage('errors.booking.slotConflict')
          : translateApiMessage('errors.booking.slotUnavailable');
    }

    const scheduledEndAt = new Date(
      startAt.getTime() + service.durationMinutes * 60_000,
    );

    const acceptDeadlineAt =
      startAt > now
        ? await loadAcceptDeadline(
            this.dataSource.manager,
            service.provider.id,
            now,
            startAt,
          )
        : null;

    return {
      /** Thợ phải nhận trước mốc này, nếu đặt ngay bây giờ */
      acceptDeadlineAt: acceptDeadlineAt
        ? toVnIsoString(acceptDeadlineAt)
        : null,
      codAvailable:
        capacity(
          await walletFunds(this.dataSource.manager, service.provider.id),
        ) >=
        calculateCommissionAmount(
          pricing.serviceSubtotal,
          (await this.commissionService?.getActiveRate(now)) ??
            DEFAULT_COMMISSION_RATE,
        ),
      canBook: unavailableReason === null,
      unavailableReason,
      isSelfBooking,
      providerIsOnline,
      inServiceArea: areaEval.inServiceArea,
      slotStatus,
      scheduledStartAt: toVnIsoString(startAt),
      scheduledEndAt: toVnIsoString(scheduledEndAt),
      service: {
        id: service.id,
        title: service.title,
        basePrice: Number(service.basePrice),
        priceUnit: service.priceUnit,
        durationMinutes: service.durationMinutes,
        categoryName: service.category?.name ?? null,
      },
      provider: {
        id: service.provider.id,
        displayName: service.provider.displayName,
        avatarUrl: service.provider.user.image,
        isOnline: providerIsOnline,
        areaName: areaEval.matchedAreaName,
        radiusKm: areaEval.matchedRadiusKm,
      },
      address: {
        id: address.id,
        fullName: address.fullName,
        phone: address.phone,
        addressLine1: address.addressLine1,
        addressLine2: address.addressLine2,
        ward: address.ward,
        district: address.district,
        city: address.city,
        postalCode: address.postalCode,
        latitude: Number(address.latitude),
        longitude: Number(address.longitude),
      },
      pricing,
    };
  }

  async uploadInitialImages(
    userId: string,
    files: Express.Multer.File[] | undefined,
  ): Promise<{ images: InspectionPhoto[] }> {
    const validFiles = await validateUploadedBookingImages(files);
    const nowIso = new Date().toISOString();

    const images = await Promise.all(
      validFiles.map(async (file) => {
        const ext = BOOKING_IMAGE_EXTENSIONS.get(file.mimetype) ?? 'jpg';
        const path = `bookings/initial/${userId}/${uuidv7()}.${ext}`;
        const { signedUrl } = await this.privateStorage.upload(
          path,
          file.buffer,
          file.mimetype,
        );
        return {
          url: signedUrl,
          capturedAt: nowIso,
        };
      }),
    );

    return { images };
  }

  async createBooking(userId: string, dto: CreateBookingDto) {
    const now = new Date();
    const startAt = new Date(dto.scheduledStartAt);
    if (Number.isNaN(startAt.getTime()) || startAt <= now) {
      apiBadRequest('errors.booking.invalidScheduleTime');
    }

    let createdId = '';
    let createdEvent: {
      bookingId: string;
      bookingCode: string;
      serviceTitle: string;
      providerId: string;
      providerUserId: string;
      scheduledStartAt: Date;
      scheduledEndAt: Date;
      updatedAt: Date;
      acceptDeadlineAt: Date;
    } | null = null;

    try {
      await this.dataSource.transaction(async (manager) => {
        const service = await manager.getRepository(Service).findOne({
          where: { id: dto.serviceId },
          relations: {
            provider: {
              user: true,
              serviceAreas: true,
            },
          },
        });

        if (!service || service.status !== ServiceStatus.ACTIVE) {
          apiBadRequest('errors.booking.serviceInactive');
        }

        if (
          !service.provider?.user ||
          service.provider.user.deletedAt ||
          service.provider.verificationStatus !== VerificationStatus.APPROVED
        ) {
          apiNotFound('errors.provider.notFound');
        }

        if (service.provider.userId === userId) {
          apiBadRequest('errors.booking.selfBooking');
        }

        if (!(service.provider.isOnline ?? true)) {
          apiConflict('errors.booking.providerOffline');
        }

        // Khóa hồ sơ thợ để đồng bộ với addTimeOff và updateMyStatus
        const lockedProvider = await manager
          .getRepository(ProviderProfile)
          .findOne({
            where: { id: service.provider.id },
            select: { id: true, isOnline: true, verificationStatus: true },
            lock: { mode: 'pessimistic_write' },
          });
        if (
          !lockedProvider ||
          (lockedProvider.verificationStatus &&
            lockedProvider.verificationStatus !== VerificationStatus.APPROVED)
        ) {
          apiNotFound('errors.provider.notFound');
        }
        if (!(lockedProvider.isOnline ?? true)) {
          apiConflict('errors.booking.providerOffline');
        }

        const address = await manager.getRepository(Address).findOne({
          where: { id: dto.addressId },
        });
        if (!address) {
          apiNotFound('errors.booking.addressNotFound');
        }
        if (address.userId !== userId) {
          apiForbidden('errors.booking.forbidden');
        }

        const activeAreas = (service.provider.serviceAreas ?? []).filter(
          (area) => area.isActive,
        );
        const areaEval = this.evaluateServiceArea(
          activeAreas,
          Number(address.latitude),
          Number(address.longitude),
        );
        if (!areaEval.inServiceArea || areaEval.distanceKm === null) {
          apiBadRequest('errors.booking.outOfServiceArea');
        }

        const slotStatus = await this.evaluateSlotStatus(
          manager,
          service.provider.id,
          service.durationMinutes,
          startAt,
          now,
        );
        if (slotStatus === 'HELD' || slotStatus === 'BOOKED') {
          apiConflict('errors.booking.slotConflict');
        }
        if (slotStatus !== 'AVAILABLE') {
          apiConflict('errors.booking.slotUnavailable');
        }

        const pricing = calculateBookingPrice({
          basePrice: Number(service.basePrice),
          priceUnit: service.priceUnit,
          durationMinutes: service.durationMinutes,
          distanceKm: areaEval.distanceKm,
        });

        const scheduledEndAt = new Date(
          startAt.getTime() + service.durationMinutes * 60_000,
        );

        const addressSnapshot: BookingAddressSnapshot = {
          addressId: address.id,
          fullName: address.fullName,
          phone: address.phone,
          addressLine1: address.addressLine1,
          addressLine2: address.addressLine2,
          ward: address.ward,
          district: address.district,
          city: address.city,
          postalCode: address.postalCode,
          latitude: Number(address.latitude),
          longitude: Number(address.longitude),
          distanceKm: pricing.distanceKm,
          distanceFee: pricing.distanceFee,
          basePriceSnapshot: pricing.basePrice,
          priceUnitSnapshot: pricing.priceUnit,
          durationMinutesSnapshot: pricing.durationMinutes,
        };

        const inspectionImages: BookingInspectionData | null =
          dto.initialImages && dto.initialImages.length > 0
            ? {
                initial: dto.initialImages.map((img) => ({
                  url: this.toManagedImagePath(
                    img.url,
                    `bookings/initial/${userId}/`,
                  ),
                  caption: img.caption,
                  capturedAt: img.capturedAt,
                })),
              }
            : null;

        const datePrefix = todayInVietnam(startAt).replace(/-/g, '');
        const randomSuffix = randomBytes(3).toString('hex').toUpperCase();
        const bookingCode = `SV-${datePrefix}-${randomSuffix}`;
        const commissionRate = this.commissionService
          ? await this.commissionService.getActiveRate(now, manager)
          : DEFAULT_COMMISSION_RATE;

        const codFee = calculateCommissionAmount(
          pricing.serviceSubtotal,
          commissionRate,
        );
        if (
          (dto.paymentMethod ?? PaymentMethod.COD) === PaymentMethod.COD &&
          codFee >
            capacity(await walletFunds(manager, service.provider.id, true))
        ) {
          apiConflict('errors.wallet.codUnavailable');
        }
        // Chốt hạn lúc đặt: thợ đổi lịch làm việc sau đó không kéo dài đơn
        const acceptDeadlineAt = await loadAcceptDeadline(
          manager,
          service.provider.id,
          now,
          startAt,
        );
        const bookingRepository = manager.getRepository(Booking);
        const savedBooking = await bookingRepository.save(
          bookingRepository.create({
            bookingCode,
            customerId: userId,
            providerId: service.provider.id,
            serviceId: service.id,
            addressId: address.id,
            scheduledStartAt: startAt,
            scheduledEndAt,
            totalPrice: pricing.totalPrice,
            commissionRate,
            codFee,
            serviceTitleSnapshot: service.title,
            serviceAddressSnapshot: addressSnapshot,
            inspectionImages,
            customerNote: dto.customerNote?.trim() || null,
            status: BookingStatus.PENDING,
            cancelledBy: null,
            cancelReason: null,
            acceptDeadlineAt,
            startDeadlineAt: new Date(startAt.getTime() + START_GRACE_MS),
          }),
        );

        const historyRepository = manager.getRepository(BookingStatusHistory);
        await historyRepository.save(
          historyRepository.create({
            bookingId: savedBooking.id,
            oldStatus: null,
            newStatus: BookingStatus.PENDING,
            changedBy: userId,
            reason: 'Khách hàng tạo đơn đặt lịch',
            deadlineAt: acceptDeadlineAt,
          }),
        );

        await this.bookingPaymentPort.initPayment(manager, {
          bookingId: savedBooking.id,
          bookingCode: savedBooking.bookingCode,
          amount: savedBooking.totalPrice,
          paymentMethod: dto.paymentMethod,
          description: `Thanh toán đơn đặt lịch ${savedBooking.bookingCode}`,
        });

        createdId = savedBooking.id;
        if (service.provider.userId) {
          createdEvent = {
            bookingId: savedBooking.id,
            bookingCode: savedBooking.bookingCode,
            serviceTitle: savedBooking.serviceTitleSnapshot,
            providerId: savedBooking.providerId,
            providerUserId: service.provider.userId,
            scheduledStartAt: savedBooking.scheduledStartAt,
            scheduledEndAt: savedBooking.scheduledEndAt,
            updatedAt: savedBooking.updatedAt ?? new Date(),
            acceptDeadlineAt,
          };
        }
      });
    } catch (error) {
      const pgCode = getPgDriverErrorCode(error);
      if (pgCode === '23P01') {
        apiConflict('errors.booking.slotConflict');
      }
      if (pgCode === '23503') {
        apiBadRequest('errors.booking.serviceInactive');
      }
      throw error;
    }

    if (createdEvent) {
      const ev = createdEvent as {
        bookingId: string;
        bookingCode: string;
        serviceTitle: string;
        providerId: string;
        providerUserId: string;
        scheduledStartAt: Date;
        scheduledEndAt: Date;
        updatedAt: Date;
      };
      this.realtimePublisher?.emitBookingUpdated({
        bookingId: ev.bookingId,
        customerId: userId,
        providerId: ev.providerId,
        providerUserId: ev.providerUserId,
        action: 'created',
        status: BookingStatus.PENDING,
        updatedAt: ev.updatedAt,
        affectedSlotRange: {
          startAt: ev.scheduledStartAt,
          endAt: ev.scheduledEndAt,
        },
      });
    }

    if (createdEvent && this.notificationService) {
      const ev = createdEvent;
      await this.notificationService.createNotification({
        userId: ev.providerUserId,
        title: 'Bạn có đơn đặt lịch mới',
        body: `Đơn #${ev.bookingCode} (${ev.serviceTitle}) đang chờ bạn xác nhận, chậm nhất ${toVnDisplay(ev.acceptDeadlineAt)}. Bạn nhận được cả ngoài giờ làm việc.`,
        type: NotificationType.BOOKING,
        referenceType: 'BOOKING',
        referenceId: ev.bookingId,
      });
    }

    return this.getBookingDetail(
      { id: userId, role: UserRole.CUSTOMER },
      createdId,
    );
  }

  async confirmBooking(providerUserId: string, bookingId: string) {
    let affected: LostCod[] = [];
    let confirmedProviderId = '';
    await this.transitionBooking({
      bookingId,
      targetStatus: BookingStatus.CONFIRMED,
      actorUser: { id: providerUserId, role: UserRole.PROVIDER },
      forcedActorRole: 'PROVIDER',
      historyReason: 'Nhà cung cấp đã xác nhận nhận đơn',
      onBeforeTransition: async (manager, booking) => {
        const overlappingTimeOff = await manager
          .getRepository(ProviderTimeOff)
          .findOne({
            where: {
              providerId: booking.providerId,
              startAt: LessThan(booking.scheduledEndAt),
              endAt: MoreThan(booking.scheduledStartAt),
            },
            select: { id: true },
          });
        if (overlappingTimeOff) {
          apiConflict('errors.booking.slotUnavailable');
        }
        confirmedProviderId = booking.providerId;
        affected = await WalletLedger.hold(manager, booking);
      },
    });
    if (affected.length) await this.wallets.notifyLostCod(affected);
    if (confirmedProviderId) {
      this.realtimePublisher?.emitWalletUpdated({
        providerId: confirmedProviderId,
        providerUserId,
        action: 'booking_confirmed',
        affectedCustomerIds: affected.map((row) => row.customerId),
      });
    }

    return this.getBookingDetail(
      { id: providerUserId, role: UserRole.PROVIDER },
      bookingId,
    );
  }

  async rejectBooking(
    providerUserId: string,
    bookingId: string,
    reason: string,
  ) {
    const cleanReason = reason.trim();
    if (!cleanReason) {
      apiBadRequest('errors.booking.reasonRequired');
    }

    await this.transitionBooking({
      bookingId,
      targetStatus: BookingStatus.REJECTED,
      actorUser: { id: providerUserId, role: UserRole.PROVIDER },
      forcedActorRole: 'PROVIDER',
      historyReason: cleanReason,
      onAfterStatusUpdate: async (manager, booking) => {
        await this.bookingPaymentPort.cancelPendingPayments(
          manager,
          booking.id,
          cleanReason,
        );
      },
    });
    await this.bookingPaymentPort.releaseGatewayLinks(bookingId);

    return this.getBookingDetail(
      { id: providerUserId, role: UserRole.PROVIDER },
      bookingId,
    );
  }

  async startBooking(providerUserId: string, bookingId: string) {
    await this.transitionBooking({
      bookingId,
      targetStatus: BookingStatus.IN_PROGRESS,
      actorUser: { id: providerUserId, role: UserRole.PROVIDER },
      forcedActorRole: 'PROVIDER',
      historyReason: 'Nhà cung cấp đã bắt đầu thực hiện công việc',
      // Đơn trả trước phải được thanh toán xong mới bắt đầu làm (BR05)
      onBeforeTransition: (manager, booking) =>
        this.bookingPaymentPort.assertReadyToStart(manager, booking.id),
      onBeforeSave: (booking) =>
        markStarted(booking, booking.workReportedAt ?? new Date()),
    });

    return this.getBookingDetail(
      { id: providerUserId, role: UserRole.PROVIDER },
      bookingId,
    );
  }

  async uploadInspectionImage(
    providerUserId: string,
    bookingId: string,
    kind: 'before' | 'after',
    file: Express.Multer.File | undefined,
  ): Promise<InspectionPhoto> {
    if (!file) {
      apiBadRequest('errors.booking.invalidImage');
    }

    const booking = await this.bookingRepo.findOne({
      where: { id: bookingId },
      relations: { provider: true },
    });

    if (!booking) {
      apiNotFound('errors.booking.notFound');
    }

    if (booking.provider?.userId !== providerUserId) {
      apiForbidden('errors.booking.forbidden');
    }

    if (booking.status !== BookingStatus.IN_PROGRESS) {
      apiConflict('errors.booking.invalidTransition');
    }

    const ext = BOOKING_IMAGE_EXTENSIONS.get(file.mimetype) ?? 'jpg';
    const path = `bookings/inspections/${bookingId}/${kind}/${uuidv7()}.${ext}`;
    const { signedUrl } = await this.privateStorage.upload(
      path,
      file.buffer,
      file.mimetype,
    );

    return {
      url: signedUrl,
      capturedAt: new Date().toISOString(),
    };
  }

  async submitInspection(
    providerUserId: string,
    bookingId: string,
    dto: SubmitInspectionDto,
  ) {
    let inspectionEvent: {
      bookingId: string;
      bookingCode: string;
      customerId: string;
      providerId: string;
      providerUserId: string;
      status: BookingStatus;
      updatedAt: Date;
      revised: boolean;
      deadlineAt: Date;
    } | null = null;

    await this.dataSource
      .transaction(async (manager) => {
        const booking = await manager.getRepository(Booking).findOne({
          where: { id: bookingId },
          lock: { mode: 'pessimistic_write' },
        });

        if (!booking) {
          apiNotFound('errors.booking.notFound');
        }

        const provider = await manager.getRepository(ProviderProfile).findOne({
          where: { id: booking.providerId },
          select: { id: true, userId: true },
        });

        if (!provider || provider.userId !== providerUserId) {
          apiForbidden('errors.booking.forbidden');
        }

        if (booking.status !== BookingStatus.IN_PROGRESS) {
          apiConflict('errors.booking.invalidTransition');
        }

        const now = new Date();
        await this.assertBeforeDeadline(manager, booking, now);
        const priorRevision = booking.inspectionRevision ?? 0;

        if (!dto.before?.length || !dto.after?.length) {
          apiBadRequest('errors.booking.missingInspectionImages');
        }

        const nextInspection: BookingInspectionData = {
          ...(booking.inspectionImages?.initial?.length
            ? { initial: booking.inspectionImages.initial }
            : {}),
          before: dto.before.map((item) => ({
            url: this.toManagedImagePath(
              item.url,
              `bookings/inspections/${bookingId}/before/`,
            ),
            ...(item.caption ? { caption: item.caption } : {}),
            capturedAt: item.capturedAt,
          })),
          after: dto.after.map((item) => ({
            url: this.toManagedImagePath(
              item.url,
              `bookings/inspections/${bookingId}/after/`,
            ),
            ...(item.caption ? { caption: item.caption } : {}),
            capturedAt: item.capturedAt,
          })),
          ...(dto.technicalSpecs?.length
            ? {
                technicalSpecs: dto.technicalSpecs.map((spec) => ({
                  label: spec.label,
                  value: spec.value,
                  ...(spec.status ? { status: spec.status } : {}),
                })),
              }
            : {}),
          ...(dto.extraMaterials?.length
            ? {
                extraMaterials: dto.extraMaterials.map((item) => ({
                  name: item.name,
                  quantity: Number(item.quantity),
                  unitPrice: Number(item.unitPrice),
                  reason: item.reason,
                })),
              }
            : {}),
          ...(dto.fieldNote ? { fieldNote: dto.fieldNote } : {}),
          submittedAt: now.toISOString(),
        };

        // Gửi lại cùng nội dung không tạo lần sửa và không gia hạn
        if (
          hasRequiredInspectionPhotos(booking.inspectionImages) &&
          isDeepStrictEqual(
            { ...booking.inspectionImages, submittedAt: null },
            // jsonb bỏ các trường undefined nên phải chuẩn hóa trước khi so sánh
            JSON.parse(
              JSON.stringify({ ...nextInspection, submittedAt: null }),
            ),
          )
        ) {
          return;
        }
        if (priorRevision > MAX_INSPECTION_EDITS + 1) {
          apiConflict('errors.booking.inspectionLocked');
        }
        const stalling = priorRevision > MAX_INSPECTION_EDITS;

        const baseTotal = calculateBaseTotalFromSnapshot(
          booking.serviceAddressSnapshot,
          Number(booking.totalPrice),
          booking.inspectionImages?.extraMaterials,
        );
        const extraMaterialsTotal = calculateExtraMaterialsTotal(
          nextInspection.extraMaterials,
        );
        const nextTotalPrice = baseTotal + extraMaterialsTotal;

        const cashInvalidated =
          booking.cashConfirmedAt != null &&
          Math.round(Number(booking.totalPrice)) !== nextTotalPrice;
        if (cashInvalidated) {
          booking.cashConfirmedAt = null;
          booking.cashConfirmedBy = null;
          booking.cashConfirmedAmount = null;
        }
        booking.inspectionImages = nextInspection;
        booking.totalPrice = nextTotalPrice;
        booking.inspectionRevision = priorRevision + 1;
        if (!stalling || !booking.acceptanceDeadlineAt) {
          booking.acceptanceDeadlineAt = new Date(
            now.getTime() + ACCEPTANCE_MS,
          );
        }
        await manager.getRepository(Booking).save(booking);
        await manager.query(
          `INSERT INTO booking_inspection_revision(booking_id,revision,content,total_price,submitted_by,submitted_at,deadline_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [
            booking.id,
            booking.inspectionRevision,
            nextInspection,
            nextTotalPrice,
            providerUserId,
            now,
            booking.acceptanceDeadlineAt,
          ],
        );
        await recordHistory(manager, {
          bookingId: booking.id,
          oldStatus: booking.status,
          newStatus: booking.status,
          userId: providerUserId,
          event: priorRevision ? 'INSPECTION_UPDATED' : 'INSPECTION_SUBMITTED',
          reason:
            (priorRevision
              ? `Thợ sửa biên bản nghiệm thu (lần ${priorRevision})`
              : 'Thợ nộp biên bản nghiệm thu đủ ảnh Trước/Sau') +
            (cashInvalidated
              ? '. Số tiền thay đổi nên xác nhận đã thu trước đó hết hiệu lực'
              : ''),
          deadlineAt: booking.acceptanceDeadlineAt,
        });
        if (stalling) {
          await openCase(manager, {
            bookingId: booking.id,
            code: 'INSPECTION_STALLING',
            now,
          });
        }
        await this.bookingPaymentPort.syncAmountOnBookingUpdate(
          manager,
          booking.id,
          nextTotalPrice,
        );
        inspectionEvent = {
          bookingId: booking.id,
          bookingCode: booking.bookingCode,
          customerId: booking.customerId,
          providerId: booking.providerId,
          providerUserId,
          status: booking.status,
          updatedAt: booking.updatedAt ?? new Date(),
          revised: priorRevision > 0,
          deadlineAt: booking.acceptanceDeadlineAt,
        };
      })
      .catch((error: unknown) => this.rethrowAfterSync(bookingId, error));

    await this.bookingPaymentPort.releaseGatewayLinks(bookingId);

    if (inspectionEvent) {
      const ev = inspectionEvent as {
        bookingId: string;
        bookingCode: string;
        customerId: string;
        providerId: string;
        providerUserId: string;
        status: BookingStatus;
        updatedAt: Date;
      };
      this.realtimePublisher?.emitBookingUpdated({
        bookingId: ev.bookingId,
        customerId: ev.customerId,
        providerId: ev.providerId,
        providerUserId: ev.providerUserId,
        action: 'inspection_submitted',
        status: ev.status,
        updatedAt: ev.updatedAt,
      });
    }

    if (inspectionEvent && this.notificationService) {
      const ev = inspectionEvent;
      await this.notificationService.createNotification({
        userId: ev.customerId,
        title: ev.revised
          ? `Biên bản đơn #${ev.bookingCode} đã được sửa`
          : `Đơn #${ev.bookingCode} đã có ảnh nghiệm thu`,
        body: `Vui lòng kiểm tra rồi xác nhận hoàn tất hoặc gửi khiếu nại trước ${toVnDisplay(ev.deadlineAt)}. Quá hạn, đơn tự hoàn tất.`,
        type: NotificationType.BOOKING,
        referenceType: 'BOOKING',
        referenceId: ev.bookingId,
      });
    }

    return this.getBookingDetail(
      { id: providerUserId, role: UserRole.PROVIDER },
      bookingId,
    );
  }

  async completeBooking(
    customerUserId: string,
    bookingId: string,
    options: CompleteBookingDto = {},
  ) {
    let completedWalletTarget: {
      providerId: string;
      providerUserId: string;
    } | null = null;

    await this.transitionBooking({
      bookingId,
      targetStatus: BookingStatus.COMPLETED,
      actorUser: { id: customerUserId, role: UserRole.CUSTOMER },
      forcedActorRole: 'CUSTOMER',
      historyReason: 'Khách hàng xác nhận nghiệm thu và hoàn tất đơn',
      photosWaived: options.acknowledgeMissingPhotos === true,
      historyDetail: (booking) => {
        const total = Math.round(Number(booking.totalPrice));
        const missing = !hasRequiredInspectionPhotos(booking.inspectionImages);
        if (
          (missing || options.expectedTotal !== undefined) &&
          options.expectedTotal !== total
        ) {
          apiConflict('errors.booking.amountChanged');
        }
        if (!missing) return undefined;
        if (!booking.workDueAt || new Date() < booking.workDueAt) {
          apiConflict('errors.booking.photosNotDue');
        }
        return {
          event: 'COMPLETED_WITHOUT_PHOTOS',
          reason: `Khách xác nhận đã làm xong dù thiếu ảnh nghiệm thu, tổng tiền ${total.toLocaleString('vi-VN')}đ`,
        };
      },
      onBeforeSave: (booking) => markCompleted(booking, new Date()),
      onAfterStatusUpdate: async (manager, booking) => {
        const paid = await this.bookingPaymentPort.markCompletedOnAcceptance(
          manager,
          booking.id,
        );
        if (paid?.paymentMethod === String(PaymentMethod.COD)) {
          await WalletLedger.finish(manager, booking, 'accept');
          const provider = await manager
            .getRepository(ProviderProfile)
            .findOne({
              where: { id: booking.providerId },
              select: { id: true, userId: true },
            });
          if (provider?.userId) {
            completedWalletTarget = {
              providerId: booking.providerId,
              providerUserId: provider.userId,
            };
          }
        }
      },
    });

    if (completedWalletTarget) {
      const target = completedWalletTarget as {
        providerId: string;
        providerUserId: string;
      };
      this.realtimePublisher?.emitWalletUpdated({
        providerId: target.providerId,
        providerUserId: target.providerUserId,
        action: 'booking_completed_cod',
      });
    }

    return this.getBookingDetail(
      { id: customerUserId, role: UserRole.CUSTOMER },
      bookingId,
    );
  }

  async cancelBooking(
    actorUser: { id: string; role: UserRole },
    bookingId: string,
    reason: string,
  ) {
    const cleanReason = reason.trim();
    if (!cleanReason) {
      apiBadRequest('errors.booking.reasonRequired');
    }

    await this.transitionBooking({
      bookingId,
      targetStatus: BookingStatus.CANCELLED,
      actorUser,
      historyReason: cleanReason,
      onBeforeSave: (booking) => {
        booking.cancelledBy = actorUser.id;
        booking.cancelReason = cleanReason;
      },
      onAfterStatusUpdate: async (manager, booking) => {
        await this.bookingPaymentPort.cancelPendingPayments(
          manager,
          booking.id,
          cleanReason,
        );
      },
    });
    await this.bookingPaymentPort.releaseGatewayLinks(bookingId);

    return this.getBookingDetail(actorUser, bookingId);
  }

  /**
   * Admin phân xử tranh chấp chấp nhận hoàn tiền cho khách (#137 S30.2).
   * Chạy trong cùng transaction với ReportService.resolveReport để chuyển trạng thái đơn
   * (ngoại lệ duy nhất COMPLETED -> CANCELLED cho ADMIN, hoặc PENDING/CONFIRMED -> CANCELLED),
   * ghi đầy đủ vào booking_status_history và cập nhật hoàn tiền qua BookingPaymentPort.cancelOrRefund.
   */
  async cancelBookingInDispute(
    manager: EntityManager,
    input: { bookingId: string; adminId: string; reason: string },
  ): Promise<{
    bookingId: string;
    bookingCode: string;
    customerId: string;
    providerId: string;
    providerUserId: string | null;
    providerDisplayName: string;
    scheduledStartAt: Date;
    scheduledEndAt: Date;
    updatedAt: Date;
  }> {
    const cleanReason = input.reason.trim();
    if (!cleanReason) {
      apiBadRequest('errors.booking.reasonRequired');
    }

    const bookingRepo = manager.getRepository(Booking);
    const booking = await bookingRepo.findOne({
      where: { id: input.bookingId },
      // Repayment entries may concurrently reference this booking via a FK.
      lock: { mode: 'for_no_key_update' },
    });
    if (!booking) {
      apiNotFound('errors.booking.notFound');
    }

    const oldStatus = booking.status;
    assertBookingTransition({
      currentStatus: oldStatus,
      targetStatus: BookingStatus.CANCELLED,
      actor: 'ADMIN',
      disputeRefund: true,
      hasInspectionImages: hasRequiredInspectionPhotos(
        booking.inspectionImages,
      ),
    });

    booking.status = BookingStatus.CANCELLED;
    booking.cancelledBy = input.adminId;
    booking.cancelReason = cleanReason;
    // Đơn đã hủy thì xác nhận thu tiền mặt trước đó hết hiệu lực
    const cashVoided = booking.cashConfirmedAt != null;
    booking.cashConfirmedAt = null;
    booking.cashConfirmedBy = null;
    booking.cashConfirmedAmount = null;
    await bookingRepo.save(booking);

    const historyRepo = manager.getRepository(BookingStatusHistory);
    await historyRepo.save(
      historyRepo.create({
        bookingId: booking.id,
        oldStatus,
        newStatus: BookingStatus.CANCELLED,
        changedBy: input.adminId,
        reason: cashVoided
          ? `${cleanReason}. Xác nhận đã thu tiền trước đó hết hiệu lực`
          : cleanReason,
      }),
    );

    await WalletLedger.finish(manager, booking, 'cancel');
    await this.bookingPaymentPort.cancelOrRefund(
      manager,
      booking.id,
      cleanReason,
      input.adminId,
    );

    const provider = await manager.getRepository(ProviderProfile).findOne({
      where: { id: booking.providerId },
      select: { id: true, userId: true, displayName: true },
    });

    return {
      bookingId: booking.id,
      bookingCode: booking.bookingCode,
      customerId: booking.customerId,
      providerId: booking.providerId,
      providerUserId: provider?.userId ?? null,
      providerDisplayName: provider?.displayName ?? 'Nhà cung cấp',
      scheduledStartAt: booking.scheduledStartAt,
      scheduledEndAt: booking.scheduledEndAt,
      updatedAt: booking.updatedAt ?? new Date(),
    };
  }

  /**
   * Ký lại URL ảnh nghiệm thu từ bucket riêng tư (dùng chung cho admin đối soát tranh chấp #137 S30.2).
   */
  signBookingInspectionImages(
    data: BookingInspectionData | null,
  ): Promise<BookingInspectionData | null> {
    return this.signInspectionImages(data);
  }

  async getMyBookings(customerUserId: string, query: GetMyBookingsQueryDto) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(50, Number(query.limit) || 10));
    const skip = (page - 1) * limit;

    const qb = this.bookingRepo
      .createQueryBuilder('booking')
      .leftJoinAndSelect('booking.provider', 'provider')
      .leftJoinAndSelect('provider.user', 'providerUser')
      .leftJoinAndSelect('booking.service', 'service')
      .leftJoinAndSelect('service.category', 'category')
      .leftJoinAndSelect('booking.review', 'review')
      .where('booking.customerId = :customerUserId', { customerUserId });

    if (query.status) {
      qb.andWhere('booking.status = :status', { status: query.status });
    } else if (query.tab && query.tab !== 'all') {
      if (query.tab === 'pending') {
        qb.andWhere('booking.status = :status', {
          status: BookingStatus.PENDING,
        });
      } else if (query.tab === 'active') {
        qb.andWhere('booking.status IN (:...statuses)', {
          statuses: [BookingStatus.CONFIRMED, BookingStatus.IN_PROGRESS],
        });
      } else if (query.tab === 'completed') {
        qb.andWhere('booking.status = :status', {
          status: BookingStatus.COMPLETED,
        });
      } else if (query.tab === 'cancelled') {
        qb.andWhere('booking.status IN (:...statuses)', {
          statuses: [BookingStatus.CANCELLED, BookingStatus.REJECTED],
        });
      } else if (query.tab === 'unreviewed') {
        qb.andWhere('booking.status = :status', {
          status: BookingStatus.COMPLETED,
        }).andWhere('review.id IS NULL');
      }
    }

    qb.orderBy('booking.createdAt', 'DESC').skip(skip).take(limit);

    const [items, total] = await qb.getManyAndCount();
    const paymentMap = await this.bookingPaymentPort.findLatestByBookingIds(
      items.map((item) => item.id),
    );

    const facts = await loadLifecycleFacts(
      this.dataSource.manager,
      items.map((item) => item.id),
    );
    const [statusCountsRaw, unreviewedCount] = await Promise.all([
      this.bookingRepo
        .createQueryBuilder('booking')
        .select('booking.status', 'status')
        .addSelect('COUNT(*)', 'count')
        .where('booking.customerId = :customerUserId', { customerUserId })
        .groupBy('booking.status')
        .getRawMany<{ status: BookingStatus; count: string }>(),
      this.bookingRepo
        .createQueryBuilder('booking')
        .leftJoin('booking.review', 'review')
        .where('booking.customerId = :customerUserId', { customerUserId })
        .andWhere('booking.status = :completedStatus', {
          completedStatus: BookingStatus.COMPLETED,
        })
        .andWhere('review.id IS NULL')
        .getCount(),
    ]);

    const countByStatus = new Map<BookingStatus, number>();
    for (const row of statusCountsRaw) {
      countByStatus.set(row.status, Number(row.count) || 0);
    }

    const pendingCount = countByStatus.get(BookingStatus.PENDING) ?? 0;
    const activeCount =
      (countByStatus.get(BookingStatus.CONFIRMED) ?? 0) +
      (countByStatus.get(BookingStatus.IN_PROGRESS) ?? 0);
    const completedCount = countByStatus.get(BookingStatus.COMPLETED) ?? 0;
    const cancelledCount =
      (countByStatus.get(BookingStatus.CANCELLED) ?? 0) +
      (countByStatus.get(BookingStatus.REJECTED) ?? 0);

    return {
      counts: {
        all: pendingCount + activeCount + completedCount + cancelledCount,
        pending: pendingCount,
        active: activeCount,
        completed: completedCount,
        cancelled: cancelledCount,
        unreviewed: unreviewedCount,
      },
      items: items.map((item) =>
        this.serializeBookingSummary(item, paymentMap.get(item.id) ?? null, {
          viewer: 'CUSTOMER',
          facts: facts.get(item.id),
        }),
      ),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async getBookingDetail(
    actorUser: { id: string; role: UserRole },
    bookingId: string,
  ) {
    const booking = await this.bookingRepo.findOne({
      where: { id: bookingId },
      relations: {
        customer: true,
        provider: {
          user: true,
        },
        service: {
          category: true,
        },
        cancelledByUser: true,
        review: true,
        statusHistories: {
          changedByUser: true,
        },
      },
      order: {
        statusHistories: {
          createdAt: 'ASC',
          id: 'ASC',
        },
      },
    });

    if (!booking) {
      apiNotFound('errors.booking.notFound');
    }

    const isCustomer = booking.customerId === actorUser.id;
    const isProvider = booking.provider?.userId === actorUser.id;
    const isAdmin = actorUser.role === UserRole.ADMIN;

    if (!isCustomer && !isProvider && !isAdmin) {
      apiForbidden('errors.booking.forbidden');
    }

    const payments = await this.bookingPaymentPort.findByBookingId(booking.id);
    const latestPayment = payments[0] ?? null;
    const facts = await loadLifecycleFacts(this.dataSource.manager, [
      booking.id,
    ]);
    const funds =
      booking.status === BookingStatus.PENDING &&
      latestPayment?.paymentMethod === String(PaymentMethod.COD)
        ? await walletFunds(this.dataSource.manager, booking.providerId)
        : undefined;
    const existingReview = booking.review ?? null;
    const canReview =
      isCustomer &&
      booking.status === BookingStatus.COMPLETED &&
      !existingReview;

    return {
      ...this.serializeBookingSummary(booking, latestPayment, {
        includeCommission: isProvider || isAdmin,
        funds: isProvider ? funds : undefined,
        viewer: isCustomer ? 'CUSTOMER' : isProvider ? 'PROVIDER' : 'ADMIN',
        facts: facts.get(booking.id),
        payments,
      }),
      ...(isCustomer && funds
        ? { codAvailable: capacity(funds) >= (booking.codFee ?? 0) }
        : {}),
      customerNote: booking.customerNote,
      cancelReason: booking.cancelReason,
      cancelledBy: booking.cancelledBy,
      cancelledByUser: booking.cancelledByUser
        ? {
            id: booking.cancelledByUser.id,
            name: booking.cancelledByUser.name,
            role: booking.cancelledByUser.role,
          }
        : null,
      serviceAddressSnapshot: booking.serviceAddressSnapshot,
      inspectionImages: await this.signInspectionImages(
        booking.inspectionImages,
      ),
      hasRequiredInspection: hasRequiredInspectionPhotos(
        booking.inspectionImages,
      ),
      canReview,
      review: existingReview
        ? {
            id: existingReview.id,
            bookingId: existingReview.bookingId,
            rating: existingReview.rating,
            priceMatched: existingReview.priceMatched,
            comment: existingReview.comment,
            createdAt: toVnIsoString(existingReview.createdAt),
            updatedAt: toVnIsoString(
              existingReview.updatedAt ?? existingReview.createdAt,
            ),
          }
        : null,
      payments,
      statusHistories: (booking.statusHistories ?? []).map((history) => ({
        id: history.id,
        oldStatus: history.oldStatus,
        newStatus: history.newStatus,
        changedBy: history.changedBy,
        changedByName:
          history.actor === 'SYSTEM'
            ? 'Hệ thống'
            : (history.changedByUser?.name ?? null),
        actor: history.actor ?? 'USER',
        event: history.event ?? null,
        deadlineAt: history.deadlineAt
          ? toVnIsoString(history.deadlineAt)
          : null,
        reason: history.reason,
        createdAt: toVnIsoString(history.createdAt),
      })),
    };
  }

  async getProviderBookings(
    providerUserId: string,
    query: GetProviderBookingsQueryDto,
  ) {
    const profile = await this.profileRepo.findOne({
      where: { userId: providerUserId },
      select: { id: true, isOnline: true },
    });

    if (!profile) {
      apiNotFound('errors.provider.profileNotFound');
    }

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(50, Number(query.limit) || 10));
    const skip = (page - 1) * limit;

    const today = todayInVietnam();
    const todayStart = vnDateTime(today, '00:00');
    const todayEnd = vnDateTime(addDays(today, 1), '00:00');
    const now = new Date();
    // Đơn quá hạn nhận không còn chờ thợ, kể cả khi tác vụ định kỳ chưa kịp hủy
    const awaitingAccept = `(booking.accept_deadline_at IS NULL OR booking.accept_deadline_at > :now OR ${openHoldSql('booking.id')})`;

    const qb = this.bookingRepo
      .createQueryBuilder('booking')
      .leftJoinAndSelect('booking.customer', 'customer')
      .leftJoinAndSelect('booking.provider', 'provider')
      .leftJoinAndSelect('provider.user', 'providerUser')
      .leftJoinAndSelect('booking.service', 'service')
      .leftJoinAndSelect('service.category', 'category')
      .where('booking.providerId = :providerId', { providerId: profile.id });

    if (query.date) {
      if (!isValidDateOnly(query.date)) {
        apiBadRequest('errors.slots.invalidDate');
      }
      const dayStart = vnDateTime(query.date, '00:00');
      const dayEnd = vnDateTime(addDays(query.date, 1), '00:00');
      qb.andWhere('booking.scheduledStartAt >= :dayStart', { dayStart });
      qb.andWhere('booking.scheduledStartAt < :dayEnd', { dayEnd });
    }

    if (query.status) {
      qb.andWhere('booking.status = :status', { status: query.status });
    } else if (query.tab && query.tab !== 'all') {
      if (query.tab === 'today') {
        qb.andWhere('booking.scheduledStartAt >= :todayStart', { todayStart });
        qb.andWhere('booking.scheduledStartAt < :todayEnd', { todayEnd });
        qb.andWhere('booking.status IN (:...todayStatuses)', {
          todayStatuses: [BookingStatus.CONFIRMED, BookingStatus.IN_PROGRESS],
        });
      } else if (query.tab === 'pending') {
        qb.andWhere('booking.status = :status', {
          status: BookingStatus.PENDING,
        }).andWhere(awaitingAccept, { now });
      } else if (query.tab === 'confirmed') {
        qb.andWhere('booking.status = :status', {
          status: BookingStatus.CONFIRMED,
        });
      } else if (query.tab === 'in_progress') {
        qb.andWhere('booking.status = :status', {
          status: BookingStatus.IN_PROGRESS,
        });
      } else if (query.tab === 'active') {
        qb.andWhere('booking.status IN (:...statuses)', {
          statuses: [BookingStatus.CONFIRMED, BookingStatus.IN_PROGRESS],
        });
      } else if (query.tab === 'completed') {
        qb.andWhere('booking.status = :status', {
          status: BookingStatus.COMPLETED,
        });
      } else if (query.tab === 'cancelled') {
        qb.andWhere('booking.status IN (:...statuses)', {
          statuses: [BookingStatus.CANCELLED, BookingStatus.REJECTED],
        });
      }
    }

    if (query.tab === 'today' || query.date) {
      qb.orderBy('booking.scheduledStartAt', 'ASC');
    } else {
      qb.orderBy('booking.createdAt', 'DESC');
    }

    qb.skip(skip).take(limit);

    const [items, total] = await qb.getManyAndCount();
    const paymentMap = await this.bookingPaymentPort.findLatestByBookingIds(
      items.map((item) => item.id),
    );

    const funds = items.some((b) => b.status === BookingStatus.PENDING)
      ? await walletFunds(this.dataSource.manager, profile.id)
      : undefined;
    const facts = await loadLifecycleFacts(
      this.dataSource.manager,
      items.map((item) => item.id),
    );
    const [statusCountsRaw, todayCount, pendingInfo] = await Promise.all([
      this.bookingRepo
        .createQueryBuilder('booking')
        .select('booking.status', 'status')
        .addSelect('COUNT(*)', 'count')
        .where('booking.providerId = :providerId', { providerId: profile.id })
        .groupBy('booking.status')
        .getRawMany<{ status: BookingStatus; count: string }>(),
      this.bookingRepo
        .createQueryBuilder('booking')
        .where('booking.providerId = :providerId', { providerId: profile.id })
        .andWhere('booking.scheduledStartAt >= :todayStart', { todayStart })
        .andWhere('booking.scheduledStartAt < :todayEnd', { todayEnd })
        .andWhere('booking.status IN (:...todayStatuses)', {
          todayStatuses: [BookingStatus.CONFIRMED, BookingStatus.IN_PROGRESS],
        })
        .getCount(),
      this.bookingRepo
        .createQueryBuilder('booking')
        .select('COUNT(*)', 'count')
        .addSelect(
          'MIN(booking.accept_deadline_at) FILTER (WHERE booking.accept_deadline_at > :now)',
          'next_deadline',
        )
        .where('booking.providerId = :providerId', { providerId: profile.id })
        .andWhere('booking.status = :pending', {
          pending: BookingStatus.PENDING,
        })
        .andWhere(awaitingAccept, { now })
        .getRawOne<{ count: string; next_deadline: Date | null }>(),
    ]);

    const countByStatus = new Map<BookingStatus, number>();
    for (const row of statusCountsRaw) {
      countByStatus.set(row.status, Number(row.count) || 0);
    }

    const pending = countByStatus.get(BookingStatus.PENDING) ?? 0;
    const confirmed = countByStatus.get(BookingStatus.CONFIRMED) ?? 0;
    const inProgress = countByStatus.get(BookingStatus.IN_PROGRESS) ?? 0;
    const completed = countByStatus.get(BookingStatus.COMPLETED) ?? 0;
    const cancelled =
      (countByStatus.get(BookingStatus.CANCELLED) ?? 0) +
      (countByStatus.get(BookingStatus.REJECTED) ?? 0);

    return {
      counts: {
        all: pending + confirmed + inProgress + completed + cancelled,
        today: todayCount,
        pending: Number(pendingInfo?.count) || 0,
        confirmed,
        inProgress,
        active: confirmed + inProgress,
        completed,
        cancelled,
      },
      items: items.map((item) =>
        this.serializeBookingSummary(item, paymentMap.get(item.id) ?? null, {
          includeCommission: true,
          funds,
          viewer: 'PROVIDER',
          facts: facts.get(item.id),
        }),
      ),
      /** Hạn nhận gần nhất: tới mốc này số đơn chờ nhận thay đổi dù không ai thao tác */
      nextAcceptDeadlineAt: pendingInfo?.next_deadline
        ? toVnIsoString(new Date(pendingInfo.next_deadline))
        : null,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async getProviderWallet(
    providerUserId: string,
    query: GetProviderWalletQueryDto,
  ) {
    const profile = await this.profileRepo.findOne({
      where: { userId: providerUserId },
      select: { id: true },
    });

    if (!profile) {
      apiNotFound('errors.provider.profileNotFound');
    }

    const currentMonth = todayInVietnam().slice(0, 7);
    const selectedMonth = query.month ?? currentMonth;
    const { start: monthStart, end: monthEnd } = monthRangeInVn(selectedMonth);
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(50, Number(query.limit) || 10));
    const skip = (page - 1) * limit;

    const months = buildMonthSequence(currentMonth, 6);
    const chartStart = monthRangeInVn(months[0]).start;
    const chartEnd = monthRangeInVn(currentMonth).end;

    // Bảng sao kê trong tháng. Lọc theo phương thức chỉ áp cho bảng, các thẻ tổng hợp giữ nguyên
    const txQuery = this.bookingRepo
      .createQueryBuilder('booking')
      .leftJoinAndSelect('booking.customer', 'customer')
      .addSelect(COMPLETED_AT_EXPR, 'wallet_completed_at')
      .where('booking.providerId = :providerId', {
        providerId: profile.id,
      })
      .andWhere('booking.status = :status', {
        status: BookingStatus.COMPLETED,
      })
      .andWhere(`${COMPLETED_AT_EXPR} >= :monthStart`, { monthStart })
      .andWhere(`${COMPLETED_AT_EXPR} < :monthEnd`, { monthEnd });
    if (query.paymentMethod) {
      txQuery.andWhere(
        // Chỉ tính khoản thu của đơn, bỏ khoản cần admin xử lý (trả trùng, trả sau khi đơn đóng)
        `EXISTS (SELECT 1 FROM payment p WHERE p.booking_id = booking.id AND p.payment_method = :walletPaymentMethod AND (p.status = :walletPaidStatus OR (p.payment_method = 'cod' AND p.status = 'pending')) AND p.manual_review_required = false)`,
        {
          walletPaymentMethod: query.paymentMethod,
          walletPaidStatus: PaymentStatus.COMPLETED,
        },
      );
    }

    const [
      monthAgg,
      inProgressAgg,
      lifetimeAgg,
      chartRows,
      txRawResult,
      filteredTxCount,
    ] = await Promise.all([
      this.bookingRepo
        .createQueryBuilder('booking')
        .select('COALESCE(SUM(booking.totalPrice), 0)', 'revenue')
        .addSelect('COUNT(*)', 'count')
        .where('booking.providerId = :providerId', {
          providerId: profile.id,
        })
        .andWhere('booking.status = :status', {
          status: BookingStatus.COMPLETED,
        })
        .andWhere(`${COMPLETED_AT_EXPR} >= :monthStart`, { monthStart })
        .andWhere(`${COMPLETED_AT_EXPR} < :monthEnd`, { monthEnd })
        .getRawOne<{ revenue: string; count: string }>(),

      this.bookingRepo
        .createQueryBuilder('booking')
        .select('COALESCE(SUM(booking.totalPrice), 0)', 'revenue')
        .addSelect('COUNT(*)', 'count')
        .where('booking.providerId = :providerId', {
          providerId: profile.id,
        })
        .andWhere('booking.status IN (:...statuses)', {
          statuses: ACTIVE_BOOKING_STATUSES,
        })
        .getRawOne<{ revenue: string; count: string }>(),

      this.bookingRepo
        .createQueryBuilder('booking')
        .select('COALESCE(SUM(booking.totalPrice), 0)', 'revenue')
        .addSelect('COUNT(*)', 'count')
        .where('booking.providerId = :providerId', {
          providerId: profile.id,
        })
        .andWhere('booking.status = :status', {
          status: BookingStatus.COMPLETED,
        })
        .getRawOne<{ revenue: string; count: string }>(),

      this.bookingRepo
        .createQueryBuilder('booking')
        .select(
          `to_char((${COMPLETED_AT_EXPR}) AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM')`,
          'month',
        )
        .addSelect('COALESCE(SUM(booking.totalPrice), 0)', 'revenue')
        .addSelect('COUNT(*)', 'count')
        .where('booking.providerId = :providerId', {
          providerId: profile.id,
        })
        .andWhere('booking.status = :status', {
          status: BookingStatus.COMPLETED,
        })
        .andWhere(`${COMPLETED_AT_EXPR} >= :chartStart`, { chartStart })
        .andWhere(`${COMPLETED_AT_EXPR} < :chartEnd`, { chartEnd })
        .groupBy(
          `to_char((${COMPLETED_AT_EXPR}) AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM')`,
        )
        .getRawMany<{ month: string; revenue: string; count: string }>(),

      txQuery
        .clone()
        .orderBy('wallet_completed_at', 'DESC')
        .offset(skip)
        .limit(limit)
        .getRawAndEntities<{ wallet_completed_at: Date | string }>(),

      query.paymentMethod ? txQuery.clone().getCount() : null,
    ]);

    const chartMap = new Map<
      string,
      { revenue: number; completedCount: number }
    >();
    for (const row of chartRows) {
      chartMap.set(row.month, {
        revenue: Math.round(Number(row.revenue) || 0),
        completedCount: Number(row.count) || 0,
      });
    }

    const monthlyChart = months.map((month) => {
      const [y, m] = month.split('-');
      const data = chartMap.get(month) ?? { revenue: 0, completedCount: 0 };
      return {
        month,
        label: `T${Number(m)}/${y.slice(2)}`,
        revenue: data.revenue,
        completedCount: data.completedCount,
      };
    });

    const txItems = txRawResult.entities;
    const txRawRows = txRawResult.raw;
    const completedCountThisMonth = Number(monthAgg?.count) || 0;
    const txTotal = filteredTxCount ?? completedCountThisMonth;
    const paymentMap = await this.bookingPaymentPort.findLatestByBookingIds(
      txItems.map((item) => item.id),
    );
    const walletCommission = await this.computeWalletCommissionSummary(
      profile.id,
      monthStart,
      monthEnd,
      txItems,
      paymentMap,
    );

    const monthGross = Math.round(Number(monthAgg?.revenue) || 0);
    const lifetimeGross = Math.round(Number(lifetimeAgg?.revenue) || 0);

    return {
      month: selectedMonth,
      summary: {
        completedThisMonth: monthGross,
        completedCommissionThisMonth: walletCommission.monthCommission,
        completedNetThisMonth: Math.max(
          0,
          monthGross -
            walletCommission.monthCommission -
            walletCommission.monthUnconfirmedCash -
            walletCommission.monthRefunded,
        ),
        /** Khoản thu trực tiếp thợ chưa xác nhận, không tính vào thực thu */
        unconfirmedCashThisMonth: walletCommission.monthUnconfirmedCash,
        completedCountThisMonth,
        inProgressRevenue: Math.round(Number(inProgressAgg?.revenue) || 0),
        inProgressCount: Number(inProgressAgg?.count) || 0,
        totalLifetimeRevenue: lifetimeGross,
        totalLifetimeCommission: walletCommission.lifetimeCommission,
        totalLifetimeNetRevenue: Math.max(
          0,
          lifetimeGross -
            walletCommission.lifetimeCommission -
            walletCommission.lifetimeUnconfirmedCash -
            walletCommission.lifetimeRefunded,
        ),
        totalCompletedCount: Number(lifetimeAgg?.count) || 0,
      },
      monthlyChart,
      transactions: {
        items: txItems.map((item, idx) => {
          const payment = paymentMap.get(item.id) ?? null;
          const rawCompletedAt = txRawRows[idx]?.wallet_completed_at;
          const completedAtDate = rawCompletedAt
            ? new Date(rawCompletedAt)
            : item.updatedAt;
          const txFinance = walletCommission.txByBookingId.get(item.id);
          const feeParts = extractBookingFeeParts(item);
          const totalPrice = Number(item.totalPrice);
          const commissionAmount = txFinance?.commissionAmount ?? 0;
          return {
            id: item.id,
            bookingCode: item.bookingCode,
            serviceTitle: item.serviceTitleSnapshot,
            customerName:
              item.customer?.name ?? item.serviceAddressSnapshot.fullName,
            scheduledStartAt: toVnIsoString(item.scheduledStartAt),
            completedAt: toVnIsoString(completedAtDate),
            totalPrice,
            serviceSubtotal: feeParts.serviceSubtotal,
            distanceFee: item.serviceAddressSnapshot?.distanceFee ?? 0,
            extraMaterialsTotal: feeParts.extraMaterialsTotal,
            commissionRate: txFinance?.commissionRate ?? 0,
            commissionAmount,
            netAmount: Math.max(
              0,
              totalPrice - commissionAmount - (txFinance?.notReceived ?? 0),
            ),
            settlementStatus: txFinance?.settlementStatus ?? 'PENDING',
            settlementDueAt: item.settlementDueAt
              ? toVnIsoString(item.settlementDueAt)
              : null,
            cashStatus: directCash(
              item,
              (payment ? [payment] : []) as unknown as Payment[],
            ).status,
            paymentMethod: payment?.paymentMethod ?? null,
            paymentStatus: payment?.status ?? null,
            latestPayment: payment,
          };
        }),
        total: txTotal,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(txTotal / limit)),
      },
    };
  }

  /**
   * Trả path của ảnh trong bucket riêng tư. Client gửi lại URL có chữ ký nhận được lúc tải lên
   * hoặc lúc xem đơn; database chỉ lưu path.
   */
  private toManagedImagePath(url: string, expectedPrefix: string): string {
    const storagePath = this.privateStorage.toPath(url);
    if (!storagePath || !storagePath.startsWith(expectedPrefix)) {
      apiBadRequest('errors.booking.invalidImageUrl');
    }
    return storagePath;
  }

  // Thay path của ảnh bằng URL có chữ ký, một lần ký cho cả đơn
  private async signInspectionImages(
    data: BookingInspectionData | null,
  ): Promise<BookingInspectionData | null> {
    if (!data) return null;

    const groups = ['initial', 'before', 'after'] as const;
    const signed = await this.privateStorage.signPaths(
      groups.flatMap((group) => (data[group] ?? []).map((photo) => photo.url)),
    );

    const result: BookingInspectionData = { ...data };
    for (const group of groups) {
      if (!data[group]) continue;
      result[group] = data[group].map((photo) => ({
        ...photo,
        url: signed.get(photo.url) ?? null,
      }));
    }
    return result;
  }

  private evaluateServiceArea(
    areas: ProviderServiceArea[],
    lat: number,
    lng: number,
  ): AreaEvaluation {
    if (areas.length === 0) {
      return {
        inServiceArea: false,
        distanceKm: null,
        matchedAreaName: null,
        matchedRadiusKm: null,
      };
    }

    let bestMatchedDist = Infinity;
    let bestMatchedArea: ProviderServiceArea | null = null;
    let closestDist = Infinity;
    let closestArea: ProviderServiceArea | null = null;

    for (const area of areas) {
      const dist = calculateHaversineKm(
        lat,
        lng,
        Number(area.centerLatitude),
        Number(area.centerLongitude),
      );
      const radiusKm = Number(area.radiusKm);

      if (dist <= radiusKm && dist < bestMatchedDist) {
        bestMatchedDist = dist;
        bestMatchedArea = area;
      }

      if (dist < closestDist) {
        closestDist = dist;
        closestArea = area;
      }
    }

    if (bestMatchedArea) {
      return {
        inServiceArea: true,
        distanceKm: Math.round(bestMatchedDist * 10) / 10,
        matchedAreaName: bestMatchedArea.areaName,
        matchedRadiusKm: Number(bestMatchedArea.radiusKm),
      };
    }

    return {
      inServiceArea: false,
      distanceKm: Math.round(closestDist * 10) / 10,
      matchedAreaName: closestArea?.areaName ?? null,
      matchedRadiusKm: closestArea ? Number(closestArea.radiusKm) : null,
    };
  }

  private async evaluateSlotStatus(
    manager: EntityManager,
    providerId: string,
    durationMinutes: number,
    startAt: Date,
    now: Date,
  ): Promise<'AVAILABLE' | 'HELD' | 'BOOKED' | 'UNAVAILABLE'> {
    if (startAt <= now) return 'UNAVAILABLE';

    const dateVn = todayInVietnam(startAt);
    const todayVn = todayInVietnam(now);
    if (dateVn < todayVn || dateVn > addDays(todayVn, MAX_DAYS_AHEAD)) {
      return 'UNAVAILABLE';
    }

    const dayStart = vnDateTime(dateVn, '00:00');
    const dayEnd = vnDateTime(addDays(dateVn, 1), '00:00');

    const [windows, timeOffs, busyBookings] = await Promise.all([
      manager.getRepository(ProviderAvailability).find({
        where: { providerId, dayOfWeek: dayOfWeekOf(dateVn), isActive: true },
      }),
      manager.getRepository(ProviderTimeOff).find({
        where: {
          providerId,
          startAt: LessThan(dayEnd),
          endAt: MoreThan(dayStart),
        },
      }),
      manager.getRepository(Booking).find({
        where: {
          providerId,
          status: In(ACTIVE_BOOKING_STATUSES),
          scheduledStartAt: LessThan(dayEnd),
          scheduledEndAt: MoreThan(dayStart),
        },
        select: {
          scheduledStartAt: true,
          scheduledEndAt: true,
          status: true,
          bookingCode: true,
        },
      }),
    ]);

    const busy = busyBookings.map((booking) => ({
      startAt: booking.scheduledStartAt,
      endAt: booking.scheduledEndAt,
      status:
        booking.status === BookingStatus.PENDING
          ? ('HELD' as const)
          : ('BOOKED' as const),
      bookingCode: booking.bookingCode,
    }));

    const slots = buildDaySlots({
      date: dateVn,
      durationMinutes,
      windows,
      timeOffs,
      busy,
      now,
    });

    const matched = slots.find(
      (slot) => slot.startAt.getTime() === startAt.getTime(),
    );

    return matched ? matched.status : 'UNAVAILABLE';
  }

  /** Chặn thao tác sau hạn. Đơn đang xác minh hoặc khiếu nại thì hạn tạm dừng */
  private async assertBeforeDeadline(
    manager: EntityManager,
    booking: Booking,
    now: Date,
  ): Promise<void> {
    const deadline = currentDeadline(booking);
    if (!deadline || now < deadline) return;
    // Khách đã báo thợ đang làm: đơn sẽ bắt đầu hoặc chuyển xác minh, không bị hủy vì quá giờ
    if (booking.status === BookingStatus.CONFIRMED && booking.workReportedAt) {
      return;
    }
    if (await hasOpenHold(manager, booking.id)) return;
    throw new DeadlinePassedError();
  }

  /** Bước đã quá hạn thì xử lý ngay để người dùng tải lại là thấy kết quả */
  private async rethrowAfterSync(
    bookingId: string,
    error: unknown,
  ): Promise<never> {
    if (error instanceof DeadlinePassedError) {
      await this.signal?.emit(bookingId);
    }
    throw error;
  }

  /**
   * Khách báo "Thợ đang làm" khi thợ quên bấm, hoặc một bên phủ nhận lời báo của bên kia.
   * Báo đang làm giữ đơn khỏi bị hủy nhầm; lời phủ nhận mở hồ sơ xác minh có hạn.
   */
  async reportWork(userId: string, bookingId: string, working: boolean) {
    const watch = await this.realtime?.watch(bookingId);
    const role = await this.dataSource
      .transaction(async (manager) => {
        const booking = await this.lockForUpdate(manager, bookingId);
        const party = await bookingParties(manager, bookingId);
        const isCustomer = booking.customerId === userId;
        const isProvider = party.provider_user_id === userId;
        if (!isCustomer && !isProvider) {
          apiForbidden('errors.booking.forbidden');
        }
        const now = new Date();
        await this.assertBeforeDeadline(manager, booking, now);

        if (working) {
          if (booking.workReportedAt) return isCustomer;
          if (
            !isCustomer ||
            booking.status !== BookingStatus.CONFIRMED ||
            now < booking.scheduledStartAt
          ) {
            apiConflict('errors.booking.workReportNotAllowed');
          }
          booking.workReportedAt = now;
          booking.workReportedBy = userId;
          await manager.getRepository(Booking).save(booking);
          await recordHistory(manager, {
            bookingId,
            oldStatus: booking.status,
            newStatus: booking.status,
            userId,
            event: 'WORK_REPORTED',
            reason: 'Khách báo thợ đang làm',
            deadlineAt: booking.startDeadlineAt,
          });
          const payments = await manager
            .getRepository(Payment)
            .find({ where: { bookingId } });
          if (!isMoneyClear(moneyState(payments))) {
            await enqueueNotice(manager, {
              key: `reported:${bookingId}`,
              to: [booking.customerId, party.provider_user_id],
              bookingId,
              title: `Đơn #${booking.bookingCode}: khách báo thợ đang làm`,
              body: 'Khách chưa thanh toán đủ online. Nếu tới hạn bắt đầu tiền vẫn chưa rõ, đơn chuyển sang xác minh.',
            });
          }
          return isCustomer;
        }

        // Chỉ phủ nhận lời của bên kia: thợ phủ nhận khách báo, khách phủ nhận thợ bấm bắt đầu
        const claimedByCustomer = booking.workReportedAt !== null;
        const openWork =
          (booking.status === BookingStatus.IN_PROGRESS &&
            !hasRequiredInspectionPhotos(booking.inspectionImages)) ||
          (booking.status === BookingStatus.CONFIRMED && claimedByCustomer);
        if (!openWork || isCustomer === claimedByCustomer) {
          apiConflict('errors.booking.workReportNotAllowed');
        }
        await recordHistory(manager, {
          bookingId,
          oldStatus: booking.status,
          newStatus: booking.status,
          userId,
          event: 'WORK_REFUTED',
          reason: isCustomer
            ? 'Khách báo thợ chưa đến hoặc không làm'
            : 'Thợ báo không thực hiện công việc như khách đã báo',
        });
        await openCase(manager, { bookingId, code: 'WORK_CONFLICT', now });
        return isCustomer;
      })
      .catch((error: unknown) => this.rethrowAfterSync(bookingId, error));
    await watch?.flush(working ? 'work_reported' : 'work_refuted');
    await this.signal?.emit(bookingId);
    return this.getBookingDetail(
      { id: userId, role: role ? UserRole.CUSTOMER : UserRole.PROVIDER },
      bookingId,
    );
  }

  /** Thợ xác nhận đã thu đủ khoản khách trả trực tiếp */
  async confirmCash(providerUserId: string, bookingId: string, amount: number) {
    const watch = await this.realtime?.watch(bookingId);
    await this.dataSource.transaction(async (manager) => {
      const booking = await this.lockForUpdate(manager, bookingId);
      const party = await bookingParties(manager, bookingId);
      if (party.provider_user_id !== providerUserId) {
        apiForbidden('errors.booking.forbidden');
      }
      if (
        booking.status !== BookingStatus.COMPLETED &&
        !(
          booking.status === BookingStatus.IN_PROGRESS &&
          hasRequiredInspectionPhotos(booking.inspectionImages)
        )
      ) {
        apiConflict('errors.booking.noCashDue');
      }
      if (booking.cashConfirmedAt) {
        // Bấm lặp với cùng số tiền không ghi thêm
        if (Number(booking.cashConfirmedAmount) === amount) return;
        apiConflict('errors.booking.amountChanged');
      }
      await this.bookingPaymentPort.confirmDirectCash(manager, {
        bookingId,
        totalPrice: Number(booking.totalPrice),
        amount,
      });
      booking.cashConfirmedAt = new Date();
      booking.cashConfirmedBy = providerUserId;
      booking.cashConfirmedAmount = amount;
      await manager.getRepository(Booking).save(booking);
      await recordHistory(manager, {
        bookingId,
        oldStatus: booking.status,
        newStatus: booking.status,
        userId: providerUserId,
        event: 'CASH_CONFIRMED',
        reason: `Thợ xác nhận đã thu đủ ${amount.toLocaleString('vi-VN')}đ`,
      });
    });
    await watch?.flush('cash_confirmed');
    return this.getBookingDetail(
      { id: providerUserId, role: UserRole.PROVIDER },
      bookingId,
    );
  }

  /**
   * Admin giữ đơn cho thợ khi khiếu nại đơn đang làm đã quá hạn bổ sung ảnh: kết luận đó là căn cứ
   * hoàn tất, nếu không đơn sẽ bị đóng vì thiếu bằng chứng, trái với phân xử.
   * Người gọi đã khóa đơn và đóng khiếu nại trong cùng transaction.
   */
  async completeAfterVerdict(
    manager: EntityManager,
    bookingId: string,
    adminId: string,
  ): Promise<void> {
    const booking = await this.lockForUpdate(manager, bookingId);
    const now = new Date();
    if (
      booking.status !== BookingStatus.IN_PROGRESS ||
      hasRequiredInspectionPhotos(booking.inspectionImages) ||
      !booking.evidenceDeadlineAt ||
      now < booking.evidenceDeadlineAt ||
      (await hasOpenHold(manager, bookingId))
    ) {
      return;
    }
    const payments = await manager
      .getRepository(Payment)
      .find({ where: { bookingId } });
    if (!isMoneyClear(moneyState(payments))) return;

    booking.status = BookingStatus.COMPLETED;
    markCompleted(booking, now);
    await manager.getRepository(Booking).save(booking);
    await recordHistory(manager, {
      bookingId,
      oldStatus: BookingStatus.IN_PROGRESS,
      newStatus: BookingStatus.COMPLETED,
      userId: adminId,
      event: 'COMPLETED_BY_VERDICT',
      reason: 'Quản trị viên phân xử giữ đơn cho thợ',
    });
    const paid = await this.bookingPaymentPort.markCompletedOnAcceptance(
      manager,
      bookingId,
    );
    if (paid?.paymentMethod === String(PaymentMethod.COD)) {
      await WalletLedger.finish(manager, booking, 'accept');
    }
    const party = await bookingParties(manager, bookingId);
    await enqueueNotice(manager, {
      key: `completed:${bookingId}`,
      to: [party.customer_id, party.provider_user_id],
      bookingId,
      title: `Đơn #${party.code} đã hoàn tất theo phân xử`,
      body: 'Quản trị viên kết luận giữ đơn cho thợ sau khi xem xét khiếu nại.',
    });
  }

  private async lockForUpdate(manager: EntityManager, bookingId: string) {
    const booking = await manager.getRepository(Booking).findOne({
      where: { id: bookingId },
      lock: { mode: 'for_no_key_update' },
    });
    if (!booking) apiNotFound('errors.booking.notFound');
    return booking;
  }

  private async transitionBooking(input: {
    bookingId: string;
    targetStatus: BookingStatus;
    actorUser: { id: string; role: UserRole };
    forcedActorRole?: BookingActorRole;
    historyReason: string;
    photosWaived?: boolean;
    onBeforeTransition?: (
      manager: EntityManager,
      booking: Booking,
    ) => Promise<void>;
    /** Sự kiện và lý do cụ thể hơn để ghi lịch sử. Ném lỗi thì không chuyển trạng thái */
    historyDetail?: (
      booking: Booking,
    ) => { event: string; reason: string } | undefined;
    onBeforeSave?: (booking: Booking) => void;
    onAfterStatusUpdate?: (
      manager: EntityManager,
      booking: Booking,
    ) => Promise<void>;
  }) {
    let chatEvent: {
      bookingId: string;
      bookingCode: string;
      customerId: string;
      providerId: string;
      providerUserId: string;
      providerDisplayName: string;
      scheduledStartAt: Date;
      scheduledEndAt: Date;
      updatedAt: Date;
      releasedWalletHold: boolean;
    } | null = null;

    await this.dataSource
      .transaction(async (manager) => {
        const bookingRepo = manager.getRepository(Booking);
        const booking = await bookingRepo.findOne({
          where: { id: input.bookingId },
          lock: {
            mode:
              input.targetStatus === BookingStatus.CANCELLED
                ? 'for_no_key_update'
                : 'pessimistic_write',
          },
        });

        if (!booking) {
          apiNotFound('errors.booking.notFound');
        }

        const provider = await manager.getRepository(ProviderProfile).findOne({
          where: { id: booking.providerId },
          select: { id: true, userId: true, displayName: true },
        });

        const isCustomerOwner = booking.customerId === input.actorUser.id;
        const isProviderOwner = provider?.userId === input.actorUser.id;
        const isAdmin = input.actorUser.role === UserRole.ADMIN;

        let actorRole: BookingActorRole;
        if (input.forcedActorRole === 'CUSTOMER') {
          if (!isCustomerOwner) apiForbidden('errors.booking.forbidden');
          actorRole = 'CUSTOMER';
        } else if (input.forcedActorRole === 'PROVIDER') {
          if (!isProviderOwner) apiForbidden('errors.booking.forbidden');
          actorRole = 'PROVIDER';
        } else if (isCustomerOwner) {
          actorRole = 'CUSTOMER';
        } else if (isProviderOwner) {
          actorRole = 'PROVIDER';
        } else if (isAdmin) {
          actorRole = 'ADMIN';
        } else {
          apiForbidden('errors.booking.forbidden');
        }

        const oldStatus = booking.status;

        assertBookingTransition({
          currentStatus: oldStatus,
          targetStatus: input.targetStatus,
          actor: actorRole,
          hasInspectionImages: hasRequiredInspectionPhotos(
            booking.inspectionImages,
          ),
          photosWaived: input.photosWaived,
        });
        // Khách nghiệm thu biên bản đủ ảnh sau hạn vẫn cho cùng kết quả với tự hoàn tất
        if (
          input.targetStatus !== BookingStatus.COMPLETED ||
          !hasRequiredInspectionPhotos(booking.inspectionImages)
        ) {
          await this.assertBeforeDeadline(manager, booking, new Date());
        }

        // Đơn đang xác minh hoặc có khiếu nại: chỉ quản trị viên được đóng, hai bên không tự hủy
        if (
          input.targetStatus === BookingStatus.CANCELLED &&
          actorRole !== 'ADMIN' &&
          (await hasOpenHold(manager, booking.id))
        ) {
          apiConflict('errors.booking.underReview');
        }

        await input.onBeforeTransition?.(manager, booking);
        const detail = input.historyDetail?.(booking);

        booking.status = input.targetStatus;
        input.onBeforeSave?.(booking);
        const savedBooking = await bookingRepo.save(booking);

        const historyRepo = manager.getRepository(BookingStatusHistory);
        await historyRepo.save(
          historyRepo.create({
            bookingId: savedBooking.id,
            oldStatus,
            newStatus: input.targetStatus,
            changedBy: input.actorUser.id,
            event: detail?.event ?? null,
            reason: detail?.reason ?? input.historyReason,
            deadlineAt: currentDeadline(savedBooking),
          }),
        );

        if (input.onAfterStatusUpdate) {
          await input.onAfterStatusUpdate(manager, savedBooking);
        }

        let releasedWalletHold = false;
        if (
          input.targetStatus === BookingStatus.CANCELLED ||
          input.targetStatus === BookingStatus.REJECTED
        ) {
          await WalletLedger.finish(manager, savedBooking, 'cancel');
          releasedWalletHold = Boolean(savedBooking.codFee);
        }
        if (provider?.userId) {
          chatEvent = {
            bookingId: savedBooking.id,
            bookingCode: savedBooking.bookingCode,
            customerId: savedBooking.customerId,
            providerId: savedBooking.providerId,
            providerUserId: provider.userId,
            providerDisplayName: provider.displayName ?? 'Nhà cung cấp',
            scheduledStartAt: savedBooking.scheduledStartAt,
            scheduledEndAt: savedBooking.scheduledEndAt,
            updatedAt: savedBooking.updatedAt ?? new Date(),
            releasedWalletHold,
          };
        }
      })
      .catch((error: unknown) => this.rethrowAfterSync(input.bookingId, error));

    if (chatEvent) {
      const ev = chatEvent as {
        bookingId: string;
        bookingCode: string;
        customerId: string;
        providerId: string;
        providerUserId: string;
        providerDisplayName: string;
        scheduledStartAt: Date;
        scheduledEndAt: Date;
        updatedAt: Date;
        releasedWalletHold: boolean;
      };
      const affectsSlots =
        input.targetStatus === BookingStatus.CONFIRMED ||
        input.targetStatus === BookingStatus.REJECTED ||
        input.targetStatus === BookingStatus.CANCELLED ||
        (input.targetStatus === BookingStatus.COMPLETED &&
          ev.scheduledEndAt > new Date());

      this.realtimePublisher?.emitBookingUpdated({
        bookingId: ev.bookingId,
        customerId: ev.customerId,
        providerId: ev.providerId,
        providerUserId: ev.providerUserId,
        action: input.targetStatus.toLowerCase(),
        status: input.targetStatus,
        updatedAt: ev.updatedAt,
        affectedSlotRange: affectsSlots
          ? { startAt: ev.scheduledStartAt, endAt: ev.scheduledEndAt }
          : undefined,
      });

      if (ev.releasedWalletHold) {
        this.realtimePublisher?.emitWalletUpdated({
          providerId: ev.providerId,
          providerUserId: ev.providerUserId,
          action: `booking_${input.targetStatus.toLowerCase()}`,
        });
      }
    }
    await this.signal?.emit(input.bookingId);

    if (chatEvent && this.chatService) {
      const ev = chatEvent;
      const content = this.buildBookingSystemMessage(
        ev.bookingCode,
        ev.providerDisplayName,
        input.targetStatus,
        input.historyReason,
      );
      if (content) {
        try {
          await this.chatService.createSystemMessageForBooking({
            bookingId: ev.bookingId,
            customerId: ev.customerId,
            providerUserId: ev.providerUserId,
            actorUserId: input.actorUser.id,
            content,
          });
        } catch {
          // Không làm gián đoạn giao dịch chuyển trạng thái đơn nếu đồng bộ tin nhắn hệ thống lỗi
        }
      }
    }

    if (chatEvent && this.notificationService) {
      await this.emitBookingStatusNotification({
        bookingId: chatEvent.bookingId,
        bookingCode: chatEvent.bookingCode,
        customerId: chatEvent.customerId,
        providerUserId: chatEvent.providerUserId,
        providerDisplayName: chatEvent.providerDisplayName,
        targetStatus: input.targetStatus,
        actorUserId: input.actorUser.id,
        reason: input.historyReason,
      });
    }
  }

  private async emitBookingStatusNotification(input: {
    bookingId: string;
    bookingCode: string;
    customerId: string;
    providerUserId: string;
    providerDisplayName: string;
    targetStatus: BookingStatus;
    actorUserId: string;
    reason: string;
  }) {
    if (!this.notificationService) return;

    const payloads: Array<{ userId: string; title: string; body: string }> = [];

    switch (input.targetStatus) {
      case BookingStatus.CONFIRMED:
        payloads.push({
          userId: input.customerId,
          title: `Đơn #${input.bookingCode} đã được xác nhận`,
          body: `${input.providerDisplayName} đã xác nhận nhận đơn đặt lịch của bạn.${await this.payBeforeHint(input.bookingId)}`,
        });
        break;
      case BookingStatus.IN_PROGRESS:
        payloads.push({
          userId: input.customerId,
          title: `Thợ đang thực hiện đơn #${input.bookingCode}`,
          body: `${input.providerDisplayName} đã bắt đầu thực hiện công việc.`,
        });
        break;
      case BookingStatus.COMPLETED:
        payloads.push({
          userId: input.providerUserId,
          title: `Đơn #${input.bookingCode} đã hoàn tất`,
          body: 'Khách hàng đã xác nhận nghiệm thu và hoàn tất đơn hàng.',
        });
        break;
      case BookingStatus.REJECTED:
        payloads.push({
          userId: input.customerId,
          title: `Đơn #${input.bookingCode} đã bị từ chối`,
          body: `Lý do: ${input.reason}`,
        });
        break;
      case BookingStatus.CANCELLED:
        if (input.actorUserId === input.customerId) {
          payloads.push({
            userId: input.providerUserId,
            title: `Đơn #${input.bookingCode} đã bị khách hủy`,
            body: `Lý do: ${input.reason}`,
          });
        } else if (input.actorUserId === input.providerUserId) {
          payloads.push({
            userId: input.customerId,
            title: `Đơn #${input.bookingCode} đã bị hủy`,
            body: `${input.providerDisplayName} đã hủy đơn. Lý do: ${input.reason}`,
          });
        } else {
          payloads.push(
            {
              userId: input.customerId,
              title: `Đơn #${input.bookingCode} đã bị hủy bởi quản trị viên`,
              body: `Lý do: ${input.reason}`,
            },
            {
              userId: input.providerUserId,
              title: `Đơn #${input.bookingCode} đã bị hủy bởi quản trị viên`,
              body: `Lý do: ${input.reason}`,
            },
          );
        }
        break;
      default:
        break;
    }

    for (const item of payloads) {
      await this.notificationService.createNotification({
        userId: item.userId,
        title: item.title,
        body: item.body,
        type: NotificationType.BOOKING,
        referenceType: 'BOOKING',
        referenceId: input.bookingId,
      });
    }
  }

  /** Đơn trả trước: báo hạn thanh toán ngay khi thợ nhận, không đợi tới giờ hẹn mới nhắc */
  private async payBeforeHint(bookingId: string): Promise<string> {
    const [payment] = await this.bookingPaymentPort.findByBookingId(bookingId);
    if (
      payment?.paymentMethod !== String(PaymentMethod.PAYOS) ||
      payment.status === String(PaymentStatus.COMPLETED)
    ) {
      return '';
    }
    const booking = await this.bookingRepo.findOne({
      where: { id: bookingId },
      select: { id: true, startDeadlineAt: true },
    });
    return booking?.startDeadlineAt
      ? ` Hãy thanh toán online trước ${toVnDisplay(booking.startDeadlineAt)} để thợ bắt đầu; quá hạn, đơn tự hủy.`
      : '';
  }

  private buildBookingSystemMessage(
    bookingCode: string,
    providerDisplayName: string,
    targetStatus: BookingStatus,
    reason: string,
  ): string | null {
    switch (targetStatus) {
      case BookingStatus.CONFIRMED:
        return `Đơn đặt lịch #${bookingCode} đã được Nhà cung cấp ${providerDisplayName} xác nhận`;
      case BookingStatus.IN_PROGRESS:
        return `Nhà cung cấp ${providerDisplayName} đã bắt đầu thực hiện đơn #${bookingCode}`;
      case BookingStatus.COMPLETED:
        return `Đơn đặt lịch #${bookingCode} đã hoàn tất nghiệm thu thành công`;
      case BookingStatus.REJECTED:
        return `Đơn đặt lịch #${bookingCode} đã bị từ chối: ${reason}`;
      case BookingStatus.CANCELLED:
        return `Đơn đặt lịch #${bookingCode} đã bị hủy: ${reason}`;
      default:
        return null;
    }
  }

  private async computeWalletCommissionSummary(
    providerId: string,
    monthStart: Date,
    monthEnd: Date,
    txItems: Booking[],
    paymentMap: Map<string, BookingPaymentSummary>,
  ) {
    type RawCompletedFinanceRow = {
      id: string;
      total_price: string;
      commission_rate: string;
      cod_fee: string | null;
      service_address_snapshot: BookingAddressSnapshot | null;
      inspection_images: BookingInspectionData | null;
      completed_at: Date | string;
      settlement_commission_rate: string | null;
      settlement_commission_amount: string | null;
      has_payos_paid: boolean;
      has_cod_paid: boolean;
      cod_confirmed: boolean;
      online_paid: string;
      cash_confirmed_at: Date | null;
      under_review: boolean;
      has_blocking_refund: boolean;
      refunded_online: string;
    };

    const txByBookingId = new Map<
      string,
      {
        commissionRate: number;
        commissionAmount: number;
        settlementStatus: ProviderSettlementLabel;
        /** Tiền thợ chưa thu được hoặc đã duyệt hoàn cho khách */
        notReceived: number;
      }
    >();

    if (typeof this.dataSource?.query !== 'function') {
      return {
        monthCommission: 0,
        lifetimeCommission: 0,
        monthUnconfirmedCash: 0,
        lifetimeUnconfirmedCash: 0,
        monthRefunded: 0,
        lifetimeRefunded: 0,
        txByBookingId,
      };
    }

    const rows = await this.dataSource.query<RawCompletedFinanceRow[]>(
      `
      SELECT
        booking.id,
        booking.total_price,
        booking.commission_rate,
        booking.cod_fee,
        booking.service_address_snapshot,
        booking.inspection_images,
        ${COMPLETED_AT_EXPR} AS completed_at,
        s.commission_rate AS settlement_commission_rate,
        s.commission_amount AS settlement_commission_amount,
        EXISTS (
          SELECT 1 FROM payment p
          WHERE p.booking_id = booking.id
            AND p.status = $2
            AND p.payment_method = $3
            AND p.manual_review_required = false
        ) AS has_payos_paid,
        EXISTS (
          SELECT 1 FROM payment p
          WHERE p.booking_id = booking.id
            AND (p.status = $2 OR p.status = 'pending')
            AND p.payment_method = $4
            AND p.manual_review_required = false
        ) AS has_cod_paid,
        EXISTS (
          SELECT 1 FROM payment p
          WHERE p.booking_id = booking.id AND p.status = $2 AND p.payment_method = $4
        ) AS cod_confirmed,
        COALESCE((
          SELECT SUM(p.amount) FROM payment p
          WHERE p.booking_id = booking.id AND p.status = $2 AND p.payment_method = $3
            AND p.manual_review_required = false
        ), 0) AS online_paid,
        booking.cash_confirmed_at,
        ${openHoldSql('booking.id')} AS under_review,
        EXISTS (
          SELECT 1 FROM payment_refund r JOIN payment p ON p.id = r.payment_id
          WHERE r.booking_id = booking.id AND (r.status = 'requested'
            OR (r.status = 'approved_simulated' AND NOT p.manual_review_required))
        ) AS has_blocking_refund,
        COALESCE((
          SELECT SUM(p.amount) FROM payment p
          WHERE p.booking_id = booking.id AND p.status = $2 AND p.payment_method = $3
            AND p.manual_review_required = false
            AND EXISTS (SELECT 1 FROM payment_refund r
              WHERE r.payment_id = p.id AND r.status = 'approved_simulated')
        ), 0) AS refunded_online
      FROM booking
      LEFT JOIN provider_settlement s ON s.booking_id = booking.id
      WHERE booking.provider_id = $1
        AND booking.status = $5
      `,
      [
        providerId,
        PaymentStatus.COMPLETED,
        PaymentMethod.PAYOS,
        PaymentMethod.COD,
        BookingStatus.COMPLETED,
      ],
    );

    let monthCommission = 0;
    let lifetimeCommission = 0;
    let monthUnconfirmedCash = 0;
    let lifetimeUnconfirmedCash = 0;
    let monthRefunded = 0;
    let lifetimeRefunded = 0;

    for (const row of rows) {
      const hasSettlement = row.settlement_commission_amount !== null;
      let commissionRate = 0;
      let commissionAmount = 0;
      let settlementStatus: ProviderSettlementLabel = 'PENDING';

      if (hasSettlement) {
        commissionRate = Number(row.settlement_commission_rate ?? 0);
        commissionAmount = Math.round(
          Number(row.settlement_commission_amount ?? 0),
        );
        settlementStatus = 'RECORDED_SIMULATED';
      } else if (row.has_blocking_refund) {
        settlementStatus = 'REFUND_BLOCKED';
      } else if (row.has_cod_paid && !row.has_payos_paid) {
        commissionRate = row.cod_fee == null ? 0 : Number(row.commission_rate);
        commissionAmount = Number(row.cod_fee ?? 0);
        settlementStatus = 'CASH_DIRECT';
      } else if (row.has_payos_paid) {
        commissionRate = Number(row.commission_rate ?? DEFAULT_COMMISSION_RATE);
        const parts = extractBookingFeeParts({
          totalPrice: Number(row.total_price),
          serviceAddressSnapshot: row.service_address_snapshot,
          inspectionImages: row.inspection_images,
        });
        commissionAmount = calculateCommissionAmount(
          parts.serviceSubtotal,
          commissionRate,
        );
        settlementStatus = row.under_review ? 'UNDER_REVIEW' : 'PENDING';
      } else {
        settlementStatus = 'CASH_DIRECT';
      }

      const directDue = row.has_payos_paid
        ? Math.max(0, Number(row.total_price) - Number(row.online_paid))
        : row.has_cod_paid
          ? Number(row.total_price)
          : 0;
      const unconfirmedCash =
        row.cash_confirmed_at || row.cod_confirmed ? 0 : directDue;

      lifetimeCommission += commissionAmount;
      lifetimeUnconfirmedCash += unconfirmedCash;
      const refundedOnline = Math.round(Number(row.refunded_online) || 0);
      lifetimeRefunded += refundedOnline;
      const completedAt = new Date(row.completed_at);
      if (completedAt >= monthStart && completedAt < monthEnd) {
        monthCommission += commissionAmount;
        monthUnconfirmedCash += unconfirmedCash;
        monthRefunded += refundedOnline;
      }
      txByBookingId.set(row.id, {
        commissionRate,
        commissionAmount,
        settlementStatus,
        notReceived: unconfirmedCash + refundedOnline,
      });
    }

    for (const item of txItems) {
      if (!txByBookingId.has(item.id)) {
        const payment = paymentMap.get(item.id);
        const isCod =
          String(payment?.paymentMethod ?? '') === String(PaymentMethod.COD);
        const parts = extractBookingFeeParts(item);
        const rate =
          isCod && item.codFee == null
            ? 0
            : Number(item.commissionRate ?? DEFAULT_COMMISSION_RATE);
        const amount = isCod
          ? (item.codFee ?? 0)
          : calculateCommissionAmount(parts.serviceSubtotal, rate);
        txByBookingId.set(item.id, {
          commissionRate: rate,
          commissionAmount: amount,
          settlementStatus: isCod ? 'CASH_DIRECT' : 'PENDING',
          notReceived: 0,
        });
      }
    }

    return {
      monthCommission,
      lifetimeCommission,
      monthUnconfirmedCash,
      lifetimeUnconfirmedCash,
      monthRefunded,
      lifetimeRefunded,
      txByBookingId,
    };
  }

  private serializeBookingSummary(
    booking: Booking,
    latestPayment: BookingPaymentSummary | null,
    options?: {
      includeCommission?: boolean;
      funds?: Awaited<ReturnType<typeof walletFunds>>;
      viewer?: LifecycleViewer;
      facts?: LifecycleFacts;
      payments?: BookingPaymentSummary[];
    },
  ) {
    // Danh sách chỉ có giao dịch chính của đơn, đủ để biết tiền đã rõ hay chưa
    const payments = (options?.payments ??
      (latestPayment ? [latestPayment] : [])) as unknown as Payment[];
    const cash = directCash(booking, payments);
    const commissionBreakdown = options?.includeCommission
      ? (() => {
          const parts = extractBookingFeeParts(booking);
          const isCod =
            String(latestPayment?.paymentMethod ?? '') ===
            String(PaymentMethod.COD);
          const isClosedWithoutCommission =
            booking.status === BookingStatus.CANCELLED ||
            booking.status === BookingStatus.REJECTED;
          const commissionRate =
            isCod && booking.codFee == null
              ? 0
              : Number(booking.commissionRate ?? DEFAULT_COMMISSION_RATE);
          const estimatedCommission = isClosedWithoutCommission
            ? 0
            : isCod
              ? (booking.codFee ?? 0)
              : calculateCommissionAmount(
                  parts.serviceSubtotal,
                  commissionRate,
                );
          const w = options.funds;
          return {
            ...(isCod && w && booking.status === BookingStatus.PENDING
              ? {
                  cod: {
                    available: w.balance - w.held,
                    remaining: CREDIT_LIMIT - w.debt - w.reserved,
                    missing: Math.max(0, estimatedCommission - capacity(w)),
                  },
                }
              : {}),
            serviceSubtotal: parts.serviceSubtotal,
            distanceFee: parts.distanceFee,
            extraMaterialsTotal: parts.extraMaterialsTotal,
            commissionRate,
            estimatedCommission,
            estimatedNetIncome: Math.max(
              0,
              Number(booking.totalPrice) - estimatedCommission,
            ),
          };
        })()
      : undefined;

    return {
      id: booking.id,
      bookingCode: booking.bookingCode,
      status: booking.status,
      scheduledStartAt: toVnIsoString(booking.scheduledStartAt),
      scheduledEndAt: toVnIsoString(booking.scheduledEndAt),
      totalPrice: Number(booking.totalPrice),
      ...(commissionBreakdown ? { commissionBreakdown } : {}),
      lifecycle: describeLifecycle(
        booking,
        payments,
        options?.facts ?? NO_FACTS,
        options?.viewer ?? 'CUSTOMER',
        new Date(),
      ),
      closeCode: booking.closeCode ?? null,
      startedAt: booking.startedAt ? toVnIsoString(booking.startedAt) : null,
      directCash: {
        ...cash,
        confirmedAt: booking.cashConfirmedAt
          ? toVnIsoString(booking.cashConfirmedAt)
          : null,
      },
      serviceTitleSnapshot: booking.serviceTitleSnapshot,
      addressSummary: {
        fullName: booking.serviceAddressSnapshot.fullName,
        phone: booking.serviceAddressSnapshot.phone,
        addressLine1: booking.serviceAddressSnapshot.addressLine1,
        ward: booking.serviceAddressSnapshot.ward,
        district: booking.serviceAddressSnapshot.district,
        city: booking.serviceAddressSnapshot.city,
        distanceKm: booking.serviceAddressSnapshot.distanceKm,
        distanceFee: booking.serviceAddressSnapshot.distanceFee,
        basePriceSnapshot: booking.serviceAddressSnapshot.basePriceSnapshot,
        priceUnitSnapshot: booking.serviceAddressSnapshot.priceUnitSnapshot,
        durationMinutesSnapshot:
          booking.serviceAddressSnapshot.durationMinutesSnapshot,
      },
      hasInspectionReport: Boolean(booking.inspectionImages?.submittedAt),
      inspectionSubmittedAt: booking.inspectionImages?.submittedAt ?? null,
      hasReview: Boolean(booking.review),
      service: booking.service
        ? {
            id: booking.service.id,
            title: booking.service.title,
            categoryName: booking.service.category?.name ?? null,
          }
        : {
            id: booking.serviceId,
            title: booking.serviceTitleSnapshot,
            categoryName: null,
          },
      provider: booking.provider
        ? {
            id: booking.provider.id,
            userId: booking.provider.userId,
            displayName: booking.provider.displayName,
            phone: booking.provider.phone,
            avatarUrl: booking.provider.user?.image ?? null,
            isOnline: booking.provider.isOnline ?? true,
          }
        : null,
      customer: booking.customer
        ? {
            id: booking.customer.id,
            name: booking.customer.name,
            phone: booking.customer.phone,
            avatarUrl: booking.customer.image,
          }
        : {
            id: booking.customerId,
            name: booking.serviceAddressSnapshot.fullName,
            phone: booking.serviceAddressSnapshot.phone,
            avatarUrl: null,
          },
      latestPayment,
      createdAt: toVnIsoString(booking.createdAt),
      updatedAt: toVnIsoString(booking.updatedAt),
    };
  }
}

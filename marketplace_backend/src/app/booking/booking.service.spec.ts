import { BadRequestException, ConflictException } from '@nestjs/common';
import { Address } from 'src/app/address/entities/address.entity';
import { ProviderProfile } from 'src/app/provider/entities/provider-profile.entity';
import { ProviderAvailability } from 'src/app/scheduling/entities/provider-availability.entity';
import { ProviderTimeOff } from 'src/app/scheduling/entities/provider-time-off.entity';
import { Service } from 'src/app/service/entities/service.entity';
import { BookingStatus } from 'src/shared/types/booking-status.enum';
import { PaymentMethod } from 'src/shared/types/payment-method.enum';
import { PaymentStatus } from 'src/shared/types/payment-status.enum';
import { PriceUnit } from 'src/shared/types/price-unit.enum';
import { ServiceStatus } from 'src/shared/types/service-status.enum';
import { UserRole } from 'src/shared/types/user-role.enum';
import { VerificationStatus } from 'src/shared/types/verification-status.enum';
import {
  addDays,
  dayOfWeekOf,
  todayInVietnam,
  vnDateTime,
} from 'src/shared/utils/vn-time';
import { BookingPaymentPort } from './booking-payment.port';
import { BookingService } from './booking.service';
import { BookingStatusHistory } from './entities/booking-status-history.entity';
import { Booking } from './entities/booking.entity';

describe('BookingService', () => {
  const CUSTOMER_ID = 'customer-user-1';
  const PROVIDER_USER_ID = 'provider-user-1';
  const PROVIDER_ID = 'provider-profile-1';
  const SERVICE_ID = 'service-1';
  const ADDRESS_ID = 'address-1';
  const BOOKING_ID = 'booking-1';

  const tomorrow = addDays(todayInVietnam(), 1);
  const startAt = vnDateTime(tomorrow, '09:00');
  const slotDow = dayOfWeekOf(tomorrow);

  let initPaymentMock: jest.Mock;
  let assertReadyToStartMock: jest.Mock;
  let markCompletedMock: jest.Mock;
  let cancelPendingPaymentsMock: jest.Mock;
  let syncAmountOnBookingUpdateMock: jest.Mock;
  let cancelOrRefundMock: jest.Mock;
  let releaseGatewayLinksMock: jest.Mock;
  let mockPaymentPort: BookingPaymentPort;
  let bookingRepo: { findOne: jest.Mock; createQueryBuilder?: jest.Mock };
  let profileRepo: { findOne: jest.Mock };
  let serviceRepoInTx: { findOne: jest.Mock };
  let addressRepoInTx: { findOne: jest.Mock };
  let availabilityRepoInTx: { find: jest.Mock };
  let timeOffRepoInTx: { find: jest.Mock; findOne: jest.Mock };
  let bookingRepoInTx: {
    find: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let historyRepoInTx: { create: jest.Mock; save: jest.Mock };
  let profileRepoInTx: { findOne: jest.Mock };
  let dataSource: { transaction: jest.Mock; manager: unknown };
  let service: BookingService;

  const baseService = {
    id: SERVICE_ID,
    title: 'Vệ sinh máy lạnh',
    basePrice: 200000,
    priceUnit: PriceUnit.FIXED,
    durationMinutes: 60,
    status: ServiceStatus.ACTIVE,
    provider: {
      id: PROVIDER_ID,
      userId: PROVIDER_USER_ID,
      displayName: 'Thợ Minh',
      isOnline: true,
      verificationStatus: VerificationStatus.APPROVED,
      user: { id: PROVIDER_USER_ID, deletedAt: null, image: null },
      serviceAreas: [
        {
          id: 'area-1',
          areaName: 'Quận 9',
          centerLatitude: 10.8456,
          centerLongitude: 106.7719,
          radiusKm: 10,
          isActive: true,
        },
      ],
    },
  };

  const baseAddress = {
    id: ADDRESS_ID,
    userId: CUSTOMER_ID,
    fullName: 'Nguyễn Văn A',
    phone: '0909123456',
    addressLine1: '123 Lê Văn Việt',
    addressLine2: null,
    ward: 'Hiệp Phú',
    district: 'TP. Thủ Đức',
    city: 'TP. Hồ Chí Minh',
    postalCode: null,
    latitude: 10.8456,
    longitude: 106.7719,
  };

  beforeEach(() => {
    initPaymentMock = jest.fn().mockResolvedValue(null);
    assertReadyToStartMock = jest.fn().mockResolvedValue(undefined);
    markCompletedMock = jest.fn().mockResolvedValue(null);
    cancelPendingPaymentsMock = jest.fn().mockResolvedValue(null);
    syncAmountOnBookingUpdateMock = jest.fn().mockResolvedValue(null);
    cancelOrRefundMock = jest.fn().mockResolvedValue(null);
    releaseGatewayLinksMock = jest.fn().mockResolvedValue(undefined);
    mockPaymentPort = {
      initPayment: initPaymentMock,
      assertReadyToStart: assertReadyToStartMock,
      markCompletedOnAcceptance: markCompletedMock,
      cancelPendingPayments: cancelPendingPaymentsMock,
      syncAmountOnBookingUpdate: syncAmountOnBookingUpdateMock,
      cancelOrRefund: cancelOrRefundMock,
      releaseGatewayLinks: releaseGatewayLinksMock,
      reconcile: jest.fn().mockResolvedValue(true),
      confirmDirectCash: jest.fn().mockResolvedValue(undefined),
      switchToCash: jest.fn().mockResolvedValue(undefined),
      findByBookingId: jest.fn().mockResolvedValue([]),
      findLatestByBookingIds: jest.fn().mockResolvedValue(new Map()),
    };

    serviceRepoInTx = {
      findOne: jest.fn().mockResolvedValue(baseService),
    };
    addressRepoInTx = {
      findOne: jest.fn().mockResolvedValue(baseAddress),
    };
    availabilityRepoInTx = {
      find: jest.fn().mockResolvedValue([
        {
          dayOfWeek: slotDow,
          startTime: '08:00:00',
          endTime: '17:00:00',
          isActive: true,
        },
      ]),
    };
    timeOffRepoInTx = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
    };
    bookingRepoInTx = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      create: jest.fn((v: object) => v),
      save: jest.fn((v: object) => Promise.resolve({ id: BOOKING_ID, ...v })),
    };
    historyRepoInTx = {
      create: jest.fn((v: object) => v),
      save: jest.fn((v: object) => Promise.resolve(v)),
    };
    profileRepoInTx = {
      findOne: jest.fn().mockResolvedValue({
        id: PROVIDER_ID,
        userId: PROVIDER_USER_ID,
      }),
    };

    const manager = {
      query: jest
        .fn()
        .mockResolvedValue([{ balance: 0, held: 0, debt: 0, reserved: 0 }]),
      getRepository: jest.fn((entity: unknown) => {
        if (entity === Service) return serviceRepoInTx;
        if (entity === Address) return addressRepoInTx;
        if (entity === ProviderAvailability) return availabilityRepoInTx;
        if (entity === ProviderTimeOff) return timeOffRepoInTx;
        if (entity === Booking) return bookingRepoInTx;
        if (entity === BookingStatusHistory) return historyRepoInTx;
        if (entity === ProviderProfile) return profileRepoInTx;
        return {};
      }),
    };

    dataSource = {
      transaction: jest.fn((cb: (m: typeof manager) => Promise<unknown>) =>
        cb(manager),
      ),
      manager,
    };

    bookingRepo = {
      findOne: jest.fn().mockResolvedValue({
        id: BOOKING_ID,
        bookingCode: 'SV-20261122-AABBCC',
        customerId: CUSTOMER_ID,
        providerId: PROVIDER_ID,
        serviceId: SERVICE_ID,
        status: BookingStatus.PENDING,
        scheduledStartAt: startAt,
        scheduledEndAt: new Date(startAt.getTime() + 60 * 60_000),
        totalPrice: 200000,
        serviceTitleSnapshot: 'Vệ sinh máy lạnh',
        serviceAddressSnapshot: {
          ...baseAddress,
          addressId: ADDRESS_ID,
          distanceKm: 0,
          distanceFee: 0,
          basePriceSnapshot: 200000,
          priceUnitSnapshot: PriceUnit.FIXED,
          durationMinutesSnapshot: 60,
        },
        inspectionImages: null,
        customerNote: null,
        cancelReason: null,
        cancelledBy: null,
        cancelledByUser: null,
        provider: {
          id: PROVIDER_ID,
          userId: PROVIDER_USER_ID,
          displayName: 'Thợ Minh',
          phone: '0981111001',
          isOnline: true,
          user: { image: null },
        },
        customer: {
          id: CUSTOMER_ID,
          name: 'Nguyễn Văn A',
          phone: '0909123456',
          image: null,
        },
        service: { id: SERVICE_ID, title: 'Vệ sinh máy lạnh', category: null },
        statusHistories: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    };

    profileRepo = {
      findOne: jest.fn().mockResolvedValue({
        id: PROVIDER_ID,
        isOnline: true,
      }),
    };

    const storageSignedPrefix =
      'https://storage.test/object/sign/private-files/';
    const privateStorageMock = {
      upload: jest.fn(),
      signPaths: jest.fn(),
      toPath: jest.fn((url: string | null) =>
        url?.startsWith(storageSignedPrefix)
          ? url.slice(storageSignedPrefix.length).split('?')[0]
          : null,
      ),
    };

    service = new BookingService(
      dataSource as never,
      bookingRepo as never,
      {} as never,
      {} as never,
      profileRepo as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      privateStorageMock as never,
      mockPaymentPort,
      { notifyLostCod: jest.fn() } as never,
    );
  });

  it('gọi initPayment trong transaction khi tạo đơn, chưa mở thanh toán ở cổng (BR01)', async () => {
    const result = await service.createBooking(CUSTOMER_ID, {
      serviceId: SERVICE_ID,
      addressId: ADDRESS_ID,
      scheduledStartAt: startAt.toISOString(),
      paymentMethod: PaymentMethod.PAYOS,
    });

    expect(result.id).toBe(BOOKING_ID);
    expect(initPaymentMock).toHaveBeenCalledTimes(1);
    expect(initPaymentMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        bookingId: BOOKING_ID,
        amount: 200000,
        paymentMethod: PaymentMethod.PAYOS,
      }),
    );
    expect(releaseGatewayLinksMock).not.toHaveBeenCalled();
  });

  it('thợ bắt đầu làm: kiểm tra thanh toán trong transaction, chưa trả thì không đổi trạng thái (T11)', async () => {
    bookingRepoInTx.findOne.mockResolvedValue({
      id: BOOKING_ID,
      customerId: CUSTOMER_ID,
      providerId: PROVIDER_ID,
      status: BookingStatus.CONFIRMED,
    });
    assertReadyToStartMock.mockRejectedValueOnce(
      new ConflictException('chưa thanh toán'),
    );

    await expect(
      service.startBooking(PROVIDER_USER_ID, BOOKING_ID),
    ).rejects.toThrow(ConflictException);
    expect(assertReadyToStartMock).toHaveBeenCalledWith(
      expect.anything(),
      BOOKING_ID,
    );
    expect(bookingRepoInTx.save).not.toHaveBeenCalled();

    await service.startBooking(PROVIDER_USER_ID, BOOKING_ID);
    expect(bookingRepoInTx.save).toHaveBeenCalledWith(
      expect.objectContaining({ status: BookingStatus.IN_PROGRESS }),
    );
  });

  it('chặn 409 Conflict khi thợ đang tắt trạng thái nhận việc (isOnline = false)', async () => {
    serviceRepoInTx.findOne.mockResolvedValue({
      ...baseService,
      provider: { ...baseService.provider, isOnline: false },
    });

    await expect(
      service.createBooking(CUSTOMER_ID, {
        serviceId: SERVICE_ID,
        addressId: ADDRESS_ID,
        scheduledStartAt: startAt.toISOString(),
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('chặn 400 BadRequest khi thợ tự đặt dịch vụ của chính mình', async () => {
    await expect(
      service.createBooking(PROVIDER_USER_ID, {
        serviceId: SERVICE_ID,
        addressId: ADDRESS_ID,
        scheduledStartAt: startAt.toISOString(),
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('chuyển mã lỗi PostgreSQL 23P01 (exclusion_violation) thành 409 Conflict', async () => {
    bookingRepoInTx.save.mockRejectedValue({
      driverError: { code: '23P01' },
    });

    await expect(
      service.createBooking(CUSTOMER_ID, {
        serviceId: SERVICE_ID,
        addressId: ADDRESS_ID,
        scheduledStartAt: startAt.toISOString(),
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('gọi markCompletedOnAcceptance khi khách hoàn tất đơn có đủ ảnh Before/After', async () => {
    bookingRepoInTx.findOne.mockResolvedValue({
      id: BOOKING_ID,
      customerId: CUSTOMER_ID,
      providerId: PROVIDER_ID,
      status: BookingStatus.IN_PROGRESS,
      inspectionImages: {
        before: [
          { url: 'https://before.jpg', capturedAt: new Date().toISOString() },
        ],
        after: [
          { url: 'https://after.jpg', capturedAt: new Date().toISOString() },
        ],
      },
    });

    await service.completeBooking(CUSTOMER_ID, BOOKING_ID);

    expect(markCompletedMock).toHaveBeenCalledTimes(1);
    expect(markCompletedMock).toHaveBeenCalledWith(
      expect.anything(),
      BOOKING_ID,
    );
  });

  it('ném 400 nếu khách hoàn tất đơn khi chưa có ảnh Before/After', async () => {
    bookingRepoInTx.findOne.mockResolvedValue({
      id: BOOKING_ID,
      customerId: CUSTOMER_ID,
      providerId: PROVIDER_ID,
      status: BookingStatus.IN_PROGRESS,
      inspectionImages: null,
    });

    await expect(
      service.completeBooking(CUSTOMER_ID, BOOKING_ID),
    ).rejects.toThrow(BadRequestException);
    expect(markCompletedMock).not.toHaveBeenCalled();
  });

  it('gọi bookingPaymentPort.cancelPendingPayments khi hủy hoặc từ chối đơn', async () => {
    bookingRepoInTx.findOne.mockResolvedValue({
      id: BOOKING_ID,
      customerId: CUSTOMER_ID,
      providerId: PROVIDER_ID,
      status: BookingStatus.CONFIRMED,
    });

    await service.cancelBooking(
      { id: CUSTOMER_ID, role: UserRole.CUSTOMER },
      BOOKING_ID,
      'Khách bận đột xuất',
    );

    expect(cancelPendingPaymentsMock).toHaveBeenCalledWith(
      expect.anything(),
      BOOKING_ID,
      'Khách bận đột xuất',
    );

    bookingRepoInTx.findOne.mockResolvedValue({
      id: BOOKING_ID,
      customerId: CUSTOMER_ID,
      providerId: PROVIDER_ID,
      status: BookingStatus.PENDING,
    });

    await service.rejectBooking(PROVIDER_USER_ID, BOOKING_ID, 'Kín lịch');

    expect(cancelPendingPaymentsMock).toHaveBeenCalledWith(
      expect.anything(),
      BOOKING_ID,
      'Kín lịch',
    );

    // Hủy link PayOS sau khi commit, một lần cho mỗi lượt hủy hoặc từ chối
    expect(releaseGatewayLinksMock).toHaveBeenCalledTimes(2);
    expect(releaseGatewayLinksMock).toHaveBeenCalledWith(BOOKING_ID);
  });

  it('ví thợ lọc bảng sao kê theo phương thức thanh toán nhưng giữ nguyên thẻ tổng hợp', async () => {
    const andWhereCalls: unknown[][] = [];
    const makeQb = (): Record<string, jest.Mock> => {
      const qb: Record<string, jest.Mock> = {};
      for (const method of [
        'select',
        'addSelect',
        'leftJoinAndSelect',
        'where',
        'groupBy',
        'orderBy',
        'offset',
        'limit',
      ]) {
        qb[method] = jest.fn().mockReturnValue(qb);
      }
      qb.andWhere = jest.fn((...args: unknown[]) => {
        andWhereCalls.push(args);
        return qb;
      });
      qb.clone = jest.fn(() => qb);
      qb.getRawOne = jest
        .fn()
        .mockResolvedValue({ revenue: '900000', count: '5' });
      qb.getRawMany = jest.fn().mockResolvedValue([]);
      qb.getRawAndEntities = jest
        .fn()
        .mockResolvedValue({ entities: [], raw: [] });
      qb.getCount = jest.fn().mockResolvedValue(2);
      return qb;
    };
    bookingRepo.createQueryBuilder = jest.fn(() => makeQb());

    const result = await service.getProviderWallet(PROVIDER_USER_ID, {
      paymentMethod: PaymentMethod.PAYOS,
    });

    expect(andWhereCalls).toContainEqual([
      expect.stringContaining('EXISTS (SELECT 1 FROM payment p'),
      {
        walletPaymentMethod: PaymentMethod.PAYOS,
        walletPaidStatus: PaymentStatus.COMPLETED,
      },
    ]);
    expect(result.transactions.total).toBe(2);
    expect(result.summary.completedCountThisMonth).toBe(5);
  });

  it('H1: chặn 400 BadRequest khi lọc đơn thợ với ngày không có thật (2026-99-99, 2026-02-31)', async () => {
    const qbStub = {
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
    };
    bookingRepo.createQueryBuilder = jest.fn().mockReturnValue(qbStub);

    await expect(
      service.getProviderBookings(PROVIDER_USER_ID, { date: '2026-99-99' }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.getProviderBookings(PROVIDER_USER_ID, { date: '2026-02-31' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('H2: createBooking khóa provider_profile (pessimistic_write) và confirmBooking chặn 409 nếu trùng khoảng nghỉ', async () => {
    await service.createBooking(CUSTOMER_ID, {
      serviceId: SERVICE_ID,
      addressId: ADDRESS_ID,
      scheduledStartAt: startAt.toISOString(),
    });
    expect(profileRepoInTx.findOne).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: PROVIDER_ID },
        lock: { mode: 'pessimistic_write' },
      }),
    );

    bookingRepoInTx.findOne.mockResolvedValue({
      id: BOOKING_ID,
      customerId: CUSTOMER_ID,
      providerId: PROVIDER_ID,
      status: BookingStatus.PENDING,
      scheduledStartAt: startAt,
      scheduledEndAt: new Date(startAt.getTime() + 60 * 60_000),
    });
    timeOffRepoInTx.findOne.mockResolvedValue({ id: 'time-off-conflict' });

    await expect(
      service.confirmBooking(PROVIDER_USER_ID, BOOKING_ID),
    ).rejects.toThrow(ConflictException);
  });

  it('H3: chặn 400 BadRequest với URL ngoài/nội bộ hoặc sai thư mục trong initialImages và submitInspection', async () => {
    await expect(
      service.createBooking(CUSTOMER_ID, {
        serviceId: SERVICE_ID,
        addressId: ADDRESS_ID,
        scheduledStartAt: startAt.toISOString(),
        initialImages: [
          {
            url: 'http://127.0.0.1:9999/ssrf-test.png',
            capturedAt: new Date().toISOString(),
          },
        ],
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createBooking(CUSTOMER_ID, {
        serviceId: SERVICE_ID,
        addressId: ADDRESS_ID,
        scheduledStartAt: startAt.toISOString(),
        initialImages: [
          {
            url: 'https://storage.test/object/sign/private-files/bookings/initial/other-user/img.png',
            capturedAt: new Date().toISOString(),
          },
        ],
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createBooking(CUSTOMER_ID, {
        serviceId: SERVICE_ID,
        addressId: ADDRESS_ID,
        scheduledStartAt: startAt.toISOString(),
        initialImages: [
          {
            url: `https://storage.test/object/sign/private-files/bookings/initial/${CUSTOMER_ID}/img.png?token=abc`,
            capturedAt: new Date().toISOString(),
          },
        ],
      }),
    ).resolves.toMatchObject({ id: BOOKING_ID });

    // Database lưu path, không lưu URL có chữ ký
    expect(bookingRepoInTx.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        inspectionImages: {
          initial: [
            expect.objectContaining({
              url: `bookings/initial/${CUSTOMER_ID}/img.png`,
            }),
          ],
        },
      }),
    );

    const inProgressBooking = {
      id: BOOKING_ID,
      customerId: CUSTOMER_ID,
      providerId: PROVIDER_ID,
      status: BookingStatus.IN_PROGRESS,
      totalPrice: 200000,
      serviceAddressSnapshot: {
        ...baseAddress,
        addressId: ADDRESS_ID,
        distanceKm: 0,
        distanceFee: 0,
        basePriceSnapshot: 200000,
        priceUnitSnapshot: PriceUnit.FIXED,
        durationMinutesSnapshot: 60,
      },
      inspectionImages: null,
    };
    bookingRepoInTx.findOne.mockResolvedValue(inProgressBooking);

    await expect(
      service.submitInspection(PROVIDER_USER_ID, BOOKING_ID, {
        before: [
          {
            url: 'https://evil.example/fake-before.png',
            capturedAt: new Date().toISOString(),
          },
        ],
        after: [
          {
            url: `https://storage.test/object/sign/private-files/bookings/inspections/${BOOKING_ID}/after/a.png`,
            capturedAt: new Date().toISOString(),
          },
        ],
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.submitInspection(PROVIDER_USER_ID, BOOKING_ID, {
        before: [
          {
            url: `https://storage.test/object/sign/private-files/bookings/inspections/${BOOKING_ID}/before/b.png`,
            capturedAt: new Date().toISOString(),
          },
        ],
        after: [
          {
            url: `https://storage.test/object/sign/private-files/bookings/inspections/${BOOKING_ID}/after/a.png`,
            capturedAt: new Date().toISOString(),
          },
        ],
      }),
    ).resolves.toMatchObject({ id: BOOKING_ID });

    expect(inProgressBooking.inspectionImages).toMatchObject({
      before: [{ url: `bookings/inspections/${BOOKING_ID}/before/b.png` }],
      after: [{ url: `bookings/inspections/${BOOKING_ID}/after/a.png` }],
    });
  });

  it('S25.3: getBookingDetail trả canReview=true cho khách khi COMPLETED và chưa đánh giá, false khi đã đánh giá hoặc là thợ', async () => {
    const baseDetail = (await bookingRepo.findOne()) as Record<string, unknown>;
    bookingRepo.findOne.mockResolvedValueOnce({
      ...baseDetail,
      status: BookingStatus.COMPLETED,
      review: null,
    });

    const customerUnreviewed = await service.getBookingDetail(
      { id: CUSTOMER_ID, role: UserRole.CUSTOMER },
      BOOKING_ID,
    );
    expect(customerUnreviewed.canReview).toBe(true);
    expect(customerUnreviewed.review).toBeNull();

    bookingRepo.findOne.mockResolvedValueOnce({
      ...baseDetail,
      status: BookingStatus.COMPLETED,
      review: null,
    });

    const providerView = await service.getBookingDetail(
      { id: PROVIDER_USER_ID, role: UserRole.PROVIDER },
      BOOKING_ID,
    );
    expect(providerView.canReview).toBe(false);

    bookingRepo.findOne.mockResolvedValueOnce({
      ...baseDetail,
      status: BookingStatus.COMPLETED,
      review: {
        id: 'review-1',
        bookingId: BOOKING_ID,
        rating: 5,
        priceMatched: true,
        comment: 'Làm rất sạch sẽ',
        createdAt: new Date('2026-11-25T10:00:00Z'),
        updatedAt: new Date('2026-11-25T10:00:00Z'),
      },
    });

    const customerReviewed = await service.getBookingDetail(
      { id: CUSTOMER_ID, role: UserRole.CUSTOMER },
      BOOKING_ID,
    );
    expect(customerReviewed.canReview).toBe(false);
    expect(customerReviewed.review).toMatchObject({
      id: 'review-1',
      rating: 5,
      priceMatched: true,
      comment: 'Làm rất sạch sẽ',
    });
  });

  it('getMyBookings hỗ trợ tab=unreviewed lọc đơn COMPLETED chưa có review và trả counts.unreviewed', async () => {
    const baseDetail = (await bookingRepo.findOne()) as Record<string, unknown>;
    const listQb = {
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getManyAndCount: jest.fn().mockResolvedValue([
        [
          {
            ...baseDetail,
            status: BookingStatus.COMPLETED,
            review: null,
          },
        ],
        1,
      ]),
    };

    const statusCountsQb = {
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      getRawMany: jest
        .fn()
        .mockResolvedValue([{ status: BookingStatus.COMPLETED, count: '3' }]),
    };

    const unreviewedQb = {
      leftJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getCount: jest.fn().mockResolvedValue(1),
    };

    bookingRepo.createQueryBuilder = jest
      .fn()
      .mockReturnValueOnce(listQb)
      .mockReturnValueOnce(statusCountsQb)
      .mockReturnValueOnce(unreviewedQb);

    const res = await service.getMyBookings(CUSTOMER_ID, {
      tab: 'unreviewed',
      page: 1,
      limit: 10,
    });

    expect(listQb.andWhere).toHaveBeenCalledWith('review.id IS NULL');
    expect(res.counts.unreviewed).toBe(1);
    expect(res.items[0].hasReview).toBe(false);
  });

  it('submitInspection cộng tiền vật tư phát sinh vào booking.totalPrice, đồng bộ payment và nộp lại không bị cộng dồn', async () => {
    const inProgressBooking: {
      id: string;
      customerId: string;
      providerId: string;
      status: BookingStatus;
      totalPrice: number;
      serviceAddressSnapshot: Record<string, unknown>;
      inspectionImages: Record<string, unknown> | null;
    } = {
      id: BOOKING_ID,
      customerId: CUSTOMER_ID,
      providerId: PROVIDER_ID,
      status: BookingStatus.IN_PROGRESS,
      totalPrice: 200000,
      serviceAddressSnapshot: {
        ...baseAddress,
        addressId: ADDRESS_ID,
        distanceKm: 5,
        distanceFee: 10000,
        basePriceSnapshot: 200000,
        priceUnitSnapshot: PriceUnit.FIXED,
        durationMinutesSnapshot: 60,
      },
      inspectionImages: null,
    };
    bookingRepoInTx.findOne.mockResolvedValue(inProgressBooking);

    // Lần 1: thêm 2 loại vật tư = 2*50_000 + 1*80_000 = 180_000 => totalPrice = 210_000 + 180_000 = 390_000
    await service.submitInspection(PROVIDER_USER_ID, BOOKING_ID, {
      before: [
        {
          url: `https://storage.test/object/sign/private-files/bookings/inspections/${BOOKING_ID}/before/b.png`,
          capturedAt: new Date().toISOString(),
        },
      ],
      after: [
        {
          url: `https://storage.test/object/sign/private-files/bookings/inspections/${BOOKING_ID}/after/a.png`,
          capturedAt: new Date().toISOString(),
        },
      ],
      extraMaterials: [
        { name: 'Ống đồng', quantity: 2, unitPrice: 50000 },
        { name: 'Gas lạnh', quantity: 1, unitPrice: 80000 },
      ],
    });

    expect(inProgressBooking.totalPrice).toBe(390000);
    expect(syncAmountOnBookingUpdateMock).toHaveBeenCalledWith(
      expect.anything(),
      BOOKING_ID,
      390000,
    );
    expect(releaseGatewayLinksMock).toHaveBeenCalledWith(BOOKING_ID);

    // Lần 2: sửa lại chỉ còn 1 vật tư 50_000 => phải tính lại từ gốc 210_000 + 50_000 = 260_000 (không cộng dồn)
    await service.submitInspection(PROVIDER_USER_ID, BOOKING_ID, {
      before: [
        {
          url: `https://storage.test/object/sign/private-files/bookings/inspections/${BOOKING_ID}/before/b.png`,
          capturedAt: new Date().toISOString(),
        },
      ],
      after: [
        {
          url: `https://storage.test/object/sign/private-files/bookings/inspections/${BOOKING_ID}/after/a.png`,
          capturedAt: new Date().toISOString(),
        },
      ],
      extraMaterials: [{ name: 'Ống đồng', quantity: 1, unitPrice: 50000 }],
    });

    expect(inProgressBooking.totalPrice).toBe(260000);
    expect(syncAmountOnBookingUpdateMock).toHaveBeenLastCalledWith(
      expect.anything(),
      BOOKING_ID,
      260000,
    );
  });

  it('cancelBookingInDispute cho phép ADMIN hủy đơn COMPLETED -> CANCELLED và gọi cancelOrRefund', async () => {
    const completedBooking = {
      id: BOOKING_ID,
      bookingCode: 'SV-20261122-AABBCC',
      customerId: CUSTOMER_ID,
      providerId: PROVIDER_ID,
      status: BookingStatus.COMPLETED,
      cancelReason: null as string | null,
      cancelledBy: null as string | null,
      provider: {
        id: PROVIDER_ID,
        userId: PROVIDER_USER_ID,
        displayName: 'Thợ Minh',
      },
    };
    bookingRepoInTx.findOne.mockResolvedValue(completedBooking);

    const manager = dataSource.manager as never;
    const outcome = await service.cancelBookingInDispute(manager, {
      bookingId: BOOKING_ID,
      adminId: 'admin-1',
      reason: 'Chấp nhận khiếu nại hoàn tiền',
    });

    expect(completedBooking.status).toBe(BookingStatus.CANCELLED);
    expect(completedBooking.cancelledBy).toBe('admin-1');
    expect(completedBooking.cancelReason).toBe('Chấp nhận khiếu nại hoàn tiền');
    expect(historyRepoInTx.save).toHaveBeenCalledWith(
      expect.objectContaining({
        bookingId: BOOKING_ID,
        oldStatus: BookingStatus.COMPLETED,
        newStatus: BookingStatus.CANCELLED,
        changedBy: 'admin-1',
      }),
    );
    expect(cancelOrRefundMock).toHaveBeenCalledWith(
      manager,
      BOOKING_ID,
      'Chấp nhận khiếu nại hoàn tiền',
      'admin-1',
    );
    expect(outcome).toMatchObject({
      bookingId: BOOKING_ID,
      bookingCode: 'SV-20261122-AABBCC',
      customerId: CUSTOMER_ID,
      providerUserId: PROVIDER_USER_ID,
    });
  });

  it('cancelBookingInDispute xóa xác nhận thu tiền mặt và ghi rõ trong nhật ký khi hủy đơn IN_PROGRESS', async () => {
    const inProgressBooking = {
      id: BOOKING_ID,
      bookingCode: 'SV-20261122-COD123',
      customerId: CUSTOMER_ID,
      providerId: PROVIDER_ID,
      status: BookingStatus.IN_PROGRESS,
      cancelReason: null as string | null,
      cancelledBy: null as string | null,
      cashConfirmedAt: new Date('2026-12-20T09:00:00Z') as Date | null,
      cashConfirmedBy: PROVIDER_USER_ID as string | null,
      cashConfirmedAmount: 250000 as number | null,
    };
    bookingRepoInTx.findOne.mockResolvedValue(inProgressBooking);

    const manager = dataSource.manager as never;
    await service.cancelBookingInDispute(manager, {
      bookingId: BOOKING_ID,
      adminId: 'admin-1',
      reason: 'Phân xử tranh chấp #RP-2',
    });

    expect(inProgressBooking.status).toBe(BookingStatus.CANCELLED);
    expect(inProgressBooking.cashConfirmedAt).toBeNull();
    expect(inProgressBooking.cashConfirmedBy).toBeNull();
    expect(inProgressBooking.cashConfirmedAmount).toBeNull();
    expect(historyRepoInTx.save).toHaveBeenCalledWith(
      expect.objectContaining({
        bookingId: BOOKING_ID,
        oldStatus: BookingStatus.IN_PROGRESS,
        newStatus: BookingStatus.CANCELLED,
        changedBy: 'admin-1',
        reason:
          'Phân xử tranh chấp #RP-2. Xác nhận đã thu tiền trước đó hết hiệu lực',
      }),
    );
  });

  it('S31.5/S31.6: chốt commissionRate tại thời điểm tạo đơn và ẩn hoa hồng khỏi Customer', async () => {
    const sampleBooking = {
      id: BOOKING_ID,
      bookingCode: 'SV-20261122-CC1122',
      customerId: CUSTOMER_ID,
      providerId: PROVIDER_ID,
      serviceId: SERVICE_ID,
      scheduledStartAt: startAt,
      scheduledEndAt: new Date(startAt.getTime() + 60 * 60_000),
      totalPrice: 630000,
      commissionRate: 15,
      serviceTitleSnapshot: 'Vệ sinh máy lạnh',
      serviceAddressSnapshot: {
        fullName: 'Nguyễn Văn A',
        phone: '0909123456',
        addressLine1: '123 Lê Văn Việt',
        ward: 'Hiệp Phú',
        district: 'TP. Thủ Đức',
        city: 'TP. Hồ Chí Minh',
        distanceKm: 5,
        distanceFee: 30000,
        basePriceSnapshot: 500000,
        priceUnitSnapshot: PriceUnit.FIXED,
        durationMinutesSnapshot: 60,
      },
      inspectionImages: {
        before: [],
        after: [],
        extraMaterials: [{ name: 'Ống đồng', quantity: 1, unitPrice: 100000 }],
      },
      status: BookingStatus.PENDING,
      provider: {
        id: PROVIDER_ID,
        userId: PROVIDER_USER_ID,
        displayName: 'Thợ Minh',
        phone: '0901112223',
        user: { image: null },
        isOnline: true,
      },
      customer: {
        id: CUSTOMER_ID,
        name: 'Nguyễn Văn A',
        phone: '0909123456',
        image: null,
      },
      statusHistories: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    } as unknown as Booking;

    bookingRepo.findOne.mockResolvedValue(sampleBooking);
    (mockPaymentPort.findByBookingId as jest.Mock).mockResolvedValue([
      {
        id: 'pay-1',
        bookingId: BOOKING_ID,
        paymentMethod: PaymentMethod.PAYOS,
        status: PaymentStatus.PENDING,
        amount: 630000,
      },
    ]);

    const providerView = await service.getBookingDetail(
      { id: PROVIDER_USER_ID, role: UserRole.PROVIDER },
      BOOKING_ID,
    );
    expect(
      (providerView as Record<string, unknown>).commissionBreakdown,
    ).toEqual({
      serviceSubtotal: 500000,
      distanceFee: 30000,
      extraMaterialsTotal: 100000,
      commissionRate: 15,
      estimatedCommission: 75000,
      estimatedNetIncome: 555000,
    });

    const customerView = await service.getBookingDetail(
      { id: CUSTOMER_ID, role: UserRole.CUSTOMER },
      BOOKING_ID,
    );
    expect(
      (customerView as Record<string, unknown>).commissionBreakdown,
    ).toBeUndefined();
  });
});

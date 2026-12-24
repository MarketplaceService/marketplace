import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Booking } from 'src/app/booking/entities/booking.entity';
import { BookingStatus } from 'src/shared/types/booking-status.enum';
import { ReportStatus } from 'src/shared/types/report-status.enum';
import { UserRole } from 'src/shared/types/user-role.enum';
import { VerificationStatus } from 'src/shared/types/verification-status.enum';
import { ProviderSettlement } from 'src/app/payment/entities/provider-settlement.entity';
import { Report } from './entities/report.entity';
import { formatReportCode, ReportService } from './report.service';

describe('ReportService', () => {
  const CUSTOMER_ID = 'customer-1';
  const OTHER_CUSTOMER_ID = 'customer-2';
  const PROVIDER_USER_ID = 'provider-user-1';
  const PROVIDER_ID = 'provider-profile-1';
  const ADMIN_ID = 'admin-1';
  const BOOKING_ID = 'booking-1';
  const REPORT_ID = '00000000-0000-0000-0000-000000aabbcc';

  let reportRepo: {
    create: jest.Mock;
    save: jest.Mock;
    findOne: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let reportRepoInTx: {
    exists: jest.Mock;
    create: jest.Mock;
    findOne: jest.Mock;
    save: jest.Mock;
  };
  let bookingRepo: { findOne: jest.Mock };
  let bookingRepoInTx: { findOne: jest.Mock };
  let providerRepo: { findOne: jest.Mock };
  let settlementRepo: { exists: jest.Mock };
  let userRepo: { find: jest.Mock };
  let bookingService: {
    cancelBookingInDispute: jest.Mock;
    completeAfterVerdict: jest.Mock;
    signBookingInspectionImages: jest.Mock;
  };
  let bookingPaymentPort: {
    findByBookingId: jest.Mock;
    releaseGatewayLinks: jest.Mock;
  };
  let chatService: { createSystemMessageForBooking: jest.Mock };
  let notificationService: { createNotification: jest.Mock };
  let dataSource: { transaction: jest.Mock };
  let service: ReportService;

  const baseBooking = {
    id: BOOKING_ID,
    bookingCode: 'SV-20261210-123456',
    customerId: CUSTOMER_ID,
    providerId: PROVIDER_ID,
    status: BookingStatus.COMPLETED,
    serviceTitleSnapshot: 'Sửa ống nước rò rỉ',
    totalPrice: 450000,
    scheduledStartAt: new Date('2026-12-10T02:00:00Z'),
    scheduledEndAt: new Date('2026-12-10T03:00:00Z'),
    customerNote: 'Ống bồn rửa bị rò',
    cancelReason: null,
    serviceAddressSnapshot: {
      addressId: 'addr-1',
      fullName: 'Nguyễn Văn A',
      phone: '0909123456',
      addressLine1: '123 Lê Lợi',
      addressLine2: null,
      ward: 'Bến Thành',
      district: 'Quận 1',
      city: 'TP.HCM',
      postalCode: null,
      latitude: 10.77,
      longitude: 106.7,
      distanceKm: 2,
      distanceFee: 0,
      basePriceSnapshot: 300000,
      priceUnitSnapshot: 'fixed',
      durationMinutesSnapshot: 60,
    },
    inspectionImages: {
      initial: [
        { url: 'bookings/initial/c/1.jpg', capturedAt: '2026-12-10T01:00:00Z' },
      ],
      before: [
        {
          url: 'bookings/inspections/b/before.jpg',
          capturedAt: '2026-12-10T02:05:00Z',
        },
      ],
      after: [
        {
          url: 'bookings/inspections/b/after.jpg',
          capturedAt: '2026-12-10T02:55:00Z',
        },
      ],
    },
    provider: {
      id: PROVIDER_ID,
      userId: PROVIDER_USER_ID,
      displayName: 'Thợ Minh',
      phone: '0988111222',
      verificationStatus: VerificationStatus.APPROVED,
      user: { id: PROVIDER_USER_ID, image: null },
      services: [{ title: 'Sửa ống nước' }],
      documents: [{ id: 'doc-secret', fileUrl: 'private/cccd.jpg' }],
    },
    statusHistories: [],
  };

  const makeReportEntity = (overrides: Partial<Report> = {}): Report =>
    ({
      id: REPORT_ID,
      reporterId: CUSTOMER_ID,
      bookingId: BOOKING_ID,
      reportedProviderId: PROVIDER_ID,
      reason: 'Thu thêm phí sai thỏa thuận',
      description: 'Thợ tính thêm 150.000đ không báo trước',
      status: ReportStatus.OPEN,
      resolvedBy: null,
      resolutionNote: null,
      resolvedAt: null,
      createdAt: new Date('2026-12-10T04:00:00Z'),
      dueAt: new Date('2026-12-12T04:00:00Z'),
      updatedAt: new Date('2026-12-10T04:00:00Z'),
      reporter: {
        id: CUSTOMER_ID,
        name: 'Nguyễn Văn A',
        email: 'a@example.com',
        phone: '0909123456',
        role: UserRole.CUSTOMER,
      },
      booking: baseBooking,
      reportedProvider: baseBooking.provider,
      resolvedByUser: null,
      ...overrides,
    }) as unknown as Report;

  beforeEach(() => {
    reportRepo = {
      create: jest.fn((v: object) => ({
        id: REPORT_ID,
        createdAt: new Date('2026-12-10T04:00:00Z'),
        updatedAt: new Date('2026-12-10T04:00:00Z'),
        ...v,
      })),
      save: jest.fn((v: object) => Promise.resolve(v)),
      findOne: jest.fn(),
      createQueryBuilder: jest.fn(),
    };

    reportRepoInTx = {
      create: reportRepo.create,
      exists: jest.fn().mockResolvedValue(false),
      findOne: jest.fn(),
      save: jest.fn((v: object) => Promise.resolve(v)),
    };

    bookingRepo = {
      findOne: jest.fn().mockResolvedValue(baseBooking),
    };

    bookingRepoInTx = {
      findOne: jest.fn().mockResolvedValue({ id: BOOKING_ID }),
    };

    providerRepo = {
      findOne: jest.fn().mockResolvedValue({
        id: PROVIDER_ID,
        userId: PROVIDER_USER_ID,
        displayName: 'Thợ Minh',
        verificationStatus: VerificationStatus.APPROVED,
        user: { id: PROVIDER_USER_ID, deletedAt: null, image: null },
      }),
    };

    settlementRepo = {
      exists: jest.fn().mockResolvedValue(false),
    };

    userRepo = {
      find: jest.fn().mockResolvedValue([{ id: ADMIN_ID }]),
    };

    bookingService = {
      cancelBookingInDispute: jest.fn().mockResolvedValue({
        bookingId: BOOKING_ID,
        bookingCode: baseBooking.bookingCode,
        customerId: CUSTOMER_ID,
        providerUserId: PROVIDER_USER_ID,
        providerDisplayName: 'Thợ Minh',
      }),
      completeAfterVerdict: jest.fn().mockResolvedValue(undefined),
      signBookingInspectionImages: jest.fn((imgs: unknown) =>
        Promise.resolve(imgs),
      ),
    };

    bookingPaymentPort = {
      findByBookingId: jest.fn().mockResolvedValue([]),
      releaseGatewayLinks: jest.fn().mockResolvedValue(undefined),
    };

    chatService = {
      createSystemMessageForBooking: jest.fn().mockResolvedValue(undefined),
    };

    notificationService = {
      createNotification: jest.fn().mockResolvedValue(undefined),
    };

    const manager = {
      query: jest.fn().mockResolvedValue([
        {
          code: baseBooking.bookingCode,
          customer_id: CUSTOMER_ID,
          provider_user_id: PROVIDER_USER_ID,
        },
      ]),
      getRepository: jest.fn((entity: unknown) => {
        if (entity === Report) return reportRepoInTx;
        if (entity === Booking) return bookingRepoInTx;
        if (entity === ProviderSettlement) return settlementRepo;
        return {};
      }),
    };

    dataSource = {
      transaction: jest.fn((cb: (m: typeof manager) => Promise<unknown>) =>
        cb(manager),
      ),
    };

    service = new ReportService(
      dataSource as never,
      reportRepo as never,
      bookingRepo as never,
      providerRepo as never,
      settlementRepo as never,
      userRepo as never,
      bookingService as never,
      bookingPaymentPort as never,
      {
        setContext: jest.fn(),
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
      } as never,
      chatService as never,
      notificationService as never,
    );
  });

  describe('S29.1 — createReport', () => {
    it('ném 400 nếu thiếu cả bookingId lẫn reportedProviderId', async () => {
      await expect(
        service.createReport(CUSTOMER_ID, {
          reason: 'Vi phạm chính sách',
          description: 'Mô tả đầy đủ hơn 10 ký tự',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('ném 403 nếu báo cáo đơn hàng của khách hàng khác', async () => {
      await expect(
        service.createReport(OTHER_CUSTOMER_ID, {
          bookingId: BOOKING_ID,
          reason: 'Báo cáo hộ',
          description: 'Không phải chủ đơn hàng này',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('ném 400 nếu reportedProviderId không khớp với thợ của đơn hàng', async () => {
      await expect(
        service.createReport(CUSTOMER_ID, {
          bookingId: BOOKING_ID,
          reportedProviderId: 'provider-other',
          reason: 'Sai nhà cung cấp',
          description: 'Kiểm tra ràng buộc chéo booking và provider',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('ném 400 nếu thợ tự báo cáo hồ sơ của chính mình', async () => {
      await expect(
        service.createReport(PROVIDER_USER_ID, {
          reportedProviderId: PROVIDER_ID,
          reason: 'Tự báo cáo',
          description: 'Tự gửi báo cáo vi phạm hồ sơ bản thân',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('tạo báo cáo OPEN hợp lệ, gửi thông báo cho Admin và không trả resolutionNote/resolvedBy', async () => {
      const entity = makeReportEntity({
        resolutionNote: 'Ghi chú nội bộ bí mật',
        resolvedBy: ADMIN_ID,
      });
      reportRepo.findOne.mockResolvedValue(entity);

      const view = await service.createReport(CUSTOMER_ID, {
        bookingId: BOOKING_ID,
        reason: 'Thu thêm phí sai thỏa thuận',
        description: 'Thợ tính thêm 150.000đ không báo trước',
      });

      expect(view.status).toBe(ReportStatus.OPEN);
      expect(view.reportCode).toBe(
        formatReportCode(entity.id, entity.createdAt),
      );
      expect(view.targetType).toBe('BOOKING');
      expect('resolutionNote' in view).toBe(false);
      expect('resolvedBy' in view).toBe(false);
      expect(notificationService.createNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: ADMIN_ID,
          referenceType: 'REPORT',
          referenceId: REPORT_ID,
        }),
      );
    });
  });

  describe('S29.2 — getMyReports', () => {
    it('chỉ trả báo cáo của người gửi và tuyệt đối không lộ resolutionNote hay resolvedBy', async () => {
      const closedReport = makeReportEntity({
        status: ReportStatus.RESOLVED,
        resolutionNote: 'Nội bộ: đã cảnh cáo thợ lần 1',
        resolvedBy: ADMIN_ID,
        resolvedAt: new Date('2026-12-11T05:00:00Z'),
      });
      const qb = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[closedReport], 1]),
      };
      reportRepo.createQueryBuilder.mockReturnValue(qb);

      const res = await service.getMyReports(CUSTOMER_ID, {
        page: 1,
        limit: 10,
      });

      expect(qb.where).toHaveBeenCalledWith('report.reporterId = :reporterId', {
        reporterId: CUSTOMER_ID,
      });
      expect(res.total).toBe(1);
      expect(res.items[0].status).toBe(ReportStatus.RESOLVED);
      expect('resolutionNote' in res.items[0]).toBe(false);
      expect('resolvedBy' in res.items[0]).toBe(false);
    });
  });

  describe('S30.1 — listForAdmin & startReview', () => {
    it('listForAdmin lọc status/targetType/search chỉ đọc và trả đầy đủ counts', async () => {
      const entity = makeReportEntity();
      const listQb = {
        innerJoinAndSelect: jest.fn().mockReturnThis(),
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[entity], 1]),
      };
      const countsQb = {
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([
          { status: ReportStatus.OPEN, count: '2' },
          { status: ReportStatus.REVIEWING, count: '1' },
        ]),
      };

      reportRepo.createQueryBuilder
        .mockReturnValueOnce(listQb)
        .mockReturnValueOnce(countsQb)
        .mockReturnValueOnce(countsQb);

      const res = await service.listForAdmin({
        status: ReportStatus.OPEN,
        targetType: 'BOOKING',
        search: 'SV-20261210',
        page: 1,
        limit: 10,
      });

      expect(listQb.andWhere).toHaveBeenCalledWith('report.status = :status', {
        status: ReportStatus.OPEN,
      });
      expect(listQb.andWhere).toHaveBeenCalledWith(
        'report.bookingId IS NOT NULL',
      );
      expect(res.counts).toEqual({
        all: 3,
        open: 2,
        reviewing: 1,
        resolved: 0,
        rejected: 0,
      });
      expect(res.items[0].booking?.bookingCode).toBe('SV-20261210-123456');
      expect(reportRepo.save).not.toHaveBeenCalled();
    });

    it('startReview chuyển OPEN -> REVIEWING và báo khách; ném 409 nếu không còn OPEN, 404 nếu không tồn tại', async () => {
      const openEntity = makeReportEntity({ status: ReportStatus.OPEN });
      reportRepoInTx.findOne.mockResolvedValueOnce(openEntity);
      reportRepo.findOne.mockResolvedValueOnce(
        makeReportEntity({ status: ReportStatus.REVIEWING }),
      );

      const detail = await service.startReview(REPORT_ID, ADMIN_ID);
      expect(openEntity.status).toBe(ReportStatus.REVIEWING);
      expect(detail.status).toBe(ReportStatus.REVIEWING);
      expect(notificationService.createNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: CUSTOMER_ID,
          referenceType: 'REPORT',
          referenceId: REPORT_ID,
        }),
      );

      reportRepoInTx.findOne.mockResolvedValueOnce(
        makeReportEntity({ status: ReportStatus.REVIEWING }),
      );
      await expect(service.startReview(REPORT_ID, ADMIN_ID)).rejects.toThrow(
        ConflictException,
      );

      reportRepoInTx.findOne.mockResolvedValueOnce(null);
      await expect(service.startReview('missing-id', ADMIN_ID)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('S30.2 — resolveReport', () => {
    it('KEEP_FOR_PROVIDER / REJECTED không gọi cancelBookingInDispute và không lộ resolutionNote trong thông báo khách', async () => {
      const reviewing = makeReportEntity({ status: ReportStatus.REVIEWING });
      reportRepo.findOne
        .mockResolvedValueOnce({ id: REPORT_ID, bookingId: BOOKING_ID })
        .mockResolvedValueOnce(
          makeReportEntity({
            status: ReportStatus.REJECTED,
            resolvedBy: ADMIN_ID,
            resolutionNote:
              'Bằng chứng ảnh After khớp hoàn toàn — giữ tiền thợ',
            resolvedAt: new Date('2026-12-11T05:00:00Z'),
          }),
        );
      reportRepoInTx.findOne.mockResolvedValue(reviewing);

      const res = await service.resolveReport(
        REPORT_ID,
        { id: ADMIN_ID, role: UserRole.ADMIN },
        {
          decision: ReportStatus.REJECTED,
          resolutionNote: 'Bằng chứng ảnh After khớp hoàn toàn — giữ tiền thợ',
          disputeAction: 'KEEP_FOR_PROVIDER',
        },
      );

      expect(res.status).toBe(ReportStatus.REJECTED);
      expect(bookingService.completeAfterVerdict).toHaveBeenCalledWith(
        expect.anything(),
        BOOKING_ID,
        ADMIN_ID,
      );
      expect(bookingService.cancelBookingInDispute).not.toHaveBeenCalled();
      expect(bookingPaymentPort.releaseGatewayLinks).not.toHaveBeenCalled();

      const reporterCall =
        notificationService.createNotification.mock.calls.find(
          (call: [{ userId: string; referenceType: string }]) =>
            call[0].userId === CUSTOMER_ID &&
            call[0].referenceType === 'REPORT',
        ) as [{ title: string; body: string }] | undefined;
      expect(reporterCall).toBeDefined();
      expect(reporterCall?.[0].body).not.toContain('giữ tiền thợ');
    });

    it('REFUND_CUSTOMER gọi cancelBookingInDispute, hủy link cổng và gửi thông báo + tin nhắn hệ thống', async () => {
      const reviewing = makeReportEntity({ status: ReportStatus.REVIEWING });
      reportRepo.findOne
        .mockResolvedValueOnce({ id: REPORT_ID, bookingId: BOOKING_ID })
        .mockResolvedValueOnce(
          makeReportEntity({
            status: ReportStatus.RESOLVED,
            resolvedBy: ADMIN_ID,
            resolutionNote: 'Chấp nhận khiếu nại và hoàn tiền cho khách',
            resolvedAt: new Date('2026-12-11T06:00:00Z'),
          }),
        );
      reportRepoInTx.findOne.mockResolvedValue(reviewing);

      const res = await service.resolveReport(
        REPORT_ID,
        { id: ADMIN_ID, role: UserRole.ADMIN },
        {
          decision: ReportStatus.RESOLVED,
          resolutionNote: 'Chấp nhận khiếu nại và hoàn tiền cho khách',
          disputeAction: 'REFUND_CUSTOMER',
        },
      );

      expect(res.status).toBe(ReportStatus.RESOLVED);
      expect(bookingRepoInTx.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: BOOKING_ID },
          lock: { mode: 'for_no_key_update' },
        }),
      );
      expect(bookingService.cancelBookingInDispute).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          bookingId: BOOKING_ID,
          adminId: ADMIN_ID,
        }),
      );
      expect(bookingPaymentPort.releaseGatewayLinks).toHaveBeenCalledWith(
        BOOKING_ID,
      );
      expect(chatService.createSystemMessageForBooking).toHaveBeenCalledTimes(
        1,
      );
    });

    it('chặn 400 nếu REFUND_CUSTOMER nhưng không gắn booking hoặc chọn REJECTED; chặn 409 nếu report đã đóng', async () => {
      await expect(
        service.resolveReport(
          REPORT_ID,
          { id: ADMIN_ID, role: UserRole.ADMIN },
          {
            decision: ReportStatus.REJECTED,
            resolutionNote: 'Sai tổ hợp hành động',
            disputeAction: 'REFUND_CUSTOMER',
          },
        ),
      ).rejects.toThrow(BadRequestException);

      reportRepo.findOne.mockResolvedValueOnce({
        id: REPORT_ID,
        bookingId: null,
      });
      await expect(
        service.resolveReport(
          REPORT_ID,
          { id: ADMIN_ID, role: UserRole.ADMIN },
          {
            decision: ReportStatus.RESOLVED,
            resolutionNote: 'Report hồ sơ không có booking',
            disputeAction: 'REFUND_CUSTOMER',
          },
        ),
      ).rejects.toThrow(BadRequestException);

      reportRepo.findOne.mockResolvedValueOnce({
        id: REPORT_ID,
        bookingId: BOOKING_ID,
      });
      reportRepoInTx.findOne.mockResolvedValueOnce(
        makeReportEntity({ status: ReportStatus.RESOLVED }),
      );
      await expect(
        service.resolveReport(
          REPORT_ID,
          { id: ADMIN_ID, role: UserRole.ADMIN },
          {
            decision: ReportStatus.RESOLVED,
            resolutionNote: 'Xử lý trùng',
            disputeAction: 'NONE',
          },
        ),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('S30.3 — getDetailForAdmin', () => {
    it('ký lại URL ảnh đối soát và tuyệt đối không lộ provider_document', async () => {
      const entity = makeReportEntity();
      reportRepo.findOne.mockResolvedValue(entity);
      bookingService.signBookingInspectionImages.mockResolvedValueOnce({
        initial: [
          {
            url: 'https://signed/initial.jpg',
            capturedAt: '2026-12-10T01:00:00Z',
          },
        ],
        before: [
          {
            url: 'https://signed/before.jpg',
            capturedAt: '2026-12-10T02:05:00Z',
          },
        ],
        after: [
          {
            url: 'https://signed/after.jpg',
            capturedAt: '2026-12-10T02:55:00Z',
          },
        ],
      });

      const detail = await service.getDetailForAdmin(REPORT_ID);

      expect(bookingService.signBookingInspectionImages).toHaveBeenCalledWith(
        baseBooking.inspectionImages,
      );
      expect(detail.bookingDetail?.inspectionImages?.before?.[0]?.url).toBe(
        'https://signed/before.jpg',
      );
      expect(detail.provider).not.toBeNull();
      expect('documents' in (detail.provider as object)).toBe(false);
      expect(JSON.stringify(detail)).not.toContain('doc-secret');
      expect(JSON.stringify(detail)).not.toContain('cccd.jpg');
    });
  });
});

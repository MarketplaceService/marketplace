import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { BookingPaymentPort } from 'src/app/booking/booking-payment.port';
import { Booking } from 'src/app/booking/entities/booking.entity';
import {
  calculateCommissionAmount,
  DEFAULT_COMMISSION_RATE,
  extractBookingFeeParts,
} from 'src/app/commission/commission-calculator';
import { ProviderSettlement } from 'src/app/payment/entities/provider-settlement.entity';
import { Report } from 'src/app/report/entities/report.entity';
import { ServiceCategory } from 'src/app/service/entities/service-category.entity';
import { apiBadRequest, apiNotFound } from 'src/shared/helpers/api-i18n';
import { BookingStatus } from 'src/shared/types/booking-status.enum';
import { PaymentMethod } from 'src/shared/types/payment-method.enum';
import {
  addDays,
  isValidDateOnly,
  toVnIsoString,
  vnDateTime,
} from 'src/shared/utils/vn-time';
import { In, Repository } from 'typeorm';
import { AdminBookingsQueryDto } from './dto/admin-dashboard.dto';

@Injectable()
export class AdminBookingService {
  constructor(
    @InjectRepository(Booking)
    private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(ServiceCategory)
    private readonly categoryRepo: Repository<ServiceCategory>,
    @InjectRepository(Report)
    private readonly reportRepo: Repository<Report>,
    @InjectRepository(ProviderSettlement)
    private readonly settlementRepo: Repository<ProviderSettlement>,
    private readonly bookingPaymentPort: BookingPaymentPort,
  ) {}

  async listBookings(query: AdminBookingsQueryDto) {
    if (query.from && !isValidDateOnly(query.from)) {
      apiBadRequest('errors.admin.invalidDateRange');
    }
    if (query.to && !isValidDateOnly(query.to)) {
      apiBadRequest('errors.admin.invalidDateRange');
    }
    if (query.from && query.to && query.from > query.to) {
      apiBadRequest('errors.admin.invalidDateRange');
    }

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(50, Number(query.limit) || 10));
    const skip = (page - 1) * limit;

    const qb = this.bookingRepo
      .createQueryBuilder('booking')
      .leftJoinAndSelect('booking.customer', 'customer')
      .leftJoinAndSelect('booking.provider', 'provider')
      .leftJoinAndSelect('provider.user', 'providerUser')
      .leftJoinAndSelect('booking.service', 'service')
      .leftJoinAndSelect('service.category', 'category')
      .leftJoinAndSelect('category.parent', 'parentCategory');

    if (query.status) {
      qb.andWhere('booking.status = :status', { status: query.status });
    }

    if (query.from) {
      qb.andWhere('booking.createdAt >= :fromStart', {
        fromStart: vnDateTime(query.from, '00:00'),
      });
    }

    if (query.to) {
      qb.andWhere('booking.createdAt < :toEnd', {
        toEnd: vnDateTime(addDays(query.to, 1), '00:00'),
      });
    }

    if (query.category?.trim()) {
      const term = query.category.trim().toLowerCase();
      const allCats = await this.categoryRepo.find();
      const matchedParents = allCats.filter(
        (c) =>
          c.id.toLowerCase() === term ||
          c.slug.toLowerCase() === term ||
          c.name.toLowerCase() === term ||
          c.name.toLowerCase().includes(term),
      );
      const matchedIds = new Set(matchedParents.map((c) => c.id));
      for (const c of allCats) {
        if (c.parentId && matchedIds.has(c.parentId)) {
          matchedIds.add(c.id);
        }
      }
      if (matchedIds.size > 0) {
        qb.andWhere('service.categoryId IN (:...categoryIds)', {
          categoryIds: Array.from(matchedIds),
        });
      } else {
        qb.andWhere('1 = 0');
      }
    }

    if (query.search?.trim()) {
      const kw = `%${query.search.trim()}%`;
      qb.andWhere(
        `(booking.bookingCode ILIKE :kw OR booking.serviceTitleSnapshot ILIKE :kw OR customer.name ILIKE :kw OR customer.phone ILIKE :kw OR provider.displayName ILIKE :kw)`,
        { kw },
      );
    }

    const total = await qb.clone().getCount();
    const items = await qb
      .orderBy('booking.createdAt', 'DESC')
      .addOrderBy('booking.id', 'DESC')
      .skip(skip)
      .take(limit)
      .getMany();

    const bookingIds = items.map((b) => b.id);
    const emptyReports: Array<Pick<Report, 'id' | 'bookingId' | 'status'>> = [];
    const reportsPromise =
      bookingIds.length > 0
        ? this.reportRepo.find({
            where: { bookingId: In(bookingIds) },
            select: { id: true, bookingId: true, status: true },
          })
        : Promise.resolve(emptyReports);

    const [paymentMap, reports] = await Promise.all([
      this.bookingPaymentPort.findLatestByBookingIds(bookingIds),
      reportsPromise,
    ]);

    const reportsByBooking = new Map<
      string,
      Array<{ id: string; status: string }>
    >();
    for (const r of reports) {
      if (!r.bookingId) continue;
      const list = reportsByBooking.get(r.bookingId) ?? [];
      list.push({ id: r.id, status: r.status });
      reportsByBooking.set(r.bookingId, list);
    }

    return {
      items: items.map((b) => {
        const payment = paymentMap.get(b.id) ?? null;
        const linkedReports = reportsByBooking.get(b.id) ?? [];
        const hasOpenDispute = linkedReports.some(
          (r) => r.status === 'OPEN' || r.status === 'REVIEWING',
        );
        const parts = extractBookingFeeParts(b);
        const isCod =
          String(payment?.paymentMethod ?? '') === String(PaymentMethod.COD);
        const rate =
          isCod && b.codFee == null
            ? 0
            : Number(b.commissionRate ?? DEFAULT_COMMISSION_RATE);
        const estimatedCommission =
          b.status === BookingStatus.CANCELLED ||
          b.status === BookingStatus.REJECTED
            ? 0
            : calculateCommissionAmount(parts.serviceSubtotal, rate);
        const rootCategoryName =
          b.service?.category?.parent?.name ??
          b.service?.category?.name ??
          null;

        return {
          id: b.id,
          bookingCode: b.bookingCode,
          status: b.status,
          serviceTitle: b.serviceTitleSnapshot,
          categoryName: rootCategoryName,
          subCategoryName: b.service?.category?.name ?? null,
          totalPrice: Number(b.totalPrice),
          commissionRate: rate,
          estimatedCommission,
          scheduledStartAt: toVnIsoString(b.scheduledStartAt),
          scheduledEndAt: toVnIsoString(b.scheduledEndAt),
          createdAt: toVnIsoString(b.createdAt),
          customer: {
            id: b.customerId,
            name: b.customer?.name ?? b.serviceAddressSnapshot.fullName,
            phone: b.customer?.phone ?? b.serviceAddressSnapshot.phone,
          },
          provider: b.provider
            ? {
                id: b.provider.id,
                displayName: b.provider.displayName,
                phone: b.provider.phone,
              }
            : null,
          paymentMethod: payment?.paymentMethod ?? null,
          paymentStatus: payment?.status ?? null,
          hasDispute: linkedReports.length > 0,
          hasOpenDispute,
        };
      }),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async getBookingDetail(bookingId: string) {
    const booking = await this.bookingRepo.findOne({
      where: { id: bookingId },
      relations: {
        customer: true,
        provider: {
          user: true,
        },
        service: {
          category: {
            parent: true,
          },
        },
        cancelledByUser: true,
        statusHistories: {
          changedByUser: true,
        },
      },
      order: {
        statusHistories: {
          createdAt: 'ASC',
        },
      },
    });

    if (!booking) {
      apiNotFound('errors.booking.notFound');
    }

    const [payments, settlement, reports] = await Promise.all([
      this.bookingPaymentPort.findByBookingId(booking.id),
      this.settlementRepo.findOne({
        where: { bookingId: booking.id },
        relations: { recordedByUser: true },
      }),
      this.reportRepo.find({
        where: { bookingId: booking.id },
        order: { createdAt: 'DESC' },
      }),
    ]);

    const latestPayment = payments[0] ?? null;
    const parts = extractBookingFeeParts(booking);
    const isCod =
      String(latestPayment?.paymentMethod ?? '') === String(PaymentMethod.COD);
    const rate =
      isCod && booking.codFee == null
        ? 0
        : Number(booking.commissionRate ?? DEFAULT_COMMISSION_RATE);
    const estimatedCommission =
      booking.status === BookingStatus.CANCELLED ||
      booking.status === BookingStatus.REJECTED
        ? 0
        : calculateCommissionAmount(parts.serviceSubtotal, rate);

    return {
      id: booking.id,
      bookingCode: booking.bookingCode,
      status: booking.status,
      serviceTitle: booking.serviceTitleSnapshot,
      categoryName:
        booking.service?.category?.parent?.name ??
        booking.service?.category?.name ??
        null,
      subCategoryName: booking.service?.category?.name ?? null,
      totalPrice: Number(booking.totalPrice),
      scheduledStartAt: toVnIsoString(booking.scheduledStartAt),
      scheduledEndAt: toVnIsoString(booking.scheduledEndAt),
      createdAt: toVnIsoString(booking.createdAt),
      updatedAt: toVnIsoString(booking.updatedAt),
      customerNote: booking.customerNote,
      cancelReason: booking.cancelReason,
      serviceAddressSnapshot: booking.serviceAddressSnapshot,
      customer: {
        id: booking.customerId,
        name: booking.customer?.name ?? booking.serviceAddressSnapshot.fullName,
        email: booking.customer?.email ?? null,
        phone: booking.customer?.phone ?? booking.serviceAddressSnapshot.phone,
      },
      provider: booking.provider
        ? {
            id: booking.provider.id,
            userId: booking.provider.userId,
            displayName: booking.provider.displayName,
            phone: booking.provider.phone,
          }
        : null,
      commissionBreakdown: {
        serviceSubtotal: parts.serviceSubtotal,
        distanceFee: parts.distanceFee,
        extraMaterialsTotal: parts.extraMaterialsTotal,
        commissionRate: rate,
        estimatedCommission,
        estimatedNetIncome: Math.max(
          0,
          Number(booking.totalPrice) - estimatedCommission,
        ),
      },
      latestPayment,
      payments,
      settlement: settlement
        ? {
            id: settlement.id,
            grossAmount: Number(settlement.grossAmount ?? settlement.amount),
            commissionRate: Number(settlement.commissionRate ?? 0),
            commissionAmount: Number(settlement.commissionAmount ?? 0),
            netAmount: Number(settlement.netAmount ?? settlement.amount),
            status: settlement.status,
            isSimulated: settlement.isSimulated,
            recordedByName: settlement.recordedBy
              ? (settlement.recordedByUser?.name ?? null)
              : 'Hệ thống',
            recordedAt: toVnIsoString(settlement.createdAt),
          }
        : null,
      statusHistories: (booking.statusHistories ?? []).map((h) => ({
        id: h.id,
        oldStatus: h.oldStatus,
        newStatus: h.newStatus,
        changedBy: h.changedBy,
        changedByName:
          h.actor === 'SYSTEM' ? 'Hệ thống' : (h.changedByUser?.name ?? null),
        reason: h.reason,
        createdAt: toVnIsoString(h.createdAt),
      })),
      reports: reports.map((r) => ({
        id: r.id,
        reason: r.reason,
        description: r.description,
        status: r.status,
        resolutionNote: r.resolutionNote,
        createdAt: toVnIsoString(r.createdAt),
        resolvedAt: r.resolvedAt ? toVnIsoString(r.resolvedAt) : null,
      })),
    };
  }
}

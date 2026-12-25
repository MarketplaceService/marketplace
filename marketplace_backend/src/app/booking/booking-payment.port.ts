import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';

export interface BookingPaymentSummary {
  id: string;
  bookingId: string;
  paymentMethod: string;
  /** DEMO hoặc PAYOS_LIVE, cố định từ lúc tạo giao dịch */
  mode: string;
  amount: number;
  currency: string;
  status: string;
  /** Tiền thật đã về nhưng cần admin xử lý (trả sau khi đơn đóng, trả trùng) */
  manualReviewRequired: boolean;
  transactionId: string | null;
  payosOrderCode: number | null;
  paymentLinkUrl: string | null;
  paymentDetails: Record<string, unknown> | null;
  expiresAt: string | null;
  paidAt: string | null;
  refundedAt: string | null;
  createdAt: string;
}

/**
 * Cổng nối trừu tượng giữa BookingModule (#133) và PaymentModule (#150).
 * Các thao tác ghi nhận EntityManager của transaction hiện hành để đảm bảo atomic.
 * releaseGatewayLinks chạy sau khi transaction đã commit, vì nó gọi cổng thanh toán bên ngoài.
 */
export abstract class BookingPaymentPort {
  abstract initPayment(
    manager: EntityManager,
    input: {
      bookingId: string;
      bookingCode: string;
      amount: number;
      paymentMethod?: string;
      description: string;
    },
  ): Promise<BookingPaymentSummary | null>;

  /** Chặn thợ bắt đầu làm khi đơn trả trước chưa được thanh toán (ném 409) */
  abstract assertReadyToStart(
    manager: EntityManager,
    bookingId: string,
  ): Promise<void>;

  abstract markCompletedOnAcceptance(
    manager: EntityManager,
    bookingId: string,
  ): Promise<BookingPaymentSummary | null>;

  /** Đơn bị hủy hoặc từ chối: hủy giao dịch còn chờ. Khoản đã thu giữ nguyên, hoàn qua yêu cầu hoàn tiền */
  abstract cancelPendingPayments(
    manager: EntityManager,
    bookingId: string,
    reason: string,
  ): Promise<BookingPaymentSummary | null>;

  /** Cập nhật số tiền thanh toán đang chờ khi tổng tiền đơn thay đổi (vd: thêm vật tư phát sinh lúc nghiệm thu) */
  abstract syncAmountOnBookingUpdate(
    manager: EntityManager,
    bookingId: string,
    newAmount: number,
  ): Promise<BookingPaymentSummary | null>;

  /**
   * Admin phân xử tranh chấp chấp nhận hoàn tiền cho khách (#137 S30.2):
   * hủy giao dịch chờ và chuyển giao dịch đã thu sang trạng thái hoàn tiền (refunded).
   */
  abstract cancelOrRefund(
    manager: EntityManager,
    bookingId: string,
    reason: string,
    adminId?: string,
  ): Promise<BookingPaymentSummary | null>;

  /** Hủy link ở cổng thanh toán của các giao dịch vừa bị hủy. Không bao giờ ném lỗi */
  abstract releaseGatewayLinks(bookingId: string): Promise<void>;

  /**
   * Hỏi cổng thanh toán về mọi link còn có thể nhận tiền của đơn và ghi kết quả.
   * Trả false khi chưa xác định được. Không chạy trong transaction.
   */
  abstract reconcile(bookingId: string): Promise<boolean>;

  /**
   * Thợ xác nhận đã thu khoản trả trực tiếp. `amount` phải đúng số đang phải thu,
   * tránh xác nhận nhầm khi phụ phí vừa thay đổi (ném 409).
   */
  abstract confirmDirectCash(
    manager: EntityManager,
    input: { bookingId: string; totalPrice: number; amount: number },
  ): Promise<void>;

  /** Admin chuyển đơn chưa trả online về trả trực tiếp khi xử lý hồ sơ xác minh */
  abstract switchToCash(
    manager: EntityManager,
    bookingId: string,
    amount: number,
  ): Promise<void>;

  abstract findByBookingId(bookingId: string): Promise<BookingPaymentSummary[]>;

  abstract findLatestByBookingIds(
    bookingIds: string[],
  ): Promise<Map<string, BookingPaymentSummary>>;
}

/** Bản rỗng, chỉ còn dùng trong test */
@Injectable()
export class NoopPaymentPort extends BookingPaymentPort {
  initPayment(): Promise<BookingPaymentSummary | null> {
    return Promise.resolve(null);
  }

  assertReadyToStart(): Promise<void> {
    return Promise.resolve();
  }

  markCompletedOnAcceptance(): Promise<BookingPaymentSummary | null> {
    return Promise.resolve(null);
  }

  cancelPendingPayments(): Promise<BookingPaymentSummary | null> {
    return Promise.resolve(null);
  }

  syncAmountOnBookingUpdate(): Promise<BookingPaymentSummary | null> {
    return Promise.resolve(null);
  }

  cancelOrRefund(): Promise<BookingPaymentSummary | null> {
    return Promise.resolve(null);
  }

  releaseGatewayLinks(): Promise<void> {
    return Promise.resolve();
  }

  reconcile(): Promise<boolean> {
    return Promise.resolve(true);
  }

  confirmDirectCash(): Promise<void> {
    return Promise.resolve();
  }

  switchToCash(): Promise<void> {
    return Promise.resolve();
  }

  findByBookingId(): Promise<BookingPaymentSummary[]> {
    return Promise.resolve<BookingPaymentSummary[]>([]);
  }

  findLatestByBookingIds(): Promise<Map<string, BookingPaymentSummary>> {
    return Promise.resolve(new Map<string, BookingPaymentSummary>());
  }
}

import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { createHash } from 'crypto';
import { DataSource } from 'typeorm';

/**
 * Tính dấu vân tay cho mọi đơn của người dùng (với vai trò khách hoặc thợ), cộng thanh toán,
 * yêu cầu hoàn tiền và quyết toán của các đơn đó. Trang đơn ở frontend gọi vài giây một lần;
 * chuỗi trả về có đổi thì trang mới tải lại chi tiết và danh sách. Vì vậy trang không phải lấy lại
 * toàn bộ đơn và ký lại URL ảnh sau mỗi lần gọi.
 *
 * Mỗi bảng góp hai số: số dòng và tổng epoch của updated_at. TypeORM gán lại updated_at ở mọi
 * lệnh UPDATE, nên thêm, sửa hay xóa một dòng đều làm tổng thay đổi. Tổng vẫn đổi khi hai giao dịch
 * commit lệch thứ tự với thời điểm chúng bắt đầu; còn max(updated_at) có thể giữ nguyên trong
 * trường hợp đó.
 */
const REVISION_SQL = `
  WITH mine AS (
    SELECT b.id, b.updated_at
    FROM booking b
    WHERE b.customer_id = $1
       OR b.provider_id IN (SELECT pp.id FROM provider_profile pp WHERE pp.user_id = $1)
  )
  SELECT concat_ws('|',
    (SELECT coalesce(max(e.id),0) FROM wallet_entry e JOIN provider_profile pp ON e.provider_id=pp.id WHERE pp.user_id=$1),
    (SELECT count(*) || ':' || coalesce(sum(wr.applied), 0) || ':' || coalesce(string_agg(wr.status, ',' ORDER BY wr.id), '')
       FROM wallet_repayment wr JOIN provider_profile pp ON wr.provider_id=pp.id WHERE pp.user_id=$1),
    (SELECT count(*) || ':' || coalesce(sum(extract(epoch FROM m.updated_at)), 0)
       FROM mine m),
    (SELECT count(*) || ':' || coalesce(sum(extract(epoch FROM p.updated_at)), 0)
       FROM payment p WHERE p.booking_id IN (SELECT id FROM mine)),
    (SELECT count(*) || ':' || coalesce(sum(extract(epoch FROM r.updated_at)), 0)
       FROM payment_refund r WHERE r.booking_id IN (SELECT id FROM mine)),
    (SELECT count(*) || ':' || coalesce(sum(extract(epoch FROM s.updated_at)), 0)
       FROM provider_settlement s WHERE s.booking_id IN (SELECT id FROM mine)),
    (SELECT count(*) || ':' || coalesce(sum(extract(epoch FROM t.updated_at)), 0)
       FROM report t WHERE t.booking_id IN (SELECT id FROM mine)),
    (SELECT count(*) || ':' || count(c.resolved_at)
       FROM booking_case c WHERE c.booking_id IN (SELECT id FROM mine))
  ) AS state
`;

export interface BookingRevision {
  revision: string;
}

@Injectable()
export class BookingSyncService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async getRevision(userId: string): Promise<BookingRevision> {
    const rows = await this.dataSource.query<Array<{ state: string }>>(
      REVISION_SQL,
      [userId],
    );
    const state = rows[0]?.state ?? '';
    // Chỉ trả mã băm, không lộ số đơn hay mốc thời gian ra ngoài
    const revision = createHash('sha256')
      .update(state)
      .digest('hex')
      .slice(0, 24);
    return { revision };
  }
}

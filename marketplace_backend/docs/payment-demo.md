# Kịch bản demo thanh toán (PAYMENT_MODE=DEMO)

Kịch bản này chạy hết luồng thanh toán, hoàn tiền và quyết toán mà **không cần ngân hàng hay khóa PayOS**. Ở chế độ `DEMO`, backend không gọi PayOS, không tạo QR ngân hàng và không có tiền thật. Cấu hình và chế độ `PAYOS_LIVE` xem ở [payos-setup.md](payos-setup.md).

## Chuẩn bị

1. Chạy Postgres: `docker compose -f docker-compose.dev.yml up -d` (trong `marketplace_backend`).
2. Chạy backend ở chế độ DEMO. Trong PowerShell:
   ```
   $env:PAYMENT_MODE="DEMO"
   pnpm start:dev
   ```
   Hoặc đặt `PAYMENT_MODE=DEMO` trong `.env.dev`. Log khởi động phải có `payment.mode` với `"mode":"DEMO"`.
3. Chạy frontend: `pnpm dev` (trong `marketplace_frontend`).
4. Tài khoản mẫu: `customer@trustfix.test`, `provider@trustfix.test`, `admin@trustfix.test`. Mật khẩu chung là `TEST_ACCOUNT_PASSWORD` trong `marketplace_frontend/.env.dev` (`pnpm seed:test-accounts` để tạo lại).

Mở ba cửa sổ trình duyệt (hoặc ba profile) cho khách, thợ và admin.

## Kịch bản A: thanh toán online, nghiệm thu, quyết toán

1. **Khách** mở trang thợ, chọn dịch vụ và giờ, sang trang đặt lịch.
   - Chọn **Thanh toán online (mô phỏng)**. Ghi chú bên dưới nói rõ chưa phải trả tiền lúc này.
   - Bấm **Xác nhận đặt lịch** rồi về trang đơn. Thẻ "Chi tiết thanh toán" ghi "Bạn sẽ thanh toán online sau khi thợ nhận đơn".
2. **Thợ** mở đơn và bấm **Nhận đơn**. Nút **Bắt đầu làm** bị khóa, kèm dòng "Khách chọn thanh toán online và chưa thanh toán".
3. **Khách** tải lại trang đơn, thấy "Thợ đã nhận đơn. Thanh toán ngay để thợ bắt đầu làm", rồi bấm **Thanh toán mô phỏng**.
   - Khung tím ghi "DEMO · Không sử dụng tiền thật", có đồng hồ 15 phút.
   - Bấm **Mô phỏng thất bại**: giao dịch thành "Thanh toán lỗi". Bấm **Mở phiên mô phỏng mới**.
   - Bấm **Mô phỏng thanh toán thành công**: thẻ ghi "Đã thanh toán (mô phỏng)". Mục "Lịch sử giao dịch" liệt kê các lần thử.
4. **Thợ** tải lại trang: nút **Bắt đầu làm** đã mở. Bắt đầu làm, rồi nộp biên bản nghiệm thu có ảnh Before/After.
5. **Khách** bấm **Xác nhận nghiệm thu & Hoàn tất đơn**.
6. **Admin** mở **Quyết toán thợ** (`/admin/settlements`). Đơn nằm ở tab "Đủ điều kiện".
   - Bấm **Ghi nhận quyết toán (mô phỏng)** rồi **Ghi nhận**. Đơn chuyển sang tab "Đã ghi nhận".
7. **Thợ** mở lại đơn: thẻ "Quyết toán" ghi "Admin đã ghi nhận quyết toán (mô phỏng). Chưa có khoản chuyển khoản thật nào tới bạn".

## Kịch bản B: trả rồi hủy đơn, xin hoàn tiền

1. **Khách** đặt đơn mới với thanh toán online, **thợ** nhận đơn, **khách** mô phỏng thanh toán thành công.
2. **Khách** bấm **Hủy đơn đặt lịch**. Hộp thoại nhắc rằng hủy đơn không tự hoàn tiền.
3. Sau khi hủy, thẻ thanh toán vẫn ghi "Đã thanh toán (mô phỏng)": hủy đơn không đổi khoản đã thu.
4. Thẻ "Hoàn tiền" hiện ra. Bấm **Gửi yêu cầu hoàn tiền**, nhập lý do, rồi **Gửi yêu cầu**.
5. **Admin** mở **Yêu cầu hoàn tiền** (`/admin/refunds`), tab "Chờ duyệt".
   - Bấm mã đơn để xem ảnh và ghi chú.
   - Bấm **Chấp thuận (mô phỏng)**, nhập lý do, rồi xác nhận.
6. **Khách** tải lại trang đơn: "Đã xử lý hoàn tiền (mô phỏng)." Trạng thái giao dịch vẫn là đã thanh toán, vì không có tiền nào được chuyển.

## Kịch bản C: hoàn tiền và quyết toán không chốt cùng lúc

1. Dùng một đơn đã hoàn tất theo kịch bản A, nhưng chưa quyết toán. **Khách** gửi yêu cầu hoàn tiền.
2. **Admin** mở Quyết toán thợ: đơn **không** còn trong "Đủ điều kiện", vì có yêu cầu hoàn tiền đang chờ.
3. **Admin** từ chối yêu cầu hoàn tiền (bắt buộc ghi lý do). Đơn quay lại "Đủ điều kiện". Ghi nhận quyết toán.
4. **Khách** gửi yêu cầu hoàn tiền lần nữa. Ở trang admin, nút **Chấp thuận** bị khóa, kèm dòng báo đơn đã quyết toán nên hoàn tiền nằm ngoài phạm vi demo.

## Kịch bản D: tiền mặt

1. **Khách** đặt đơn với **Tiền mặt khi nghiệm thu**. **Thợ** nhận đơn và bắt đầu làm được ngay.
2. Khách nghiệm thu (hoặc quá 24 giờ không phản hồi) thì đơn hoàn tất, giao dịch tiền mặt hiện "Tiền mặt chưa được xác nhận" cho tới khi **Thợ** bấm **Đã thu đủ tiền**.
3. Không có thẻ hoàn tiền. Thẻ quyết toán của thợ ghi "Đơn trả tiền mặt: bạn nhận tiền trực tiếp từ khách".

## Đối chiếu checklist

| Mã | Tình huống | Xem ở đâu |
|---|---|---|
| T01 | Đơn PENDING tạo thanh toán bị từ chối | Kịch bản A bước 1: chưa có nút thanh toán; API trả 409 |
| T02 | DEMO tạo phiên, không gọi PayOS | Kịch bản A bước 3 |
| T03 | Mô phỏng thành công | Kịch bản A bước 3 |
| T04 | Giao dịch LIVE không mô phỏng được | Test `payment.service.spec.ts` |
| T05 | LIVE tạo link | Chạy `PAYOS_LIVE`, xem [payos-setup.md](payos-setup.md) |
| T06 | Sửa `?status=PAID` không đổi DB | Mở `/payments/result/<id>?status=PAID&code=00`: trạng thái vẫn theo PayOS |
| T07–T10 | Webhook sai chữ ký, sai số tiền, gửi lặp, đến sau khi hủy | Test `payment.service.spec.ts` và `payos.service.spec.ts`; webhook thật qua ngrok ở `PAYOS_LIVE` |
| T11 | Thợ bắt đầu khi chưa trả | Kịch bản A bước 2 |
| T12 | Người khác xem giao dịch | Test `payment.service.spec.ts` (403) |
| T13 | Admin duyệt hoàn tiền LIVE | Thông báo "chưa chuyển khoản hoàn tiền thực tế" (giao dịch PayOS thật) |
| T14 | Hoàn tiền và quyết toán đồng thời | Kịch bản C |
| T15 | Ghi nhận quyết toán hai lần | Test `settlement.service.spec.ts`; unique `booking_id` trong DB |
| T16 | DEMO không có khóa PayOS | Xóa ba khóa PayOS, đặt `PAYMENT_MODE=DEMO`: kịch bản A vẫn chạy |

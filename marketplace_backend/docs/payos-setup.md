# Cài PayOS và ngrok để chạy thanh toán ở máy local

Servigo thanh toán đơn đặt lịch bằng tiền mặt (`cod`) hoặc thanh toán online qua PayOS (`payos`). Tài liệu này hướng dẫn chọn chế độ thanh toán, lấy khóa PayOS, khai báo biến môi trường và nhận webhook ở máy local qua ngrok. Kịch bản demo không dùng tiền thật nằm ở [payment-demo.md](payment-demo.md).

## 0. Hai chế độ thanh toán

| `PAYMENT_MODE` | Hoạt động | Có tiền thật? |
|---|---|---|
| `PAYOS_LIVE` (mặc định) | Tạo link và mã VietQR PayOS thật qua SDK `@payos/node`, nhận webhook thật | **Có**, khi khách quét QR và chuyển khoản |
| `DEMO` | Backend giả lập phiên thanh toán, khách bấm "Mô phỏng thành công / thất bại". Không gọi PayOS, không cần khóa | **Không** |

- Chế độ chỉ đặt ở server. Frontend không chọn được.
- Mỗi giao dịch lưu chế độ lúc tạo (cột `payment.mode`) và không đổi khi bạn sửa cấu hình. Đổi chế độ rồi bấm thanh toán thì hệ thống tạo giao dịch mới theo chế độ mới.
- Endpoint mô phỏng `/demo/payments/:id/success|failure` chỉ chạy khi server ở `DEMO` và chỉ với giao dịch `DEMO`. Không bao giờ sửa được giao dịch `PAYOS_LIVE`.
- Hoàn tiền và quyết toán cho thợ ở **cả hai** chế độ đều chỉ là ghi nhận mô phỏng, không có chuyển khoản nào.

PayOS **không có môi trường test**. Ở `PAYOS_LIVE`, mọi link đều là link thật, nên khi thử hãy trả một khoản nhỏ vào tài khoản của chính mình. Buổi demo chính và test tự động nên dùng `DEMO`.

## 1. Đăng ký PayOS và lấy khóa

1. Vào https://my.payos.vn, chọn **Đăng ký**, điền form, rồi bấm **Xác thực** trong email PayOS gửi.
2. Xác thực tổ chức, chọn loại **Tài khoản cá nhân/Hộ kinh doanh** (cần số CCCD và họ tên).
   - PayOS xác thực tự động khi bạn chuyển khoản theo mã QR họ đưa, đúng số tiền và đúng nội dung.
   - Phải chuyển từ tài khoản ngân hàng đứng tên bạn, không dùng ví điện tử.
   - Nếu không được xác thực tự động, gửi ảnh hai mặt CCCD tới verify@payos.vn, tiêu đề `[payOS] Xác thực thủ công + email dùng payOS`.
3. Liên kết một tài khoản ngân hàng đứng cùng tên với tổ chức vừa xác thực.
4. Tạo một **kênh thanh toán** gắn với tài khoản đó, rồi mở kênh để lấy **Client ID**, **API Key** và **Checksum Key**.
5. Nếu tạo link bị báo chưa có gói dịch vụ, vào mục gói dịch vụ trên my.payos.vn để kiểm tra.

Mỗi kênh chỉ đăng ký được **một** webhook URL. Nếu cả nhóm dùng chung một kênh thì webhook chỉ về máy một người, nên mỗi người nên có kênh riêng.

## 2. Biến môi trường (`marketplace_backend/.env.dev`)

Mẫu đầy đủ ở `marketplace_backend/.env.example`. Phần thanh toán:

```
# PAYOS_LIVE (mặc định) hoặc DEMO
PAYMENT_MODE=PAYOS_LIVE
PAYOS_CLIENT_ID=<Client ID>
PAYOS_API_KEY=<API Key>
PAYOS_CHECKSUM_KEY=<Checksum Key>
PAYOS_RETURN_URL=http://localhost:3000/payments/result
PAYOS_CANCEL_URL=http://localhost:3000/payments/result
# Tùy chọn: hạn của link PayOS và phiên DEMO, tính bằng phút, từ 5 đến 60, mặc định 15
# PAYOS_LINK_TTL_MINUTES=15
```

- **Ba khóa:** chỉ cần cho `PAYOS_LIVE`. Thiếu một khóa thì backend vẫn khởi động và ghi log cảnh báo `payment.mode.misconfigured`. Checkout làm mờ thanh toán online kèm lý do, API thanh toán online trả 503 với thông báo nêu đúng ba biến cần điền. Tiền mặt vẫn chạy. Không commit file `.env.dev`.
- **Đường dẫn trả về:**
  - `PAYOS_RETURN_URL` và `PAYOS_CANCEL_URL` là đường dẫn gốc của trang kết quả **trên frontend**, không phải backend.
  - Mỗi giao dịch, backend nối thêm `/<paymentId>`. PayOS gắn tiếp `?code=…&id=…&cancel=…&status=…&orderCode=…`.
  - Query này không có chữ ký: trang kết quả chỉ dùng nó để hiện tạm, trạng thái thật luôn lấy từ webhook hoặc lệnh sync hỏi PayOS. Sửa tay `?status=PAID` không làm giao dịch thành đã thanh toán.
  - Không có dấu `/` ở cuối, không thêm query. Để trống thì dùng `<CLIENT_URL>/payments/result`.
- **Dùng `localhost` là đủ:** PayOS chuyển chính trình duyệt đang mở trang PayOS về địa chỉ này. Mở app qua IP LAN hoặc khi deploy thì đổi thành địa chỉ tương ứng.
- **Chạy DEMO tạm thời** mà không sửa `.env.dev`: biến môi trường của tiến trình được ưu tiên hơn file, ví dụ trong PowerShell chạy `$env:PAYMENT_MODE="DEMO"` rồi `pnpm start:dev`.

## 3. ngrok cho webhook

Khi tiền về, PayOS gọi webhook. Ở máy local, PayOS không gọi được `localhost`, nên cần ngrok mở một địa chỉ công khai trỏ về backend.

Không có ngrok vẫn test được, chỉ chậm hơn:
- Trang kết quả tự hỏi PayOS (endpoint sync) mỗi 6 giây trong 2 phút.
- Trang đơn có nút "Tôi đã chuyển khoản, kiểm tra lại".

1. Tạo tài khoản ngrok, rồi tải agent cho Windows ở https://ngrok.com/download.
2. Lấy token ở https://dashboard.ngrok.com/get-started/your-authtoken, rồi chạy:
   ```
   ngrok config add-authtoken <token>
   ```
3. Chạy backend (`pnpm start:dev`, cổng 8080), rồi chạy:
   ```
   ngrok http 8080
   ```
   - Gói free tự cấp một dev domain cố định, dạng `https://<tên>.ngrok-free.dev` (hoặc `.ngrok-free.app`). Domain này không đổi khi chạy lại.
   - Gói free không đặt được domain riêng bằng `--url`.
   - Trong Claude Code, mục `ngrok` của `.claude/launch.json` chạy đúng lệnh này.
4. Đăng ký webhook cho kênh PayOS. Backend phải đang chạy, vì PayOS sẽ gửi thử một payload mẫu (`orderCode` 123) và chỉ chấp nhận khi URL trả mã 2xx:
   ```
   pnpm payos:confirm-webhook https://<tên>.ngrok-free.dev/api/v1/payments/payos/webhook
   ```
   Cách khác là nhập URL đó trong my.payos.vn. Lệnh này thay webhook cũ của kênh nếu đã có.
5. Xem các request PayOS gửi tới ở http://127.0.0.1:4040.

Lưu ý:
- Trang cảnh báo của ngrok free chỉ hiện với request GET từ trình duyệt, nên webhook POST của PayOS không bị ảnh hưởng.
- Gói free cho 20.000 request mỗi tháng, đủ dùng khi dev.

## 4. Luồng thanh toán

Tiền chỉ được thu **sau khi thợ nhận đơn** (CONFIRMED) và **trước khi thợ bắt đầu làm** (IN_PROGRESS).

1. **Đặt đơn:** khách chọn "Thanh toán online" hoặc "Tiền mặt khi nghiệm thu". Lúc này chỉ ghi phương thức (một dòng `payment` đang chờ, chưa có link hay QR) và không thu tiền.
2. **Thợ nhận đơn:** trang đơn của khách hiện nút **Thanh toán qua PayOS** (ở `DEMO` là **Thanh toán mô phỏng**). Gọi `POST /bookings/:id/payments` khi đơn còn PENDING thì trả 409.
3. **Khách thanh toán:**
   - `PAYOS_LIVE`: backend tạo link PayOS hạn 15 phút, trang đơn hiện mã VietQR kèm cảnh báo đây là chuyển khoản thật. Tiền về thì webhook (hoặc lệnh sync) chốt giao dịch `completed`.
   - `DEMO`: backend mở phiên mô phỏng 15 phút. Khách bấm thành công hoặc thất bại, không có QR ngân hàng.
4. **Thợ bắt đầu làm:** đơn trả online phải có khoản đã thu, nếu không API trả 409 và nút "Bắt đầu làm" bị khóa. Đơn tiền mặt không bị chặn.
5. **Nghiệm thu:** khách nghiệm thu thì đơn COMPLETED. Giao dịch tiền mặt vẫn `pending` cho tới khi thợ xác nhận đã thu đủ tiền; hệ thống không tự ghi khách đã trả.
6. **Sau khi hoàn tất hoặc hủy:** khách có thể gửi yêu cầu hoàn tiền, admin ghi nhận quyết toán cho thợ. Cả hai đều mô phỏng, xem mục 5.

Các quy tắc khác:
- **Chưa trả** (bấm hủy trên PayOS, link hết hạn, mô phỏng thất bại): đơn vẫn giữ, không tự hủy. Khách tạo lần thanh toán mới hoặc đổi sang tiền mặt.
- **Thanh toán lại an toàn:** trước khi tạo link mới, backend hỏi PayOS link cũ đã được trả chưa và hủy nó. Nếu chưa hỏi hoặc chưa hủy được, API trả 409 và không tạo link thứ hai.
- **Tạo link bị gián đoạn** (timeout, mất mạng): backend không kết luận thất bại mà tra cứu `orderCode` trên PayOS trước. Chưa có thì đánh dấu thất bại, có rồi thì hủy để khách tạo link mới.
- **Hủy hoặc từ chối đơn:** giao dịch đang chờ thành `cancelled` và link PayOS bị hủy. Hủy link không phải hoàn tiền: giao dịch đã trả **giữ nguyên `completed`**, khách gửi yêu cầu hoàn tiền nếu cần. Đơn do hệ thống đóng vì quá hạn thì tự mở yêu cầu hoàn, quá 48 giờ tự duyệt mô phỏng nếu đủ điều kiện.
- **Tiền về ngoài luồng** (sau khi đơn đã đóng, hoặc trả trùng): vẫn ghi `completed` vì tiền thật đã về, nhưng gắn cờ `manual_review_required`, không mở lại đơn và không tính là tiền của đơn. Admin thấy các khoản này ở trang Yêu cầu hoàn tiền.
- **Mỗi đơn tối đa một khoản đã thu** được tính là tiền của đơn (unique index `uq_payment_booking_completed`).

Endpoint (tiền tố `/api/v1`):

| Endpoint | Quyền | Việc |
|---|---|---|
| `POST /payments/payos/webhook` | Công khai, xác thực bằng chữ ký | Webhook PayOS. SDK kiểm dữ liệu và chữ ký; backend kiểm thêm `orderCode`, `paymentLinkId`, tiền tệ, số tiền. Gửi lặp không ghi thêm |
| `GET /payments/methods` | Đã đăng nhập | Chế độ (`DEMO` hoặc `PAYOS_LIVE`) và phương thức đang bật |
| `GET /payments/:id` | Khách, thợ của đơn, admin | Trạng thái đọc từ DB, dùng để polling |
| `POST /payments/:id/sync` | Khách, admin | Hỏi PayOS trạng thái thật, tối đa một lần mỗi 5 giây |
| `GET /bookings/:id/payments` | Khách, thợ của đơn, admin | Lịch sử giao dịch của đơn |
| `POST /bookings/:id/payments` | Chủ đơn | Thanh toán, thanh toán lại hoặc đổi phương thức (chỉ khi CONFIRMED hoặc IN_PROGRESS) |
| `POST /demo/payments/:id/success`, `/failure` | Chủ đơn, chỉ ở `DEMO` | Ghi kết quả mô phỏng |

## 5. Hoàn tiền và quyết toán (chỉ mô phỏng)

Hệ thống **không** gọi API hoàn tiền, PayOS Payout hay chuyển khoản ngân hàng nào.

- **Yêu cầu hoàn tiền** (`payment_refund`, luôn `is_real_transfer = false`):
  - Khách gửi khi đơn COMPLETED hoặc đã hủy và có khoản trả online. Đơn tiền mặt không hoàn qua hệ thống vì khách trả thẳng cho thợ.
  - Mỗi đơn chỉ có một yêu cầu đang chờ. Admin duyệt hoặc từ chối một lần, bắt buộc ghi lý do.
  - Duyệt chỉ đổi yêu cầu sang `approved_simulated`, **không** đổi trạng thái payment.
  - Giao diện ghi "Đã xử lý hoàn tiền (mô phỏng)" với giao dịch DEMO, và "Đã chấp thuận yêu cầu hoàn tiền trong hệ thống — chưa chuyển khoản hoàn tiền thực tế" với giao dịch PayOS thật.
  - Đơn đã quyết toán thì không duyệt được (ngoài phạm vi demo).
- **Quyết toán cho thợ** (`provider_settlement`, luôn `is_simulated = true`):
  - Đủ điều kiện khi đơn COMPLETED, có khoản thu online, không có yêu cầu hoàn tiền đang chờ hoặc đã chấp thuận, và chưa quyết toán.
  - Ở app này chỉ khách mới chuyển được đơn sang COMPLETED (nghiệm thu), nên COMPLETED đã bao gồm "khách xác nhận hoàn thành" và đơn đủ điều kiện ngay.
  - Thợ nhận 100% số tiền khách đã trả (chưa tính hoa hồng). Mỗi đơn ghi nhận một lần. Thợ thấy trạng thái ở trang đơn, không bao giờ hiện là "đã chuyển khoản".

| Endpoint | Quyền |
|---|---|
| `POST`, `GET /bookings/:id/refund-requests` | Khách gửi; khách và admin xem |
| `GET /admin/refund-requests` | Admin |
| `POST /admin/refund-requests/:id/approve-simulated`, `/reject` | Admin |
| `GET /admin/provider-settlements/eligible`, `GET /admin/provider-settlements` | Admin |
| `POST /admin/provider-settlements/:bookingId/record-simulated` | Admin |
| `GET /provider/bookings/:bookingId/settlement` | Thợ của đơn |

## 6. Bật PAYOS_LIVE có kiểm soát

1. Chạy hết kịch bản ở `DEMO` trước.
2. Điền ba khóa của kênh PayOS **riêng của bạn**, đặt `PAYMENT_MODE=PAYOS_LIVE`, khởi động lại backend và kiểm tra log `payment.mode` báo `PAYOS_LIVE`.
3. Tạo một dịch vụ giá nhỏ (ví dụ 2.000 đ) để thử, chỉ chuyển khoản từ tài khoản của chính mình.
4. Bật ngrok và đăng ký webhook (mục 3) nếu muốn tiền về được ghi nhận tức thì.
5. Không gửi webhook tự ký tới môi trường production để đánh dấu đơn đã trả.

## 7. Gỡ lỗi nhanh

| Hiện tượng | Nguyên nhân thường gặp |
|---|---|
| Checkout làm mờ thanh toán online, ghi "Chưa cấu hình PayOS…" | Đang ở `PAYOS_LIVE` mà thiếu một trong ba khóa, hoặc chưa khởi động lại backend sau khi sửa `.env.dev`. Muốn demo không cần khóa thì đặt `PAYMENT_MODE=DEMO` |
| Không thấy nút thanh toán trong trang đơn | Thợ chưa nhận đơn: tiền chỉ được thu sau khi đơn CONFIRMED |
| Thợ không bấm được "Bắt đầu làm" | Khách chọn thanh toán online và chưa trả. Khách trả xong hoặc đổi sang tiền mặt thì mở |
| Bấm thanh toán lại báo "Chưa xác minh được link PayOS trước đó" | Không hỏi hoặc không hủy được link cũ ở PayOS (mất mạng). Thử lại sau ít phút |
| Webhook trả 400 "Chữ ký webhook không hợp lệ" | `PAYOS_CHECKSUM_KEY` không khớp với kênh đang gửi webhook |
| `payos:confirm-webhook` báo PayOS không chấp nhận URL | Backend hoặc ngrok chưa chạy, hoặc URL thiếu `/api/v1/payments/payos/webhook` |
| Đã chuyển khoản mà trang không đổi | Webhook chưa về máy bạn. Bấm "Tôi đã chuyển khoản, kiểm tra lại", hoặc kiểm tra ngrok và webhook URL của kênh |
| Nút "Mô phỏng…" báo máy chủ không chạy DEMO | Giao dịch tạo ở `DEMO` nhưng server đã chuyển sang `PAYOS_LIVE`. Bấm tạo lần thanh toán mới |

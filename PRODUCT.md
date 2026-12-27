# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
- **Khách hàng (Customer):** Người dùng cần tìm và đặt thợ sửa chữa, bảo trì, vệ sinh nhà cửa quanh vị trí thực tế, ưu tiên biết trước giá và có bằng chứng nghiệm thu.
- **Nhà cung cấp / Thợ (Provider):** Đối tác đã vượt qua bước xét duyệt hồ sơ xác thực (giấy tờ định danh, chuyên môn, trạm hoạt động, bán kính phục vụ 2 km – 20 km), quản lý lịch rảnh, khảo sát, biên bản ảnh trước/sau và ví thu nhập.
- **Quản trị viên (Admin):** Đội vận hành duyệt hồ sơ nhà cung cấp, theo dõi KPI, xử lý tranh chấp, hoàn tiền, báo cáo vi phạm, cấu hình hoa hồng và đối soát thanh toán.

## Product Purpose
Kết nối khách hàng với nhà cung cấp dịch vụ dân sinh tại nhà theo tọa độ GPS thực tế, công khai đơn giá trước khi đặt lịch và đối soát kết quả bằng biên bản hình ảnh.

## Positioning
Servigo không chạy theo mô hình rao vặt báo giá miệng: mỗi đơn hàng gắn bán kính GPS thực tế (2 km – 20 km), miễn phí di chuyển ≤ 3 km đầu và phụ thu cố định 5.000đ/km vượt, tạm giữ khung giờ 3 phút chống trùng ca, và bắt buộc biên bản ảnh chụp trước – sau khi thi công để làm căn cứ bảo hành/khiếu nại.

## Operating Context
- 8 nhóm dịch vụ dân sinh chuẩn: Sửa điện lạnh, Sửa điện nước, Sửa khóa & Cửa cuốn, Thông tắc vệ sinh, Vệ sinh nhà cửa, Thiết bị gia dụng, Sơn sửa & Chống thấm, Đồ gỗ & Nội thất.
- 3 đơn vị giá rõ ràng: Cố định (`FIXED`), Theo giờ (`HOURLY`), Giá từ (`FROM`).
- Phương thức thanh toán hỗ trợ PayOS / thanh toán trực tuyến và tiền mặt (COD tùy cấu hình).
- Hoạt động trên trình duyệt máy tính và điện thoại (responsive 320px đến 1920px), ngôn ngữ tiếng Việt.

## Capabilities and Constraints
- Giữ nguyên toàn bộ route, API, hook React Query, socket realtime, schema validation và quyền truy cập theo vai trò (`customer`, `provider`, `admin`).
- Không bịa thêm số liệu người dùng, đánh giá khách hàng, đối tác hay thành tích thương hiệu chưa được xác thực trong dữ liệu thật.
- Bảo toàn các cơ chế nghiệp vụ cốt lõi: giữ chỗ 3 phút, quy tắc phí di chuyển ≤ 3 km miễn phí / +5.000đ/km vượt, slider ảnh trước – sau, công cụ dự toán chi phí, 5 tiêu chí đánh giá.

## Brand Commitments
- Tên thương hiệu: **Servigo** — Nền tảng đặt lịch dịch vụ & sửa chữa tại nhà.
- Logo chính: biểu tượng **Waypoint-S** (`ServigoMark`) và wordmark vector trong `marketplace_frontend/src/components/header/brand-logo.tsx`.
- Giọng điệu: tiếng Việt thực tế, thẳng thắn, câu ngắn gọn, giải thích bằng con số và đơn vị rõ ràng (không sáo ngữ tiếp thị).

## Evidence on Hand
- Dữ liệu danh mục mẫu, dịch vụ mẫu, 3 bước đặt lịch, 5 tiêu chí đánh giá và 7 câu hỏi thường gặp nằm trong `marketplace_frontend/src/components/discovery/guest-landing-view.tsx`.
- Ảnh minh họa trước – sau trong `guest-landing-view.tsx` (`BEFORE_IMAGE_URL`, `AFTER_IMAGE_URL`).
- Chưa có bộ ảnh chụp màn hình sản phẩm thật hoặc số liệu khách hàng thực tế để trưng bày kiểu logo wall / testimonial.

## Product Principles
1. Rõ giá và điều kiện ngay nơi người dùng chọn (bán kính, phí đi lại, đơn vị giá, thời lượng).
2. Vào thẳng tác vụ chính trên các màn hình làm việc (Customer, Provider, Admin).
3. Phân biệt rõ sự thật vận hành với dữ liệu mẫu/fallback.
4. Giữ thao tác nhất quán, tương phản tốt trên cả giao diện sáng và tối.

## Accessibility & Inclusion
- Chuẩn tương phản tối thiểu WCAG AA (4.5:1 cho chữ thường, 3:1 cho chữ lớn và viền tương tác).
- Hỗ trợ đầy đủ điều hướng bàn phím (`:focus-visible` rõ nét tức thì), `aria-label`/`aria-current`/`aria-expanded` và `prefers-reduced-motion: reduce`.

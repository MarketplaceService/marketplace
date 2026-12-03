# Servigo — Local Services Marketplace

Nền tảng web kết nối khách hàng với thợ và nhà cung cấp dịch vụ sửa chữa, bảo trì tại nhà theo vị trí địa lý và khung giờ rảnh.

> **Trạng thái dự án:** Đang trong quá trình phát triển và hoàn thiện (WIP).

---

## Tổng quan hệ thống

Hệ thống hoạt động theo mô hình sàn kết nối hai phía với 3 nhóm người dùng chính:

- **Khách hàng:** Tìm kiếm thợ quanh khu vực trên bản đồ, xem phí di chuyển ước tính, chọn khung giờ trống để đặt lịch, thanh toán trực tuyến, nghiệm thu qua ảnh trước/sau và đánh giá dịch vụ.
- **Thợ / Nhà cung cấp dịch vụ:** Đăng ký hồ sơ đối tác, thiết lập lịch làm việc và khu vực phục vụ, nhận đơn đặt lịch, cập nhật ảnh hiện trạng khi làm việc, nhắn tin trực tiếp với khách và theo dõi thu nhập.
- **Quản trị viên (Admin):** Xét duyệt hồ sơ đăng ký thợ, xử lý hoàn tiền và đối soát thanh toán.

---

## Công nghệ sử dụng

- **Frontend:** Next.js 16, React 19, TypeScript, Tailwind CSS, shadcn/ui, TanStack Query, Leaflet / MapLibre GL
- **Backend:** NestJS 11, TypeScript, TypeORM, Socket.IO
- **Cơ sở dữ liệu & Lưu trữ:** PostgreSQL, Supabase Storage
- **Tích hợp khác:** Better Auth (Email & Google OAuth), PayOS (thanh toán), Google Apps Script (gửi email)

---

## Cấu trúc thư mục

```text
MarketPlace/
├── marketplace_backend/        # API Server & WebSocket (NestJS)
│   ├── src/
│   │   ├── app/                # Các module nghiệp vụ (auth, user, address, provider,
│   │   │                       # service, scheduling, geocoding, booking, payment,
│   │   │                       # review, chat, notification, storage, email)
│   │   ├── config/             # Cấu hình DB, môi trường
│   │   ├── core/               # Guards, decorators, filters, middlewares
│   │   ├── migrations/         # Database migrations
│   │   ├── seeds/              # Dữ liệu mẫu
│   │   └── shared/             # Tiện ích dùng chung
│   ├── docker-compose.dev.yml  # PostgreSQL & Redis cho môi trường dev
│   └── package.json
│
├── marketplace_frontend/       # Giao diện Web (Next.js App Router)
│   ├── src/
│   │   ├── app/
│   │   │   ├── (customer)/     # Trang khách hàng (map, providers, bookings, messages, payments, account)
│   │   │   ├── (provider)/     # Trang thợ (bookings, schedule, inspections, messages, wallet)
│   │   │   ├── admin/          # Trang quản trị (providers, refunds, settlements)
│   │   │   ├── auth/           # Đăng nhập, đăng ký, xác thực email, quên mật khẩu
│   │   │   └── api/            # Better Auth & API proxy sang backend
│   │   ├── components/         # UI components dùng chung
│   │   ├── hooks/              # Custom React hooks
│   │   ├── providers/          # Context & Query providers
│   │   ├── services/           # Giao tiếp API
│   │   └── types/              # Định nghĩa TypeScript types
│   └── package.json
│
└── Note/                       # Tài liệu thiết kế DB, backlog, UI prototype và hướng dẫn deploy
```

---

## Khởi chạy môi trường phát triển (Local)

**Yêu cầu:** Node.js, `pnpm`, Docker (nếu chạy PostgreSQL local).

1. **Khởi động Database (tuỳ chọn nếu không dùng Supabase):**
   ```bash
   cd marketplace_backend
   docker compose -f docker-compose.dev.yml up -d
   ```

2. **Chạy Backend:**
   ```bash
   cd marketplace_backend
   pnpm install
   # Cấu hình biến môi trường dựa theo .env.example vào .env.dev
   pnpm migration:run
   pnpm start:dev
   ```

3. **Chạy Frontend:**
   ```bash
   cd marketplace_frontend
   pnpm install
   # Cấu hình biến môi trường vào .env.dev
   pnpm dev
   ```

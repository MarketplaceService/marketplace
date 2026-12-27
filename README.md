# Servigo — Nền tảng đặt lịch dịch vụ địa phương theo vị trí và chỉ số uy tín

Nền tảng web kết nối khách hàng với nhà cung cấp dịch vụ sửa chữa, bảo trì và vệ sinh dân sinh tại nhà theo tọa độ GPS thực tế, kiểm soát khung giờ rảnh chống trùng lịch, minh bạch chi phí bằng biên bản ảnh Trước/Sau và đánh giá uy tín đa chiều.

---

## Tổng quan hệ thống

Servigo vận hành theo mô hình sàn dịch vụ hai phía với 3 phân hệ người dùng:

- **Khách hàng (`Customer`):** Khám phá 8 nhóm ngành dịch vụ gia đình (35 danh mục cha/con), tìm nhà cung cấp quanh vị trí GPS trên bản đồ (bán kính phục vụ 2–20 km, miễn phí di chuyển ≤ 3 km đầu và phụ thu 5.000đ/km vượt), xem hồ sơ và biểu đồ 5 chỉ số uy tín, chọn khung giờ trống để đặt lịch, thanh toán trực tuyến (PayOS / chế độ `DEMO`) hoặc tiền mặt (`COD`), đối chiếu ảnh Trước/Sau và vật tư phát sinh khi nghiệm thu, nhắn tin 1-1 thời gian thực, đánh giá dịch vụ, gửi khiếu nại và yêu cầu hoàn tiền.
- **Nhà cung cấp / Thợ (`Provider`):** Đăng ký hồ sơ đối tác kèm giấy tờ xác minh (KYC), cấu hình trạm hoạt động và bán kính vùng phục vụ, thiết lập lịch làm việc hàng tuần và ngày nghỉ, bật/tắt trạng thái nhận đơn, xử lý tiến trình công việc, gửi biên bản ảnh Trước/Sau, theo dõi ví thu nhập, hạn mức nợ hoa hồng tiền mặt (100.000đ) và thanh toán nợ hoa hồng.
- **Quản trị viên (`Admin`):** Giám sát chỉ số KPI toàn sàn và hàng chờ vận hành, xét duyệt hồ sơ nhà cung cấp, phân xử báo cáo vi phạm và tranh chấp đơn hàng, xét duyệt hoàn tiền, ghi nhận quyết toán thu nhập thợ, đối soát ví nhà cung cấp, quản lý chính sách hoa hồng theo phiên bản và xử lý các hồ sơ đơn quá hạn.

### Điểm nhấn kỹ thuật

- **Chống đặt trùng khung giờ ở tầng CSDL:** Sử dụng ràng buộc loại trừ `EXCLUDE USING gist` trên `tstzrange(scheduled_start_at, scheduled_end_at)` của PostgreSQL 16, đảm bảo an toàn tuyệt đối trước các yêu cầu đặt cùng khung giờ đồng thời.
- **Tách bạch dòng tiền & khấu trừ hoa hồng:** Hoa hồng sàn chỉ tính trên tiền công dịch vụ (loại trừ phí di chuyển và vật tư phát sinh); hỗ trợ cả quyết toán đơn trực tuyến và giữ/khấu trừ hạn mức nợ hoa hồng đối với đơn thu tiền mặt (`COD`).
- **Tự động xử lý vòng đời đơn quá hạn:** Tác vụ nền theo dõi thời hạn ở từng bước (xác nhận đơn, bắt đầu làm, gửi biên bản, nghiệm thu và quyết toán) để tự động chuyển trạng thái hoặc mở hồ sơ xác minh cho Quản trị viên.
- **Đồng bộ thời gian thực:** Tách kênh `Socket.IO` cho trò chuyện (`/chat`), thông báo (`/notifications`) và đồng bộ dữ liệu trực tiếp trên màn hình làm việc (`/realtime`) kết hợp TanStack Query.

---

## Công nghệ sử dụng

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, shadcn/ui, TanStack Query v5, React Hook Form, Zod, Leaflet & MapLibre GL, Socket.IO Client
- **Backend:** NestJS 11, TypeScript, TypeORM, Socket.IO, `@nestjs/schedule`, Swagger, Pino Logger, Jest & Supertest
- **Cơ sở dữ liệu & Lưu trữ:** PostgreSQL 16 (`btree_gist`, `unaccent`), Supabase Storage (bucket công khai & bucket riêng tư cấp URL có chữ ký)
- **Xác thực & Tích hợp ngoài:** Better Auth (Email/Password & Google OAuth), PayOS (`PAYOS_LIVE` & `DEMO`), MapVina Geocoding, SMTP / Google Apps Script Mail Relay, Docker Compose

---

## Cấu trúc thư mục

```text
marketplace/
├── database/
│   └── servigo_database.sql    # Script SQL đầy đủ (DDL 31 bảng, ENUM, trigger, GiST & dữ liệu mẫu)
│
├── marketplace_backend/        # Máy chủ REST API & WebSocket (NestJS 11)
│   ├── docs/                   # Hướng dẫn cấu hình PayOS & kịch bản demo thanh toán
│   ├── src/
│   │   ├── app/                # 19 module nghiệp vụ (auth, user, address, provider, service,
│   │   │                       # scheduling, geocoding, booking, payment, commission, review,
│   │   │                       # chat, notification, report, realtime, admin, storage, email, health)
│   │   ├── config/             # Cấu hình TypeORM DataSource, SSL & kiểm tra biến môi trường
│   │   ├── core/               # Guards (@RequireRoles), decorators, exception filters, middlewares
│   │   ├── migrations/         # 20 tệp TypeORM migrations quản lý phiên bản lược đồ CSDL
│   │   ├── seeds/              # Bộ nạp danh mục, nhà cung cấp, dịch vụ & đánh giá mẫu
│   │   └── shared/             # Enum, helper thời gian, phân trang & tiện ích dùng chung
│   ├── test/                   # Bộ kiểm thử tích hợp / E2E (phân quyền, concurrency 50 reqs...)
│   ├── docker-compose.dev.yml  # Container PostgreSQL 16 cho môi trường phát triển
│   ├── Dockerfile              # Đóng gói production image cho Backend
│   └── entrypoint.sh           # Tự động chờ DB, chạy migrations & seed danh mục khi khởi động
│
├── marketplace_frontend/       # Ứng dụng Web đa phân hệ (Next.js 16 App Router)
│   ├── scripts/                # Script tạo tài khoản đăng nhập thử nghiệm trên DB local
│   ├── src/
│   │   ├── app/
│   │   │   ├── (customer)/     # Khám phá, bản đồ /map, đặt lịch, đơn hàng, tin nhắn, tài khoản
│   │   │   ├── (provider)/     # Tổng quan thợ, lịch tuần, đơn nhận, biên bản nghiệm thu, ví thu nhập
│   │   │   ├── admin/          # KPI dashboard, duyệt thợ, tranh chấp, hoàn tiền, quyết toán, ví, hoa hồng
│   │   │   ├── auth/           # Đăng nhập, đăng ký, xác thực email, quên mật khẩu, Google callback
│   │   │   └── api/            # Better Auth route handler & cầu nối proxy sang Backend
│   │   ├── components/         # Hệ thống giao diện Servigo dùng chung & theo từng nghiệp vụ
│   │   ├── hooks/              # Custom hooks quản lý truy vấn và đồng bộ realtime
│   │   ├── lib/                # Cấu hình Axios, Better Auth, Socket.IO, định giá & thời gian
│   │   ├── services/           # Lớp gọi REST API theo từng phân hệ
│   │   └── types/              # Định nghĩa kiểu dữ liệu TypeScript
│   └── Dockerfile              # Đóng gói production image cho Frontend
│
├── .env.docker.example         # Mẫu biến môi trường cho Docker Compose trọn gói
├── docker-compose.yml          # Khởi chạy đồng bộ PostgreSQL 16 + Backend + Frontend
└── render.yaml                 # Cấu hình triển khai dịch vụ Backend trên Render
```

---

## Kịch bản Cơ sở dữ liệu (Script CSDL)

Kho mã nguồn cung cấp đầy đủ cả **tệp SQL thuần** (để giảng viên tra cứu hoặc nạp nhanh) và **bộ TypeORM Migrations**:

1. **Tệp SQL tổng hợp đầy đủ:** [`database/servigo_database.sql`](database/servigo_database.sql)
   - **Phần cấu trúc (DDL):** Khởi tạo extension (`btree_gist`, `unaccent`), 13 kiểu `ENUM`, toàn bộ 31 bảng nghiệp vụ & xác thực (kèm bảng `migrations`), khóa ngoại ghép `(provider_id, service_id)`, ràng buộc loại trừ `excl_booking_provider_slot_active`, chỉ mục riêng phần và trigger `init_provider_wallet()`.
   - **Phần dữ liệu mẫu (DML):** Gồm 35 danh mục dịch vụ (8 gốc + 27 con), chính sách hoa hồng 10%, 12 người dùng (Admin, Khách hàng, 8 Thợ đã duyệt, 1 ứng viên chờ duyệt KYC), địa chỉ GPS tại Quận 9 / TP. Thủ Đức, 11 dịch vụ, lịch làm việc 7 ngày/tuần, 4 đơn đặt lịch mẫu bao phủ thanh toán PayOS (`DEMO`) có vật tư phát sinh & quyết toán, đơn tiền mặt (`COD`) khấu trừ ví, hội thoại tin nhắn 1-1, đánh giá 5 sao, thông báo, khiếu nại và hoàn tiền.
   - **Lệnh nạp trực tiếp vào PostgreSQL 16:**
     ```bash
     createdb -U postgres marketplace
     psql -v ON_ERROR_STOP=1 -U postgres -d marketplace -f database/servigo_database.sql
     ```
2. **Bộ Migration & Seed theo mã nguồn:**
   - Lược đồ theo phiên bản: [`marketplace_backend/src/migrations/`](marketplace_backend/src/migrations) (20 migrations).
   - Script nạp dữ liệu bằng TypeScript: [`marketplace_backend/src/seeds/`](marketplace_backend/src/seeds).

---

## Hướng dẫn khởi chạy dự án

### Cách 1: Khởi chạy trọn gói bằng Docker Compose

1. Sao chép tệp biến môi trường mẫu ở thư mục gốc và điền các khóa bí mật (`BETTER_AUTH_SECRET`, `INTERNAL_API_SECRET` tối thiểu 32 ký tự; để `PAYMENT_MODE=DEMO` nếu thử nghiệm không cần khóa PayOS thật, đặt `SEED_SAMPLES=true` nếu muốn tự nạp thêm thợ và dịch vụ mẫu):
   ```bash
   cp .env.docker.example .env
   ```
2. Dựng và khởi chạy toàn bộ hệ thống (`postgres`, `backend`, `frontend`):
   ```bash
   docker compose up --build -d
   ```
   *(Container `backend` tự động chờ PostgreSQL sẵn sàng, chạy đủ 20 migrations và đồng bộ cây danh mục dịch vụ trước khi mở cổng `8080`; giao diện Web chạy tại `http://localhost:3000`).*

---

### Cách 2: Khởi chạy môi trường phát triển (Local Development)

**Yêu cầu:** Node.js `24.x`, `pnpm` `10.x`, Docker (hoặc PostgreSQL 16 cài sẵn).

1. **Khởi động PostgreSQL cục bộ:**
   ```bash
   cd marketplace_backend
   docker compose -f docker-compose.dev.yml up -d
   ```

2. **Cấu hình và chạy Backend (`http://localhost:8080`):**
   ```bash
   cd marketplace_backend
   pnpm install
   cp .env.example .env.dev
   ```
   Cập nhật thông tin kết nối DB, `BETTER_AUTH_SECRET`, `INTERNAL_API_SECRET` trong `.env.dev` (có thể đặt `PAYMENT_MODE=DEMO` để kiểm thử toàn bộ luồng thanh toán, hoàn tiền và quyết toán không dùng tiền thật — xem chi tiết tại [`marketplace_backend/docs/payment-demo.md`](marketplace_backend/docs/payment-demo.md)), sau đó khởi tạo dữ liệu và chạy server:
   ```bash
   pnpm migration:run
   pnpm seed:categories --with-samples
   pnpm seed:review
   pnpm start:dev
   ```
   *(Hoặc nạp thẳng tệp [`database/servigo_database.sql`](database/servigo_database.sql) vào DB `marketplace` rồi chạy `pnpm start:dev`).*

3. **Cấu hình, tạo tài khoản đăng nhập mẫu và chạy Frontend (`http://localhost:3000`):**
   ```bash
   cd marketplace_frontend
   pnpm install
   cp .env.example .env.dev
   ```
   Đảm bảo `DB_*`, `BETTER_AUTH_SECRET` và `INTERNAL_API_SECRET` trong `marketplace_frontend/.env.dev` khớp với Backend. Đặt biến `TEST_ACCOUNT_PASSWORD` trong `.env.dev` rồi chạy lệnh sinh 3 tài khoản đăng nhập thử nghiệm cho 3 vai trò (`admin@trustfix.test`, `provider@trustfix.test`, `customer@trustfix.test`):
   ```bash
   pnpm seed:test-accounts
   pnpm dev
   ```

---

## Kiểm thử tự động

```bash
cd marketplace_backend

# Chạy bộ kiểm thử đơn vị (Unit Tests)
pnpm test

# Chạy bộ kiểm thử tích hợp & bảo mật / đặt lịch đồng thời (E2E Tests)
pnpm test:e2e
```

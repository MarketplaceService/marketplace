# Servigo — Frontend (`marketplace_frontend`)

Ứng dụng giao diện Web đa phân hệ (Khách hàng, Nhà cung cấp, Quản trị viên) của nền tảng **Servigo**, xây dựng trên **Next.js 16 (App Router)**, **React 19**, **Tailwind CSS 4**, **TanStack Query v5** và **Better Auth**.

## Tài liệu & Cấu hình

- Hướng dẫn tổng thể dự án & Script CSDL: [`../README.md`](../README.md)
- Mẫu biến môi trường: [`.env.example`](.env.example) (sao chép thành `.env.dev` khi chạy local; đảm bảo `BETTER_AUTH_SECRET`, `INTERNAL_API_SECRET` và cấu hình `DB_*` khớp với `marketplace_backend/.env.dev`)

## Các lệnh thường dùng

```bash
# Cài đặt phụ thuộc
pnpm install

# Tạo 3 tài khoản mẫu (admin, provider, customer) trên DB local theo TEST_ACCOUNT_PASSWORD trong .env.dev
pnpm seed:test-accounts

# Tạo nhanh thêm tài khoản khách hàng demo ngẫu nhiên trên DB local
pnpm seed:customer 1

# Khởi chạy máy chủ phát triển (mặc định http://localhost:3000)
pnpm dev

# Kiểm tra kiểu & build bản production
pnpm build
```

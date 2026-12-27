---
name: Servigo
description: Xưởng Kỹ Thuật Tối Giản — Xanh thông trầm trên nền phấn ngà, giữ bộ font gốc Plus Jakarta Sans + Lora và JetBrains Mono cho số liệu.
colors:
  pine-primary: "#1A4D3E"
  pine-hover: "#123B2F"
  pine-ink: "#F7FAF8"
  pine-soft: "#E3ECE8"
  chalk-bg: "#F5F7F5"
  chalk-card: "#FFFFFF"
  chalk-surface-2: "#EBF0EC"
  ink-pine: "#151C18"
  ink-secondary: "#2D3832"
  ink-muted: "#505D56"
  rule-border: "#D4DDD7"
  rule-input: "#C5D0C9"
  amber-tertiary: "#B3671F"
  amber-soft: "#F6EAD8"
  amber-ink: "#8B4E0E"
  info-blue: "#1D5570"
  info-soft: "#E1EDF3"
  danger-red: "#A12626"
  danger-soft: "#F8E2E2"
  band-dark: "#172721"
  band-ink: "#F5F7F5"
typography:
  display:
    fontFamily: "Plus Jakarta Sans, ui-sans-serif, system-ui, -apple-system, sans-serif"
    fontSize: "2.75rem"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.025em"
  heading:
    fontFamily: "Lora, Georgia, serif"
    fontSize: "1.75rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.015em"
  body:
    fontFamily: "Plus Jakarta Sans, ui-sans-serif, system-ui, -apple-system, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: "0em"
  mono-metric:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, Consolas, monospace"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.35
    fontFeature: "tabular-nums"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "10px"
  2xl: "12px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  xl: "40px"
components:
  button-primary:
    backgroundColor: "{colors.pine-primary}"
    textColor: "{colors.pine-ink}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
  button-secondary:
    backgroundColor: "{colors.chalk-card}"
    textColor: "{colors.ink-pine}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
  input-default:
    backgroundColor: "{colors.chalk-card}"
    textColor: "{colors.ink-pine}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
    height: "40px"
  card-surface:
    backgroundColor: "{colors.chalk-card}"
    textColor: "{colors.ink-pine}"
    rounded: "{rounded.xl}"
    padding: "20px"
---

# Design System: Servigo

## System
- Genre: modern-minimal (phương án B đã chốt — **Xưởng Kỹ Thuật Tối Giản**)
- Modes: **Persuade** (`/` khách vãng lai, `/auth/*`) · **Operate** (Customer Dashboard, Map, Bookings, Chat, Provider Portal, Admin Portal)
- Axes: light-chalk/grotesk-sans/deep-pine · posture: restrained (accent xanh thông < 5–10% diện tích màn hình)
- Source of truth tokens: `marketplace_frontend/src/app/globals.css`

## Overview
**Creative North Star: "Xưởng Kỹ Thuật Tối Giản"**

Giao diện Servigo hướng tới cảm giác rõ ràng, chính xác và đáng tin cậy như sổ tay kỹ thuật của một đội thợ chuyên nghiệp. Mọi bề mặt, đường kẻ và màu sắc đều phục vụ việc đọc giá, xem khoảng cách, đối chiếu ảnh trước – sau và thao tác đặt lịch nhanh.

Hệ thống loại bỏ hoàn toàn các yếu tố "mùi AI" đã từng xuất hiện: gradient mesh mờ, quầng sáng `shadow-glow`, ma trận chấm tròn, vòng quỹ đạo xoay, thẻ nổi parallax, chữ in nghiêng đổi màu giữa tiêu đề `h1`, thẻ lồng thẻ và nhãn uppercase giãn chữ.

**Key Characteristics:**
- Xanh thông trầm (`#1A4D3E`) giữ nhận diện xanh Servigo nhưng bỏ hẳn sắc Emerald neon của Tailwind.
- Nền phấn ngà pha thông rất nhẹ (`#F5F7F5`), tách biệt rõ khỏi thẻ trắng (`#FFFFFF`) bằng viền mảnh `1px solid #D4DDD7`.
- Bộ font gốc gồm đúng 3 họ chữ (`Plus Jakarta Sans` cho UI/body, `Lora` normal/italic cho tiêu đề `font-serif`, `JetBrains Mono` chỉ dùng cho giá tiền, khoảng cách, thời lượng, đếm ngược, mã đơn).
- Góc bo gọn nhỏ (`6px` nút/input, `10px` thẻ, `12px` dialog) thay cho bo tròn mềm quá đà.

## Colors
Mọi màu trung tính đều pha sắc thông cực nhẹ để ăn khớp với màu chính, đạt tối thiểu WCAG AA (>= 4.5:1) trên cả Light và Dark mode.

### Primary
- **Deep Pine** (`#1A4D3E`, dark `#52AD89`): Nút hành động chính, mục điều hướng active, focus ring, giá niêm yết nổi bật.
- **Pine Hover** (`#123B2F`, dark `#6AC09E`): Trạng thái hover của nút chính.
- **Pine Soft** (`#E3ECE8`, dark `#1B332A`): Nền nhãn trạng thái thành công/đã xác minh và mục sidebar đang chọn.

### Tertiary
- **Burnt Amber** (`#B3671F`, dark `#EAA048`): Điểm tròn Waypoint trên logo `ServigoMark` và điểm nhấn phụ cực tiết chế (dưới 5% diện tích).

### Neutral (Light / Dark)
- **Chalk Ground** (`#F5F7F5` / `#111614`): Nền tổng thể trang.
- **Card Surface** (`#FFFFFF` / `#18201D`): Nền thẻ, header, sidebar, input.
- **Surface 2** (`#EBF0EC` / `#202B27`): Nền phụ, skeleton, hover hàng.
- **Pine Ink** (`#151C18` / `#EDF2EF`): Chữ chính.
- **Muted Pine** (`#505D56` / `#93A29B`): Chữ phụ, chú thích, icon trung tính.
- **Rule Border** (`#D4DDD7` / `#2B3833`): Đường viền thẻ và phân cách bảng.
- **Input Edge** (`#C5D0C9` / `#3A4A44`): Đường viền ô nhập liệu.
- **Deep Band** (`#172721` chữ `#F5F7F5` / `#1A2F27` chữ `#EDF2EF`): Dải nhấn tối duy nhất ở cuối trang Landing.

### Semantic
- **Warning** (`#8B4E0E` trên `#F6EAD8` / dark `#F2BA68` trên `#302412`): Chờ xác nhận, hết hạn thanh toán.
- **Info** (`#1D5570` trên `#E1EDF3` / dark `#85C3DE` trên `#142A34`): Đang thực hiện, trạng thái trung gian.
- **Destructive** (`#A12626` trên `#F8E2E2` / dark `#F09999` trên `#361C1C`): Lỗi, khiếu nại, hủy đơn.

**The No Stock Swatch Rule.** Không hardcode `#006948`, `#10B981`, `#ECFDF5`, `#F8FAFC`, `#0F172A`, `#64748B` hoặc màu Tailwind emerald/slate trong component; luôn dùng semantic tokens.

## Typography
**UI / Body Font:** `Plus Jakarta Sans`, tải qua `next/font/google` với subset `latin`, `vietnamese`, `display: "swap"`.
**Editorial / Heading Font (`font-serif`):** `Lora` (`normal`, `italic`), dùng cho tiêu đề mục/thẻ (`h2`, `h3`, `.font-headline-section`, `.font-headline-card`) và điểm nhấn italic trên Landing Page cùng các trang chức năng có `font-serif`.
**Numeric / Mono Font:** `JetBrains Mono` kèm `tabular-nums`, chỉ dùng cho giá tiền, khoảng cách, thời lượng, bộ đếm giữ chỗ, mã đơn hàng.

### Hierarchy
- **Display (Hero `h1`)**: 600, `clamp(2rem, 3.6vw, 3rem)`, line-height `1.1`, tracking `-0.025em`, một kiểu chữ một màu (không chèn cụm in nghiêng đổi màu).
- **Section Heading (`h2`)**: 600, `1.5rem–2rem`, line-height `1.2`, tracking `-0.02em`, `text-wrap: balance`.
- **Card Title (`h3`)**: 600, `1rem–1.125rem`, line-height `1.35`.
- **Body**: 400, `1rem` (16px trên văn bản đọc dài) hoặc `0.875rem` (14px trong UI vận hành), line-height `1.55`, measure `max-w-[65ch]`, `text-wrap: pretty`.
- **Label / Nav / Table Head**: 500–600, `0.75rem–0.875rem`, **sentence case**, không tracked-caps.

## Layout
- Container chính `max-w-7xl mx-auto px-4 sm:px-6 lg:px-8` (ở 1920px hai bên lề tự mở rộng, không phình lưới).
- `html, body { overflow-x: clip; }` — cấm tràn ngang ở mọi độ rộng `320px–1920px`.
- Landing (`Persuade`): bất đối xứng 7/5 ở Hero (nội dung + hồ sơ mẫu thật), lưới bảng kẻ mảnh cho 8 danh mục, bố cục 7/5 cho khu minh bạch ảnh trước–sau + tiêu chí/đồng hồ, workbench 2 cột cho dự toán, 3 cột thẻ dịch vụ, `<ol>` 3 bước, accordion danh sách đường kẻ mảnh, 1 band tối cuối trang.
- App (`Operate`): thanh tìm kiếm/lọc gom 1 hàng gọn, dải lọc danh mục thấp ngang, thẻ dịch vụ phẳng 1 tầng viền, bảng dữ liệu chỉ dùng đường kẻ ngang.

## Elevation & Depth
Thiết kế phẳng theo phân tầng sắc độ (`bg` → `card` → `surface-2`) và đường viền `1px solid var(--border)`.
- Không dùng `shadow-glow`, `shadow-xl`, `drop-shadow` hay bóng màu xanh.
- Chỉ popover/dropdown/dialog giữ lớp nâng tối thiểu để tách khỏi nội dung nền.

## Shapes
- Nút, ô nhập liệu, select, tab, badge: `6px` (`rounded-md`).
- Thẻ dịch vụ, panel dự toán, khung chứa công cụ: `10px` (`rounded-[10px]`).
- Dialog / modal: `12px` (`rounded-xl`).
- Không dùng `rounded-full` cho container, card hoặc dải lọc (chỉ giữ cho avatar tròn hoặc thanh tiến độ).

## Components
- **Buttons (`button.tsx`)**: chiều cao chuẩn `36px–44px`, `rounded-md`, 1 nút đặc `bg-primary` chính mỗi vùng hành động; nút phụ dùng `border-border bg-card`. Focus outline tức thì (`transition: none`).
- **Inputs (`input.tsx`)**: `rounded-md`, viền `border-input`, không đổi độ rộng viền khi focus.
- **Cards (`card.tsx`)**: `rounded-[10px] border border-border bg-card`, 1 lớp chứa duy nhất (không card lồng card).
- **StatusLabel (`status-label.tsx`)**: nhãn chữ + nền đồng sắc (`bg-success-subtle text-success`, `bg-warning-subtle text-warning`, `bg-destructive-subtle text-destructive`, `bg-muted text-muted-foreground`), **không dùng chấm tròn trang trí**.
- **BrandLogo (`brand-logo.tsx`)**: biểu tượng Waypoint-S dùng `fill-primary` + `fill-tertiary`, badge vai trò sentence case `rounded border border-border bg-muted`.
- **DashboardShell (`dashboard-shell.tsx`)**: sidebar `w-64` phẳng `bg-sidebar border-r border-sidebar-border`, mục active `bg-sidebar-accent text-sidebar-accent-foreground`, badge số lượng `rounded tabular-nums`.

## Do's and Don'ts
### Do:
- **Do** dùng semantic tokens cho mọi màu sắc và trạng thái.
- **Do** đặt `tabular-nums` + `font-mono` cho giá tiền, khoảng cách, thời lượng, đếm ngược và số lượng so sánh.
- **Do** giữ nhãn điều hướng, bảng, form, badge ở kiểu chữ sentence case.
- **Do** hỗ trợ `prefers-reduced-motion: reduce` và dừng bộ đếm/chuyển động khi người dùng yêu cầu.
- **Do** chỉ định thuộc tính transition cụ thể (`transition-colors`, `transition-transform`, `transition-opacity`).

### Don't:
- **Don't** dùng `transition-all`, animation `width`/`height`/`top`/`left`, hoặc hiệu ứng nảy/parallax/tilt 3D.
- **Don't** dùng eyebrow phía trên tiêu đề, cụm chữ in nghiêng đổi màu giữa `h1`, hay chữ hoa giãn rộng ở cỡ nhỏ (`<= 15px`).
- **Don't** nối metadata bằng dấu chấm giữa (`•`), gắn mũi tên dính trong nhãn nút (`→`), hay thêm chấm tròn trang trí cạnh chữ.
- **Don't** lồng thẻ viền bên trong thẻ viền hoặc tạo `mesh-gradient` / `dot-matrix` / `shadow-glow`.
- **Don't** tự bịa số liệu, đánh giá, hoặc tên đối tác giả.

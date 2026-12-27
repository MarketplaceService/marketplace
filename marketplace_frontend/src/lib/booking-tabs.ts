export const MY_REPORTS_HASH = "#my-reports";
export const MY_REPORTS_URL = `/bookings${MY_REPORTS_HASH}`;

// Đổi tab trong cùng trang bằng hash để cả nút Quay lại và chuông thông báo
// đều cập nhật giao diện mà không tải lại danh sách đơn.
export function selectBookingsTab(tab: "orders" | "reports") {
  window.location.hash = tab === "reports" ? MY_REPORTS_HASH : "";
}

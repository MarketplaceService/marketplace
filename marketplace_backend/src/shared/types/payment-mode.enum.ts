/**
 * Chế độ cổng thanh toán, khớp kiểu payment_mode_enum và biến PAYMENT_MODE.
 * DEMO giả lập kết quả ở backend, không gọi PayOS. PAYOS_LIVE tạo link PayOS thật (tiền thật).
 */
export enum PaymentMode {
  DEMO = 'DEMO',
  PAYOS_LIVE = 'PAYOS_LIVE',
}

/**
 * Khớp kiểu refund_request_status_enum. Hoàn tiền trong đồ án chỉ là quyết định mô phỏng:
 * approved_simulated nghĩa là đã chấp thuận trong hệ thống, không có tiền nào được chuyển.
 */
export enum RefundRequestStatus {
  REQUESTED = 'requested',
  REJECTED = 'rejected',
  APPROVED_SIMULATED = 'approved_simulated',
}

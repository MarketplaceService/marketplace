import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

const messages: Record<string, string> = {
  'errors.common.userNotFound': 'Không tìm thấy người dùng',
  'errors.auth.verificationFailed': 'Token xác minh không hợp lệ',
  'errors.auth.tokenExpired': 'Token xác minh đã hết hạn',
  'errors.auth.emailMismatch': 'Email không khớp với token xác minh',
  'errors.address.notFound': 'Không tìm thấy địa chỉ',
  'errors.address.defaultConflict':
    'Địa chỉ mặc định vừa được thay đổi, vui lòng thử lại',
  'errors.user.invalidAvatar': 'Ảnh đại diện phải là file JPG hoặc PNG',
  'errors.user.activeBookingConflict':
    'Không thể xóa tài khoản khi vẫn còn đơn đặt lịch đã xác nhận hoặc đang thực hiện',
  'errors.storage.uploadFailed': 'Không thể tải ảnh lên, vui lòng thử lại sau',
  'errors.storage.signFailed': 'Không thể tải ảnh, vui lòng thử lại sau',
  'errors.provider.profileNotFound':
    'Không tìm thấy hồ sơ nhà cung cấp của bạn',
  'errors.provider.notFound': 'Không tìm thấy nhà cung cấp',
  'errors.provider.invalidDocument':
    'Tài liệu phải là file JPG, PNG, WebP hoặc PDF và tối đa 2MB',
  'errors.provider.serviceTitleRequired': 'Vui lòng nhập tên cho mọi dịch vụ',
  'errors.provider.duplicateServiceTitle': 'Hai dịch vụ không được trùng tên',
  'errors.provider.invalidDocumentUrl':
    'Đường dẫn tài liệu không hợp lệ hoặc chưa được tải lên hệ thống',
  'errors.schedule.invalidTimeRange': 'Giờ kết thúc phải sau giờ bắt đầu',
  'errors.schedule.overlap':
    'Các ca làm việc trong cùng một ngày không được chồng lên nhau',
  'errors.schedule.notFound': 'Không tìm thấy ca làm việc',
  'errors.timeOff.invalidRange':
    'Thời điểm kết thúc nghỉ phải sau thời điểm bắt đầu',
  'errors.timeOff.ended': 'Khoảng nghỉ này đã kết thúc',
  'errors.timeOff.notFound': 'Không tìm thấy khoảng nghỉ',
  'errors.timeOff.bookingConflict':
    'Khoảng nghỉ trùng với đơn đặt lịch đang chờ hoặc đã xác nhận, vui lòng xử lý đơn trước',
  'errors.slots.invalidDate': 'Ngày không hợp lệ',
  'errors.slots.pastDate': 'Không thể xem lịch của ngày đã qua',
  'errors.slots.outOfRange': 'Chỉ xem được lịch trong 30 ngày tới',
  'errors.geocoding.notConfigured': 'Chưa cấu hình dịch vụ tìm địa chỉ',
  'errors.geocoding.upstreamFailed':
    'Dịch vụ tìm địa chỉ đang gặp lỗi, vui lòng thử lại sau',
  'errors.booking.notFound': 'Không tìm thấy đơn đặt lịch',
  'errors.booking.forbidden':
    'Bạn không có quyền thực hiện thao tác này trên đơn đặt lịch',
  'errors.booking.serviceInactive':
    'Dịch vụ hiện không khả dụng hoặc chưa được kích hoạt',
  'errors.booking.providerOffline':
    'Thợ hiện đang tạm nghỉ nhận việc, vui lòng chọn thợ khác hoặc thử lại sau',
  'errors.booking.selfBooking':
    'Bạn không thể tự đặt lịch cho dịch vụ của chính mình',
  'errors.booking.outOfServiceArea':
    'Địa chỉ bạn chọn nằm ngoài phạm vi phục vụ của thợ',
  'errors.booking.slotUnavailable':
    'Khung giờ đã chọn không còn trống hoặc nằm ngoài lịch làm việc của thợ',
  'errors.booking.slotConflict':
    'Khung giờ này vừa được đặt, vui lòng chọn khung giờ khác',
  'errors.booking.invalidTransition':
    'Không thể chuyển trạng thái đơn đặt lịch ở bước hiện tại',
  'errors.booking.missingInspectionImages':
    'Thợ chưa tải đủ ảnh nghiệm thu Trước và Sau khi sửa nên chưa thể hoàn tất đơn',
  'errors.booking.cannotCancelInProgress':
    'Không thể hủy đơn khi thợ đang thực hiện công việc',
  'errors.booking.invalidImage':
    'Ảnh tải lên phải là định dạng JPG, PNG hoặc WebP và tối đa 5MB',
  'errors.booking.invalidImageUrl':
    'Đường dẫn ảnh không hợp lệ hoặc chưa được tải lên hệ thống',
  'errors.booking.tooManyInitialImages':
    'Chỉ được tải tối đa 3 ảnh hiện trạng ban đầu',
  'errors.booking.reasonRequired': 'Vui lòng nhập lý do thực hiện thao tác này',
  'errors.booking.addressNotFound':
    'Không tìm thấy địa chỉ hoặc địa chỉ không thuộc tài khoản của bạn',
  'errors.booking.invalidScheduleTime':
    'Thời gian hẹn đặt lịch không hợp lệ hoặc đã qua',
  'errors.booking.deadlinePassed':
    'Đã quá thời hạn của bước này. Hệ thống đang cập nhật kết quả của đơn',
  'errors.booking.underReview':
    'Đơn đang chờ quản trị viên xác minh hoặc xử lý khiếu nại nên chưa thể hủy',
  'errors.booking.photosNotDue':
    'Chỉ xác nhận hoàn tất khi thiếu ảnh sau hạn làm dự kiến. Hãy chờ thợ nộp biên bản',
  'errors.booking.amountChanged':
    'Số tiền của đơn vừa thay đổi. Hãy tải lại và kiểm tra trước khi xác nhận',
  'errors.booking.noCashDue': 'Đơn không có khoản thu trực tiếp cần xác nhận',
  'errors.booking.workReportNotAllowed':
    'Chỉ báo hoặc phản hồi việc thợ đang làm từ giờ hẹn tới khi có biên bản nghiệm thu',
  'errors.booking.inspectionLocked':
    'Biên bản đã bị khóa vì sửa quá số lần cho phép. Quản trị viên đang xác minh hoặc đã xác minh xong',
  'errors.case.notFound': 'Không tìm thấy hồ sơ xác minh',
  'errors.case.closed': 'Hồ sơ xác minh này đã được xử lý',
  'errors.case.stillBlocked':
    'Tiền của đơn vẫn chưa rõ nên chưa thể tiếp tục. Hãy đối chiếu tiền, chuyển sang trả trực tiếp hoặc đóng đơn',
  'errors.case.actionNotAllowed':
    'Cách xử lý này không áp dụng cho trạng thái hiện tại của đơn',
  'errors.settlement.notDue': 'Đơn chưa tới hạn tự quyết toán',
  'errors.settlement.underReview':
    'Đơn đang có khiếu nại hoặc hồ sơ xác minh nên chưa thể quyết toán',
  'errors.payment.notFound': 'Không tìm thấy giao dịch thanh toán',
  'errors.payment.forbidden':
    'Bạn không có quyền thực hiện thao tác này trên giao dịch thanh toán',
  'errors.payment.methodUnsupported':
    'Phương thức thanh toán này chưa được hỗ trợ',
  'errors.payment.payosNotConfigured':
    'Chưa cấu hình PayOS: PAYMENT_MODE=PAYOS_LIVE cần PAYOS_CLIENT_ID, PAYOS_API_KEY và PAYOS_CHECKSUM_KEY',
  'errors.payment.gatewayFailed':
    'Cổng thanh toán PayOS đang gặp lỗi, vui lòng thử lại sau',
  'errors.payment.invalidWebhook': 'Dữ liệu webhook không hợp lệ',
  'errors.payment.invalidSignature': 'Chữ ký webhook không hợp lệ',
  'errors.payment.bookingClosed':
    'Đơn đặt lịch đã kết thúc nên không thể thanh toán',
  'errors.payment.alreadyPaid': 'Đơn đặt lịch này đã được thanh toán',
  'errors.payment.processing':
    'Giao dịch đang được ngân hàng xử lý, vui lòng đợi trong giây lát',
  'errors.payment.unpaid':
    'Đơn chưa được thanh toán. Hãy thanh toán online hoặc đổi sang tiền mặt trước khi nghiệm thu',
  'errors.payment.bookingNotConfirmed':
    'Thợ chưa xác nhận đơn. Bạn chỉ thanh toán hoặc đổi phương thức sau khi thợ nhận đơn',
  'errors.payment.prepaidRequired':
    'Khách chưa thanh toán đơn trả trước này nên chưa thể bắt đầu làm',
  'errors.payment.reconcilePending':
    'Chưa xác minh được link PayOS trước đó. Vui lòng thử lại sau ít phút',
  'errors.payment.demoDisabled':
    'Máy chủ không chạy chế độ DEMO nên không mô phỏng được thanh toán',
  'errors.payment.demoOnly':
    'Chỉ giao dịch online ở chế độ DEMO mới được mô phỏng kết quả',
  'errors.wallet.noHold':
    'Không tìm thấy khoản giữ hoa hồng của đơn. Vui lòng kiểm tra lại giao dịch.',
  'errors.wallet.missing': 'Không tìm thấy ví hoặc giao dịch của bạn',
  'errors.wallet.duplicate': 'Mã yêu cầu đã được sử dụng',
  'errors.wallet.withdraw': 'Số tiền rút vượt số dư khả dụng',
  'errors.wallet.repay':
    'Số tiền trả phải lớn hơn 0 và không vượt dư nợ hiện tại',
  'errors.wallet.pending':
    'Bạn đã có yêu cầu trả nợ đang chờ. Hãy kiểm tra giao dịch trước.',
  'errors.wallet.gateway':
    'Chưa xác nhận được giao dịch trả nợ. Hãy kiểm tra lại trong Ví.',
  'errors.wallet.demo': 'Chỉ có thể mô phỏng trong chế độ DEMO',
  'errors.wallet.codUnavailable':
    'Thợ này hiện chưa hỗ trợ thanh toán trực tiếp cho đơn này. Vui lòng chọn PayOS hoặc đổi Thợ.',
  'errors.wallet.insufficient':
    'Số dư và hạn mức không đủ. Hãy trả nợ hoặc nhận đơn PayOS.',
  'errors.payment.notPayable': 'Giao dịch này không còn chờ thanh toán',
  'errors.payment.checkoutExpired':
    'Phiên thanh toán đã hết hạn, hãy tạo lần thanh toán mới',
  'errors.refund.notFound': 'Không tìm thấy yêu cầu hoàn tiền',
  'errors.refund.forbidden':
    'Bạn không có quyền thực hiện thao tác này với yêu cầu hoàn tiền',
  'errors.refund.bookingNotEligible':
    'Chỉ gửi yêu cầu hoàn tiền khi đơn đã hoàn tất hoặc đã bị hủy',
  'errors.refund.noPaidPayment':
    'Đơn không có khoản thanh toán online đã thu để hoàn (đơn tiền mặt trả trực tiếp cho thợ)',
  'errors.refund.repeated':
    'Yêu cầu hoàn tiền với lý do này đã bị từ chối. Hãy nêu căn cứ mới nếu muốn gửi lại',
  'errors.refund.alreadyOpen':
    'Đơn đã có một yêu cầu hoàn tiền đang chờ xét duyệt',
  'errors.refund.alreadyReviewed': 'Yêu cầu hoàn tiền này đã được xét duyệt',
  'errors.refund.settlementRecorded':
    'Đơn đã được ghi nhận quyết toán cho thợ. Hoàn tiền sau quyết toán nằm ngoài phạm vi demo, admin cần xử lý riêng',
  'errors.settlement.bookingNotCompleted': 'Chỉ quyết toán đơn đã hoàn tất',
  'errors.settlement.noPaidPayment':
    'Đơn không có khoản thanh toán online đã thu để quyết toán',
  'errors.settlement.refundOpen':
    'Đơn đang có yêu cầu hoàn tiền chưa giải quyết hoặc đã được chấp thuận',
  'errors.settlement.alreadyRecorded': 'Đơn này đã được ghi nhận quyết toán',
  'errors.review.forbidden':
    'Chỉ khách hàng sở hữu đơn đặt lịch mới có quyền đánh giá',
  'errors.review.bookingNotCompleted':
    'Chỉ có thể đánh giá sau khi đơn đặt lịch đã hoàn thành',
  'errors.review.alreadyReviewed': 'Đơn đặt lịch này đã được đánh giá trước đó',
  'errors.review.notFound': 'Không tìm thấy đánh giá để chỉnh sửa',
  'errors.review.invalidRating': 'Điểm đánh giá phải từ 1 đến 5 sao',
  'errors.chat.invalidCreatePayload':
    'Vui lòng cung cấp mã đơn đặt lịch hoặc người nhận để bắt đầu trò chuyện',
  'errors.chat.selfConversation':
    'Bạn không thể tự tạo cuộc trò chuyện với chính mình',
  'errors.chat.recipientNotFound': 'Không tìm thấy người nhận hợp lệ',
  'errors.chat.conversationNotFound': 'Không tìm thấy cuộc trò chuyện',
  'errors.chat.forbidden': 'Bạn không có quyền truy cập cuộc trò chuyện này',
  'errors.chat.invalidContent':
    'Nội dung tin nhắn không được để trống và tối đa 2.000 ký tự',
  'errors.chat.systemMessageForbidden':
    'Không được phép gửi tin nhắn hệ thống từ phía người dùng',
  'errors.chat.invalidCursor': 'Con trỏ phân trang tin nhắn không hợp lệ',
  'errors.chat.invalidImage':
    'Ảnh gửi trong tin nhắn phải là định dạng JPG, PNG hoặc WebP và tối đa 5MB',
  'errors.notification.notFound': 'Không tìm thấy thông báo',
  'errors.notification.forbidden': 'Bạn không có quyền truy cập thông báo này',
  'errors.report.notFound': 'Không tìm thấy báo cáo hoặc khiếu nại',
  'errors.report.forbidden': 'Bạn không có quyền truy cập báo cáo này',
  'errors.report.targetRequired':
    'Vui lòng chọn đơn đặt lịch hoặc nhà cung cấp cần báo cáo',
  'errors.report.providerMismatch':
    'Nhà cung cấp được báo cáo không khớp với đơn đặt lịch đã chọn',
  'errors.report.selfReport': 'Bạn không thể tự gửi báo cáo về chính mình',
  'errors.report.alreadyOpen':
    'Đơn này đang có khiếu nại chờ xử lý. Vui lòng đợi kết quả trước khi gửi khiếu nại mới',
  'errors.report.repeated':
    'Khiếu nại với nội dung này đã bị từ chối. Hãy bổ sung căn cứ mới nếu muốn gửi lại',
  'errors.report.alreadyClaimed':
    'Báo cáo này đã được quản trị viên khác tiếp nhận hoặc đã đóng',
  'errors.report.alreadyClosed': 'Báo cáo này đã được xử lý và đóng trước đó',
  'errors.report.noteRequired':
    'Vui lòng nhập ghi chú kết luận xử lý trước khi xác nhận',
  'errors.report.bookingRequiredForRefund':
    'Chỉ áp dụng hủy đơn & hoàn tiền cho khiếu nại gắn với đơn đặt lịch',
  'errors.report.bookingNotRefundable':
    'Đơn đặt lịch hiện không ở trạng thái có thể hủy và hoàn tiền qua phân xử tranh chấp',
  'errors.commission.invalidRate':
    'Tỷ lệ hoa hồng phải nằm trong khoảng từ 0% đến 30%',
  'errors.commission.reasonRequired':
    'Vui lòng nhập lý do thay đổi chính sách hoa hồng',
  'errors.commission.invalidEffectiveAt': 'Thời điểm hiệu lực không hợp lệ',
  'errors.commission.noticePeriodTooShort':
    'Chính sách hoa hồng mới chỉ có hiệu lực sau ít nhất 7 ngày kể từ lúc công bố',
  'errors.admin.invalidDateRange':
    'Khoảng thời gian lọc không hợp lệ (ngày bắt đầu phải trước hoặc bằng ngày kết thúc)',
  'errors.health.databaseDown': 'Server chưa kết nối được database',
};

export function translateApiMessage(key: string) {
  return messages[key] ?? key;
}

export function apiBadRequest(key: string): never {
  throw new BadRequestException(translateApiMessage(key));
}

export function apiForbidden(key: string): never {
  throw new ForbiddenException(translateApiMessage(key));
}

export function apiNotFound(key: string): never {
  throw new NotFoundException(translateApiMessage(key));
}

export function apiBadGateway(key: string): never {
  throw new BadGatewayException(translateApiMessage(key));
}

export function apiConflict(key: string, detail?: string): never {
  const message = translateApiMessage(key);
  throw new ConflictException(detail ? `${message} (${detail})` : message);
}

export function apiServiceUnavailable(key: string): never {
  throw new ServiceUnavailableException(translateApiMessage(key));
}

// Đặt URL webhook cho kênh PayOS có khóa trong .env.dev:
//   pnpm payos:confirm-webhook https://<tên>.ngrok-free.app/api/v1/payments/payos/webhook
//
// PayOS gửi thử một payload mẫu (orderCode 123) tới URL này và chỉ chấp nhận khi URL trả mã 2xx,
// nên backend phải đang chạy và URL phải truy cập được từ Internet (ví dụ qua ngrok).
// Mỗi kênh chỉ có một webhook URL: lệnh này thay URL cũ của kênh nếu đã có.
// Dùng SDK chính thức @payos/node. Script không in khóa, số tài khoản hay tên chủ tài khoản ra màn hình.

import payosPackage from '@payos/node';

const { PayOS } = payosPackage;

function fail(message) {
  console.error(message);
  process.exit(1);
}

const webhookUrl = process.argv[2]?.trim();
if (!webhookUrl) {
  fail(
    'Thiếu URL. Ví dụ: pnpm payos:confirm-webhook https://<tên>.ngrok-free.app/api/v1/payments/payos/webhook',
  );
}

let parsed;
try {
  parsed = new URL(webhookUrl);
} catch {
  fail(`URL không hợp lệ: ${webhookUrl}`);
}
if (parsed.protocol !== 'https:') {
  fail('PayOS chỉ gửi webhook tới URL https');
}

const clientId = process.env.PAYOS_CLIENT_ID?.trim();
const apiKey = process.env.PAYOS_API_KEY?.trim();
const checksumKey = process.env.PAYOS_CHECKSUM_KEY?.trim();
if (!clientId || !apiKey || !checksumKey) {
  fail('Thiếu PAYOS_CLIENT_ID, PAYOS_API_KEY hoặc PAYOS_CHECKSUM_KEY trong .env.dev');
}

const client = new PayOS({
  clientId,
  apiKey,
  checksumKey,
  timeout: 30_000,
  maxRetries: 0,
  logLevel: 'off',
});

try {
  const result = await client.webhooks.confirm(webhookUrl);
  console.log(`Đã đặt webhook cho kênh PayOS: ${result?.webhookUrl ?? webhookUrl}`);
} catch (error) {
  fail(
    `PayOS không chấp nhận URL: ${error instanceof Error ? error.message : String(error)}`,
  );
}

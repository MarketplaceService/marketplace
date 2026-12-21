import api from "@/lib/axios";
import type { PaymentMode } from "@/types/booking.types";

export const entryNames = {
  settlement: "Quyết toán PayOS",
  hold: "Giữ hoa hồng COD",
  release: "Giải phóng khoản giữ",
  charge: "Ghi nhận hoa hồng COD",
  refund: "Hoàn hoa hồng COD",
  offset: "Trừ nợ từ quyết toán",
  repayment: "Trả nợ qua PayOS",
  withdrawal: "Rút tiền mô phỏng",
};
type Funds = { balance: number; held: number; reserved: number; debt: number };
type Entry = {
  id: string;
  kind: keyof typeof entryNames;
  amount: number;
  createdAt: string;
  bookingCode: string | null;
  before: Funds;
  after: Funds;
  codCollected: number;
};
export type Repayment = {
  id: string;
  mode: PaymentMode;
  amount: number;
  expiresAt: string;
  checkoutUrl: string | null;
  status: "pending" | "paid" | "closed" | "review";
  applied: number;
  received: number;
};
export type Wallet = Funds & {
  available: number;
  remaining: number;
  limit: number;
  mode: PaymentMode;
  holds: { bookingId: string; bookingCode: string; cash: number; credit: number }[];
  requests: Repayment[];
  entries: Entry[];
  total: number;
  pageSize: number;
  hasNext: boolean;
};
type Directory = {
  providers: (Funds & { id: string; name: string })[];
  totals: { debt: number; cod: number; payos: number; settled: number };
  hasNext: boolean;
};
export type WalletAction =
  | { action: "withdrawals" | "repayments"; amount: number; requestId: string }
  | { action: "sync" | "demo"; id: string; outcome?: "success" | "cancel" };

export const walletServices = {
  async details(
    providerId: string | undefined,
    params: { kind?: string; month?: string; page: number; bookingCode?: string },
  ) {
    const path = providerId ? `/admin/provider-wallets/${providerId}` : "/provider/wallet/ledger";
    return (await api.get<Wallet>(path, { params })).data;
  },
  async directory(params: { search: string; debt: boolean; page: number }) {
    return (await api.get<Directory>("/admin/provider-wallets", { params })).data;
  },
  async submit(input: WalletAction) {
    if ("id" in input) {
      return (
        await api.post<Repayment>(`/provider/wallet/repayments/${input.id}/${input.action}`, {
          outcome: input.outcome,
        })
      ).data;
    }
    const body = { amount: input.amount, requestId: input.requestId };
    if (input.action === "withdrawals") {
      await api.post("/provider/wallet/withdrawals", body);
      return null;
    }
    return (await api.post<Repayment>("/provider/wallet/repayments", body)).data;
  },
};

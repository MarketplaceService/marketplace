import api from "@/lib/axios";
import type {
  AdminCommissionHistoryResponse,
  CommissionPolicyItem,
  CommissionPolicyOverview,
  PublishCommissionPolicyPayload,
} from "@/types/admin.types";

export const commissionServices = {
  async getAdminHistory(params: {
    page?: number;
    limit?: number;
  }): Promise<AdminCommissionHistoryResponse> {
    const res = await api.get("/admin/commission-policies", { params });
    return res.data;
  },

  async publishPolicy(
    payload: PublishCommissionPolicyPayload,
  ): Promise<CommissionPolicyItem> {
    const res = await api.post("/admin/commission-policies", payload);
    return res.data;
  },

  async getProviderOverview(): Promise<CommissionPolicyOverview> {
    const res = await api.get("/provider/commission-policy");
    return res.data;
  },
};

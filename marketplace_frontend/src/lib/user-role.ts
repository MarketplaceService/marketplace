const ROLE_LABELS: Record<string, string> = {
  admin: "Quản trị viên",
  customer: "Khách",
  provider: "Thợ",
};

export function roleLabel(role: string): string {
  return ROLE_LABELS[role] ?? role;
}

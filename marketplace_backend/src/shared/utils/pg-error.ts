/** Mã lỗi Postgres (ví dụ 23505 unique_violation, 23P01 exclusion_violation) từ lỗi của TypeORM */
export function getPgDriverErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const err = error as { code?: unknown; driverError?: { code?: unknown } };
  if (typeof err.driverError?.code === 'string') return err.driverError.code;
  if (typeof err.code === 'string') return err.code;
  return undefined;
}

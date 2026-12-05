/** Drizzle wraps driver errors, so the Postgres SQLSTATE sits on the error or its cause. */
export function hasPgCode(error: unknown, code: "23503" | "23505"): boolean {
  const e = error as { code?: unknown; cause?: { code?: unknown } } | null;

  return e?.code === code || e?.cause?.code === code;
}

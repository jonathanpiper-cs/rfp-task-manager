/** Supabase nested selects sometimes return an object or a single-element array. */
export function embedOne<T extends Record<string, unknown>>(row: unknown): T | null {
  if (!row) return null;
  if (Array.isArray(row)) return (row[0] as T | undefined) ?? null;
  return row as T;
}

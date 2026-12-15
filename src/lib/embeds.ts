/**
 * PostgREST to-one embeds come back as a single object, but the JS client
 * types them as `T | T[] | null` depending on FK inference. Normalizes both.
 */
export const embedOne = <T,>(value: T | T[] | null | undefined): T | null => {
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}

export function selectQuotes(
  data: Record<string, { high?: number; low?: number }> | undefined,
): Record<string, { high: number | null; low: number | null }>;

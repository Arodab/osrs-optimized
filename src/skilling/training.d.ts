export function catalog(skill: string, boats: unknown[], protection?: string): Array<{
  id: string;
  name: string;
  rate: number;
  level?: number;
  [key: string]: unknown;
}>;
export function evaluateMethod(
  method: Record<string, unknown>,
  skill: string,
  settings: number[],
  quotes: Record<string, { high: number | null; low: number | null }> | null,
  plan: Record<string, unknown>,
): {
  id: string;
  name: string;
  rate: number;
  netPerXp: number | null;
  wikiPriced?: boolean;
};

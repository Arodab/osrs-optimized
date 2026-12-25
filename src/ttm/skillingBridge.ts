import sheets from '../skilling/sheets.json';
import { selectQuotes } from '../skilling/quote-snapshot.js';
import { catalog, evaluateMethod } from '../skilling/training.js';
import type { SkillId, SkillMethodPreset } from './types';

export type SkillingQuotes = Record<string, { high: number | null; low: number | null }>;

export interface SkillingMethodOption extends SkillMethodPreset {
  source: 'skilling';
  wikiPriced: boolean;
}

const SKILL_TO_SKILLING_KEY: Partial<Record<SkillId, 'cons' | 'craft' | 'farming' | 'herblore' | 'prayer' | 'rc'>> = {
  construction: 'cons',
  crafting: 'craft',
  farming: 'farming',
  herblore: 'herblore',
  prayer: 'prayer',
  runecraft: 'rc',
};

export function hasSkillingMethods(skillId: SkillId): boolean {
  return Boolean(SKILL_TO_SKILLING_KEY[skillId]);
}

export async function fetchSkillingQuotes(): Promise<{
  quotes: SkillingQuotes;
  fetchedAt: string | null;
}> {
  const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  const urls = isLocal
    ? [`${import.meta.env.BASE_URL}skilling-api/prices`, `${import.meta.env.BASE_URL}prices.json`]
    : [`${import.meta.env.BASE_URL}prices.json`, 'https://osrs-skilling-methods.profoundbadge64.chatgpt.site/api/prices'];

  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const json = (await res.json()) as {
        fetchedAt?: string;
        data?: Record<string, { high?: number; low?: number }>;
      } & Record<string, { high?: number; low?: number }>;
      const rawData = json.data ?? json;
      const quotes = selectQuotes(rawData);
      if (Object.keys(quotes).length > 0) {
        return { quotes, fetchedAt: typeof json.fetchedAt === 'string' ? json.fetchedAt : null };
      }
    } catch {
      // try next URL
    }
  }
  return { quotes: {}, fetchedAt: null };
}

export function getSkillingMethodOptions(
  skillId: SkillId,
  quotes: SkillingQuotes | null,
  tradeSpeed: 'instant' | 'slow' = 'instant',
): SkillingMethodOption[] {
  const key = SKILL_TO_SKILLING_KEY[skillId];
  if (!key) return [];

  try {
    const sheetData = (sheets as Record<string, { settings?: number[] }>)[key];
    const settings = sheetData?.settings ?? [0, 13_034_431, 5_000_000];
    const methods = catalog(key, []);
    const plan = {
      remaining: 1_000_000,
      gp: 5_000_000,
      valid: true,
      agility: 99,
      skillLevel: 99,
      trade: { buy: tradeSpeed, sell: tradeSpeed },
      protection: 'payment',
      bottomlessBucket: true,
    };

    const out: SkillingMethodOption[] = [];
    for (const m of methods) {
      const ev = evaluateMethod(m, key, settings, quotes, plan);
      const xpPerHour = Number.isFinite(ev.rate) && ev.rate > 0 ? Math.round(ev.rate) : 0;
      const gpPerXp =
        ev.netPerXp !== null && Number.isFinite(ev.netPerXp)
          ? Number(ev.netPerXp.toFixed(2))
          : 0;
      if (xpPerHour <= 0) continue;

      out.push({
        id: `sm:${key}:${m.id}`,
        name: ev.name,
        xpPerHour,
        gpPerXp,
        zeroTime: skillId === 'farming',
        source: 'skilling',
        wikiPriced: Boolean(ev.wikiPriced),
      });
    }
    return out;
  } catch {
    return [];
  }
}

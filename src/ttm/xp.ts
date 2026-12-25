export const LEVEL_99_XP = 13_034_431;
export const MAX_SKILL_XP = 200_000_000;

const XP_TABLE: number[] = (() => {
  const table = [0, 0];
  let points = 0;
  for (let lvl = 1; lvl < 126; lvl++) {
    points += Math.floor(lvl + 300 * Math.pow(2, lvl / 7));
    table.push(Math.floor(points / 4));
  }
  return table;
})();

export function getVirtualLevelForXp(xp: number): number {
  const safeXp = Math.max(0, Math.min(MAX_SKILL_XP, xp));
  for (let lvl = 126; lvl >= 1; lvl--) {
    if (safeXp >= XP_TABLE[lvl]) return lvl;
  }
  return 1;
}

export function getLevelForXp(xp: number): number {
  return Math.min(99, getVirtualLevelForXp(xp));
}

export function formatNumber(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

export function formatCompactXp(xp: number): string {
  const abs = Math.abs(xp);
  const sign = xp < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1)}K`;
  return `${sign}${Math.round(abs)}`;
}

export function formatGp(gp: number, showPlus = true): string {
  const abs = Math.abs(gp);
  const sign = gp < 0 ? '-' : gp > 0 && showPlus ? '+' : '';
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(2)}B gp`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)}M gp`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1)}K gp`;
  return `${sign}${Math.round(abs)} gp`;
}

export function formatHours(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return '0.0h';
  if (hours >= 1000) return `${hours.toLocaleString('en-US', { maximumFractionDigits: 1 })}h`;
  return `${hours.toFixed(1)}h`;
}

export function parseShorthandNumber(raw: string): number | null {
  const cleaned = raw.trim().toLowerCase().replace(/,/g, '').replace(/\s+/g, '');
  if (!cleaned) return null;
  const match = /^([+-]?\d*\.?\d+)([kmb])?$/.exec(cleaned);
  if (!match) return null;
  const base = Number(match[1]);
  if (!Number.isFinite(base)) return null;
  const suffix = match[2];
  const mult = suffix === 'k' ? 1_000 : suffix === 'm' ? 1_000_000 : suffix === 'b' ? 1_000_000_000 : 1;
  return base * mult;
}

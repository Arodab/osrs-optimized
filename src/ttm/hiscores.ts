import { SKILLS } from './skills';
import type { HiscoreMode, SkillId } from './types';
import { MAX_SKILL_XP } from './xp';

export function parseHiscoresLite(raw: string): Partial<Record<SkillId, number>> {
  const lines = raw
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const parsed: Partial<Record<SkillId, number>> = {};

  for (const skill of SKILLS) {
    const line = lines[skill.hiscoreIndex];
    if (!line) continue;
    const parts = line.split(',');
    if (parts.length < 3) continue;
    const xp = Number(parts[2]);
    if (Number.isFinite(xp) && xp >= 0) {
      parsed[skill.id] = Math.min(MAX_SKILL_XP, Math.round(xp));
    } else if (skill.id === 'hitpoints') {
      parsed[skill.id] = 1154;
    } else {
      parsed[skill.id] = 0;
    }
  }

  return parsed;
}

const HISCORE_SEGMENT: Record<HiscoreMode, string> = {
  normal: 'm=hiscore_oldschool',
  ironman: 'm=hiscore_oldschool_ironman',
  hardcore: 'm=hiscore_oldschool_hardcore_ironman',
  ultimate: 'm=hiscore_oldschool_ultimate',
};

export async function fetchPlayerHiscores(
  player: string,
  mode: HiscoreMode,
): Promise<Partial<Record<SkillId, number>>> {
  const trimmed = player.trim();
  if (!trimmed) throw new Error('Enter a valid RSN.');

  const segment = HISCORE_SEGMENT[mode] ?? 'm=hiscore_oldschool';
  const remotePath = `${segment}/index_lite.ws?player=${encodeURIComponent(trimmed)}`;
  const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1';

  const url = isLocal
    ? `${import.meta.env.BASE_URL}hiscores-api/${remotePath}`
    : `https://api.allorigins.win/raw?url=${encodeURIComponent(`https://secure.runescape.com/${remotePath}`)}`;

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(
      res.status === 404
        ? `Player "${trimmed}" not found on OSRS Hiscores.`
        : `OSRS Hiscores error (HTTP ${res.status}).`,
    );
  }

  const text = await res.text();
  if (!text.includes(',')) {
    throw new Error(`Player "${trimmed}" not found on OSRS Hiscores.`);
  }
  return parseHiscoresLite(text);
}

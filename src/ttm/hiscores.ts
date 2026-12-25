import { SKILLS } from './skills';
import type { HiscoreMode, SkillId } from './types';
import { MAX_SKILL_XP } from './xp';

interface WomSkillEntry {
  experience: number;
  level: number;
}

interface WomPlayerResponse {
  displayName?: string;
  latestSnapshot?: {
    data?: {
      skills?: Record<string, WomSkillEntry>;
    };
  };
}

export async function fetchPlayerHiscores(
  player: string,
  _mode: HiscoreMode,
): Promise<Partial<Record<SkillId, number>>> {
  const trimmed = player.trim();
  if (!trimmed) throw new Error('Enter a valid RSN.');

  const endpoint = `https://api.wiseoldman.net/v2/players/${encodeURIComponent(trimmed)}`;
  let res = await fetch(endpoint);

  // If player is not yet tracked on Wise Old Man, trigger an update/import from OSRS Hiscores
  if (res.status === 404) {
    res = await fetch(endpoint, { method: 'POST' });
  }

  if (!res.ok) {
    let msg = `Player "${trimmed}" not found on OSRS Hiscores (HTTP ${res.status}).`;
    try {
      const errBody = (await res.json()) as { message?: string };
      if (errBody?.message) msg = errBody.message;
    } catch {
      // ignore json parse errors
    }
    throw new Error(msg);
  }

  const data = (await res.json()) as WomPlayerResponse;
  const skills = data.latestSnapshot?.data?.skills;
  if (!skills) {
    throw new Error(`No Hiscores snapshot found for "${trimmed}".`);
  }

  const parsed: Partial<Record<SkillId, number>> = {};
  for (const skill of SKILLS) {
    const womKey = skill.id === 'runecraft' ? 'runecrafting' : skill.id;
    const entry = skills[womKey];
    if (entry && Number.isFinite(entry.experience) && entry.experience >= 0) {
      parsed[skill.id] = Math.min(MAX_SKILL_XP, Math.round(entry.experience));
    } else if (skill.id === 'hitpoints') {
      parsed[skill.id] = 1154;
    } else {
      parsed[skill.id] = 0;
    }
  }

  return parsed;
}

import { SKILLS } from './skills';
import type { SkillCalculation, SkillId, SkillUserState } from './types';
import { getLevelForXp, getVirtualLevelForXp, LEVEL_99_XP, MAX_SKILL_XP } from './xp';

export interface TotalsSummary {
  totalCurrentXp: number;
  totalMaxTargetXp: number;
  total200mTargetXp: number;
  totalRemainingToMaxXp: number;
  totalRemainingTo200mXp: number;
  totalHoursToMax: number;
  totalHoursTo200m: number;
  netGpToMax: number;
  costGpToMax: number;
  profitGpToMax: number;
  netGpTo200m: number;
  costGpTo200m: number;
  profitGpTo200m: number;
  maxedSkillsCount: number;
  skills200mCount: number;
  totalSkillsCount: number;
  totalLevel: number;
  maxPossibleLevel: number;
}

export function calculateSkill(
  skillId: SkillId,
  state: SkillUserState,
  separatePost99: boolean,
): SkillCalculation {
  const skill = SKILLS.find((s) => s.id === skillId)!;
  const currentXp = Math.max(0, Math.min(MAX_SKILL_XP, Math.round(state.currentXp || 0)));
  const level = getLevelForXp(currentXp);
  const virtualLevel = getVirtualLevelForXp(currentXp);

  const maxRate = state.maxRate;
  const post99Rate = separatePost99 ? state.post99Rate : state.maxRate;

  const remainingToMaxXp = Math.max(0, LEVEL_99_XP - currentXp);
  const hoursToMax =
    maxRate.zeroTime || maxRate.xpPerHour <= 0 ? 0 : remainingToMaxXp / maxRate.xpPerHour;
  const gpToMax = remainingToMaxXp * maxRate.gpPerXp;

  const remainingTo200mXp = Math.max(0, MAX_SKILL_XP - currentXp);
  const post99XpNeeded =
    currentXp >= LEVEL_99_XP ? remainingTo200mXp : MAX_SKILL_XP - LEVEL_99_XP;

  const post99Hours =
    post99Rate.zeroTime || post99Rate.xpPerHour <= 0
      ? 0
      : post99XpNeeded / post99Rate.xpPerHour;
  const post99Gp = post99XpNeeded * post99Rate.gpPerXp;

  return {
    skill,
    currentXp,
    level,
    virtualLevel,
    remainingToMaxXp,
    hoursToMax,
    gpToMax,
    isMaxed: currentXp >= LEVEL_99_XP,
    remainingTo200mXp,
    hoursTo200m: hoursToMax + post99Hours,
    gpTo200m: gpToMax + post99Gp,
    is200m: currentXp >= MAX_SKILL_XP,
    maxRate,
    post99Rate,
  };
}

export function calculateAllSkills(
  states: Record<SkillId, SkillUserState>,
  includeSailing: boolean,
  separatePost99: boolean,
): { rows: SkillCalculation[]; totals: TotalsSummary } {
  const activeSkills = SKILLS.filter((s) => includeSailing || !s.isSailing);
  const rows = activeSkills.map((s) => calculateSkill(s.id, states[s.id], separatePost99));

  let totalCurrentXp = 0;
  let totalRemainingToMaxXp = 0;
  let totalRemainingTo200mXp = 0;
  let totalHoursToMax = 0;
  let totalHoursTo200m = 0;
  let netGpToMax = 0;
  let costGpToMax = 0;
  let profitGpToMax = 0;
  let netGpTo200m = 0;
  let costGpTo200m = 0;
  let profitGpTo200m = 0;
  let maxedSkillsCount = 0;
  let skills200mCount = 0;
  let totalLevel = 0;

  for (const r of rows) {
    totalCurrentXp += r.currentXp;
    totalRemainingToMaxXp += r.remainingToMaxXp;
    totalRemainingTo200mXp += r.remainingTo200mXp;
    totalHoursToMax += r.hoursToMax;
    totalHoursTo200m += r.hoursTo200m;

    netGpToMax += r.gpToMax;
    if (r.gpToMax < 0) costGpToMax += r.gpToMax;
    else profitGpToMax += r.gpToMax;

    netGpTo200m += r.gpTo200m;
    if (r.gpTo200m < 0) costGpTo200m += r.gpTo200m;
    else profitGpTo200m += r.gpTo200m;

    if (r.isMaxed) maxedSkillsCount += 1;
    if (r.is200m) skills200mCount += 1;
    totalLevel += r.level;
  }

  const totalSkillsCount = rows.length;
  return {
    rows,
    totals: {
      totalCurrentXp,
      totalMaxTargetXp: totalSkillsCount * LEVEL_99_XP,
      total200mTargetXp: totalSkillsCount * MAX_SKILL_XP,
      totalRemainingToMaxXp,
      totalRemainingTo200mXp,
      totalHoursToMax,
      totalHoursTo200m,
      netGpToMax,
      costGpToMax,
      profitGpToMax,
      netGpTo200m,
      costGpTo200m,
      profitGpTo200m,
      maxedSkillsCount,
      skills200mCount,
      totalSkillsCount,
      totalLevel,
      maxPossibleLevel: totalSkillsCount * 99,
    },
  };
}

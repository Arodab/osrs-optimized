export type SkillId =
  | 'attack'
  | 'strength'
  | 'defence'
  | 'ranged'
  | 'prayer'
  | 'magic'
  | 'runecraft'
  | 'construction'
  | 'hitpoints'
  | 'agility'
  | 'herblore'
  | 'thieving'
  | 'crafting'
  | 'fletching'
  | 'slayer'
  | 'hunter'
  | 'mining'
  | 'smithing'
  | 'fishing'
  | 'cooking'
  | 'firemaking'
  | 'woodcutting'
  | 'farming'
  | 'sailing';

export interface SkillMethodPreset {
  id: string;
  name: string;
  xpPerHour: number;
  gpPerXp: number;
  zeroTime?: boolean;
  bonusSkill?: {
    skillId: SkillId;
    xpPerHour: number;
  };
}

export interface SkillDefinition {
  id: SkillId;
  name: string;
  hiscoreIndex: number;
  category: 'combat' | 'artisan' | 'gathering' | 'support';
  color: string;
  wikiIcon: string;
  isSailing?: boolean;
  methods: SkillMethodPreset[];
}

export interface SkillRateConfig {
  methodId: string;
  xpPerHour: number;
  gpPerXp: number;
  zeroTime: boolean;
}

export interface SkillUserState {
  currentXp: number;
  maxRate: SkillRateConfig;
  post99Rate: SkillRateConfig;
}

export type HiscoreMode = 'normal' | 'ironman' | 'hardcore' | 'ultimate';

export interface SkillCalculation {
  skill: SkillDefinition;
  currentXp: number;
  level: number;
  virtualLevel: number;
  remainingToMaxXp: number;
  hoursToMax: number;
  gpToMax: number;
  isMaxed: boolean;
  remainingTo200mXp: number;
  hoursTo200m: number;
  gpTo200m: number;
  is200m: boolean;
  bonusXpToMax?: number;
  bonusXpTo200m?: number;
  maxRate: SkillRateConfig;
  post99Rate: SkillRateConfig;
}

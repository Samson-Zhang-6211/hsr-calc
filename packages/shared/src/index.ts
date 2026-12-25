export type Element =
  | 'Physical'
  | 'Fire'
  | 'Ice'
  | 'Thunder'
  | 'Wind'
  | 'Quantum'
  | 'Imaginary';

export type DamageKind =
  | 'direct'
  | 'dot'
  | 'breakTrigger'
  | 'breakDot'
  | 'superBreak'
  | 'elation'
  | 'trueDamage'
  /** 4.8.51 终末：逆击破伤害（属于击破伤害与逆时伤害；可暴击、不吃增伤） */
  | 'finalityBreak'
  /** 4.8.51 终末：逆时伤害（直伤骨架 + 逆时/终阶乘区） */
  | 'finalityTime';

export type BreakDotType =
  | 'burn'
  | 'windShear'
  | 'shock'
  | 'bleed'
  | 'entanglement'
  | 'freeze';

export const SHARED_PACKAGE = '@hsr-calc/shared';

import { describe, expect, it } from 'vitest';
import { simulateBattle } from '../src/index.js';
import type { BattleConfig, CharId, CombatMember, MemberPanel, MonsterConfig, PolicyFn } from '../src/index.js';
import type { HitLog } from '../src/index.js';

function panel(over: Partial<MemberPanel> = {}): MemberPanel {
  return {
    element: 'Fire',
    level: 80,
    hp: 10000,
    attack: 3000,
    defence: 1000,
    critRate: 0.5,
    critDmg: 1.5,
    breakEffect: 1,
    damageBonus: 0,
    speed: 100,
    energyRegen: 0.194,
    ...over,
  } as MemberPanel;
}

function monster(hp = 5e8, toughness = 1000, speed = 100): MonsterConfig {
  return {
    level: 90,
    hp,
    maxToughness: toughness,
    toughnessUiMax: toughness,
    speed,
    resistance: { Physical: 0, Fire: 0, Ice: 0, Thunder: 0, Wind: 0, Quantum: 0, Imaginary: 0 },
    weaknesses: ['Physical', 'Fire', 'Ice', 'Thunder', 'Wind', 'Quantum', 'Imaginary'],
    enemyClass: 'normal',
    monsterId: '1004011',
    attack: 0,
  } as MonsterConfig;
}

const EL: Partial<Record<CharId, MemberPanel['element']>> = {
  fireflyAfterflare: 'Fire',
  hearthlorn: 'Physical',
  trailblazerFinality: 'Wind',
  trailblazerFinality2: 'Wind',
  lingsha: 'Fire',
  danheng: 'Wind',
  trailblazerShaman: 'Imaginary',
};

function config(
  ids: CharId[],
  opts: {
    eidolons?: Partial<Record<CharId, number>>;
    techniques?: boolean;
    maxTime?: number;
    toughness?: number;
    speed?: number;
    policy?: PolicyFn;
    gear?: Partial<Record<CharId, Partial<CombatMember>>>;
  } = {},
): BattleConfig {
  return {
    members: ids.map(
      (id) =>
        ({
          id,
          panel: panel({ element: EL[id] ?? 'Fire' }),
          eidolonLevel: opts.eidolons?.[id] ?? 0,
          ...(opts.gear?.[id] ?? {}),
        }) as CombatMember,
    ),
    monsters: [monster(5e8, opts.toughness ?? 1000, opts.speed ?? 100)],
    maxTime: opts.maxTime ?? 200,
    initialSp: 3,
    seed: 1,
    techniques: opts.techniques ?? false,
    ...(opts.policy ? { policy: opts.policy } : {}),
  };
}

const F = (h: HitLog, key: string): number => {
  const f = h.factors.find((x) => x.key === key);
  if (!f) throw new Error(`missing factor ${key} on ${h.skillCode}`);
  return f.value;
};
const hitsOf = (r: ReturnType<typeof simulateBattle>, ev: { hitSeqs?: number[] }): HitLog[] =>
  (ev.hitSeqs ?? []).map((s) => r.hits[s]);
const evs = (r: ReturnType<typeof simulateBattle>, unit: string, skillCode: string) =>
  r.events.filter((e) => e.unitId === unit && e.skillCode === skillCode);

describe('4.8.51 终末（Finality）体系', () => {
  it('流萤•末光：普攻/战技均为逆击破伤害（160101/160102 锚点）', () => {
    // dump 定锚（seed=1，无秘技，['fireflyAfterflare','danheng']）
    const r = simulateBattle(config(['fireflyAfterflare', 'danheng']));
    const skill = evs(r, 'fireflyAfterflare', 'fireflyAfterflare.skill')[0]!;
    expect(skill.time).toBeCloseTo(62.5);
    const hits = hitsOf(r, skill);
    expect(hits).toHaveLength(6); // 主段 + 5 次随机单体 5 点削韧反覆
    expect(hits.every((h) => h.kind === 'finalityBreak')).toBe(true);
    const main = hits[0]!;
    // 基础 = 攻击力 3000 × 50%（战技 Lv10 #2=0.5）× 基础逆击破 1.15（160130 #1=15%）
    expect(F(main, 'base')).toBeCloseTo(1725, 6);
    // 削韧系数 = 60 / 30 = 2；击破特攻 = 1 + 1.0 = 2；不吃增伤（无 damageBonus 因子）
    expect(F(main, 'toughnessScale')).toBeCloseTo(2, 6);
    expect(F(main, 'breakEffect')).toBeCloseTo(2, 6);
    expect(main.factors.some((f) => f.key === 'damageBonus')).toBe(false);
    // 暴击期望 = 1 + (0.5 + 160104 #5=0.2) × 1.5 = 2.05
    expect(F(main, 'crit')).toBeCloseTo(2.05, 6);
    expect(F(main, 'defense')).toBeCloseTo(100 / (100 + 110), 4);
    expect(main.total).toBeCloseTo(6062.1, 1);
    // 随机单体段：削韧 5 点 / 30 = 0.167
    expect(F(hits[1]!, 'toughnessScale')).toBeCloseTo(5 / 30, 4);
    expect(hits[1]!.total).toBeCloseTo(505.2, 1);
    // 普攻 160101：Lv6 倍率 1.0 → base = 3000 × 1.0 × 1.15 = 3450
    const basic = evs(r, 'fireflyAfterflare', 'fireflyAfterflare.basic')[0]!;
    const bh = hitsOf(r, basic)[0]!;
    expect(bh.kind).toBe('finalityBreak');
    expect(F(bh, 'base')).toBeCloseTo(3450, 6);
    expect(bh.total).toBeCloseTo(6062.1, 1);
  });

  it('开拓者•终末：逆时伤害通道（801101/801103 锚点）', () => {
    // dump 定锚（seed=1，无秘技，['trailblazerFinality','danheng']，maxTime 300）
    // 战技 801102：默认把编队首位（自身）指定为【末日信使】→ 暴击率 +20%、其他终末状态伤害 +40%
    const r = simulateBattle(config(['trailblazerFinality', 'danheng'], { maxTime: 300 }));
    const skill = evs(r, 'trailblazerFinality', 'trailblazerFinality.skill')[0]!;
    expect(skill.note).toContain('finTbSkill');
    const basic = evs(r, 'trailblazerFinality', 'trailblazerFinality.basic')[0]!;
    expect(basic.time).toBeCloseTo(200);
    const b = hitsOf(r, basic)[0]!;
    expect(b.kind).toBe('finalityTime');
    // base = 3000 × 1.0（普攻 Lv6）× 基础逆时 1.15（801130 #2=15%）
    expect(F(b, 'base')).toBeCloseTo(3450, 6);
    expect(F(b, 'damageBonus')).toBeCloseTo(1.4, 6); // 末日信使 +40%
    expect(F(b, 'crit')).toBeCloseTo(2.05, 6); // (0.5+0.2)×1.5
    expect(F(b, 'reverseBonus')).toBeCloseTo(1, 6);
    expect(F(b, 'tierBonus')).toBeCloseTo(1, 6);
    expect(b.total).toBeCloseTo(4243.5, 1);
    // 终结技 801103：Lv10 倍率 2.0 → base 6900；固定获得 100 终末能（801103 #2）
    const ult = evs(r, 'trailblazerFinality', 'trailblazerFinality.ult')[0]!;
    expect(ult.time).toBeCloseTo(200);
    const u = hitsOf(r, ult)[0]!;
    expect(u.kind).toBe('finalityTime');
    expect(F(u, 'base')).toBeCloseTo(6900, 6);
    expect(u.total).toBeCloseTo(8487.0, 1);
  });

  it('终末巡唱：终末能满 1000 自动开唱、终焉计时 70 速结束、1601 强化战技与 point07/点08', () => {
    // T3：['fireflyAfterflare','trailblazerFinality']、流萤 E1、秘技、韧性 100、怪速 1、maxTime 400
    const r = simulateBattle(
      config(['fireflyAfterflare', 'trailblazerFinality'], {
        techniques: true,
        eidolons: { fireflyAfterflare: 1 },
        toughness: 100,
        speed: 1,
        maxTime: 400,
      }),
    );
    const assist = r.events.find((e) => e.action === 'assist')!;
    expect(assist.unitId).toBe('fireflyAfterflare');
    expect(assist.time).toBeCloseTo(200);
    expect(assist.note).toContain('finSingOpen');
    // 终焉计时：开唱时刻 + 10000/70 ≈ 342.86 行动 → 结束巡唱（160132 #1=70）
    const clock = r.events.find((e) => e.unitId === 'finalityClock')!;
    expect(clock.time).toBeCloseTo(200 + 10000 / 70, 2);
    expect(clock.note).toContain('finSingEnd');
    // 强化战技 160109：全体 160% + 5 次 5 削韧 160%；基础逆击破 1.15 + 巡唱期击破特攻 +30%
    const skill2 = evs(r, 'fireflyAfterflare', 'fireflyAfterflare.skill2')[0]!;
    expect(skill2.time).toBeCloseTo(200);
    const h = hitsOf(r, skill2)[0]!;
    expect(F(h, 'base')).toBeCloseTo(5520, 1); // 3000×1.6×1.15
    expect(F(h, 'breakEffect')).toBeCloseTo(2.3, 4); // 1 + (1+0.3) → (1+BE)
    // 末日信使=流萤（暴击率 +20%）→ crit = 1+0.7×1.5 = 2.05? 另 1601 终末状态? dump 定锚 2.35
    expect(F(h, 'crit')).toBeCloseTo(2.35, 4);
    // point07：弱点无效状态（巡唱期间）逆击破倍率 ×2.5（p[0]=2.5 按 250% 解释）
    expect(F(h, 'independent')).toBeCloseTo(2.5, 6);
    expect(h.total).toBeCloseTo(71037.1, 1);
    // 普攻 160101（同一配置）锚点
    const basic = evs(r, 'fireflyAfterflare', 'fireflyAfterflare.basic')[0]!;
    expect(hitsOf(r, basic)[0]!.total).toBeCloseTo(7721.4, 1);
  });

  it('逆韧性：终末巡唱期间已破韧目标按削韧值累积，满上限触发逆击破（终末领队结算）', () => {
    const r = simulateBattle(
      config(['fireflyAfterflare', 'trailblazerFinality'], {
        techniques: true,
        eidolons: { fireflyAfterflare: 1 },
        toughness: 100,
        speed: 1,
        maxTime: 400,
      }),
    );
    const niPps = r.hits.filter((h) => h.skillCode === 'finality.niPo');
    expect(niPps).toHaveLength(4); // dump 定锚（seed=1）
    const first = niPps[0]!;
    expect(first.kind).toBe('finalityBreak');
    expect(first.time).toBeCloseTo(262.5);
    expect(first.source).toBe('fireflyAfterflare'); // 终末领队
    // base = breakBase 3767.55 / 30 × 上限 100 × E1 1.5 × point07 2.5 × 基础逆击破 1.15
    expect(F(first, 'base')).toBeCloseTo((3767.55 / 30) * 100 * 1.5 * 2.5 * 1.15, 2);
    expect(F(first, 'toughnessScale')).toBeCloseTo(1, 6);
    expect(F(first, 'breakEffect')).toBeCloseTo(2.3, 4);
    expect(F(first, 'crit')).toBeCloseTo(2.35, 4);
    expect(F(first, 'independent')).toBeCloseTo(1, 6);
    expect(first.total).toBeCloseTo(139393.74, 1);
  });

  it('流萤 E2：强化战技使目标陷入弱点击破状态 → 立即获得 1 个可插入终结技的额外回合', () => {
    const r = simulateBattle(
      config(['fireflyAfterflare', 'trailblazerFinality'], {
        techniques: true,
        eidolons: { fireflyAfterflare: 2 },
        toughness: 100,
        speed: 1,
        maxTime: 400,
      }),
    );
    const extra = r.events.find(
      (e) => e.unitId === 'fireflyAfterflare' && e.extraTurn === true,
    );
    expect(extra).toBeTruthy();
    expect(extra!.extraTurnAllowUlt).toBe(true);
  });

  it('失乡客：战技指定【大副】+【远航】；大副战技/终结技触发失乡客强化战技追击（开拓片场）', () => {
    // T4：['hearthlorn','lingsha']；无终末命途 → 开拓片场：全队暴伤 +35%（160230 #1）
    const r = simulateBattle(config(['hearthlorn', 'lingsha'], { maxTime: 400 }));
    const hs = evs(r, 'hearthlorn', 'hearthlorn.skill')[0]!;
    expect(hs.time).toBeCloseTo(100);
    expect(hs.note).toContain('finDaFu');
    expect(hs.note).toContain('finHearthFieldOpen');
    // 大副=灵砂；灵砂战技 → 失乡客强化战技追击（point06；每次远航 1 次）
    const p06 = evs(r, 'hearthlorn', 'hearthlorn.p06Follow')[0]!;
    expect(p06.time).toBeCloseTo(100);
    const p06h = hitsOf(r, p06)[0]!;
    expect(F(p06h, 'base')).toBeCloseTo(6000, 1); // 3000×200%（160209 Lv10）
    expect(F(p06h, 'crit')).toBeCloseTo(2.04, 4); // 暴伤 1.5+0.35+0.2+航迹3%×1 → 1.04×0.5+1
    // 灵砂终结技 → 大副终结技追击（160204，每回合 1 次）→ 失乡客强化战技
    const dfu = evs(r, 'hearthlorn', 'hearthlorn.dafuUltFollow')[0]!;
    expect(dfu.time).toBeCloseTo(100);
    expect(hitsOf(r, dfu)[0]!.total).toBeCloseTo(5284.3, 1);
    // 灵砂战技暴伤含大副 +20% 与 160230 +35%：crit = 1+0.5×(1.5+0.35+0.2) = 2.025
    const lsk = evs(r, 'lingsha', 'lingsha.skill')[0]!;
    expect(F(hitsOf(r, lsk)[0]!, 'crit')).toBeCloseTo(2.025, 4);
    // 远航中普攻槽改结算强化战技（160209，不耗 SP）：200 时技能码 = hearthlorn.skill2
    const s2 = r.events.filter(
      (e) => e.unitId === 'hearthlorn' && e.skillCode === 'hearthlorn.skill2',
    )[0]!;
    expect(s2.time).toBeCloseTo(200);
    expect(s2.action).toBe('skill');
    // 远航结束（3 回合后）→ 400 时的战技事件带 finYuanHangEnd
    const end = r.events.find((e) => (e.note ?? []).includes('finYuanHangEnd'))!;
    expect(end.time).toBeCloseTo(400);
  });

  it('失乡客：终末片场（有终末命途）回 350 终末能；巡唱开启触发逆时序曲→失乡客转逆时伤害', () => {
    // T5：['hearthlorn','fireflyAfterflare'] 秘技、maxTime 300；160207 秘技开局 +5 航迹
    const r = simulateBattle(
      config(['hearthlorn', 'fireflyAfterflare'], { techniques: true, maxTime: 300 }),
    );
    const hs = evs(r, 'hearthlorn', 'hearthlorn.skill')[0]!;
    expect(hs.note).toContain('finHearthFieldFin');
    expect(hs.note).not.toContain('finHearthFieldOpen');
    // 流萤成为大副 → 暴伤 +20% + 航迹 5×3%（160207 秘技）→ 1+0.7×(1.5+0.35) = 2.295
    const ffSkill = evs(r, 'fireflyAfterflare', 'fireflyAfterflare.skill')[1]!;
    expect(ffSkill.time).toBeCloseTo(125);
    expect(F(hitsOf(r, ffSkill)[0]!, 'crit')).toBeCloseTo(2.295, 4);
    // 失乡客自身（暴伤 +20% + 航迹6×3%）→ p06 追击（125）crit = 1+0.5×1.88 = 1.94
    const p06 = evs(r, 'hearthlorn', 'hearthlorn.p06Follow')[0]!;
    expect(F(hitsOf(r, p06)[0]!, 'crit')).toBeCloseTo(1.94, 4);
    // 巡唱 250 开启 → 逆时序曲：失乡客立即施放强化战技（视为追加攻击），此时已是终末•逆时状态 →
    // 伤害类型 = finalityTime、base 含基础逆时 +15%（160230 终末片场）
    const assist = r.events.find((e) => e.action === 'assist')!;
    expect(assist.time).toBeCloseTo(250);
    const nixu = evs(r, 'hearthlorn', 'hearthlorn.nixu')[0]!;
    expect(nixu.time).toBeCloseTo(250);
    const nx = hitsOf(r, nixu)[0]!;
    expect(nx.kind).toBe('finalityTime');
    expect(F(nx, 'base')).toBeCloseTo(6900, 1); // 6000×1.15
    expect(nx.total).toBeCloseTo(5825.6, 1);
    // 300 时（巡唱中）失乡客强化战技仍为逆时伤害
    const s2 = r.events.find((e) => e.unitId === 'hearthlorn' && e.time === 300 && e.skillCode === 'hearthlorn.skill2')!;
    expect(hitsOf(r, s2)[0]!.kind).toBe('finalityTime');
    expect(hitsOf(r, s2)[0]!.total).toBeCloseTo(5869.9, 1);
  });

  it('残局：巡唱期间灵砂/波提欧/乱破/罗刹的伤害类型升级（enhanced.1 近似）', () => {
    // 灵砂 + 流萤（E1）+ 开拓者：开唱后灵砂战技/浮元转逆击破伤害；开唱前保持原类型
    const r = simulateBattle(
      config(['lingsha', 'fireflyAfterflare', 'trailblazerFinality'], {
        techniques: true,
        eidolons: { fireflyAfterflare: 1 },
        toughness: 100,
        speed: 1,
        maxTime: 400,
      }),
    );
    const assist = r.events.find((e) => e.action === 'assist')!;
    expect(assist).toBeTruthy();
    const before = r.hits.filter((h) => h.source === 'lingsha' && h.time < assist.time);
    const after = r.hits.filter((h) => h.time >= assist.time);
    expect(before.length).toBeGreaterThan(0);
    expect(before.every((h) => h.kind === 'direct' || h.kind === 'breakTrigger')).toBe(true);
    // 巡唱期：灵砂天赋（浮元）伤害升级为逆击破；普攻不在升级名单（文案列战技/终结技/天赋）
    expect(
      after.some((h) => h.skillCode === 'lingsha.fuyuan' && h.kind === 'finalityBreak'),
    ).toBe(true);
    expect(
      after
        .filter((h) => h.skillCode === 'lingsha.basic')
        .every((h) => h.kind === 'direct'),
    ).toBe(true);
    // 罗刹：巡唱期间直接伤害升级为逆时伤害（单独场景：罗刹+流萤E1+开拓者，罗刹用战技/普攻）
    const rl = simulateBattle(
      config(['luocha', 'fireflyAfterflare', 'trailblazerFinality'], {
        techniques: true,
        eidolons: { fireflyAfterflare: 1 },
        toughness: 100,
        speed: 1,
        maxTime: 400,
        policy: ({ id }) => (id === 'luocha' ? 'basic' : id === 'fireflyAfterflare' || id === 'trailblazerFinality' ? 'skill' : 'basic'),
      }),
    );
    const la = rl.events.find((e) => e.action === 'assist')!;
    expect(la).toBeTruthy();
    const luAfter = rl.hits.filter((h) => h.source === 'luocha' && h.time >= la.time);
    expect(luAfter.some((h) => h.kind === 'finalityTime')).toBe(true);
  });

  it('新装备：23070 逆击破伤害加成、135/136/331/332 与 21063 巡唱期逆时暴伤（静态锚点）', () => {
    // 23070（开拓者装备，叠影1）：击破特攻 +40%、开拓者与终末领队逆击破伤害加成 +15%
    const r = simulateBattle(
      config(['fireflyAfterflare', 'trailblazerFinality', 'danheng'], {
        maxTime: 200,
        gear: {
          trailblazerFinality: { lightconeId: '23070', refinement: 1 },
          danheng: { lightconeId: '0' },
        },
      }),
    );
    const ffBasic = evs(r, 'fireflyAfterflare', 'fireflyAfterflare.basic')[0]!;
    const h = hitsOf(r, ffBasic)[0]!;
    expect(F(h, 'finalityBreakBonus')).toBeCloseTo(1.15, 4);
    // 135 四件套：装备者（流萤）造成的逆击破伤害无视 15% 防御 → defense = 100/(100+110×0.85)
    const r135 = simulateBattle(
      config(['fireflyAfterflare', 'danheng'], {
        maxTime: 350,
        gear: { fireflyAfterflare: { relicsetId: '135' } },
      }),
    );
    const h135 = hitsOf(r135, evs(r135, 'fireflyAfterflare', 'fireflyAfterflare.skill')[0]!)[0]!;
    expect(F(h135, 'defense')).toBeCloseTo(100 / (100 + 110 * 0.85), 4);
    // 331 位面：击破特攻 +40%，≥100% → 暴击率 +8%（流萤面板 BE=100% → 1.4）
    const r331 = simulateBattle(
      config(['fireflyAfterflare', 'danheng'], {
        maxTime: 250,
        gear: { fireflyAfterflare: { planarsetId: '331' } },
      }),
    );
    const h331 = hitsOf(r331, evs(r331, 'fireflyAfterflare', 'fireflyAfterflare.skill')[0]!)[0]!;
    expect(F(h331, 'breakEffect')).toBeCloseTo(2.4, 4); // 1+(1+0.4)
    // crit = 1 + (0.5+0.2+0.08)×1.5 = 2.17
    expect(F(h331, 'crit')).toBeCloseTo(2.17, 4);
    // 136 四件套（开拓者装备，终末命途 → 全队暴伤 +10%，2pc 暴击率 +8%）
    const r136 = simulateBattle(
      config(['trailblazerFinality', 'danheng'], {
        maxTime: 300,
        gear: { trailblazerFinality: { relicsetId: '136' } },
      }),
    );
    const tbBasic = evs(r136, 'trailblazerFinality', 'trailblazerFinality.basic')[0]!;
    const tbH = hitsOf(r136, tbBasic)[0]!;
    // 暴伤 = 1.5 + 0.1(136) → 暴击率 = 0.5 + 0.2(末日信使) + 0.08(136 2pc) = 0.78
    expect(F(tbH, 'crit')).toBeCloseTo(1 + 0.78 * 1.6, 4);
  });
});

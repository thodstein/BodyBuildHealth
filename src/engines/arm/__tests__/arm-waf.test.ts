import { describe, it, expect } from 'vitest';
import {
  WAF_RULES_2026_SOURCE,
  WAF_WEIGH_IN_WINDOW_HOURS,
  wafAgeGroupFor,
  wafClassesFor,
  wafClassFor,
  wafCutTargetFor,
  wafMultiEntryNote,
  buildWafStartCard,
  wafEntriesCount,
  type WafAgeGroup,
  type WafParaClass,
} from '../arm-waf.engine';

const AGE_GROUPS: WafAgeGroup[] = [
  'subjunior',
  'junior',
  'youth23',
  'senior',
  'master40',
  'grandmaster50',
  'sgrandmaster60',
  'ssgrandmaster70',
];
const PARAS: WafParaClass[] = ['none', 'PID', 'PIU', 'PIDH', 'PIUH', 'VI', 'HI', 'CPD', 'CPU'];

describe('arm-waf (эпик A, WAF 2026)', () => {
  it('источник — официальные правила WAF 2026 и окно взвешивания 24–30 ч', () => {
    expect(WAF_RULES_2026_SOURCE.id).toBe('waf-2026');
    expect(WAF_RULES_2026_SOURCE.title).toBe('WAF Rules & Regulations (version 2026)');
    expect(WAF_RULES_2026_SOURCE.url).toBe(
      'https://www.waf-armwrestling.com/wp-content/uploads/2026/10/2026-WAF-Rules.pdf',
    );
    expect(WAF_RULES_2026_SOURCE.sections).toEqual([
      '1.2',
      '1.3',
      '1.4',
      '1.5',
      '2.1-2.3',
      '2.13',
      '4.1.4',
      '4.1.4.1',
      '5.3.2',
      '5.3.4',
      '5.3.6',
    ]);
    expect(WAF_RULES_2026_SOURCE.verifiedAt).toBe('2026-12-19');
    expect(WAF_WEIGH_IN_WINDOW_HOURS).toEqual({ min: 24, max: 30 });
  });

  it('возрастные зачёты по границам', () => {
    expect(wafAgeGroupFor(14)).toBe('subjunior');
    expect(wafAgeGroupFor(15)).toBe('subjunior');
    expect(wafAgeGroupFor(16)).toBe('junior');
    expect(wafAgeGroupFor(18)).toBe('junior');
    expect(wafAgeGroupFor(19)).toBe('youth23');
    expect(wafAgeGroupFor(23)).toBe('youth23');
    expect(wafAgeGroupFor(30)).toBe('senior');
    expect(wafAgeGroupFor(40)).toBe('master40');
    expect(wafAgeGroupFor(50)).toBe('grandmaster50');
    expect(wafAgeGroupFor(60)).toBe('sgrandmaster60');
    expect(wafAgeGroupFor(70)).toBe('ssgrandmaster70');
    expect(wafAgeGroupFor(75)).toBe('ssgrandmaster70');
  });

  it('senior M11 / W8 (официальные списки 2026)', () => {
    expect(wafClassesFor('male', 'senior')).toEqual([55, 60, 65, 70, 75, 80, 85, 90, 100, 110, 'open']);
    expect(wafClassesFor('female', 'senior')).toEqual([50, 55, 60, 65, 70, 80, 90, 'open']);
    expect(wafClassesFor('male', 'youth23')).toEqual(wafClassesFor('male', 'senior'));
    expect(wafClassesFor('female', 'youth23')).toEqual(wafClassesFor('female', 'senior'));
  });

  it('текущая весовая сверху + официальные плюсовые подписи', () => {
    expect(wafClassFor(84, 'male', 'senior').label).toBe('85');
    expect(wafClassFor(85, 'male', 'senior').label).toBe('85');
    expect(wafClassFor(85.1, 'male', 'senior').label).toBe('90');
    expect(wafClassFor(200, 'male', 'senior').label).toBe('+110');
    expect(wafClassFor(200, 'male', 'senior').ceilingKg).toBe(Number.POSITIVE_INFINITY);
    expect(wafClassFor(200, 'male', 'senior').fits).toBe(true);
    expect(wafClassFor(200, 'female', 'senior').label).toBe('+90');
    expect(wafClassFor(200, 'male', 'subjunior').label).toBe('70+');
    expect(wafClassFor(200, 'female', 'subjunior').label).toBe('70+');
    expect(wafClassFor(200, 'male', 'junior').label).toBe('+90');
    expect(wafClassFor(200, 'female', 'junior').label).toBe('+70');
    expect(wafClassFor(200, 'male', 'master40').label).toBe('+110');
    expect(wafClassFor(200, 'female', 'master40').label).toBe('+80');
    expect(wafClassFor(200, 'male', 'grandmaster50').label).toBe('+100');
    expect(wafClassFor(200, 'female', 'grandmaster50').label).toBe('+80');
    expect(wafClassFor(200, 'male', 'sgrandmaster60').label).toBe('+100');
    // 70+ у мужчин — официально Open (1.3).
    expect(wafClassFor(84, 'male', 'ssgrandmaster70').label).toBe('Open');
  });

  it('юниоры, мастера, гранд-мастера и 60+/70+ — списки 2026', () => {
    expect(wafClassesFor('male', 'subjunior')).toEqual([45, 50, 55, 60, 65, 70, 'open']);
    expect(wafClassesFor('female', 'subjunior')).toEqual([40, 45, 50, 55, 60, 70, 'open']);
    expect(wafClassesFor('male', 'junior')).toEqual([50, 55, 60, 65, 70, 75, 80, 90, 'open']);
    expect(wafClassesFor('female', 'junior')).toEqual([45, 50, 55, 60, 65, 70, 'open']);
    expect(wafClassesFor('male', 'master40')).toEqual([60, 70, 80, 90, 100, 110, 'open']);
    expect(wafClassesFor('female', 'master40')).toEqual([60, 70, 80, 'open']);
    expect(wafClassesFor('male', 'grandmaster50')).toEqual([70, 80, 90, 100, 'open']);
    expect(wafClassesFor('female', 'grandmaster50')).toEqual([60, 70, 80, 'open']);
    expect(wafClassesFor('male', 'sgrandmaster60')).toEqual([70, 80, 90, 100, 'open']);
    expect(wafClassesFor('female', 'sgrandmaster60')).toEqual(['open']);
    expect(wafClassesFor('male', 'ssgrandmaster70')).toEqual(['open']);
    expect(wafClassesFor('female', 'ssgrandmaster70')).toEqual(['open']);
  });

  it('сгонка — ближайший потолок ниже', () => {
    const t = wafCutTargetFor(86, 'male', 'senior')!;
    expect(t.label).toBe('85');
    expect(t.deltaKg).toBeCloseTo(-1, 5);
    expect(wafCutTargetFor(50, 'male', 'senior')).toBeNull();
  });

  it('карточка старта: обе руки = 2 зачёта, Senior без multiEntryNote', () => {
    const card = buildWafStartCard({ sex: 'male', ageYears: 30, bodyWeightKg: 84, arm: 'both' });
    expect(card.weightClass.label).toBe('85');
    expect(card.entriesCount).toBe(2);
    expect(card.arms).toEqual(['left', 'right']);
    expect(card.weighInNote).toMatch(/85/);
    expect(card.multiEntryNote).toBeNull();
    expect(wafEntriesCount('both')).toBe(2);
    expect(wafEntriesCount('left')).toBe(1);
  });

  it('плюсовая открытая категория: взвешивание без потолка и без Infinity', () => {
    const card = buildWafStartCard({ sex: 'male', ageYears: 30, bodyWeightKg: 120, arm: 'right' });
    expect(card.weightClass.label).toBe('+110');
    expect(card.weighInNote).toMatch(/открытой категории \(\+110\)/);
    expect(card.weighInNote).not.toMatch(/Infinity/);
  });

  it('Para-классы взрослых — официальные списки 2026', () => {
    expect(wafClassesFor('male', 'senior', 'PID')).toEqual([55, 65, 75, 100, 'open']);
    expect(wafClassesFor('female', 'senior', 'PID')).toEqual([55, 65, 'open']);
    expect(wafClassFor(200, 'male', 'senior', 'PID').label).toBe('+100');
    expect(wafClassFor(200, 'female', 'senior', 'PID').label).toBe('+65');

    expect(wafClassesFor('male', 'senior', 'PIU')).toEqual([60, 70, 80, 90, 'open']);
    expect(wafClassesFor('female', 'senior', 'PIU')).toEqual([55, 65, 'open']);
    expect(wafClassFor(200, 'male', 'senior', 'PIU').label).toBe('+90');

    expect(wafClassesFor('male', 'senior', 'PIDH')).toEqual([80, 'open']);
    expect(wafClassFor(200, 'male', 'senior', 'PIDH').label).toBe('+80');

    expect(wafClassesFor('male', 'senior', 'PIUH')).toEqual([85, 'open']);
    expect(wafClassesFor('female', 'senior', 'PIUH')).toEqual([65, 'open']);
    expect(wafClassFor(200, 'female', 'senior', 'PIUH').label).toBe('+65');

    expect(wafClassesFor('male', 'senior', 'VI')).toEqual([60, 70, 80, 90, 100, 'open']);
    expect(wafClassesFor('female', 'senior', 'VI')).toEqual([60, 70, 'open']);
    expect(wafClassesFor('male', 'senior', 'HI')).toEqual([60, 70, 80, 90, 100, 'open']);
    expect(wafClassesFor('female', 'senior', 'HI')).toEqual([60, 70, 'open']);
    expect(wafClassFor(200, 'male', 'senior', 'HI').label).toBe('+100');
    expect(wafClassFor(200, 'female', 'senior', 'VI').label).toBe('+70');

    // CPD: в правилах напечатано «4», перечислены 3 границы 55, 65, +65.
    expect(wafClassesFor('male', 'senior', 'CPD')).toEqual([55, 65, 'open']);
    expect(wafClassFor(200, 'male', 'senior', 'CPD').label).toBe('+65');
    // CPU: мужчины 60/70/80/+80; женщины — Open.
    expect(wafClassesFor('male', 'senior', 'CPU')).toEqual([60, 70, 80, 'open']);
    expect(wafClassFor(200, 'male', 'senior', 'CPU').label).toBe('+80');
    expect(wafClassesFor('female', 'senior', 'CPU')).toEqual(['open']);
    expect(wafClassFor(80, 'female', 'senior', 'CPU').label).toBe('Open');

    const c = wafClassFor(70, 'male', 'senior', 'PID');
    expect(c.label).toBe('75');
  });

  it('Junior 23 Para: официальные списки и честные fallback-и', () => {
    // PID Junior 23: Boys/Girls — Open.
    expect(wafClassesFor('male', 'youth23', 'PID')).toEqual(['open']);
    expect(wafClassesFor('female', 'youth23', 'PID')).toEqual(['open']);
    const pid23 = buildWafStartCard({ sex: 'male', ageYears: 21, bodyWeightKg: 70, para: 'PID' });
    expect(pid23.weightClass.label).toBe('Open');
    expect(pid23.simplified).toBe(false);
    expect(pid23.approxNote).toBeNull();

    // PIU Junior 23: Boys 55,65,+65; Girls 50,+50.
    expect(wafClassesFor('male', 'youth23', 'PIU')).toEqual([55, 65, 'open']);
    expect(wafClassesFor('female', 'youth23', 'PIU')).toEqual([50, 'open']);
    expect(wafClassFor(200, 'male', 'youth23', 'PIU').label).toBe('+65');
    expect(wafClassFor(200, 'female', 'youth23', 'PIU').label).toBe('+50');
    const piu23m = buildWafStartCard({ sex: 'male', ageYears: 21, bodyWeightKg: 70, para: 'PIU' });
    expect(piu23m.weightClass.label).toBe('+65');
    expect(piu23m.simplified).toBe(false);
    expect(piu23m.approxNote).toBeNull();
    const piu23f = buildWafStartCard({ sex: 'female', ageYears: 21, bodyWeightKg: 70, para: 'PIU' });
    expect(piu23f.weightClass.label).toBe('+50');
    expect(piu23f.simplified).toBe(false);
    expect(piu23f.approxNote).toBeNull();

    // VI/HI Junior 23: Boys 55,65,+65; Girls 50,+50.
    for (const p of ['VI', 'HI'] as const) {
      expect(wafClassesFor('male', 'youth23', p)).toEqual([55, 65, 'open']);
      expect(wafClassesFor('female', 'youth23', p)).toEqual([50, 'open']);
    }

    // PIUH Junior 23: Boys 60,+60 — официально; Girls не указаны → взрослая женская сетка + пометка.
    expect(wafClassesFor('male', 'youth23', 'PIUH')).toEqual([60, 'open']);
    expect(wafClassFor(200, 'male', 'youth23', 'PIUH').label).toBe('+60');
    const piuh23m = buildWafStartCard({ sex: 'male', ageYears: 21, bodyWeightKg: 70, para: 'PIUH' });
    expect(piuh23m.simplified).toBe(false);
    expect(piuh23m.approxNote).toBeNull();
    const piuh23f = buildWafStartCard({ sex: 'female', ageYears: 21, bodyWeightKg: 70, para: 'PIUH' });
    expect(piuh23f.weightClass.label).toBe('+65');
    expect(piuh23f.simplified).toBe(true);
    expect(piuh23f.approxNote).toMatch(/Junior 23 PIUH/);
    expect(piuh23f.approxNote).toMatch(/уточните у организаторов/i);

    // PIDH/CPD/CPU Junior 23 не указаны → взрослая сетка + пометка.
    expect(wafClassesFor('male', 'youth23', 'PIDH')).toEqual([80, 'open']);
    expect(wafClassesFor('male', 'youth23', 'CPD')).toEqual([55, 65, 'open']);
    expect(wafClassesFor('male', 'youth23', 'CPU')).toEqual([60, 70, 80, 'open']);
    expect(wafClassesFor('female', 'youth23', 'CPU')).toEqual(['open']);
    for (const p of ['PIDH', 'CPD', 'CPU'] as const) {
      const fallback = buildWafStartCard({ sex: 'male', ageYears: 21, bodyWeightKg: 70, para: p });
      expect(fallback.simplified).toBe(true);
      expect(fallback.approxNote).toMatch(new RegExp(`Junior 23 ${p}`));
      expect(fallback.approxNote).toMatch(/уточните у организаторов/i);
    }

    // Женские Junior 23 PIDH/CPD: взрослая женская сетка Open + обе пометки (fallback Junior 23 и женские PIDH/CPD).
    for (const p of ['PIDH', 'CPD'] as const) {
      expect(wafClassesFor('female', 'youth23', p), `female youth23 ${p}`).toEqual(['open']);
      const comb = buildWafStartCard({ sex: 'female', ageYears: 21, bodyWeightKg: 70, para: p });
      expect(comb.weightClass.label, `female youth23 ${p}`).toBe('Open');
      expect(comb.simplified, `female youth23 ${p}`).toBe(true);
      expect(comb.approxNote, `female youth23 ${p}`).toMatch(new RegExp(`Junior 23 ${p}`));
      expect(comb.approxNote, `female youth23 ${p}`).toMatch(/Женские PIDH\/CPD/);
      expect(comb.approxNote, `female youth23 ${p}`).toMatch(/уточните у организаторов/i);
    }
  });

  it('честные пометки: мужчины 70+ — официальный Open; женщины 60+/70+ — не выделены', () => {
    const senior = buildWafStartCard({ sex: 'male', ageYears: 30, bodyWeightKg: 84, arm: 'both' });
    expect(senior.simplified).toBe(false);
    expect(senior.approxNote).toBeNull();

    const old = buildWafStartCard({ sex: 'male', ageYears: 75, bodyWeightKg: 84, arm: 'right' });
    expect(old.ageGroup).toBe('ssgrandmaster70');
    expect(old.weightClass.label).toBe('Open');
    expect(old.simplified).toBe(false);
    expect(old.approxNote).toBeNull();
    expect(old.multiEntryNote).toMatch(/возрастной зачёт или Seniors/i);

    const woman60 = buildWafStartCard({ sex: 'female', ageYears: 65, bodyWeightKg: 65, arm: 'right' });
    expect(woman60.ageGroup).toBe('sgrandmaster60');
    expect(woman60.weightClass.label).toBe('Open');
    expect(woman60.simplified).toBe(true);
    expect(woman60.approxNote).toMatch(/не выделены/i);
    expect(woman60.approxNote).toMatch(/60\+\/70\+/);
    expect(woman60.approxNote).toMatch(/уточните у организаторов/i);

    const woman70 = buildWafStartCard({ sex: 'female', ageYears: 75, bodyWeightKg: 65, arm: 'right' });
    expect(woman70.ageGroup).toBe('ssgrandmaster70');
    expect(woman70.weightClass.label).toBe('Open');
    expect(woman70.simplified).toBe(true);
    expect(woman70.approxNote).toMatch(/не выделены/i);
  });

  it('Para взрослые — официальные; женские PIDH/CPD не выделены (simplified + approxNote)', () => {
    const para = buildWafStartCard({ sex: 'male', ageYears: 30, bodyWeightKg: 70, para: 'PID' });
    expect(para.weightClass.label).toBe('75');
    expect(para.simplified).toBe(false);
    expect(para.approxNote).toBeNull();
    expect(para.multiEntryNote).toMatch(/Para-атлет/);
    expect(para.multiEntryNote).toMatch(/able-bodied/);

    // PIDH/CPD для женщин в правилах WAF 2026 не выделены → только открытая + честная пометка.
    for (const p of ['PIDH', 'CPD'] as const) {
      expect(wafClassesFor('female', 'senior', p), `female ${p}`).toEqual(['open']);
      expect(wafClassFor(200, 'female', 'senior', p).label, `female ${p}`).toBe('Open');
      const card = buildWafStartCard({ sex: 'female', ageYears: 30, bodyWeightKg: 70, para: p });
      expect(card.weightClass.label, `female ${p}`).toBe('Open');
      expect(card.simplified, `female ${p}`).toBe(true);
      expect(card.approxNote, `female ${p}`).toMatch(/Женские PIDH\/CPD/);
      expect(card.approxNote, `female ${p}`).toMatch(/не выделены/);
      expect(card.approxNote, `female ${p}`).toMatch(/уточните у организаторов/i);
    }
    // Мужские PIDH/CPD — официальные списки 2026.
    expect(wafClassesFor('male', 'senior', 'PIDH')).toEqual([80, 'open']);
    expect(wafClassesFor('male', 'senior', 'CPD')).toEqual([55, 65, 'open']);

    const allParas = ['PID', 'PIU', 'PIDH', 'PIUH', 'VI', 'HI', 'CPD', 'CPU'] as const;
    for (const p of allParas) {
      for (const sex of ['male', 'female'] as const) {
        if (sex === 'female' && (p === 'PIDH' || p === 'CPD')) continue;
        const card = buildWafStartCard({ sex, ageYears: 30, bodyWeightKg: 70, para: p });
        expect(card.simplified, `взрослый ${p}/${sex}`).toBe(false);
        expect(card.approxNote, `взрослый ${p}/${sex}`).toBeNull();
      }
    }
    const cpuW = buildWafStartCard({ sex: 'female', ageYears: 30, bodyWeightKg: 60, para: 'CPU' });
    expect(cpuW.weightClass.label).toBe('Open');
    expect(cpuW.simplified).toBe(false);
    expect(cpuW.approxNote).toBeNull();
  });

  it('мульти-зачёт 1.4.7 — текст по возрастной группе и Para', () => {
    expect(wafMultiEntryNote('subjunior')).toMatch(/Sub-Junior 15/);
    expect(wafMultiEntryNote('subjunior')).toMatch(/другие классы недоступны/i);
    expect(wafMultiEntryNote('junior')).toMatch(/Youth 23 недоступен/);
    expect(wafMultiEntryNote('junior')).toMatch(/Seniors/);
    expect(wafMultiEntryNote('youth23')).toMatch(/Seniors/);
    for (const g of ['master40', 'grandmaster50', 'sgrandmaster60', 'ssgrandmaster70'] as const) {
      expect(wafMultiEntryNote(g), g).toMatch(/только свой возрастной зачёт или Seniors/i);
    }
    expect(wafMultiEntryNote('senior')).toBeNull();
    for (const g of AGE_GROUPS) {
      expect(wafMultiEntryNote(g, 'PID'), g).toMatch(/Para-атлет/);
      expect(wafMultiEntryNote(g, 'PID'), g).toMatch(/able-bodied/);
    }
  });

  it('неизвестный/неподдерживаемый Para → нормализуется в none (без падения)', () => {
    const maleNone = wafClassesFor('male', 'senior', 'none');
    const femaleNone = wafClassesFor('female', 'senior', 'none');
    expect(wafClassesFor('male', 'senior', 'BOGUS' as any)).toEqual(maleNone);
    expect(wafClassesFor('female', 'senior', 'BOGUS' as any)).toEqual(femaleNone);
    expect(wafClassesFor('male', 'senior', undefined as any)).toEqual(maleNone);
    expect(wafClassesFor('male', 'senior', 'pid' as any)).toEqual(maleNone);
    expect(wafClassFor(84, 'male', 'senior', 'BOGUS' as any)).toEqual(wafClassFor(84, 'male', 'senior', 'none'));
    expect(wafCutTargetFor(86, 'male', 'senior', 'BOGUS' as any)).toEqual(
      wafCutTargetFor(86, 'male', 'senior', 'none'),
    );
    const bogus = buildWafStartCard({ sex: 'male', ageYears: 30, bodyWeightKg: 84, para: 'BOGUS' as any });
    const plain = buildWafStartCard({ sex: 'male', ageYears: 30, bodyWeightKg: 84 });
    expect(bogus).toEqual(plain);
    expect(bogus.simplified).toBe(false);
    expect(bogus.approxNote).toBeNull();
  });

  it('возраст <14 — eligibilityNote, обычная сетка без approxNote', () => {
    const young = buildWafStartCard({ sex: 'male', ageYears: 12, bodyWeightKg: 80, arm: 'both' });
    expect(young.eligibilityNote).toMatch(/14/);
    expect(young.simplified).toBe(false);
    expect(young.approxNote).toBeNull();
  });

  it('каждая комбинация возраст × пол × Para возвращает непустую монотонную сетку', () => {
    for (const ageGroup of AGE_GROUPS) {
      for (const sex of ['male', 'female'] as const) {
        for (const para of PARAS) {
          const classes = wafClassesFor(sex, ageGroup, para);
          expect(classes.length, `${ageGroup}/${sex}/${para}`).toBeGreaterThan(0);
          expect(classes[classes.length - 1], `${ageGroup}/${sex}/${para}`).toBe('open');
          const nums = classes.slice(0, -1) as number[];
          expect(
            nums.every((n) => typeof n === 'number' && n > 0),
            `${ageGroup}/${sex}/${para}`,
          ).toBe(true);
          for (let i = 1; i < nums.length; i++) {
            expect(nums[i], `${ageGroup}/${sex}/${para}`).toBeGreaterThan(nums[i - 1]);
          }
        }
      }
    }
  });

  it('детерминированность возвращаемых сеток', () => {
    const a = wafClassesFor('male', 'senior', 'PID');
    const b = wafClassesFor('male', 'senior', 'PID');
    expect(a).toEqual(b);
    a.push(123);
    expect(wafClassesFor('male', 'senior', 'PID')).toEqual(b);
    expect(wafClassFor(84, 'male', 'senior')).toEqual(wafClassFor(84, 'male', 'senior'));
    expect(buildWafStartCard({ sex: 'male', ageYears: 30, bodyWeightKg: 84 })).toEqual(
      buildWafStartCard({ sex: 'male', ageYears: 30, bodyWeightKg: 84 }),
    );
  });
});

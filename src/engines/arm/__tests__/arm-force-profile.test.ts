import { beforeEach, describe, expect, it } from 'vitest';
import { localIsoDate } from '../../../core/local-date';
import {
  ARM_FORCE_GRIPS,
  ARM_FORCE_PROFILE_CAP,
  ARM_FORCE_PROFILE_DISCLAIMER,
  ARM_FORCE_PROFILE_EVIDENCE,
  ARM_FORCE_PROFILE_KEY,
  ARM_FORCE_PROTOCOLS,
  buildArmForceProfileCsv,
  buildArmForceProfileJson,
  cleanArmForceProfileRecord,
  clearArmForceProfile,
  compareArmForceToTargets,
  loadArmForceProfile,
  parseArmForceProfileJson,
  removeArmForceProfileRecord,
  saveArmForceProfileMany,
  saveArmForceProfileRecord,
  summarizeArmForceProfile,
  type ArmForceProfileRecord,
} from '../arm-force-profile.engine';

const mk = (over: Partial<ArmForceProfileRecord> = {}): ArmForceProfileRecord => ({
  id: 'fp-1',
  dateIso: '2026-12-20',
  protocol: 'iso_3x3',
  grip: 'pron',
  side: 'right',
  valueKg: 27,
  ...over,
});

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('he_arm_consent_v1', '1');
});

describe('arm-force-profile: константы и доказательная рамка', () => {
  it('протоколы и хваты: whitelist ключей, RU/EN подписи, фокус', () => {
    expect(ARM_FORCE_PROTOCOLS.map((p) => p.id)).toEqual(['iso_3x3', 'iso_3x20']);
    expect(ARM_FORCE_PROTOCOLS[0].labelRu).toContain('3×3');
    expect(ARM_FORCE_PROTOCOLS[1].labelRu).toContain('3×20');
    expect(ARM_FORCE_PROTOCOLS[0].focusRu.toLowerCase()).toContain('rfd');
    expect(ARM_FORCE_PROTOCOLS[1].focusRu.toLowerCase()).toContain('выносливость');
    expect(ARM_FORCE_GRIPS.map((g) => g.id)).toEqual(['pron', 'cup', 'rising', 'side', 'back', 'hammer']);
    for (const g of ARM_FORCE_GRIPS) {
      expect(g.labelRu.trim().length).toBeGreaterThan(0);
      expect(g.labelEn.trim().length).toBeGreaterThan(0);
      expect(g.labelRu).not.toBe(g.id);
      expect(g.labelEn).not.toBe(g.id);
    }
  });

  it('disclaimer/evidence: PMID 40030076 и 41696553, «наблюдение»/«не норматив»', () => {
    expect(ARM_FORCE_PROFILE_EVIDENCE.label).toContain('не норматив');
    expect(ARM_FORCE_PROFILE_EVIDENCE.items.map((i) => i.id)).toEqual(['coletta_2025', 'gonzaga_2026']);
    expect(ARM_FORCE_PROFILE_DISCLAIMER).toContain('наблюдение');
    expect(ARM_FORCE_PROFILE_DISCLAIMER).toContain('не диагноз');
    const s = summarizeArmForceProfile([]);
    expect(s.disclaimer).toBe(ARM_FORCE_PROFILE_DISCLAIMER);
    const evidenceText = s.evidence.join(' ');
    expect(evidenceText).toContain('40030076');
    expect(evidenceText).toContain('41696553');
    expect(evidenceText).toContain('не норматив');
    expect(s.warnings.join(' ')).toContain('нет');
  });
});

describe('arm-force-profile: валидация записи', () => {
  it('отбрасывает плохие протокол/хват/сторону/дату/числа и пустую запись', () => {
    const bad: any[] = [
      null,
      {},
      mk({ id: '' }),
      mk({ id: '   ' }),
      mk({ dateIso: '2026-02-31' }),
      mk({ dateIso: '20-12-2026' }),
      mk({ dateIso: '' }),
      mk({ protocol: 'iso_1x1' as any }),
      mk({ grip: 'unknown' as any }),
      mk({ side: 'middle' as any }),
      mk({ valueKg: 0 }),
      mk({ valueKg: 400.1 }),
      mk({ rfdKgPerSec: -0.1 }),
      mk({ rfdKgPerSec: 5000.1 }),
      mk({ holdSec: -1 }),
      mk({ holdSec: 120.1 }),
      mk({ bodyWeightKg: 24.9 }),
      mk({ bodyWeightKg: 350.1 }),
      mk({ note: 123 as any }),
      { id: 'empty-values', dateIso: '2026-12-20', protocol: 'iso_3x3', grip: 'pron', side: 'left' },
      { id: 'empty-strings', dateIso: '2026-12-20', protocol: 'iso_3x3', grip: 'pron', side: 'left', valueKg: '' },
    ];
    for (const rec of bad) {
      expect(saveArmForceProfileRecord(rec), JSON.stringify(rec)).toEqual([]);
      expect(cleanArmForceProfileRecord(rec)).toBeNull();
    }
    expect(loadArmForceProfile()).toEqual([]);
  });

  it('округляет числа до 0.1, чистит id/note, режет note до 200, принимает числа строкой', () => {
    const clean = cleanArmForceProfileRecord({
      id: '  fp-r  ',
      dateIso: '2026-12-20',
      protocol: 'iso_3x3',
      grip: 'cup',
      side: 'left',
      valueKg: '27.46',
      rfdKgPerSec: 123.46,
      holdSec: 10.06,
      bodyWeightKg: 80.04,
      note: '  заметка  ',
    });
    expect(clean).toEqual({
      id: 'fp-r',
      dateIso: '2026-12-20',
      protocol: 'iso_3x3',
      grip: 'cup',
      side: 'left',
      valueKg: 27.5,
      rfdKgPerSec: 123.5,
      holdSec: 10.1,
      bodyWeightKg: 80,
      note: 'заметка',
    });
    const long = saveArmForceProfileRecord(mk({ id: 'long-note', note: 'x'.repeat(260) }));
    expect(long[0].note).toHaveLength(200);
  });

  it('достаточно одного из valueKg/rfdKgPerSec/holdSec; 0 допустим для hold/rfd', () => {
    expect(saveArmForceProfileRecord(mk({ id: 'hold', valueKg: undefined, holdSec: 20 }))).toHaveLength(1);
    expect(saveArmForceProfileRecord(mk({ id: 'hold0', valueKg: undefined, holdSec: 0 }))).toHaveLength(2);
    expect(
      saveArmForceProfileRecord(mk({ id: 'rfd', valueKg: undefined, rfdKgPerSec: 0, protocol: 'iso_3x3' })),
    ).toHaveLength(3);
  });
});

describe('arm-force-profile: storage и consent gate', () => {
  it('без he_arm_consent_v1: load=[], save=[], saveMany=[], remove=null, сырые данные не пишутся', () => {
    localStorage.removeItem('he_arm_consent_v1');
    const seed = JSON.stringify([mk({ id: 'seeded' })]);
    localStorage.setItem(ARM_FORCE_PROFILE_KEY, seed);
    expect(loadArmForceProfile()).toEqual([]);
    expect(saveArmForceProfileRecord(mk({ id: 'new' }))).toEqual([]);
    expect(saveArmForceProfileMany([mk({ id: 'new2' })])).toEqual([]);
    expect(removeArmForceProfileRecord('seeded')).toBeNull();
    expect(localStorage.getItem(ARM_FORCE_PROFILE_KEY)).toBe(seed);
    localStorage.setItem('he_arm_consent_v1', '0');
    expect(loadArmForceProfile()).toEqual([]);
    expect(saveArmForceProfileRecord(mk({ id: 'new3' }))).toEqual([]);
  });

  it('upsert по id, порядок — новейшие первыми', () => {
    saveArmForceProfileRecord(mk({ id: 'a', dateIso: '2026-12-01', valueKg: 27 }));
    saveArmForceProfileRecord(mk({ id: 'b', dateIso: '2026-12-05', valueKg: 30 }));
    const list = saveArmForceProfileRecord(mk({ id: 'a', dateIso: '2026-12-03', valueKg: 28 }));
    expect(list.map((r) => r.id)).toEqual(['b', 'a']);
    expect(list.find((r) => r.id === 'a')?.valueKg).toBe(28);
    expect(list.find((r) => r.id === 'a')?.dateIso).toBe('2026-12-03');
    expect(loadArmForceProfile()).toEqual(list);
  });

  it('кап 600: старые записи вытесняются', () => {
    for (let i = 0; i < ARM_FORCE_PROFILE_CAP + 5; i++) {
      saveArmForceProfileRecord(
        mk({
          id: `r-${i}`,
          dateIso: localIsoDate(new Date(2025, 0, 1 + i)),
          valueKg: 10 + (i % 50),
        }),
      );
    }
    const loaded = loadArmForceProfile();
    expect(loaded).toHaveLength(ARM_FORCE_PROFILE_CAP);
    expect(loaded[0].id).toBe(`r-${ARM_FORCE_PROFILE_CAP + 4}`);
    expect(loaded.some((r) => r.id === 'r-0')).toBe(false);
    expect(loaded.some((r) => r.id === 'r-5')).toBe(true);
  });

  it('битый JSON/не-массив/мусорные записи не роняют load и save', () => {
    localStorage.setItem(ARM_FORCE_PROFILE_KEY, '{broken');
    expect(loadArmForceProfile()).toEqual([]);
    localStorage.setItem(ARM_FORCE_PROFILE_KEY, JSON.stringify({ not: 'array' }));
    expect(loadArmForceProfile()).toEqual([]);
    localStorage.setItem(ARM_FORCE_PROFILE_KEY, JSON.stringify([{ bad: true }, null, mk({ id: 'ok' })]));
    expect(loadArmForceProfile().map((r) => r.id)).toEqual(['ok']);
    const saved = saveArmForceProfileRecord(mk({ id: 'after-broken' }));
    expect(saved).toHaveLength(2);
    expect(saved.some((r) => r.id === 'after-broken')).toBe(true);
    expect(saved.some((r) => r.id === 'ok')).toBe(true);
  });

  it('remove/clear работают; saveMany мержит по id и отбрасывает невалидные', () => {
    saveArmForceProfileRecord(mk({ id: 'a', dateIso: '2026-12-01', valueKg: 20 }));
    const merged = saveArmForceProfileMany([
      mk({ id: 'b', dateIso: '2026-12-02', valueKg: 25 }),
      mk({ id: 'a', dateIso: '2026-12-03', valueKg: 22 }),
      { bad: true } as any,
    ]);
    expect(merged.map((r) => r.id)).toEqual(['a', 'b']);
    expect(merged.find((r) => r.id === 'a')?.valueKg).toBe(22);
    expect(saveArmForceProfileMany([{ bad: true } as any])).toEqual([]);

    const afterRemove = removeArmForceProfileRecord('a');
    expect(afterRemove?.map((r) => r.id)).toEqual(['b']);
    expect(removeArmForceProfileRecord('missing')?.map((r) => r.id)).toEqual(['b']);
    clearArmForceProfile();
    expect(loadArmForceProfile()).toEqual([]);
    expect(localStorage.getItem(ARM_FORCE_PROFILE_KEY)).toBeNull();
  });

  it('saveMany кап 600', () => {
    const many = Array.from({ length: 610 }, (_, i) =>
      mk({ id: `m-${i}`, dateIso: localIsoDate(new Date(2024, 0, 1 + i)), valueKg: 10 }),
    );
    const saved = saveArmForceProfileMany(many);
    expect(saved).toHaveLength(ARM_FORCE_PROFILE_CAP);
    expect(saved[0].id).toBe('m-609');
    expect(saved.some((r) => r.id === 'm-0')).toBe(false);
  });
});

describe('arm-force-profile: summarize', () => {
  it('L/R асимметрия 30 vs 24 → 20% с пометкой «наблюдение, не диагноз/не норматив»', () => {
    const s = summarizeArmForceProfile([
      mk({ id: 'l', side: 'left', valueKg: 24, dateIso: '2026-12-01' }),
      mk({ id: 'r', side: 'right', valueKg: 30, dateIso: '2026-12-01' }),
    ]);
    expect(s.total).toBe(2);
    expect(s.byProtocol.iso_3x3).toBe(2);
    expect(s.byProtocol.iso_3x20).toBe(0);
    const g = s.grips.find((x) => x.grip === 'pron')!;
    expect(g.latestLeft).toBe(24);
    expect(g.latestRight).toBe(30);
    expect(g.bestLeft).toBe(24);
    expect(g.bestRight).toBe(30);
    expect(g.asymmetryPct).toBe(20);
    expect(g.asymmetryNote).toContain('наблюдение');
    expect(g.asymmetryNote).toContain('не диагноз');
    expect(g.asymmetryNote).toContain('не норматив');
    expect(g.latestByProtocol.iso_3x3).toEqual({ left: 24, right: 30 });
    expect(g.latestByProtocol.iso_3x20).toBeUndefined();
    expect(s.warnings.join(' ')).toContain('асимметрия');
  });

  it('нет асимметрии без обеих сторон или при разных протоколах L/R', () => {
    const onlyLeft = summarizeArmForceProfile([mk({ id: 'l', side: 'left', valueKg: 24 })]);
    const g1 = onlyLeft.grips[0];
    expect(g1.asymmetryPct).toBeNull();
    expect(g1.asymmetryNote).toContain('пары L/R');
    expect(g1.latestRight).toBeNull();
    expect(g1.bestRight).toBeNull();
    expect(g1.trendPct).toEqual({ left: null, right: null });

    const diffProtocols = summarizeArmForceProfile([
      mk({ id: 'l', side: 'left', protocol: 'iso_3x3', valueKg: 24, dateIso: '2026-12-01' }),
      mk({ id: 'r', side: 'right', protocol: 'iso_3x20', valueKg: 30, dateIso: '2026-12-02' }),
    ]);
    const g2 = diffProtocols.grips[0];
    expect(g2.latestLeft).toBe(24);
    expect(g2.latestRight).toBe(30);
    expect(g2.asymmetryPct).toBeNull();
    expect(g2.latestByProtocol.iso_3x3).toEqual({ left: 24 });
    expect(g2.latestByProtocol.iso_3x20).toEqual({ right: 30 });
  });

  it('тренд считается по дате (dateIso, затем id), а не по порядку массива', () => {
    const r1 = mk({ id: 'r1', side: 'left', dateIso: '2026-01-01', valueKg: 15 });
    const r2 = mk({ id: 'r2', side: 'left', dateIso: '2026-01-10', valueKg: 25 });
    const r3 = mk({ id: 'r3', side: 'left', dateIso: '2026-01-05', valueKg: 20 });
    const s = summarizeArmForceProfile([r2, r1, r3]);
    const g = s.grips[0];
    expect(g.latestLeft).toBe(25);
    expect(g.bestLeft).toBe(25);
    expect(g.trendPct.left).toBe(25);
    expect(g.trendPct.right).toBeNull();

    const tie = summarizeArmForceProfile([
      mk({ id: 'b', side: 'left', dateIso: '2026-02-01', valueKg: 12.5 }),
      mk({ id: 'a', side: 'left', dateIso: '2026-02-01', valueKg: 10 }),
    ]);
    expect(tie.grips[0].latestLeft).toBe(12.5);
    expect(tie.grips[0].trendPct.left).toBe(25);
  });

  it('протоколы не смешиваются в тренде и latestByProtocol', () => {
    const s = summarizeArmForceProfile([
      mk({ id: 'p1', side: 'left', protocol: 'iso_3x3', dateIso: '2026-01-01', valueKg: 30 }),
      mk({ id: 'p2', side: 'left', protocol: 'iso_3x20', dateIso: '2026-01-10', valueKg: 20 }),
      mk({ id: 'p4', side: 'left', protocol: 'iso_3x20', dateIso: '2026-01-15', valueKg: 22 }),
      mk({ id: 'p3', side: 'left', protocol: 'iso_3x3', dateIso: '2026-01-20', valueKg: 33 }),
    ]);
    const g = s.grips[0];
    expect(g.latestLeft).toBe(33);
    expect(g.trendPct.left).toBe(10); // 33 vs 30 (iso_3x3), не 22 (iso_3x20)
    expect(g.latestByProtocol).toEqual({ iso_3x3: { left: 33 }, iso_3x20: { left: 22 } });

    // если последний замер — первый в другом протоколе, сравнения с чужим протоколом нет
    const s2 = summarizeArmForceProfile([
      mk({ id: 'q1', side: 'left', protocol: 'iso_3x3', dateIso: '2026-01-01', valueKg: 30 }),
      mk({ id: 'q2', side: 'left', protocol: 'iso_3x3', dateIso: '2026-01-05', valueKg: 33 }),
      mk({ id: 'q3', side: 'left', protocol: 'iso_3x20', dateIso: '2026-01-10', valueKg: 20 }),
    ]);
    expect(s2.grips[0].latestLeft).toBe(20);
    expect(s2.grips[0].trendPct.left).toBeNull();
    expect(s2.byProtocol).toEqual({ iso_3x3: 2, iso_3x20: 1 });
  });

  it('хваты не смешиваются; хваты без данных не попадают в сводку', () => {
    const s = summarizeArmForceProfile([
      mk({ id: 'pron-l', grip: 'pron', side: 'left', valueKg: 30 }),
      mk({ id: 'cup-l', grip: 'cup', side: 'left', valueKg: 10 }),
      mk({ id: 'side-hold', grip: 'side', side: 'right', valueKg: undefined, holdSec: 20, protocol: 'iso_3x20' }),
      { bad: true } as any,
    ]);
    expect(s.total).toBe(3);
    expect(s.grips.map((g) => g.grip)).toEqual(['pron', 'cup', 'side']);
    expect(s.grips.find((g) => g.grip === 'pron')?.latestLeft).toBe(30);
    expect(s.grips.find((g) => g.grip === 'cup')?.latestLeft).toBe(10);
    const side = s.grips.find((g) => g.grip === 'side')!;
    expect(side.latestLeft).toBeNull();
    expect(side.latestRight).toBeNull();
    expect(side.asymmetryPct).toBeNull();
    expect(side.latestByProtocol).toEqual({});
    expect(s.warnings.join(' ')).toContain('Пропущено');
  });

  it('в пользовательских строках нет raw enum (iso_3x3/iso_3x20/left/right/pron)', () => {
    const records = [
      mk({ id: '1', grip: 'pron', side: 'left', valueKg: 24, note: '=cmd' }),
      mk({ id: '2', grip: 'pron', side: 'right', valueKg: 30 }),
      mk({ id: '3', grip: 'hammer', side: 'left', protocol: 'iso_3x20', holdSec: 20 }),
    ];
    const s = summarizeArmForceProfile(records);
    const cmp = compareArmForceToTargets(records, { pron: { left: 30, right: 30 }, cup: { left: 25 } });
    const text = [
      ...ARM_FORCE_PROTOCOLS.map((p) => p.labelRu),
      ...ARM_FORCE_GRIPS.map((g) => g.labelRu),
      ...s.grips.map((g) => `${g.labelRu} ${g.asymmetryNote}`),
      s.disclaimer,
      ...cmp.map((c) => c.label),
      buildArmForceProfileCsv(records),
    ].join('\n');
    expect(text).not.toMatch(/\biso_3x3\b/);
    expect(text).not.toMatch(/\biso_3x20\b/);
    expect(text).not.toMatch(/\bleft\b/);
    expect(text).not.toMatch(/\bright\b/);
    expect(text).not.toMatch(/\bpron\b/);
    expect(text).not.toMatch(/\bcup\b/);
  });
});

describe('arm-force-profile: план vs факт', () => {
  it('цель 30, факт 27 → −10%; протокол цели ограничивает выборку; нет данных → null', () => {
    const recs = [
      mk({ id: '1', grip: 'pron', side: 'right', protocol: 'iso_3x3', dateIso: '2026-12-10', valueKg: 27 }),
      mk({ id: '2', grip: 'pron', side: 'right', protocol: 'iso_3x20', dateIso: '2026-12-12', valueKg: 40 }),
    ];
    const cmp = compareArmForceToTargets(recs, {
      pron: { left: 30, right: 30, protocol: 'iso_3x3' },
      cup: { left: 25 },
    });
    expect(cmp.map((c) => `${c.grip}:${c.side}`)).toEqual(['pron:left', 'pron:right', 'cup:left']);

    const noData = cmp[0];
    expect(noData.latestKg).toBeNull();
    expect(noData.deltaKg).toBeNull();
    expect(noData.deltaPct).toBeNull();
    expect(noData.targetKg).toBe(30);
    expect(noData.label).toContain('нет данных');
    expect(noData.label).toContain('Пронация');
    expect(noData.label).toContain('Левая');
    expect(noData.label).not.toContain('right');

    const right = cmp[1];
    expect(right.latestKg).toBe(27);
    expect(right.deltaKg).toBe(-3);
    expect(right.deltaPct).toBe(-10);
    expect(right.label).toContain('Пронация');
    expect(right.label).toContain('Правая');
    expect(right.label).toContain('27 кг');
    expect(right.label).toContain('цель 30 кг');
    expect(right.label).toContain('-10%');
    expect(right.label).not.toContain('iso_3x3');

    const cup = cmp[2];
    expect(cup.latestKg).toBeNull();
    expect(cup.label).toContain('Cupping');
    expect(cup.label).toContain('нет данных');
  });

  it('без протокола берёт последнее значение; плохие/пустые цели игнорируются', () => {
    const recs = [
      mk({ id: '1', grip: 'pron', side: 'right', protocol: 'iso_3x3', dateIso: '2026-12-10', valueKg: 27 }),
      mk({ id: '2', grip: 'pron', side: 'right', protocol: 'iso_3x20', dateIso: '2026-12-12', valueKg: 40 }),
    ];
    const cmp = compareArmForceToTargets(recs, { pron: { right: 30 } });
    expect(cmp).toHaveLength(1);
    expect(cmp[0].latestKg).toBe(40);
    expect(cmp[0].deltaKg).toBe(10);
    expect(cmp[0].deltaPct).toBe(33.3);

    expect(compareArmForceToTargets(recs, {})).toEqual([]);
    expect(compareArmForceToTargets(recs, { pron: { left: 0, right: -5 } })).toEqual([]);
    expect(compareArmForceToTargets(recs, { pron: { left: Number.NaN } })).toEqual([]);
  });
});

describe('arm-force-profile: CSV / JSON', () => {
  it('CSV: ;-разделитель, RU-заголовки, анти-инъекция = + - @, переносы строк экранированы', () => {
    const records = [
      mk({
        id: '1',
        dateIso: '2026-12-01',
        grip: 'pron',
        side: 'left',
        protocol: 'iso_3x3',
        valueKg: 27.5,
        rfdKgPerSec: 300,
        holdSec: 3,
        bodyWeightKg: 80,
        note: '=cmd',
      }),
      mk({
        id: '2',
        dateIso: '2026-12-02',
        grip: 'cup',
        side: 'right',
        protocol: 'iso_3x20',
        valueKg: undefined,
        holdSec: 20,
        note: 'строка1\nстрока2 "кавычки"',
      }),
      mk({ id: '3', dateIso: '2026-12-03', note: '+SUM(A1)' }),
      mk({ id: '4', dateIso: '2026-12-04', note: '-1+1' }),
      mk({ id: '5', dateIso: '2026-12-05', note: '@cmd' }),
    ];
    const csv = buildArmForceProfileCsv(records);
    const lines = csv.split('\n');
    expect(lines).toHaveLength(6);
    expect(lines[0]).toContain('"Дата";"Протокол";"Хват";"Сторона"');
    expect(lines[0]).toContain('"Заметка"');
    expect(csv).toContain('"Изометрия 3×3 с"');
    expect(csv).toContain('"Пронация"');
    expect(csv).toContain('"Левая"');
    expect(csv).toContain('"Правая"');
    expect(csv).toContain('"\'=cmd"');
    expect(csv).toContain('"\'+SUM(A1)"');
    expect(csv).toContain('"\'-1+1"');
    expect(csv).toContain('"\'@cmd"');
    expect(csv).toContain('строка1\\nстрока2 ""кавычки""');
    expect(csv).not.toContain('iso_3x3');
    expect(csv).not.toContain('iso_3x20');
    // новейшие первыми
    expect(csv.indexOf('2026-12-05')).toBeLessThan(csv.indexOf('2026-12-01'));
    // невалидные не попадают
    expect(buildArmForceProfileCsv([{ bad: true } as any])).toBe(lines[0]);
  });

  it('JSON round-trip, голый массив, BOM, мусор, __proto__/constructor, кап 600', () => {
    const input = [
      mk({ id: 'b', dateIso: '2026-12-02', valueKg: 30, note: 'заметка' }),
      mk({ id: 'a', dateIso: '2026-12-01', valueKg: 27.5 }),
      { bad: true } as any,
    ];
    const json = buildArmForceProfileJson(input);
    const obj = JSON.parse(json);
    expect(obj.kind).toBe('arm-force-profile');
    expect(obj.version).toBe(1);
    expect(Array.isArray(obj.records)).toBe(true);
    const parsed = parseArmForceProfileJson(json);
    expect(parsed.rejected).toBe(0);
    expect(parsed.records.map((r) => r.id)).toEqual(['b', 'a']);
    expect(parsed.records[0].valueKg).toBe(30);
    expect(parseArmForceProfileJson('\uFEFF' + json).records).toHaveLength(2);

    const fromArray = parseArmForceProfileJson(JSON.stringify([mk({ id: 'x' })]));
    expect(fromArray).toEqual({ records: [mk({ id: 'x' })], rejected: 0 });

    for (const garbage of ['', '{oops', 'null', '42', '"text"', '{"foo":1}']) {
      expect(parseArmForceProfileJson(garbage)).toEqual({ records: [], rejected: 0 });
    }
    const mixed = parseArmForceProfileJson(JSON.stringify([mk({ id: 'ok' }), { id: 'bad' }, 42, null]));
    expect(mixed.records.map((r) => r.id)).toEqual(['ok']);
    expect(mixed.rejected).toBe(3);

    // дубли id — upsert, последний выигрывает
    const dup = parseArmForceProfileJson(JSON.stringify([mk({ id: 'd', valueKg: 20 }), mk({ id: 'd', valueKg: 25 })]));
    expect(dup.records).toHaveLength(1);
    expect(dup.records[0].valueKg).toBe(25);

    // __proto__/constructor/prototype вычищаются, прототип не загрязняется
    const payload =
      '{"__proto__":{"polluted":true},"constructor":"x","records":[' +
      JSON.stringify(mk({ id: 'proto-ok' })) +
      ',{"id":"proto-evil","dateIso":"2026-12-20","protocol":"iso_3x3","grip":"pron","side":"left","valueKg":20,"__proto__":{"polluted":true},"constructor":"x"}]}';
    const withProto = parseArmForceProfileJson(payload);
    expect(withProto.records).toHaveLength(2);
    expect(({} as any).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(withProto.records[1], '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(withProto.records[1], 'constructor')).toBe(false);

    const capRecords = Array.from({ length: ARM_FORCE_PROFILE_CAP + 50 }, (_, i) =>
      mk({ id: `cap-${i}`, dateIso: localIsoDate(new Date(2025, 0, 1 + i)), valueKg: 10 + (i % 100) }),
    );
    const capped = parseArmForceProfileJson(JSON.stringify(capRecords));
    expect(capped.records).toHaveLength(ARM_FORCE_PROFILE_CAP);
    expect(capped.rejected).toBe(50);
    expect(capped.records[0].id).toBe(`cap-${ARM_FORCE_PROFILE_CAP + 49}`);
  });
});

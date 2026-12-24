import { describe, expect, it } from 'vitest';
import {
  ARM_RULEBOOK_REGISTRY,
  ARMLIFTING_USA_2026_FLIGHTS_AND_ROUNDS,
  ARMLIFTING_USA_2026_GENERAL_RULES,
  ARMLIFTING_USA_2026_SNAPSHOT,
  armliftingFlightsRoundsCompensatoryMinutes,
  armliftingFlightsRoundsNextAttemptWeight,
  compareArmliftingFlightsRoundsOrder,
  WAF_2025_SNAPSHOT,
  WAF_2026_FOULS,
  WAF_2026_GENERAL_RULES,
  WAF_2026_INJURY_SAFETY_NOTE,
  WAF_2026_PARA_RULES,
  WAF_2026_RULES_SECTIONS,
  WAF_2026_RULES_SOURCE_VERSION,
  WAF_2026_SNAPSHOT,
  WAF_2026_UNIVERSAL_WORDS,
  WAF_2026_UNIVERSAL_WORD_SHOULDER_NOTE,
  WAF_2026_WARNINGS,
  getImplementProtocol,
  getImplementProtocolFor,
  type ImplementProtocol,
} from '../arm-rulebook';
import { evaluateWafEligibility, evaluateWafEntries, type WafWeighInRecord } from '../arm-rulebook-eligibility.engine';
import { buildAttemptStrategy, simulateImplementProtocol, simulateWafBracket } from '../arm-rulebook-simulation.engine';
import {
  ARM_RULEBOOK_STORAGE_KEY,
  clearArmRulebookRegistry,
  loadArmRulebookRegistry,
  saveArmRulebookRegistry,
  type RulebookStorage,
} from '../arm-rulebook-registry.storage';

const competitionAtIso = '2026-10-02T12:00:00Z';

function validWeighIn(overrides: Partial<WafWeighInRecord> = {}): WafWeighInRecord {
  return {
    atIso: '2026-10-01T08:00:00Z',
    bodyWeightKg: 82,
    approvedScale: true,
    clothingKg: 0,
    artificialLimbsIncluded: true,
    ...overrides,
  };
}

describe('arm rulebook registry', () => {
  it('exposes verified WAF and event-specific snapshots', () => {
    expect(ARM_RULEBOOK_REGISTRY.snapshots).toHaveLength(3);
    expect(ARM_RULEBOOK_REGISTRY.snapshots.map((snapshot) => snapshot.id)).toEqual([
      'waf-2026',
      'waf-2025',
      'armlifting-usa-2026-examples',
    ]);
    expect(WAF_2025_SNAPSHOT.rules.kind).toBe('waf');
    expect(WAF_2025_SNAPSHOT.sources[0].url).toContain('waf-armwrestling.com');
    expect(WAF_2026_SNAPSHOT.rules.kind).toBe('waf');
    expect(WAF_2026_SNAPSHOT.version).toBe('2026');
    expect(WAF_2026_SNAPSHOT.verifiedAt).toBe('2026-12-19');
    expect(WAF_2026_SNAPSHOT.sources[0].url).toBe(
      'https://www.waf-armwrestling.com/wp-content/uploads/2026/10/2026-WAF-Rules.pdf',
    );
    expect(WAF_2026_SNAPSHOT.sources[0].sections).toEqual([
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
      '5.4',
      '6',
      '7',
      '8',
    ]);
    const limitations = WAF_2026_SNAPSHOT.limitations.join(' ');
    expect(limitations).toMatch(/60\+\/70\+/);
    expect(limitations).toMatch(/PIDH и CPD/);
    expect(limitations).toContain(
      'Женские категории 60+/70+, PIDH и CPD в правилах WAF 2026 не перечислены (указаны только мужские)',
    );
    expect(limitations).toContain(
      'разделы 1.2, 2.13, 4.1.4–4.1.4.1, 5.3.2, 5.3.4, 5.3.6, 5.4, 6–8 перенесены в правила/подсказки',
    );
    expect(limitations).toContain(
      'В PDF WAF 2026 нумерация §5.3 содержит опечатки (внутри §5.3 повторяются 5.2.3, 5.2.4 и 5.3.1, а номер 5.3.2 встречается дважды — у back pressure и у pin)',
    );
    expect(limitations).toContain(
      'Поправок (amendments) к WAF 2026 на официальной странице правил и в поиске по сайту WAF на 2026-12-19 не найдено',
    );
    expect(limitations).toContain('…/2026/05/2026-WAF-Rules.pdf');
    expect(limitations).toContain('404');
    expect(limitations).toContain('Last-Modified 2026-10-23, 457056 байт, 19 PDF-страниц');
    expect(limitations).toContain('§5.3.4 описывает спортивное последствие травмы, а не медицинскую рекомендацию');
    expect(ARMLIFTING_USA_2026_SNAPSHOT.sources).toHaveLength(4);
    expect(ARMLIFTING_USA_2026_SNAPSHOT.verifiedAt).toBe('2026-12-19');
    expect(ARMLIFTING_USA_2026_SNAPSHOT.sources.map((source) => source.title)).toEqual([
      'Armlifting USA - General Rules (Google Doc, edited 12/7/25)',
      '2026 World Championships event information',
      '2026 World Super Series Rules',
      'Armlifting USA rules page and per-implement rule documents (Google Docs / Drive PDFs)',
    ]);
    for (const source of ARMLIFTING_USA_2026_SNAPSHOT.sources) expect(source.verifiedAt).toBe('2026-12-19');
    expect(ARMLIFTING_USA_2026_SNAPSHOT.sources[0].sections.join(' | ')).toMatch(/Open 13\+/);
    expect(ARMLIFTING_USA_2026_SNAPSHOT.sources[1].sections).toEqual([
      '60mm Axle max',
      'SSE Anvil max',
      '2"x5" Saxon Bar DL Medley',
    ]);
    expect(ARMLIFTING_USA_2026_SNAPSHOT.sources[2].sections).toEqual([
      'Stage 1 events',
      'Stage 2 events',
      'attempts (host may limit)',
      'weight increases (no minimum; host may disclose)',
      'miss = done / no lower weight',
    ]);
    const ausaLimitations = ARMLIFTING_USA_2026_SNAPSHOT.limitations.join(' ');
    expect(ausaLimitations).toContain('Wayback snapshots archived 2026-09-05');
    expect(ausaLimitations).toContain('fetched live on 2026-12-19');
    expect(ausaLimitations).toMatch(/stalled on 2026-12-19/);
    expect(ausaLimitations).toContain('"Novice" is mentioned in the General Rules but is not defined');
    expect(ausaLimitations).toContain(
      'Master (division/world) vs individual leaderboard conflicts are not rulebook data',
    );
    expect(ausaLimitations).toContain('Organizers may combine weight classes');
    expect(ausaLimitations).not.toMatch(/not a global Armlifting USA rulebook/i);
    expect(ausaLimitations).not.toMatch(/No global weight classes/i);
    expect(Object.isFrozen(ARM_RULEBOOK_REGISTRY)).toBe(true);
    if (WAF_2025_SNAPSHOT.rules.kind !== 'waf') throw new Error('WAF snapshot must be a WAF ruleset');
    expect(Object.isFrozen(WAF_2025_SNAPSHOT.rules.categories[0].weightClassesBySex.male)).toBe(true);
  });

  it('WAF 2026 snapshot: официальные классы, плюсовые подписи, взвешивание и мульти-зачёт', () => {
    if (WAF_2026_SNAPSHOT.rules.kind !== 'waf') throw new Error('WAF snapshot must be a WAF ruleset');
    const rules = WAF_2026_SNAPSHOT.rules;
    expect(rules.version).toBe('2026');
    expect(rules.weighIn.windowHoursBeforeCompetition).toEqual({ min: 24, max: 30 });
    expect(rules.weighIn.weightMustRegisterToZero).toBe(true);
    expect(rules.weighIn.clothingAllowanceKg).toBe(0);
    expect(rules.weighIn.maxWeightClassJump).toBe(1);
    expect(rules.multiEntryRules?.length).toBeGreaterThan(0);

    const find = (id: string) => rules.categories.find((category) => category.id === id);
    const seniorM = find('senior-male');
    expect(seniorM?.weightClassesBySex.male).toHaveLength(11);
    expect(seniorM?.weightClassesBySex.male.at(-1)).toMatchObject({ label: '+110', open: true });
    expect(seniorM?.weightClassesBySex.female).toEqual([]);

    const subJuniorM = find('sub-junior-15-male');
    expect(subJuniorM?.weightClassesBySex.male.at(-1)).toMatchObject({ label: '70+', open: true });
    const juniorF = find('junior-18-female');
    expect(juniorF?.weightClassesBySex.female.at(-1)).toMatchObject({ label: '+70', open: true });

    const ssGrandM = find('super-senior-grand-masters-70-male');
    expect(ssGrandM?.weightClassesBySex.male).toEqual([{ id: 'open', label: 'Open', limitKg: null, open: true }]);

    const cpuF = find('para-cpu-adult-female');
    expect(cpuF?.weightClassesBySex.female).toEqual([{ id: 'open', label: 'Open', limitKg: null, open: true }]);
    const pid23M = find('para-pid-junior-23-male');
    expect(pid23M?.weightClassesBySex.male).toEqual([{ id: 'open', label: 'Open', limitKg: null, open: true }]);
    const piu23F = find('para-piu-junior-23-female');
    expect(piu23F?.weightClassesBySex.female.at(-1)).toMatchObject({ label: '+50', open: true });

    // Женские 60+/70+ и PIDH/CPD в правилах не выделены — категорий нет, это отражено в limitations.
    expect(find('senior-grand-masters-60-69-female')).toBeUndefined();
    expect(find('super-senior-grand-masters-70-female')).toBeUndefined();
    expect(find('para-pidh-adult-female')).toBeUndefined();
    expect(find('para-cpd-adult-female')).toBeUndefined();
  });

  it('does not expose an unlisted sex weight class', () => {
    const seniorMale =
      WAF_2025_SNAPSHOT.rules.kind === 'waf'
        ? WAF_2025_SNAPSHOT.rules.categories.find((category) => category.id === 'senior-male')
        : null;
    const seniorFemale =
      WAF_2025_SNAPSHOT.rules.kind === 'waf'
        ? WAF_2025_SNAPSHOT.rules.categories.find((category) => category.id === 'senior-female')
        : null;
    expect(seniorMale?.weightClassesBySex.female).toEqual([]);
    expect(seniorFemale?.weightClassesBySex.male).toEqual([]);
  });
});

describe('WAF 2026 §5.4, §6–8: Para, универсальные слова, предупреждения и фолы', () => {
  it('экспортирует структурированные разделы и прикрепляет их к снапшоту WAF 2026', () => {
    expect(WAF_2026_RULES_SOURCE_VERSION).toBe('2026');
    expect(WAF_2026_RULES_SECTIONS.version).toBe('2026');
    expect(WAF_2026_RULES_SECTIONS.generalRules).toBe(WAF_2026_GENERAL_RULES);
    expect(WAF_2026_RULES_SECTIONS.paraRules).toBe(WAF_2026_PARA_RULES);
    expect(WAF_2026_RULES_SECTIONS.universalWords).toBe(WAF_2026_UNIVERSAL_WORDS);
    expect(WAF_2026_RULES_SECTIONS.warnings).toBe(WAF_2026_WARNINGS);
    expect(WAF_2026_RULES_SECTIONS.fouls).toBe(WAF_2026_FOULS);

    if (WAF_2026_SNAPSHOT.rules.kind !== 'waf') throw new Error('WAF snapshot must be a WAF ruleset');
    const rules = WAF_2026_SNAPSHOT.rules;
    expect(rules.generalRules).toBe(WAF_2026_GENERAL_RULES);
    expect(rules.paraRules).toBe(WAF_2026_PARA_RULES);
    expect(rules.universalWords).toBe(WAF_2026_UNIVERSAL_WORDS);
    expect(rules.warnings).toBe(WAF_2026_WARNINGS);
    expect(rules.fouls).toBe(WAF_2026_FOULS);
    expect(rules.sourceSections).toEqual(
      expect.arrayContaining(['1.2', '2.13', '4.1.4', '5.3.2', '5.3.4', '5.3.6', '5.4', '6', '7', '8']),
    );
    expect(WAF_2026_SNAPSHOT.limitations.join(' ')).toContain(
      'разделы 1.2, 2.13, 4.1.4–4.1.4.1, 5.3.2, 5.3.4, 5.3.6, 5.4, 6–8 перенесены в правила/подсказки',
    );
  });

  it('структура и §-источники: paraRules, warnings, fouls не пустые и каждый блок сослан на §', () => {
    expect(WAF_2026_PARA_RULES.length).toBeGreaterThanOrEqual(3);
    expect(new Set(WAF_2026_PARA_RULES.map((rule) => rule.group))).toEqual(
      new Set(['sit_down_pi', 'hearing', 'visual']),
    );
    for (const rule of WAF_2026_PARA_RULES) {
      expect(rule.id.length).toBeGreaterThan(0);
      expect(rule.title.length).toBeGreaterThan(0);
      expect(rule.lines.length).toBeGreaterThan(0);
      expect(rule.source).toContain('WAF Rules & Regulations (version 2026) §');
      for (const line of rule.lines) expect(line).toContain('§5.4.');
    }

    expect(WAF_2026_WARNINGS.length).toBeGreaterThanOrEqual(3);
    for (const line of WAF_2026_WARNINGS) expect(line).toMatch(/§[78]/);

    expect(WAF_2026_FOULS.map((item) => item.id)).toEqual([
      'fouls-8-1',
      'fouls-8-2',
      'fouls-8-3',
      'fouls-8-4',
      'fouls-8-5',
    ]);
    for (const item of WAF_2026_FOULS) {
      expect(item.title.length).toBeGreaterThan(0);
      expect(item.lines.length).toBeGreaterThanOrEqual(3);
      expect(item.source).toContain('WAF Rules & Regulations (version 2026) §8.');
      for (const line of item.lines) expect(line).toMatch(/^§8\./);
    }
  });

  it('ключевые факты §5.4: 4 рефери, контакт ягодицы, HI thumbs-up старт, VI eye mask', () => {
    const paraText = WAF_2026_PARA_RULES.map((rule) => [rule.title, ...rule.lines].join(' ')).join(' ');
    expect(paraText).toMatch(/4 рефери \(4 referees\)/);
    expect(paraText).toMatch(/2 за столом \(tabletop\) и 2 держат стулья/);
    expect(paraText).toMatch(/Часть ягодицы должна всё время касаться стула или подушки; потеря контакта — фол/);
    expect(paraText).toMatch(/registered Deaf/);
    expect(paraText).toMatch(/только подают ручные сигналы \(hand signals\)/);
    expect(paraText).toMatch(/thumbs up\) примерно на 1–2 секунды/);
    expect(paraText).toMatch(/заменяет слова «ready go» и выполняется в тишине/);
    expect(paraText).toMatch(/registered blind/);
    expect(paraText).toMatch(/eye mask or blindfold/);
    expect(paraText).toMatch(/может не давать warning, а сразу остановить матч/);
  });

  it('§6 Universal Words: 21 слово из источника + примечание про SHOULDER', () => {
    expect(WAF_2026_UNIVERSAL_WORDS).toEqual([
      'Ready',
      'Go',
      'Knuckles',
      'Elbow down',
      'Wrist',
      'Shoulders',
      'Stop',
      'Warning',
      'Winner',
      'Up',
      'Referee Grip',
      'Back',
      'Thumb Down',
      "Don't move",
      'Centre',
      'Coincidental',
      'Grip',
      'Foul',
      'Down',
      'Strap',
      'Dangerous Position',
    ]);
    expect(WAF_2026_UNIVERSAL_WORD_SHOULDER_NOTE).toContain('SHOULDER');
    expect(WAF_2026_UNIVERSAL_WORD_SHOULDER_NOTE).toContain('dangerous position');
    expect(WAF_2026_UNIVERSAL_WORD_SHOULDER_NOTE).toContain('§6');
  });

  it('§7 Warnings: раннее движение, задержка сцепления, пег; два предупреждения = один фол', () => {
    const warningsText = WAF_2026_WARNINGS.join(' ');
    expect(warningsText).toMatch(/early movement.*warning.*referee grip.*foul/i);
    expect(warningsText).toMatch(/delay «locking up».*warning/i);
    expect(warningsText).toMatch(/letting go of the peg.*warning.*без остановки матча/i);
    expect(warningsText).toMatch(/получено преимущество \(advantage\).*фол \(foul\)/i);
    expect(warningsText).toMatch(/Касание пега должно быть выше стола/);
    expect(warningsText).toMatch(/one-armed or one-hand persons/);
    expect(warningsText).toMatch(/two warnings.*one foul/i);
    expect(warningsText).toMatch(/Два фола \(two fouls\) — поражение в этом поединке/);
  });

  it('§8 Fouls: 60/30 секунд, рефери-хват, локоть, slip-out, ремень 2,5 см и неясный срыв', () => {
    const foulsText = WAF_2026_FOULS.map((item) => [item.title, ...item.lines].join(' ')).join(' ');
    expect(foulsText).toMatch(/60 секунд \(60 seconds\).*поражение \(loss\)/);
    expect(foulsText).toMatch(/более чем на 2\/3 пути вниз к подкладке/);
    expect(foulsText).toMatch(/отдых 30 секунд \(30 second rest\)/);
    expect(foulsText).toMatch(/30 секунд \(30 seconds\); если за это время хват не взят/);
    expect(foulsText).toMatch(/один палец \(one finger\)/);
    expect(foulsText).toMatch(/open hands table centre/);
    expect(foulsText).toMatch(/thumb knuckles showing/);
    expect(foulsText).toMatch(
      /совпадающим \(coincidental\): матч останавливается и перезапускается, фол никому не даётся/,
    );
    expect(foulsText).toMatch(/поднялся вертикально над подкладкой \(lifts vertically off the pad\)/);
    expect(foulsText).toMatch(/triceps or forearm/);
    expect(foulsText).toMatch(/causing a slip out/);
    expect(foulsText).toMatch(/lift fingers off opponent's hand prior to a slippage/);
    expect(foulsText).toMatch(/не уверен, кто вызвал срыв[\s\S]*?straps[\s\S]*?фол не даётся/i);
    expect(foulsText).toMatch(/2,5 см \(1"\)/);
    expect(foulsText).toMatch(/buckle side wrist first/);
    expect(foulsText).toMatch(/threaded above the strap on that wrist/);
    expect(foulsText).toMatch(/losing position.*pin pad/i);
    expect(foulsText).toMatch(/автоматический FOUL/i);
  });
});

describe('WAF 2026 §1.2, §2.13, §4.1.4, §5.3.2, §5.3.4, §5.3.6: общие правила соревнований', () => {
  it('экспортирует 7 правил с точными id, группами и §-источниками', () => {
    expect(WAF_2026_GENERAL_RULES).toHaveLength(7);
    expect(WAF_2026_GENERAL_RULES.map((rule) => rule.id)).toEqual([
      'general-1-2',
      'general-2-13',
      'general-4-1-4',
      'general-4-1-4-1',
      'general-5-3-2',
      'general-5-3-4',
      'general-5-3-6',
    ]);
    expect(WAF_2026_GENERAL_RULES.map((rule) => rule.group)).toEqual([
      'team',
      'straps',
      'equipment',
      'equipment',
      'match',
      'injury',
      'match',
    ]);
    expect(WAF_2026_GENERAL_RULES.map((rule) => rule.source)).toEqual([
      'WAF Rules & Regulations (version 2026) §1.2',
      'WAF Rules & Regulations (version 2026) §2.13',
      'WAF Rules & Regulations (version 2026) §4.1.4',
      'WAF Rules & Regulations (version 2026) §4.1.4.1',
      'WAF Rules & Regulations (version 2026) §5.3.2',
      'WAF Rules & Regulations (version 2026) §5.3.4',
      'WAF Rules & Regulations (version 2026) §5.3.6',
    ]);
    for (const rule of WAF_2026_GENERAL_RULES) {
      expect(rule.id.length).toBeGreaterThan(0);
      expect(rule.title.length).toBeGreaterThan(0);
      expect(rule.lines.length).toBeGreaterThan(0);
      for (const line of rule.lines) expect(line).toMatch(/^§\d+\.\d+/);
    }
  });

  it('точные факты §1.2, §2.13, §4.1.4–4.1.4.1, §5.3.2, §5.3.4, §5.3.6', () => {
    const text = (id: string) => {
      const rule = WAF_2026_GENERAL_RULES.find((item) => item.id === id);
      expect(rule, id).toBeDefined();
      return [rule!.title, ...rule!.lines].join(' ');
    };
    expect(text('general-1-2')).toContain('До двух спортсменов на страну (up to two competitors per Country)');
    expect(text('general-1-2')).toContain('right and left arm categories');
    expect(text('general-1-2')).toContain('Senior, Masters, Grand Masters, Disabled и Youth Divisions');

    expect(text('general-2-13')).toContain('2,5 см (1")');
    expect(text('general-2-13')).toContain('plastic or metal buckle');
    expect(text('general-2-13')).toContain('not of velcro');
    expect(text('general-2-13')).toContain('Ремни, используемые WAF, будут шириной 2,5 см (1")');

    expect(text('general-4-1-4')).toContain('wrist wraps');
    expect(text('general-4-1-4')).toContain('elbow bandages/supports');
    expect(text('general-4-1-4')).toContain('cups');
    expect(text('general-4-1-4')).toContain('protective wraps');
    expect(text('general-4-1-4')).toContain('rings');
    expect(text('general-4-1-4')).toContain('bangles');
    expect(text('general-4-1-4')).toContain('not permitted on arms');
    expect(text('general-4-1-4')).toMatch(/от плеча \(shoulder\).*до кончиков пальцев \(fingertips\)/);

    expect(text('general-4-1-4-1')).toContain('where religious rules apply');
    expect(text('general-4-1-4-1')).toContain('stretch sleeve');
    expect(text('general-4-1-4-1')).toContain('elbow-pad');
    expect(text('general-4-1-4-1')).toContain('Executive Board');
    expect(text('general-4-1-4-1')).toContain('before competition');

    expect(text('general-5-3-2')).toContain('marked centre of the table');
    expect(text('general-5-3-2')).toContain('false start');

    expect(text('general-5-3-4')).toContain('injury during competition');
    expect(text('general-5-3-4')).toContain('two-loss commitment');
    expect(text('general-5-3-4')).toContain('regarded as a loss');

    expect(text('general-5-3-6')).toContain('in strap');
    expect(text('general-5-3-6')).toContain("referee's grip");
    expect(text('general-5-3-6')).toContain("referee's grip in the strap");
    expect(text('general-5-3-6')).toContain('if both agree to do this');
  });

  it('§5.3.4: пометка безопасности только у травмы, здоровье важнее спортивного правила', () => {
    const withSafety = WAF_2026_GENERAL_RULES.filter((rule) => rule.safetyNote);
    expect(withSafety.map((rule) => rule.id)).toEqual(['general-5-3-4']);
    expect(withSafety[0].safetyNote).toBe(WAF_2026_INJURY_SAFETY_NOTE);
    expect(WAF_2026_INJURY_SAFETY_NOTE).toContain('Безопасность важнее спортивного правила');
    expect(WAF_2026_INJURY_SAFETY_NOTE).toContain('не рекомендует продолжать соревнование');
    expect(WAF_2026_INJURY_SAFETY_NOTE).toContain('Остановись и обратись к врачу');
  });
});

describe('WAF eligibility', () => {
  it('accepts a valid senior entry and selects the fitted class', () => {
    const result = evaluateWafEligibility(
      { id: 'athlete-1', sex: 'male', ageYears: 30, bodyWeightKg: 82, arm: 'left' },
      { competitionAtIso, weighIn: validWeighIn() },
    );
    expect(result.status).toBe('eligible');
    expect(result.selectedCategory?.id).toBe('senior-male');
    expect(result.weightClass?.label).toBe('85');
    expect(result.weighInHoursBefore).toBe(28);
  });

  it('fails clothing, scale, window, and category violations', () => {
    const result = evaluateWafEligibility(
      { id: 'athlete-2', sex: 'female', ageYears: 45, bodyWeightKg: 70, arm: 'right' },
      {
        competitionAtIso,
        weighIn: validWeighIn({
          atIso: '2026-10-01T20:00:00Z',
          clothingKg: 0.2,
          approvedScale: false,
          artificialLimbsIncluded: false,
        }),
      },
    );
    expect(result.status).toBe('ineligible');
    expect(result.reasons.join(' ')).toMatch(/одежд|вес|окн|протез/i);
    expect(result.selectedCategory?.id).toBe('masters-40-49-female');
  });

  it('requires review for an unknown weigh-in procedure', () => {
    const result = evaluateWafEligibility(
      { id: 'athlete-3', sex: 'male', ageYears: 30, bodyWeightKg: 82, arm: 'left' },
      { competitionAtIso },
    );
    expect(result.status).toBe('needs_review');
    expect(result.reasons.join(' ')).toMatch(/взвешиван|вес|одежд|протез/i);
  });

  it('evaluates multiple entries without changing their order', () => {
    const results = evaluateWafEntries(
      [
        { id: 'a', sex: 'male', ageYears: 30, bodyWeightKg: 82, arm: 'left' },
        { id: 'b', sex: 'female', ageYears: 20, bodyWeightKg: 50, arm: 'right' },
      ],
      { competitionAtIso, weighIn: validWeighIn() },
    );
    expect(results.map((result) => result.entryId)).toEqual(['a', 'b']);
  });

  it('uses the WAF 2026 snapshot by default (women 60+/70+ and CPU women)', () => {
    const cpuWomen = evaluateWafEligibility(
      { id: 'cpu-w', sex: 'female', ageYears: 30, bodyWeightKg: 60, arm: 'right', paraClass: 'CPU' },
      { competitionAtIso, weighIn: validWeighIn({ bodyWeightKg: 60 }) },
    );
    expect(cpuWomen.status).toBe('eligible');
    expect(cpuWomen.selectedCategory?.id).toBe('para-cpu-adult-female');
    expect(cpuWomen.weightClass?.label).toBe('Open');

    // Женщина 65 лет: женской категории 60+ в правилах нет — доступны только Seniors (1.4.7).
    const woman65 = evaluateWafEligibility(
      { id: 'w65', sex: 'female', ageYears: 65, bodyWeightKg: 65, arm: 'right' },
      { competitionAtIso, weighIn: validWeighIn({ bodyWeightKg: 65 }) },
    );
    expect(woman65.selectedCategory?.id).toBe('senior-female');
    expect(woman65.status).toBe('eligible');
  });

  it('applies WAF 2026 multi-entry rule 1.4.7', () => {
    // Junior 18 может заявиться в Seniors.
    const juniorSenior = evaluateWafEligibility(
      {
        id: 'j-senior',
        sex: 'male',
        ageYears: 17,
        bodyWeightKg: 82,
        arm: 'left',
        requestedCategoryId: 'senior-male',
      },
      { competitionAtIso, weighIn: validWeighIn() },
    );
    expect(juniorSenior.status).toBe('eligible');
    expect(juniorSenior.checks.find((check) => check.id === 'multi_entry')?.status).toBe('pass');

    // Sub-Junior 15 не может в другие классы (включая Seniors).
    const subSenior = evaluateWafEligibility(
      {
        id: 's-senior',
        sex: 'male',
        ageYears: 15,
        bodyWeightKg: 60,
        arm: 'left',
        requestedCategoryId: 'senior-male',
      },
      { competitionAtIso, weighIn: validWeighIn({ bodyWeightKg: 60 }) },
    );
    expect(subSenior.status).toBe('ineligible');
    expect(subSenior.checks.find((check) => check.id === 'multi_entry')?.status).toBe('fail');

    // Junior 18 не может в Youth 23.
    const juniorYouth = evaluateWafEligibility(
      {
        id: 'j-youth',
        sex: 'male',
        ageYears: 18,
        bodyWeightKg: 82,
        arm: 'left',
        requestedCategoryId: 'youth-23-male',
      },
      { competitionAtIso, weighIn: validWeighIn() },
    );
    expect(juniorYouth.status).toBe('ineligible');
    expect(juniorYouth.checks.find((check) => check.id === 'multi_entry')?.status).toBe('fail');

    // Masters 40+ может в Seniors.
    const masterSenior = evaluateWafEligibility(
      {
        id: 'm-senior',
        sex: 'male',
        ageYears: 45,
        bodyWeightKg: 82,
        arm: 'left',
        requestedCategoryId: 'senior-male',
      },
      { competitionAtIso, weighIn: validWeighIn() },
    );
    expect(masterSenior.status).toBe('eligible');
    expect(masterSenior.checks.find((check) => check.id === 'multi_entry')?.status).toBe('pass');

    // Para-атлет не может в able-bodied класс.
    const paraAble = evaluateWafEligibility(
      {
        id: 'p-able',
        sex: 'male',
        ageYears: 30,
        bodyWeightKg: 70,
        arm: 'left',
        paraClass: 'PID',
        requestedCategoryId: 'senior-male',
      },
      { competitionAtIso, weighIn: validWeighIn({ bodyWeightKg: 70 }) },
    );
    expect(paraAble.status).toBe('ineligible');
    expect(paraAble.checks.find((check) => check.id === 'multi_entry')?.status).toBe('fail');
  });
});

describe('Armlifting USA 2026: General Rules, Worlds и World Super Series', () => {
  it('фиксирует General Rules, глобальный флаг и ограничения без вымысла', () => {
    if (ARMLIFTING_USA_2026_SNAPSHOT.rules.kind !== 'armlifting_usa') {
      throw new Error('Armlifting USA snapshot must be an Armlifting USA ruleset');
    }
    const rules = ARMLIFTING_USA_2026_SNAPSHOT.rules;
    expect(rules.globalRulesDefined).toBe(true);
    expect(rules.generalRules).toBe(ARMLIFTING_USA_2026_GENERAL_RULES);
    expect(rules.generalRules.length).toBeGreaterThanOrEqual(5);
    const text = rules.generalRules.join(' ');
    expect(text).toContain('Open from the day the athlete turns 13');
    expect(text).toContain('Teen from 13 through the full calendar year of age 19');
    expect(text).toContain('Master I 50–59, Master II 60–69, Master III 70–79, Master IV 80+');
    expect(text).toContain('"Novice" is mentioned but not defined');
    expect(text).toContain('Men 60, 70, 80, 90, 100, 110, 125, 125+ kg');
    expect(text).toContain('Women 55, 60, 70, 80, 90, 100, 100+ kg');
    expect(text).toContain('organizers may combine classes');
    expect(text).toContain('LAST MAN STANDING');
    expect(text).toContain('RISING BAR');
    expect(text).toContain('FLIGHTS AND ROUNDS');
    expect(text).toContain('4 attempts max if successful');
    expect(text).toContain('+2.5 kg (5 lb)');
    expect(text).toContain('Wrist wraps are NOT allowed in all disciplines');
    expect(text).toContain('ordinary chalk (magnesium carbonate)');
    expect(text).toContain('minimum increment 0.25 kg or 0.1 lb');
    expect(text).toContain('calibrated or weighed plates required for records');
    expect(text).toContain('No video protest or challenge of a referee decision');
    expect(rules.sourceSections.join(' ')).toMatch(/General Rules/);
  });

  it('протоколы: Worlds и Super Series Stage 1–2, старые ошибочные id удалены', () => {
    if (ARMLIFTING_USA_2026_SNAPSHOT.rules.kind !== 'armlifting_usa') {
      throw new Error('Armlifting USA snapshot must be an Armlifting USA ruleset');
    }
    const protocols = ARMLIFTING_USA_2026_SNAPSHOT.rules.protocols;
    expect(protocols.map((protocol) => protocol.id)).toEqual([
      'worlds-axle-60mm-2026',
      'worlds-sse-anvil-2026',
      'worlds-saxon-medley-2x5-2026',
      'super-series-raptor-175-2026',
      'super-series-saxon-3x4-2026',
      'super-series-grandfather-clock-2026',
      'super-series-country-crush-2026',
      'super-series-blue-fat-gripz-2026',
      'super-series-freestyle-hub-2026',
    ]);
    expect(getImplementProtocol(ARMLIFTING_USA_2026_SNAPSHOT, 'axle-unlimited-2026')).toBeNull();
    expect(getImplementProtocol(ARMLIFTING_USA_2026_SNAPSHOT, 'saxon-unlimited-2026')).toBeNull();
    expect(getImplementProtocol(ARMLIFTING_USA_2026_SNAPSHOT, 'grandfather-clock-three-2026')).toBeNull();
    expect(new Set(protocols.map((protocol) => protocol.implement)).size).toBe(protocols.length);
    for (const protocol of protocols) {
      expect(protocol.verified).toBe(true);
      expect(protocol.scope).toBe('event_specific');
      expect(protocol.attemptPolicy.timeLimitSeconds).toBe(60);
      expect(protocol.sourceSections.length).toBeGreaterThan(0);
      expect(getImplementProtocolFor(ARMLIFTING_USA_2026_SNAPSHOT, protocol.implement)?.id).toBe(protocol.id);
    }

    const axle = getImplementProtocol(ARMLIFTING_USA_2026_SNAPSHOT, 'worlds-axle-60mm-2026')!;
    expect(axle.implement).toBe('axle_60mm');
    expect(axle.attemptPolicy.mode).toBe('one_minute_max');
    expect(axle.attemptPolicy.mode).not.toBe('unlimited');
    expect(axle.attemptPolicy.maxAttempts).toBe(1);
    expect(axle.attemptPolicy.missConsequence).toBe('not_specified');
    expect(axle.attemptPolicy.weightOrder).toBe('not_specified');
    expect(JSON.stringify(axle).toLowerCase()).not.toContain('unlimited');
    const axleText = axle.sourceSections.join(' ');
    expect(axleText).toMatch(/IWF\/IPF 450mm/);
    expect(axleText).toMatch(/DOH knuckles forward/);
    expect(axleText).toMatch(/thumbless and hook grips prohibited/);
    expect(axleText).toMatch(/no knee rebending at lockout/);
    expect(axleText).toMatch(/no video appeal/);
    expect(axleText).toMatch(/no multiple-attempts procedure and no miss consequence/);

    const anvil = getImplementProtocol(ARMLIFTING_USA_2026_SNAPSHOT, 'worlds-sse-anvil-2026')!;
    expect(anvil.attemptPolicy).toEqual({
      mode: 'unlimited',
      maxAttempts: 'unlimited',
      timeLimitSeconds: 60,
      missConsequence: 'eliminate_from_event',
      weightOrder: 'not_specified',
    });
    const anvilText = anvil.sourceSections.join(' ');
    expect(anvilText).toMatch(/no limit to how many times/);
    expect(anvilText).toMatch(/has no further attempts/);
    expect(anvilText).toMatch(/extremely wide sumo stance not permitted/);
    expect(anvilText).toMatch(/blocks under feet allowed/);
    expect(anvilText).toMatch(/thumbless not permitted/);
    expect(anvilText).toMatch(/no down signal if spinning at lockout/);

    const medley = getImplementProtocol(ARMLIFTING_USA_2026_SNAPSHOT, 'worlds-saxon-medley-2x5-2026')!;
    expect(medley.implement).toBe('saxon_bar_2x5');
    expect(medley.attemptPolicy.mode).toBe('medley_60s');
    expect(medley.attemptPolicy.missConsequence).toBe('no_elimination');
    expect(medley.attemptPolicy.timeLimitSeconds).toBe(60);
    const medleyText = medley.sourceSections.join(' ');
    expect(medleyText).toMatch(/3 loading pins\/bars/);
    expect(medleyText).toMatch(/may go back to the 1st and perform reps/);
    expect(medleyText).toMatch(/1 rep on the second pin beats 100 reps on the first pin/);
    expect(medleyText).toMatch(/does not eliminate/);
    expect(medleyText).toMatch(/50\/70\/80 points/);
    expect(medleyText).toMatch(/group-best gets 100/);
    expect(medleyText).toMatch(/hands\/fingers may not go underneath the bar/);
    expect(medleyText).toMatch(/disqualified from event/);

    const saxon3x4 = getImplementProtocol(ARMLIFTING_USA_2026_SNAPSHOT, 'super-series-saxon-3x4-2026')!;
    expect(saxon3x4.attemptPolicy).toEqual({
      mode: 'unlimited',
      maxAttempts: 'unlimited',
      timeLimitSeconds: 60,
      missConsequence: 'eliminate_from_event',
      weightOrder: 'increasing',
    });
    const saxon3x4Text = saxon3x4.sourceSections.join(' ');
    expect(saxon3x4Text).toMatch(/host must disclose if the number of attempts is limited/);
    expect(saxon3x4Text).toMatch(/no minimum weight for increases/);
    expect(saxon3x4Text).toMatch(/may not go to a lower weight/);
    expect(saxon3x4Text).toMatch(/hands\/fingers may not go underneath the bar/);
    expect(saxon3x4Text).toMatch(/rebending knees prohibited/);
    expect(saxon3x4Text).not.toMatch(/thumbless/i);

    const gfc = getImplementProtocol(ARMLIFTING_USA_2026_SNAPSHOT, 'super-series-grandfather-clock-2026')!;
    expect(gfc.attemptPolicy).toEqual({
      mode: 'unlimited',
      maxAttempts: 'unlimited',
      timeLimitSeconds: 60,
      missConsequence: 'eliminate_from_event',
      weightOrder: 'increasing',
    });
    const gfcText = gfc.sourceSections.join(' ');
    expect(gfcText).toMatch(/no limit to how many times/);
    expect(gfcText).toMatch(/has no further attempts/);
    expect(gfcText).toMatch(/loading pin <= 15"/);
    expect(gfcText).toMatch(/thumbless not permitted/);
    expect(gfcText).toMatch(/blocks under feet allowed/);
    expect(JSON.stringify(gfc)).not.toMatch(/three increasing|2\.5|Arnold/i);

    const raptor = getImplementProtocol(ARMLIFTING_USA_2026_SNAPSHOT, 'super-series-raptor-175-2026')!;
    expect(raptor.attemptPolicy).toEqual({
      mode: 'unlimited',
      maxAttempts: 'unlimited',
      timeLimitSeconds: 60,
      missConsequence: 'eliminate_from_event',
      weightOrder: 'increasing',
    });
    const raptorText = raptor.sourceSections.join(' ');
    expect(raptorText).toMatch(/10–15" loading pin/);
    expect(raptorText).toMatch(/thumbless NOT permitted/);
    expect(raptorText).toMatch(/hook grip NOT permitted/);
    expect(raptorText).toMatch(/60 seconds to complete the lift once their name is called/);
    expect(raptorText).toMatch(/dragging hand\/handle up leg = no lift/);

    const countryCrush = getImplementProtocol(ARMLIFTING_USA_2026_SNAPSHOT, 'super-series-country-crush-2026')!;
    expect(countryCrush.attemptPolicy).toEqual({
      mode: 'unlimited',
      maxAttempts: 'unlimited',
      timeLimitSeconds: 60,
      missConsequence: 'eliminate_from_event',
      weightOrder: 'increasing',
    });
    const countryCrushText = countryCrush.sourceSections.join(' ');
    expect(countryCrushText).toMatch(/authentic current handle/);
    expect(countryCrushText).toMatch(/15" loading pin/);
    expect(countryCrushText).toMatch(/thumbless not permitted/);
    expect(countryCrushText).toMatch(/body contact prohibited except incidental/);
    expect(countryCrushText).toMatch(/fail = no further attempts/);
    expect(JSON.stringify(countryCrush)).not.toMatch(/platform|2\.5|5 kg/i);

    const blueFatGripz = getImplementProtocol(ARMLIFTING_USA_2026_SNAPSHOT, 'super-series-blue-fat-gripz-2026')!;
    expect(blueFatGripz.attemptPolicy).toEqual({
      mode: 'unlimited',
      maxAttempts: 'unlimited',
      timeLimitSeconds: 60,
      missConsequence: 'eliminate_from_event',
      weightOrder: 'increasing',
    });
    const blueFatGripzText = blueFatGripz.sourceSections.join(' ');
    expect(blueFatGripzText).toMatch(/genuine Blue Fat Gripz/);
    expect(blueFatGripzText).toMatch(/bar 20 kg or 45 lb, diameter >= 27 mm/);
    expect(blueFatGripzText).toMatch(/thumbless and hook grips prohibited/);
    expect(blueFatGripzText).toMatch(/resting on thighs or downward movement disqualify/);
    expect(blueFatGripzText).toMatch(/sumo allowed/);

    const hub = getImplementProtocol(ARMLIFTING_USA_2026_SNAPSHOT, 'super-series-freestyle-hub-2026')!;
    expect(hub.attemptPolicy).toEqual({
      mode: 'unlimited',
      maxAttempts: 'unlimited',
      timeLimitSeconds: 60,
      missConsequence: 'eliminate_from_event',
      weightOrder: 'increasing',
    });
    const hubText = hub.sourceSections.join(' ');
    expect(hubText).toMatch(/Grip Genie or IronMind Hub/);
    expect(hubText).toMatch(
      /fingers in any combination above the flange\/around the perimeter \(not inside the circle\)/,
    );
    expect(hubText).toMatch(/not all fingers must touch at start/);
    expect(hubText).toMatch(/10–15" loading pin/);
  });
});

describe('Armlifting USA 2026 Flights & Rounds (General Rules, edited 12/7/25)', () => {
  it('структурированные правила совпадают с официальным Google Doc', () => {
    const rules = ARMLIFTING_USA_2026_FLIGHTS_AND_ROUNDS;
    expect(rules.rounds).toBe(3);
    expect(rules.maxFlightSize).toBe(14);
    expect(rules.groupFormation).toEqual({
      mayFormAtSessionLifters: 10,
      requiredAtSessionLifters: 15,
      approximatelyEqualSize: true,
    });
    expect(rules.openingAttemptAtWeighIn).toBe(true);
    expect(rules.attemptSubmissionSeconds).toBe(60);
    expect(rules.submissionClockStarts).toBe('lights_activated');
    expect(rules.missedSubmission).toEqual({
      incrementKg: 2.5,
      incrementLb: 5,
      afterFailedAttempt: 'failed_weight',
    });
    expect(rules.secondRoundChangeAllowed).toBe(false);
    expect(rules.firstAttemptChangesAllowed).toBe(1);
    expect(rules.firstAttemptChange).toEqual({
      direction: 'higher_or_lower',
      firstGroupDeadlineMinutesBeforeRound: 3,
      followingGroupsDeadlineAttemptsBeforePreviousGroupEnd: 3,
      afterLateAnnouncementSeconds: 60,
    });
    expect(rules.thirdRoundDeadliftChangesAllowed).toBe(2);
    expect(rules.thirdRoundChangeCondition).toBe('not_called_to_bar');
    expect(rules.weightOrder).toBe('chosen_weight_rising_bar');
    expect(rules.tieBreak).toBe('lowest_lot_number_drawn_at_weigh_in');
    expect(rules.lowerWithinRound).toBe(false);
    expect(rules.compensatoryTime).toEqual({
      appliesBelowGroupSize: 6,
      byGroupSize: [
        { groupSize: 5, minutes: 1 },
        { groupSize: 4, minutes: 2 },
        { groupSize: 3, minutes: 3 },
      ],
      maxMinutesAtRoundEnd: 3,
      selfFollowingMaxMinutes: 3,
      reloadAfterCompensatoryThenOneMinuteToBegin: true,
    });
    expect(rules.followingSelfClockMinutes).toEqual({ self: 4, lastButOne: 3, lastButTwo: 2, others: 1 });
    expect(rules.incorrectLoadOrEquipmentFailure).toEqual({
      furtherAttemptAtCorrectWeight: true,
      extraAttemptAtEndOfRound: true,
      lastLifterRestMinutes: 3,
    });
    expect(rules.notSpecified.join(' ')).toMatch(/1–2/);
    expect(rules.notSpecified.join(' ')).toMatch(/нет данных/);
    if (ARMLIFTING_USA_2026_SNAPSHOT.rules.kind !== 'armlifting_usa') {
      throw new Error('Armlifting USA snapshot must be an Armlifting USA ruleset');
    }
    expect(ARMLIFTING_USA_2026_SNAPSHOT.rules.flightsAndRounds).toBe(rules);
    const generalText = ARMLIFTING_USA_2026_GENERAL_RULES.join(' ');
    expect(generalText).toContain(
      'groups of approximately equal size may be formed at 10+ lifters in a session and must be formed at 15+',
    );
    expect(generalText).toContain('clock starts when lights activate');
    expect(generalText).toContain(
      'or the failed weight if the previous attempt failed and the lifter is not eliminated',
    );
    expect(generalText).toContain('lowest lot number drawn at weigh-in');
    expect(generalText).toContain('5 = +1 min, 4 = +2 min, 3 = +3 min');
    expect(generalText).toContain('max 3 min at the end of a round');
    expect(generalText).toContain('one change of the first attempt per lift');
    expect(generalText).toContain('two changes of the third-round deadlift attempt');
    const limitations = ARMLIFTING_USA_2026_SNAPSHOT.limitations.join(' ');
    expect(limitations).toMatch(/Compensatory time for groups of 1–2 lifters is not specified/);
    expect(limitations).toContain('нет данных');
    expect(ARMLIFTING_USA_2026_SNAPSHOT.sources[0].sections.join(' | ')).toMatch(
      /FLIGHTS AND ROUNDS \(3 rounds, flights <= 14/,
    );
  });

  it('компенсационное время: 5→1, 4→2, 3→3, 6+→0; 1–2 и мусор → null (нет данных)', () => {
    expect(armliftingFlightsRoundsCompensatoryMinutes(5)).toBe(1);
    expect(armliftingFlightsRoundsCompensatoryMinutes(4)).toBe(2);
    expect(armliftingFlightsRoundsCompensatoryMinutes(3)).toBe(3);
    expect(armliftingFlightsRoundsCompensatoryMinutes(6)).toBe(0);
    expect(armliftingFlightsRoundsCompensatoryMinutes(14)).toBe(0);
    expect(armliftingFlightsRoundsCompensatoryMinutes(2)).toBeNull();
    expect(armliftingFlightsRoundsCompensatoryMinutes(1)).toBeNull();
    expect(armliftingFlightsRoundsCompensatoryMinutes(0)).toBeNull();
    expect(armliftingFlightsRoundsCompensatoryMinutes(Number.NaN)).toBeNull();
  });

  it('порядок в раунде: вес по возрастанию, равный вес — меньший lot number', () => {
    const order = [
      { name: 'c', weightKg: 100, lotNumber: 5 },
      { name: 'b', weightKg: 100, lotNumber: 2 },
      { name: 'a', weightKg: 90, lotNumber: 9 },
    ].sort(compareArmliftingFlightsRoundsOrder);
    expect(order.map((x) => x.name)).toEqual(['a', 'b', 'c']);
    expect(compareArmliftingFlightsRoundsOrder({ weightKg: 80, lotNumber: 7 }, { weightKg: 80, lotNumber: 7 })).toBe(0);
  });

  it('следующий вес: заявка → как есть; нет заявки → +2.5 кг (5 lb) или прежний неудачный вес', () => {
    expect(armliftingFlightsRoundsNextAttemptWeight({ submittedKg: 102.5 })).toMatchObject({
      nextWeightKg: 102.5,
      appliedRule: 'submitted',
    });
    const inc = armliftingFlightsRoundsNextAttemptWeight({ previousAttemptKg: 100, previousAttemptSuccess: true });
    expect(inc.nextWeightKg).toBe(102.5);
    expect(inc.appliedRule).toBe('increment_2_5kg');
    expect(inc.note).toContain('+2.5 кг (5 lb)');
    const failed = armliftingFlightsRoundsNextAttemptWeight({ previousAttemptKg: 100, previousAttemptSuccess: false });
    expect(failed.nextWeightKg).toBe(100);
    expect(failed.appliedRule).toBe('repeat_failed_weight');
    expect(failed.note).toMatch(/неудачный/);
    expect(
      armliftingFlightsRoundsNextAttemptWeight({ previousAttemptKg: 82.5, previousAttemptSuccess: true }).nextWeightKg,
    ).toBe(85);
    const empty = armliftingFlightsRoundsNextAttemptWeight({});
    expect(empty.nextWeightKg).toBeNull();
    expect(empty.appliedRule).toBe('none');
    expect(empty.note).toMatch(/Нет данных/);
  });
});

const FIXED_THREE_PROTOCOL: ImplementProtocol = {
  id: 'synthetic-three-increasing',
  implement: 'axle_60mm',
  name: 'Synthetic three increasing weights protocol',
  eventExampleId: 'synthetic-test',
  scope: 'event_specific',
  attemptPolicy: {
    mode: 'three_increasing_weights',
    maxAttempts: 3,
    timeLimitSeconds: 60,
    missConsequence: 'not_specified',
    weightOrder: 'increasing',
  },
  sourceSections: ['synthetic test fixture'],
  verified: true,
};

describe('event attempt simulation', () => {
  it('builds an unlimited strategy without inventing a global order', () => {
    const protocol = getImplementProtocol(ARMLIFTING_USA_2026_SNAPSHOT, 'worlds-sse-anvil-2026');
    expect(protocol).not.toBeNull();
    const result = buildAttemptStrategy(protocol!, { startWeightKg: 80, stepKg: 5, attemptCount: 3 });
    expect(result.valid).toBe(true);
    expect(result.strategy?.mode).toBe('unlimited');
    expect(result.strategy?.maxAttempts).toBe('unlimited');
    expect(result.strategy?.weightsKg).toEqual([80, 85, 90]);
    expect(result.warnings.join(' ')).toMatch(/Порядок весов.*не задан/i);
  });

  it('Worlds 60mm Axle: 60-секундный максимум без unlimited и без выдуманного выбывания', () => {
    const protocol = getImplementProtocol(ARMLIFTING_USA_2026_SNAPSHOT, 'worlds-axle-60mm-2026')!;
    expect(protocol.attemptPolicy.mode).toBe('one_minute_max');
    const strategy = buildAttemptStrategy(protocol, { startWeightKg: 100, targetWeightKg: 110 });
    expect(strategy.valid).toBe(true);
    expect(strategy.strategy?.mode).toBe('one_minute_max');
    expect(strategy.strategy?.maxAttempts).toBe(1);
    expect(strategy.strategy?.weightsKg).toEqual([100]);

    const miss = simulateImplementProtocol(protocol, [{ weightKg: 100, success: false, durationSeconds: 30 }]);
    expect(miss.status).toBe('completed');
    expect(miss.missConsequence).toBe('not_specified');
    expect(miss.warnings.join(' ')).toMatch(/не выводит выбывание/i);

    const overLimit = simulateImplementProtocol(protocol, [
      { weightKg: 100, success: true },
      { weightKg: 105, success: true },
    ]);
    expect(overLimit.status).toBe('invalid');
    expect(overLimit.errors.join(' ')).toMatch(/не более 1/);
  });

  it('Worlds SSE Anvil: unlimited within 60s, miss = eliminate_from_event', () => {
    const protocol = getImplementProtocol(ARMLIFTING_USA_2026_SNAPSHOT, 'worlds-sse-anvil-2026')!;
    const simulation = simulateImplementProtocol(protocol, [
      { weightKg: 80, success: true },
      { weightKg: 85, success: false },
      { weightKg: 90, success: true },
    ]);
    expect(simulation.status).toBe('eliminated');
    expect(simulation.ignoredAttempts).toBe(1);
    expect(simulation.bestWeightKg).toBe(80);
  });

  it('Worlds 2"x5" Saxon Medley: промах на верхнем пине не выбивает из события', () => {
    const protocol = getImplementProtocol(ARMLIFTING_USA_2026_SNAPSHOT, 'worlds-saxon-medley-2x5-2026')!;
    expect(protocol.attemptPolicy.mode).toBe('medley_60s');
    expect(protocol.attemptPolicy.missConsequence).toBe('no_elimination');
    const simulation = simulateImplementProtocol(protocol, [
      { weightKg: 80, success: true },
      { weightKg: 100, success: false },
      { weightKg: 90, success: true },
    ]);
    expect(simulation.status).toBe('completed');
    expect(simulation.ignoredAttempts).toBe(0);
    expect(simulation.bestWeightKg).toBe(90);
    expect(simulation.warnings.join(' ')).not.toMatch(/не выводит выбывание/i);
  });

  it('Super Series Grandfather Clock: unlimited attempts, miss = no further attempts, increasing metadata', () => {
    const protocol = getImplementProtocol(ARMLIFTING_USA_2026_SNAPSHOT, 'super-series-grandfather-clock-2026')!;
    expect(protocol.attemptPolicy).toMatchObject({
      mode: 'unlimited',
      maxAttempts: 'unlimited',
      missConsequence: 'eliminate_from_event',
      weightOrder: 'increasing',
    });
    const strategy = buildAttemptStrategy(protocol, { startWeightKg: 80, stepKg: 5, targetWeightKg: 90 });
    expect(strategy.strategy?.weightsKg).toEqual([80, 85, 90]);
    expect(strategy.strategy?.maxAttempts).toBe('unlimited');
    expect(strategy.warnings).toEqual([]);
    // Unlimited mode is not capped at three weights.
    expect(
      buildAttemptStrategy(protocol, { startWeightKg: 80, stepKg: 5, targetWeightKg: 95 }).strategy?.weightsKg,
    ).toEqual([80, 85, 90, 95]);
    const simulation = simulateImplementProtocol(protocol, [
      { weightKg: 80, success: true, durationSeconds: 30 },
      { weightKg: 85, success: true, durationSeconds: 30 },
      { weightKg: 90, success: true, durationSeconds: 30 },
    ]);
    expect(simulation.status).toBe('completed');
    expect(simulation.bestWeightKg).toBe(90);
  });

  it('stops an event after a miss only when the scoped policy says so', () => {
    const protocol = getImplementProtocol(ARMLIFTING_USA_2026_SNAPSHOT, 'super-series-saxon-3x4-2026')!;
    const simulation = simulateImplementProtocol(protocol, [
      { weightKg: 80, success: true },
      { weightKg: 85, success: false },
      { weightKg: 90, success: true },
    ]);
    expect(simulation.status).toBe('eliminated');
    expect(simulation.ignoredAttempts).toBe(1);
    expect(simulation.bestWeightKg).toBe(80);
  });

  it('rejects invalid clock order and over-limit durations', () => {
    expect(
      simulateImplementProtocol(FIXED_THREE_PROTOCOL, [
        { weightKg: 90, success: true },
        { weightKg: 85, success: true },
        { weightKg: 95, success: true },
      ]).status,
    ).toBe('invalid');
    const protocol = getImplementProtocol(ARMLIFTING_USA_2026_SNAPSHOT, 'worlds-axle-60mm-2026')!;
    expect(simulateImplementProtocol(protocol, [{ weightKg: 80, success: true, durationSeconds: 61 }]).status).toBe(
      'invalid',
    );
  });
});

describe('WAF bracket simulation', () => {
  it('tracks two losses, country avoidance, and explicit rematch warnings', () => {
    const result = simulateWafBracket(
      [
        { id: 'a', country: 'RU' },
        { id: 'b', country: 'RU' },
        { id: 'c', country: 'US' },
      ],
      [
        { round: 1, bracket: 'upper', leftId: 'a', rightId: 'b', winnerId: 'a' },
        { round: 1, bracket: 'upper', leftId: 'c', rightId: 'a', winnerId: 'c' },
        { round: 2, bracket: 'lower', leftId: 'b', rightId: 'c', winnerId: 'b' },
        { round: 3, bracket: 'lower', leftId: 'a', rightId: 'b', winnerId: 'b' },
        { round: 4, bracket: 'lower', leftId: 'b', rightId: 'c', winnerId: 'c' },
      ],
    );
    expect(result.status).toBe('complete');
    expect(result.championId).toBe('c');
    expect(result.eliminated.map((standing) => standing.id)).toEqual(['a', 'b']);
    expect(result.warnings.join(' ')).toMatch(/same-country|rematch/i);
  });

  it('rejects an unknown winner without mutating the result', () => {
    const result = simulateWafBracket(
      [{ id: 'a' }, { id: 'b' }],
      [{ round: 1, bracket: 'upper', leftId: 'a', rightId: 'b', winnerId: 'missing' }],
    );
    expect(result.status).toBe('invalid');
    expect(result.championId).toBeNull();
    expect(result.errors.join(' ')).toMatch(/winner|unknown/i);
  });
});

describe('arm rulebook storage', () => {
  function memoryStorage(): RulebookStorage & { values: Map<string, string> } {
    const values = new Map<string, string>();
    return {
      values,
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => {
        values.set(key, value);
      },
      removeItem: (key) => {
        values.delete(key);
      },
    };
  }

  it('round-trips a registry and falls back on corrupt data', () => {
    const storage = memoryStorage();
    expect(saveArmRulebookRegistry(ARM_RULEBOOK_REGISTRY, storage)).toBe(true);
    expect(loadArmRulebookRegistry(storage).snapshots).toHaveLength(3);
    storage.setItem(ARM_RULEBOOK_STORAGE_KEY, '{broken');
    expect(loadArmRulebookRegistry(storage)).toBe(ARM_RULEBOOK_REGISTRY);
    expect(clearArmRulebookRegistry(storage)).toBe(true);
    expect(loadArmRulebookRegistry(storage)).toBe(ARM_RULEBOOK_REGISTRY);
  });
});

import { describe, expect, it } from 'vitest';
import {
  ARM_RULEBOOK_REGISTRY,
  ARMLIFTING_USA_2026_SNAPSHOT,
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
    expect(ARMLIFTING_USA_2026_SNAPSHOT.sources).toHaveLength(2);
    expect(Object.isFrozen(ARM_RULEBOOK_REGISTRY)).toBe(true);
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
    expect(result.reasons.join(' ')).toMatch(/clothing|scale|window|artificial/i);
    expect(result.selectedCategory?.id).toBe('masters-40-49-female');
  });

  it('requires review for an unknown weigh-in procedure', () => {
    const result = evaluateWafEligibility(
      { id: 'athlete-3', sex: 'male', ageYears: 30, bodyWeightKg: 82, arm: 'left' },
      { competitionAtIso },
    );
    expect(result.status).toBe('needs_review');
    expect(result.reasons.join(' ')).toMatch(/weigh-in|scale|clothing|artificial/i);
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

describe('event attempt simulation', () => {
  it('builds an unlimited strategy without inventing a global order', () => {
    const protocol = getImplementProtocol(ARMLIFTING_USA_2026_SNAPSHOT, 'axle-unlimited-2026');
    expect(protocol).not.toBeNull();
    const result = buildAttemptStrategy(protocol!, { startWeightKg: 80, stepKg: 5, attemptCount: 3 });
    expect(result.valid).toBe(true);
    expect(result.strategy?.maxAttempts).toBe('unlimited');
    expect(result.strategy?.weightsKg).toEqual([80, 85, 90]);
    expect(result.warnings.join(' ')).toMatch(/not specified/i);
  });

  it('builds and simulates three increasing clock attempts', () => {
    const protocol = getImplementProtocol(ARMLIFTING_USA_2026_SNAPSHOT, 'grandfather-clock-three-2026');
    const strategy = buildAttemptStrategy(protocol!, { startWeightKg: 80, stepKg: 5 });
    expect(strategy.strategy?.weightsKg).toEqual([80, 85, 90]);
    const simulation = simulateImplementProtocol(protocol!, [
      { weightKg: 80, success: true, durationSeconds: 30 },
      { weightKg: 85, success: true, durationSeconds: 30 },
      { weightKg: 90, success: true, durationSeconds: 30 },
    ]);
    expect(simulation.status).toBe('completed');
    expect(simulation.bestWeightKg).toBe(90);
  });

  it('stops an event after a miss only when the scoped policy says so', () => {
    const protocol = getImplementProtocol(ARMLIFTING_USA_2026_SNAPSHOT, 'saxon-unlimited-2026');
    const simulation = simulateImplementProtocol(protocol!, [
      { weightKg: 80, success: true },
      { weightKg: 85, success: false },
      { weightKg: 90, success: true },
    ]);
    expect(simulation.status).toBe('eliminated');
    expect(simulation.ignoredAttempts).toBe(1);
    expect(simulation.bestWeightKg).toBe(80);
  });

  it('rejects invalid clock order and over-limit durations', () => {
    const protocol = getImplementProtocol(ARMLIFTING_USA_2026_SNAPSHOT, 'grandfather-clock-three-2026');
    expect(
      simulateImplementProtocol(protocol!, [
        { weightKg: 90, success: true },
        { weightKg: 85, success: true },
        { weightKg: 95, success: true },
      ]).status,
    ).toBe('invalid');
    expect(simulateImplementProtocol(protocol!, [{ weightKg: 80, success: true, durationSeconds: 61 }]).status).toBe(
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

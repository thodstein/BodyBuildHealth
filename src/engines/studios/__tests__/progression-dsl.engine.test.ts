import { describe, expect, it } from 'vitest';
import {
  applyProgressionRules,
  formatProgressionDsl,
  parseProgressionDsl,
  presetProgressionRules,
  simulateProgression,
  type ProgressionInput,
  type ProgressionRule,
} from '../progression-dsl.engine';

const BASE_INPUT: ProgressionInput = {
  weightKg: 100,
  repsTop: 8,
  repsDone: [8, 8, 8],
  sets: 3,
};

function input(overrides: Partial<ProgressionInput> = {}): ProgressionInput {
  return { ...BASE_INPUT, ...overrides };
}

describe('presetProgressionRules — пресеты', () => {
  it('каждый пресет возвращает непустой список с уникальными id', () => {
    const kinds = ['linear', 'greyskull', 'double', 'triple', 'add_time'] as const;
    for (const kind of kinds) {
      const rules = presetProgressionRules(kind);
      expect(rules.length).toBeGreaterThan(0);
      expect(new Set(rules.map((r) => r.id)).size).toBe(rules.length);
      for (const rule of rules) {
        expect(rule.name.length).toBeGreaterThan(0);
      }
    }
  });

  it('linear: все повторы на верхней границе → +2.5 кг; пропуск → вес сохраняется', () => {
    const rules = presetProgressionRules('linear');
    const top = applyProgressionRules(input(), rules);
    expect(top.matchedRuleId).toBe('linear_top');
    expect(top.action).toBe('increase');
    expect(top.weightKg).toBe(102.5);
    expect(top.sets).toBe(3);
    expect(top.reps).toBe(8);
    expect(top.reason).toContain('102.5');

    const missed = applyProgressionRules(input({ repsDone: [8, 8, 7] }), rules);
    expect(missed.matchedRuleId).toBe('linear_missed');
    expect(missed.action).toBe('keep');
    expect(missed.weightKg).toBe(100);
    expect(missed.reason).toContain('без изменений');
  });

  it('greyskull: пропуск → разгрузка 10%; AMRAP выше цели на 2+ → +2.5 кг; иначе keep', () => {
    const rules = presetProgressionRules('greyskull');
    const missed = applyProgressionRules(input({ repsTop: 5, repsDone: [5, 5, 4] }), rules);
    expect(missed.matchedRuleId).toBe('greyskull_missed');
    expect(missed.action).toBe('deload');
    expect(missed.weightKg).toBe(90);
    expect(missed.reason.toLowerCase()).toContain('разгрузка');

    const amrap = applyProgressionRules(input({ repsTop: 5, repsDone: [5, 5, 8] }), rules);
    expect(amrap.matchedRuleId).toBe('greyskull_amrap');
    expect(amrap.action).toBe('increase');
    expect(amrap.weightKg).toBe(102.5);

    // Ровно цель или цель+1 — веса не прибавляем (строгий порог > repsTop + 1).
    for (const repsDone of [
      [5, 5, 5],
      [5, 5, 6],
    ]) {
      const hold = applyProgressionRules(input({ repsTop: 5, repsDone }), rules);
      expect(hold.matchedRuleId).toBeNull();
      expect(hold.action).toBe('keep');
      expect(hold.weightKg).toBe(100);
    }
  });

  it('double: все на верхней границе → +2.5 кг и сброс повторов к repsTop', () => {
    const rules = presetProgressionRules('double');
    const top = applyProgressionRules(input({ repsTop: 10, repsDone: [10, 10, 10] }), rules);
    expect(top.matchedRuleId).toBe('double_top');
    expect(top.action).toBe('increase');
    expect(top.weightKg).toBe(102.5);
    expect(top.reps).toBe(10);
    expect(top.sets).toBe(3);
  });

  it('double: не все повторы → вес тот же, цель повторов = min(repsTop, maxDone + 1)', () => {
    const rules = presetProgressionRules('double');
    const partial = applyProgressionRules(input({ repsTop: 10, repsDone: [9, 8, 8] }), rules);
    expect(partial.matchedRuleId).toBe('double_missed');
    expect(partial.action).toBe('keep');
    expect(partial.weightKg).toBe(100);
    expect(partial.reps).toBe(10);
    expect(partial.sets).toBe(3);
    expect(partial.reason).toContain('цель повторов → 10');

    const lower = applyProgressionRules(input({ repsTop: 10, repsDone: [7, 7, 7] }), rules);
    expect(lower.matchedRuleId).toBe('double_missed');
    expect(lower.action).toBe('keep');
    expect(lower.weightKg).toBe(100);
    expect(lower.reps).toBe(8);

    const empty = applyProgressionRules(input({ repsTop: 10, repsDone: [], sets: 4 }), rules);
    expect(empty.action).toBe('keep');
    expect(empty.weightKg).toBe(100);
    expect(empty.reps).toBe(10);
    expect(empty.sets).toBe(4);
  });

  it('triple: все повторы на верхней границе → +1 подход (кап 6); застой 2 недели → +2.5 кг', () => {
    const rules = presetProgressionRules('triple');
    const add = applyProgressionRules(input({ sets: 3 }), rules);
    expect(add.matchedRuleId).toBe('triple_sets');
    expect(add.action).toBe('increase');
    expect(add.sets).toBe(4);
    expect(add.weightKg).toBe(100);

    const capped = applyProgressionRules(input({ sets: 6 }), rules);
    expect(capped.matchedRuleId).toBe('triple_sets');
    expect(capped.action).toBe('keep');
    expect(capped.sets).toBe(6);
    expect(capped.weightKg).toBe(100);

    const stalled = applyProgressionRules(input({ stalledWeeks: 2 }), rules);
    expect(stalled.matchedRuleId).toBe('triple_stalled');
    expect(stalled.action).toBe('increase');
    expect(stalled.weightKg).toBe(102.5);
    expect(stalled.sets).toBe(3);
  });

  it('add_time: все на верхней границе → +1 повтор, вес неизменен', () => {
    const rules = presetProgressionRules('add_time');
    const up = applyProgressionRules(input({ repsTop: 8 }), rules);
    expect(up.matchedRuleId).toBe('add_time_plus');
    expect(up.action).toBe('increase');
    expect(up.weightKg).toBe(100);
    expect(up.reps).toBe(9);
    expect(up.sets).toBe(3);

    const second = applyProgressionRules(input({ repsTop: 9, repsDone: [9, 9, 9] }), rules);
    expect(second.reps).toBe(10);
    expect(second.weightKg).toBe(100);

    const missed = applyProgressionRules(input({ repsDone: [8, 8, 6] }), rules);
    expect(missed.matchedRuleId).toBe('add_time_missed');
    expect(missed.action).toBe('keep');
    expect(missed.reps).toBe(8);
  });
});

describe('applyProgressionRules — инварианты и защита', () => {
  it('missedReps никогда не повышает вес, даже если правило хочет прибавить', () => {
    const rules: ProgressionRule[] = [
      { id: 'rpe_up', name: 'RPE-повышение', when: { maxRpe: 9 }, then: { weightKg: 5 } },
    ];
    const decision = applyProgressionRules(input({ repsDone: [8, 7, 8], rpe: 8 }), rules);
    expect(decision.matchedRuleId).toBe('rpe_up');
    expect(decision.action).toBe('keep');
    expect(decision.weightKg).toBe(100);
    expect(decision.reason).toContain('вес не повышаем');
    expect(decision.reason).toContain('без изменений');
  });

  it('deload: по умолчанию 10%, явный deloadPct, setsDelta, никогда не ниже нуля', () => {
    const custom: ProgressionRule[] = [
      {
        id: 'rest',
        name: 'Разгрузка',
        when: { stalledWeeks: 3 },
        then: { deload: true, setsDelta: -1 },
      },
    ];
    const def = applyProgressionRules(input({ stalledWeeks: 3 }), custom);
    expect(def.action).toBe('deload');
    expect(def.weightKg).toBe(90);
    expect(def.sets).toBe(2);
    expect(def.reason).toContain('разгрузка -10%');

    const hard: ProgressionRule[] = [
      { id: 'total', name: 'Полная', when: { stalledWeeks: 9 }, then: { deloadPct: 200 } },
      { id: 'hard', name: 'Глубокая', when: { stalledWeeks: 3 }, then: { deloadPct: 20 } },
    ];
    expect(applyProgressionRules(input({ stalledWeeks: 3 }), hard).weightKg).toBe(80);
    expect(applyProgressionRules(input({ stalledWeeks: 9 }), hard).weightKg).toBe(0);
  });

  it('вес округляется до 0.5 кг и не уходит в минус', () => {
    const add: ProgressionRule[] = [{ id: 'a', name: 'A', when: { allRepsAtTop: true }, then: { weightKg: 2.5 } }];
    expect(applyProgressionRules(input({ weightKg: 100.3 }), add).weightKg).toBe(103);

    const pct: ProgressionRule[] = [{ id: 'p', name: 'P', when: { allRepsAtTop: true }, then: { weightPct: 5 } }];
    expect(applyProgressionRules(input({ weightKg: 101 }), pct).weightKg).toBe(106);

    const neg: ProgressionRule[] = [{ id: 'n', name: 'N', when: { allRepsAtTop: true }, then: { weightKg: -999 } }];
    const down = applyProgressionRules(input(), neg);
    expect(down.weightKg).toBe(0);
    expect(down.action).toBe('reduce');
  });

  it('клампы подходов 1..10 и повторов 1..30; положительный setsDelta набирает до 6', () => {
    const top: ProgressionRule[] = [{ id: 'delta', name: 'D', when: {}, then: { setsDelta: 3 } }];
    expect(applyProgressionRules(input({ sets: 4 }), top).sets).toBe(6);
    expect(applyProgressionRules(input({ sets: 8 }), top).sets).toBe(8);
    expect(applyProgressionRules(input({ sets: 4 }), top).action).toBe('increase');

    const cut: ProgressionRule[] = [{ id: 'cut', name: 'C', when: {}, then: { setsDelta: -5 } }];
    const cutDecision = applyProgressionRules(input({ sets: 2 }), cut);
    expect(cutDecision.sets).toBe(1);
    expect(cutDecision.action).toBe('reduce');

    // Без подходящего правила значения санитизируются клампами.
    expect(applyProgressionRules(input({ sets: 0 }), []).sets).toBe(1);
    expect(applyProgressionRules(input({ sets: 99 }), []).sets).toBe(10);
    expect(applyProgressionRules(input({ repsTop: 0 }), []).reps).toBe(1);
    expect(applyProgressionRules(input({ repsTop: 99 }), []).reps).toBe(30);

    const repDown: ProgressionRule[] = [{ id: 'rd', name: 'RD', when: {}, then: { repsDelta: -2 } }];
    const rdDecision = applyProgressionRules(input({ repsTop: 5 }), repDown);
    expect(rdDecision.reps).toBe(3);
    expect(rdDecision.action).toBe('reduce');
  });

  it('условия maxRir / minRir / maxRpe / stalledWeeks проверяются по наличию данных', () => {
    const rirRule: ProgressionRule[] = [
      { id: 'rir', name: 'RIR', when: { maxRir: 2, minRir: 1 }, then: { weightKg: 2.5 } },
    ];
    expect(applyProgressionRules(input({ rir: 2 }), rirRule).action).toBe('increase');
    expect(applyProgressionRules(input({ rir: 1 }), rirRule).action).toBe('increase');
    expect(applyProgressionRules(input({ rir: 0 }), rirRule).action).toBe('keep');
    expect(applyProgressionRules(input({ rir: 3 }), rirRule).action).toBe('keep');
    expect(applyProgressionRules(input(), rirRule).action).toBe('keep');

    const rpeRule: ProgressionRule[] = [{ id: 'rpe', name: 'RPE', when: { maxRpe: 8 }, then: { weightKg: 2.5 } }];
    expect(applyProgressionRules(input({ rpe: 8 }), rpeRule).action).toBe('increase');
    expect(applyProgressionRules(input({ rpe: 8.5 }), rpeRule).action).toBe('keep');
    expect(applyProgressionRules(input(), rpeRule).action).toBe('keep');
  });

  it('нет подходящего правила или список пуст → keep с точной причиной', () => {
    const empty = applyProgressionRules(input(), []);
    expect(empty).toEqual({
      matchedRuleId: null,
      matchedRuleName: null,
      action: 'keep',
      weightKg: 100,
      sets: 3,
      reps: 8,
      reason: 'Нет подходящего правила — оставляем как есть',
    });

    const noMatch = applyProgressionRules(input({ repsDone: [8, 7, 8] }), presetProgressionRules('linear'));
    expect(noMatch.matchedRuleId).toBe('linear_missed');

    const emptyReps = applyProgressionRules(input({ repsDone: [] }), presetProgressionRules('linear'));
    expect(emptyReps.matchedRuleId).toBeNull();
    expect(emptyReps.action).toBe('keep');
    expect(emptyReps.reason).toBe('Нет подходящего правила — оставляем как есть');
  });

  it('не мутирует вход и правила', () => {
    const inputObj = input({ repsDone: [8, 8, 7] });
    const rules = presetProgressionRules('linear');
    const snapshotInput = JSON.stringify(inputObj);
    const snapshotRules = JSON.stringify(rules);
    applyProgressionRules(inputObj, rules);
    expect(JSON.stringify(inputObj)).toBe(snapshotInput);
    expect(JSON.stringify(rules)).toBe(snapshotRules);
  });
});

describe('DSL: formatProgressionDsl / parseProgressionDsl', () => {
  it('round-trip всех пресетов: format → parse → equals и стабильный повторный format', () => {
    const kinds = ['linear', 'greyskull', 'double', 'triple', 'add_time'] as const;
    for (const kind of kinds) {
      const rules = presetProgressionRules(kind);
      const text = formatProgressionDsl(rules);
      expect(text.split('\n')).toHaveLength(rules.length);
      const parsed = parseProgressionDsl(text);
      expect(parsed.errors).toEqual([]);
      expect(parsed.rules).toEqual(rules);
      expect(formatProgressionDsl(parsed.rules)).toBe(text);
      // Применение правил после round-trip совпадает.
      expect(applyProgressionRules(input(), parsed.rules)).toEqual(applyProgressionRules(input(), rules));
    }
  });

  it('round-trip кастомных правил: кавычки/обратный слеш в имени, порядок ключей детерминирован', () => {
    const rules: ProgressionRule[] = [
      {
        id: 'custom-1_x',
        name: 'Правило "AMRAP" \\ с пробелами',
        when: { maxRpe: 9, allRepsAtTop: true },
        then: { setsDelta: 1, weightKg: 2.5 },
      },
    ];
    const text = formatProgressionDsl(rules);
    expect(text).toBe(
      'rule custom-1_x "Правило \\"AMRAP\\" \\\\ с пробелами" when allRepsAtTop=true,maxRpe=9 then weightKg=2.5,setsDelta=1',
    );
    const parsed = parseProgressionDsl(text);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rules).toEqual(rules);
  });

  it('пустой ввод, комментарии, пустые строки и BOM обрабатываются', () => {
    expect(formatProgressionDsl([])).toBe('');
    expect(parseProgressionDsl('')).toEqual({ rules: [], errors: [] });
    expect(parseProgressionDsl('  \n# только комментарий\n\n')).toEqual({ rules: [], errors: [] });

    const text = [
      '\uFEFF# заголовок',
      '',
      'rule r1 "Правило 1" when allRepsAtTop=true, maxRpe=9 then weightKg=2.5',
      '  # ещё комментарий',
      'rule r2 "R2" when missedReps=true then deload=true,deloadPct=10',
    ].join('\n');
    const parsed = parseProgressionDsl(text);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rules).toEqual([
      { id: 'r1', name: 'Правило 1', when: { allRepsAtTop: true, maxRpe: 9 }, then: { weightKg: 2.5 } },
      { id: 'r2', name: 'R2', when: { missedReps: true }, then: { deload: true, deloadPct: 10 } },
    ]);
  });

  it('плохие строки дают ошибки с номером строки и пропускаются, хорошие — остаются', () => {
    const lines = [
      'rule ok "Хорошее" when allRepsAtTop=true then weightKg=2.5', // 1
      'rule bad_key "Плохой ключ" when allRepsAtTop=true then speed=3', // 2
      'rule bad_num "Плохое число" when maxRpe=abc then weightKg=2.5', // 3
      'rule bad_bool "Плохой bool" when missedReps=yes then weightKg=0', // 4
      'rule bad_syntax "Без when" then weightKg=2.5', // 5
      'rule dup_key "Дубль ключа" when allRepsAtTop=true,allRepsAtTop=false then weightKg=1', // 6
      'rule num_bool "Число вместо bool" when allRepsAtTop=1 then weightKg=1', // 7
      'rule ok "Дубль id" when allRepsAtTop=true then weightKg=1', // 8
      'rule empty_then "Пусто" when allRepsAtTop=true then', // 9
      'rule bad_cond_key "Ключ условия" when rpe=8 then weightKg=1', // 10
      'rule bool_for_num "Bool вместо числа" when allRepsAtTop=true then weightKg=true', // 11
      'rule no_equals "Без равно" when allRepsAtTop=true then weightKg', // 12
    ];
    const parsed = parseProgressionDsl(lines.join('\n'));
    expect(parsed.rules).toEqual([
      { id: 'ok', name: 'Хорошее', when: { allRepsAtTop: true }, then: { weightKg: 2.5 } },
    ]);
    expect(parsed.errors).toHaveLength(11);
    for (const lineNo of [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
      expect(parsed.errors.some((e) => e.startsWith(`Строка ${lineNo}:`))).toBe(true);
    }
  });

  it('никакой код из DSL не исполняется (нет eval/Function)', () => {
    const attempts = [
      'rule evil "x" when allRepsAtTop=process.exit(1) then weightKg=2.5',
      'rule evil "x" when allRepsAtTop=true then weightKg=process.exit(1)',
      'rule evil "x" when allRepsAtTop=true then weightKg=1+1',
      'rule evil "x" when allRepsAtTop=true then __proto__=1',
      'rule evil "x" when allRepsAtTop=true then weightKg=2.5;process.exit(1)',
      'rule evil "x" when allRepsAtTop=true then weightKg=Infinity',
    ];
    for (const text of attempts) {
      const parsed = parseProgressionDsl(text);
      expect(parsed.rules).toEqual([]);
      expect(parsed.errors).toHaveLength(1);
      expect(parsed.errors[0]).toMatch(/^Строка 1:/);
    }
  });

  it('format пропускает некорректные правила (плохой id, пустые when/then, NaN)', () => {
    const rules: ProgressionRule[] = [
      { id: 'bad id', name: 'Пробел в id', when: { allRepsAtTop: true }, then: { weightKg: 1 } },
      { id: 'empty_when', name: 'Пустое условие', when: {}, then: { weightKg: 1 } },
      { id: 'nan_action', name: 'NaN', when: { allRepsAtTop: true }, then: { weightKg: Number.NaN } },
      { id: 'good', name: 'Норм', when: { allRepsAtTop: true }, then: { weightKg: 1 } },
    ];
    const text = formatProgressionDsl(rules);
    expect(text).toBe('rule good "Норм" when allRepsAtTop=true then weightKg=1');
  });
});

describe('simulateProgression', () => {
  it('linear 8 недель по умолчанию: +2.5 кг каждую неделю, детерминированно', () => {
    const rules = presetProgressionRules('linear');
    const weeks = simulateProgression({ weightKg: 100, repsTop: 8, sets: 3 }, rules, 8);
    expect(weeks).toHaveLength(8);
    expect(weeks.map((w) => w.week)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(weeks.map((w) => w.weightKg)).toEqual([102.5, 105, 107.5, 110, 112.5, 115, 117.5, 120]);
    expect(weeks.every((w) => w.action === 'increase')).toBe(true);
    expect(weeks.every((w) => w.ruleId === 'linear_top')).toBe(true);
    expect(weeks.every((w) => w.sets === 3 && w.repTarget === 8)).toBe(true);
    expect(simulateProgression({ weightKg: 100, repsTop: 8, sets: 3 }, rules, 8)).toEqual(weeks);
  });

  it('weeklyReps подменяет фактические повторы: greyskull AMRAP и разгрузка', () => {
    const rules = presetProgressionRules('greyskull');
    const weeks = simulateProgression(
      {
        weightKg: 100,
        repsTop: 5,
        sets: 3,
        weeklyReps: [
          [5, 5, 8],
          [5, 5, 4],
          [5, 5, 7],
        ],
      },
      rules,
      3,
    );
    expect(weeks[0]).toMatchObject({ week: 1, weightKg: 102.5, action: 'increase', ruleId: 'greyskull_amrap' });
    expect(weeks[1]).toMatchObject({ week: 2, weightKg: 92.5, action: 'deload', ruleId: 'greyskull_missed' });
    expect(weeks[2]).toMatchObject({ week: 3, weightKg: 95, action: 'increase', ruleId: 'greyskull_amrap' });
    expect(weeks.every((w) => w.sets === 3 && w.repTarget === 5)).toBe(true);
  });

  it('double, triple и add_time симулируются предсказуемо', () => {
    const double = simulateProgression({ weightKg: 100, repsTop: 10, sets: 3 }, presetProgressionRules('double'), 3);
    expect(double.map((w) => w.weightKg)).toEqual([102.5, 105, 107.5]);
    expect(double.every((w) => w.repTarget === 10 && w.ruleId === 'double_top')).toBe(true);

    const triple = simulateProgression({ weightKg: 100, repsTop: 8, sets: 3 }, presetProgressionRules('triple'), 7);
    expect(triple.map((w) => w.sets)).toEqual([4, 5, 6, 6, 6, 6, 6]);
    expect(triple.every((w) => w.weightKg === 100 && w.ruleId === 'triple_sets')).toBe(true);

    const addTime = simulateProgression({ weightKg: 100, repsTop: 8, sets: 3 }, presetProgressionRules('add_time'), 3);
    expect(addTime.map((w) => w.repTarget)).toEqual([9, 10, 11]);
    expect(addTime.every((w) => w.weightKg === 100 && w.action === 'increase')).toBe(true);
  });

  it('невалидный старт заменяется безопасными положительными значениями; weeks≤0 → []', () => {
    const weeks = simulateProgression(
      { weightKg: Number.NaN, repsTop: -5, sets: 0 },
      presetProgressionRules('linear'),
      2,
    );
    expect(weeks).toEqual([
      { week: 1, weightKg: 22.5, sets: 3, repTarget: 8, action: 'increase', ruleId: 'linear_top' },
      { week: 2, weightKg: 25, sets: 3, repTarget: 8, action: 'increase', ruleId: 'linear_top' },
    ]);
    expect(simulateProgression({ weightKg: 100, repsTop: 8, sets: 3 }, presetProgressionRules('linear'), 0)).toEqual(
      [],
    );
    expect(simulateProgression({ weightKg: 100, repsTop: 8, sets: 3 }, presetProgressionRules('linear'), -3)).toEqual(
      [],
    );
  });

  it('симуляция без правил — все недели keep, вес не меняется', () => {
    const weeks = simulateProgression({ weightKg: 80, repsTop: 6, sets: 4 }, [], 4);
    expect(weeks).toHaveLength(4);
    expect(weeks.every((w) => w.weightKg === 80 && w.sets === 4 && w.repTarget === 6)).toBe(true);
    expect(weeks.every((w) => w.action === 'keep' && w.ruleId === null)).toBe(true);
  });
});

/**
 * ta-attempts-rules-2026-11.test.ts — один канон попыток ТА (IWF TCRR 2025
 * §6.6.2-6.6.5): шаг 1 кг, +1 кг после удачи, 20-кг правило, прыжки Everett 2016,
 * mock-старт 3+3 и гейт уровня новичка в селекторе циклов.
 */
import { describe, it, expect } from 'vitest';
import {
  buildWLMeetPlan,
  nextAttemptAfterMake,
  validateAttemptSequence,
  wlAttemptsFor,
} from '../strength-sport-attempts.engine';
import { buildMockMeet } from '../strength-sport-ta-mock.engine';
import { rankSSCycle } from '../strength-sport-ss-selector.engine';

const has20kg = (warnings: string[] | undefined) => (warnings || []).some((w) => w.includes('20-кг'));

describe('IWF-канон попыток', () => {
  it('wlAttemptsFor округляет до 1 кг и не снижает 2-ю/3-ю ниже предыдущей', () => {
    expect(wlAttemptsFor(100, 'balanced')).toEqual({ opener: 92, second: 97, third: 102, target: 102 });
    for (const pm of [1, 2, 37, 68.4, 103.4, 160, 200, 250.7]) {
      for (const strategy of ['conservative', 'balanced', 'aggressive'] as const) {
        const a = wlAttemptsFor(pm, strategy);
        expect(Number.isInteger(a.opener), `${pm}/${strategy} opener`).toBe(true);
        expect(Number.isInteger(a.second), `${pm}/${strategy} second`).toBe(true);
        expect(Number.isInteger(a.third), `${pm}/${strategy} third`).toBe(true);
        expect(a.second, `${pm}/${strategy} second >= opener`).toBeGreaterThanOrEqual(a.opener);
        expect(a.third, `${pm}/${strategy} third >= second`).toBeGreaterThanOrEqual(a.second);
      }
    }
  });

  it('nextAttemptAfterMake: следующий вес после удачи = +1 кг', () => {
    expect(nextAttemptAfterMake(92)).toBe(93);
    expect(nextAttemptAfterMake(140)).toBe(141);
  });
});

describe('20-кг правило заявки (IWF TCRR 2025 §6.6.5)', () => {
  it('160/200 без entryTotal — предупреждение, entryRuleWarning = первый warning', () => {
    const plan = buildWLMeetPlan(160, 200, 'balanced')!;
    expect(plan.rulesWarnings).toBeDefined();
    expect(has20kg(plan.rulesWarnings)).toBe(true);
    expect(plan.entryRuleWarning).toBe(plan.rulesWarnings![0]);
  });

  it('160/200 с entryTotal 330 — 20-кг предупреждения нет', () => {
    const plan = buildWLMeetPlan(160, 200, 'balanced', { entryTotalKg: 330 })!;
    expect(has20kg(plan.rulesWarnings)).toBe(false);
  });

  it('60/75 — правил не нарушено', () => {
    const plan = buildWLMeetPlan(60, 75, 'balanced')!;
    expect(plan.rulesWarnings).toEqual([]);
    expect(plan.entryRuleWarning).toBeUndefined();
  });
});

describe('прыжки и границы заявки (Everett 2016)', () => {
  it('рывок <140 кг: прыжок >6 кг — предупреждение', () => {
    const w = validateAttemptSequence({ opener: 100, second: 107, third: 113 }, { declarationKg: 115, lift: 'snatch' });
    expect(w.join(' ')).toContain('прыжок >6 кг при рывке <140 кг');
    expect(w.join(' ')).toContain('Everett 2016');
  });

  it('рывок 140+ кг: тот же прыжок — без предупреждения', () => {
    const w = validateAttemptSequence({ opener: 140, second: 147, third: 154 }, { declarationKg: 155, lift: 'snatch' });
    expect(w.join(' ')).not.toContain('прыжок');
  });

  it('толчок: прыжок >8 кг — предупреждение, ровно 8 кг — нет', () => {
    const over = validateAttemptSequence(
      { opener: 100, second: 109, third: 118 },
      { declarationKg: 115, lift: 'cleanJerk' },
    );
    expect(over.join(' ')).toContain('прыжок >8 кг в толчке');
    const edge = validateAttemptSequence(
      { opener: 100, second: 108, third: 116 },
      { declarationKg: 115, lift: 'cleanJerk' },
    );
    expect(edge.join(' ')).not.toContain('прыжок');
  });

  it('buildWLMeetPlan собирает jump-warnings обоих лифтов в rulesWarnings', () => {
    // entryTotal 300 снимает 20-кг правило (openers 115+184=299 ≥ 280).
    const plan = buildWLMeetPlan(125, 200, 'balanced', { entryTotalKg: 300 })!;
    expect(has20kg(plan.rulesWarnings)).toBe(false);
    expect(plan.rulesWarnings!.some((w) => w.includes('рывке <140'))).toBe(true);
    expect(plan.rulesWarnings!.some((w) => w.includes('толчке'))).toBe(true);
  });

  it('третья >105% заявленного максимума и opener <85% — предупреждения', () => {
    const high = validateAttemptSequence(
      { opener: 100, second: 105, third: 110 },
      { declarationKg: 100, lift: 'snatch' },
    );
    expect(high.join(' ')).toContain('105%');
    const low = validateAttemptSequence(
      { opener: 80, second: 85, third: 90 },
      { declarationKg: 100, lift: 'cleanJerk' },
    );
    expect(low.join(' ')).toContain('opener ниже 85%');
  });
});

describe('mock-старт 3+3', () => {
  it('три попытки на лифт, тотал = 3-я рывка + 3-я толчка, warnings из канона', () => {
    const mock = buildMockMeet({ snatch: 160, cleanJerk: 200 })!;
    expect(mock.snatch).toHaveLength(3);
    expect(mock.cleanJerk).toHaveLength(3);
    expect(mock.total).toBe(mock.snatch[2] + mock.cleanJerk[2]);
    expect(mock.strategy).toBe('balanced');
    expect(has20kg(mock.warnings)).toBe(true);
    expect(mock.note).toContain('3+3');
    expect(mock.note).toContain('20-кг правило');
    expect(mock.note).toContain('симуляция');
  });

  it('entryTotal 330 убирает 20-кг warning, но jump-warning остаётся', () => {
    const mock = buildMockMeet({ snatch: 160, cleanJerk: 200 }, 'balanced', 330)!;
    expect(has20kg(mock.warnings)).toBe(false);
    expect(mock.warnings.some((w) => w.includes('толчке'))).toBe(true);
  });

  it('null, если максимум любого лифта <= 0 или отсутствует', () => {
    expect(buildMockMeet({ snatch: 0, cleanJerk: 100 })).toBeNull();
    expect(buildMockMeet({ snatch: 100, cleanJerk: 0 })).toBeNull();
    expect(buildMockMeet({ snatch: 100 })).toBeNull();
    expect(buildMockMeet({})).toBeNull();
  });
});

describe('селектор циклов: гейт уровня новичка', () => {
  it('блокирует ss-ta-russian-12 новичку и разрешает ss-ta-technique-6', () => {
    const ranked = rankSSCycle({ mode: 'weightlifting', level: 'beginner', daysPerWeek: 4, weeks: 6 });
    const russian = ranked.find((r) => r.cycle.meta.id === 'ss-ta-russian-12')!;
    expect(russian.blocked).toContain('новичку недоступен');
    expect(russian.score).toBe(-1000);
    expect(russian.fit).toBe('stretch');
    const technique = ranked.find((r) => r.cycle.meta.id === 'ss-ta-technique-6')!;
    expect(technique.blocked).toBeUndefined();
  });

  it('intermediate/advanced гейт не блокирует', () => {
    const int = rankSSCycle({ mode: 'weightlifting', level: 'intermediate', daysPerWeek: 5, weeks: 12 });
    expect(int.find((r) => r.cycle.meta.id === 'ss-ta-russian-12')!.blocked).toBeUndefined();
    const adv = rankSSCycle({ mode: 'weightlifting', level: 'advanced', daysPerWeek: 5, weeks: 12 });
    expect(adv.find((r) => r.cycle.meta.id === 'ss-ta-russian-12')!.blocked).toBeUndefined();
  });
});

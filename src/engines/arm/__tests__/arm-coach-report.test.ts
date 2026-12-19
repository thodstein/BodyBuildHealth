import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildArmPlan } from '../arm-builder.engine';
import { finalizeArmPlan } from '../arm-finalize.engine';
import { auditArmPlan } from '../arm-plan-audit.engine';
import { scoreArmPlan } from '../arm-plan-score.engine';
import { buildArmRecommendations } from '../arm-recommendations.engine';
import { armExerciseQuality } from '../arm-exercise-quality';
import { buildArmCoachReportMd, armCoachReportFileName } from '../arm-export.engine';

function makePlan(weeks = 2): any {
  let p: any = buildArmPlan({
    discipline: 'armwrestling',
    patternId: 'arm_4_upper_lower',
    level: 'intermediate',
    goal: 'strength',
    technique: 'balanced',
    weeks,
  });
  p = finalizeArmPlan(p, { level: 'intermediate' });
  return p;
}

const basePlan: any = makePlan(2);

function allExercises(p: any): any[] {
  return (p.weeks || []).flatMap((w: any) => (w.sessions || []).flatMap((s: any) => s.exercises || []));
}

function firstSessionWithExercises(p: any): any {
  for (const wk of p.weeks || []) {
    for (const sess of wk.sessions || []) {
      if (Array.isArray(sess.exercises) && sess.exercises.length > 0) return sess;
    }
  }
  return null;
}

function clonePlan(): any {
  return JSON.parse(JSON.stringify(basePlan));
}

describe('arm-coach-report', () => {
  it('шапка и мета: pattern.name, дисциплина, уровень, недели', () => {
    const md = buildArmCoachReportMd(basePlan);
    expect(md.startsWith(`# ARM-план: ${basePlan.pattern.name}`)).toBe(true);
    expect(md).toContain('**Дисциплина:** Армрестлинг');
    expect(md).toContain('**Уровень:** средний');
    expect(md).not.toContain('(intermediate)');
    expect(md).toContain('**Недель:** 2');
    expect(md).toContain('## Сводка');
  });

  it('сводка: паттерн, сессии/нед, упражнения/сеты, рационал', () => {
    const md = buildArmCoachReportMd(basePlan);
    const firstSessions = basePlan.weeks[0].sessions.length;
    const totalEx = allExercises(basePlan).length;
    const totalSets = allExercises(basePlan).reduce((a: number, e: any) => a + (Number(e.sets) || 0), 0);
    expect(md).toContain(`- Паттерн: ${basePlan.pattern.name}`);
    expect(md).not.toContain(basePlan.pattern.id);
    expect(md).toContain('сессий/нед:');
    expect(md).toContain(`(первая неделя: ${firstSessions})`);
    expect(md).toContain(`Упражнений: ${totalEx} · сетов всего: ${totalSets}`);
    expect(basePlan.rationale.length).toBeGreaterThan(0);
    expect(md).toContain('Рационал:');
    const firstRat = String(basePlan.rationale[0]).replace(/\s+/g, ' ').trim().slice(0, 30);
    expect(md).toContain(firstRat);
  });

  it('недели: заголовки и строки сессия/упражнение sets×reps', () => {
    const md = buildArmCoachReportMd(basePlan);
    expect(md).toContain('## Недели');
    expect(md).toContain('### Неделя 1');
    expect(md).toContain('### Неделя 2');
    const sess = firstSessionWithExercises(basePlan);
    const ex = sess.exercises[0];
    const [lo, hi] = ex.repsRange;
    expect(md).toContain('Стол — тяж');
    expect(md).not.toContain(sess.sessionTag);
    expect(md).toContain(`: ${ex.name} — ${ex.sets}×${lo}-${hi}`);
    expect(md).not.toContain('~0 кг');
  });

  it('вес из workSets: ~кг при > 0, без ~0', () => {
    const clone = clonePlan();
    const ex = firstSessionWithExercises(clone).exercises[0];
    ex.workSets = [{ ...(ex.workSets?.[0] || {}), weight: 12.5 }];
    const md = buildArmCoachReportMd(clone);
    expect(md).toContain('· ~12.5 кг');
    expect(md).not.toContain('~0 кг');
  });

  it('суффикс качества Tier/SFR для известного exerciseId; неизвестный id — без суффикса', () => {
    const known = allExercises(basePlan).find((e: any) => e.exerciseId && armExerciseQuality(String(e.exerciseId)));
    expect(known).toBeTruthy();
    const q = armExerciseQuality(String(known.exerciseId))!;
    const md = buildArmCoachReportMd(basePlan);
    expect(md).toContain(`Класс ${q.tier} · SFR ${q.sfr}/5`);

    const clone = clonePlan();
    const firstEx = firstSessionWithExercises(clone).exercises[0];
    const name = firstEx.name;
    firstEx.exerciseId = 'unknown_arm_ex_xyz';
    const md2 = buildArmCoachReportMd(clone);
    const line = md2.split('\n').find((l: string) => l.includes(`: ${name} —`));
    expect(line).toBeTruthy();
    expect(line).not.toContain('Класс ');
  });

  it('качество: score/100, band, weekly-строки и эвристическая пометка', () => {
    const score = scoreArmPlan(basePlan);
    const md = buildArmCoachReportMd(basePlan);
    expect(md).toContain('## Качество и безопасность');
    expect(md).toContain(`**${score.score}/100**`);
    expect(md).not.toContain(`(${score.band})`);
    expect(md).toMatch(/(?:—|-) (?:отлично|хорошо|удовлетворительно|слабо)/);
    expect(md).toMatch(/эвристика репозитория, не медицинская норма/);
    expect(md).toContain(`Н1 · ${score.weekly[0].sets} сетов`);
  });

  it('валидация blocked: причины экспорта перечислены', () => {
    const blocked = {
      ...basePlan,
      validation: {
        valid: false,
        errors: [],
        warnings: [],
        status: 'blocked',
        blocked: ['Ось humerus high', 'Плечо: стоп-сигнал'],
      },
    };
    const md = buildArmCoachReportMd(blocked);
    expect(md).toContain('**Экспорт заблокирован:**');
    expect(md).toContain('Ось humerus high');
    expect(md).toContain('Плечо: стоп-сигнал');
    expect(md).toContain('Статус: заблокирован');
    expect(md).toContain('блокировки: 2');
  });

  it('валидация: counts и списки ошибок/предупреждений; без validation — честно нет данных', () => {
    const withVal = {
      ...basePlan,
      validation: { valid: false, errors: ['E1'], warnings: ['W1', 'W2'], blocked: [], status: 'warning' },
    };
    const md = buildArmCoachReportMd(withVal);
    expect(md).toContain('ошибки: 1 · блокировки: 0 · предупреждения: 2');
    expect(md).toContain('ошибка: E1');
    expect(md).toContain('предупреждение: W1');
    expect(md).toContain('предупреждение: W2');

    const noVal = { ...basePlan, validation: undefined };
    const md2 = buildArmCoachReportMd(noVal);
    expect(md2).toContain('Нет данных валидации.');
    expect(md2).not.toContain('**Экспорт заблокирован:**');
  });

  it('аудит покрытия: покрытие %, missing/duplicates из auditArmPlan', () => {
    const audit = auditArmPlan(basePlan);
    expect(audit).toBeTruthy();
    const md = buildArmCoachReportMd(basePlan);
    expect(md).toContain('## Аудит покрытия');
    expect(md).toContain(
      `Покрытие: ${audit!.covered.length}/${audit!.covered.length + audit!.missing.length} (${audit!.coveragePct}%)`,
    );
    expect(md).toContain('- Не покрыты:');
    expect(md).toContain('- Дубли в неделе 1:');
  });

  it('аудит: битый getter недели не роняет отчёт — секция аудита честно «нет данных»', () => {
    const lastIdx = basePlan.weeks.length - 1;
    // auditArmPlan читает deload последней недели в проходе «последняя рабочая неделя».
    const throwingWeek = Object.create(basePlan.weeks[lastIdx], {
      deload: {
        get() {
          throw new Error('boom');
        },
      },
    });
    const broken = { ...basePlan, weeks: [...basePlan.weeks.slice(0, lastIdx), throwingWeek] };
    let md = '';
    expect(() => {
      md = buildArmCoachReportMd(broken);
    }).not.toThrow();
    expect(md).toMatch(/нет данных аудита/i);
    expect(md).toContain('### Неделя 1');
  });

  it('что делать дальше: рекомендации движка с источником', () => {
    const md = buildArmCoachReportMd(basePlan);
    const rec = buildArmRecommendations({ plan: basePlan });
    expect(md).toContain('## Что делать дальше');
    expect(rec.items.length).toBeGreaterThan(0);
    const text = rec.items[0].text;
    expect(md).toContain(text.slice(0, Math.min(80, text.length)));
    expect(md).toContain('источник: ACWR');
    expect(md).not.toMatch(/источник: arm-/);
  });

  it('todayIso только когда передан; без него даты нет; два вызова детерминированы', () => {
    const without = buildArmCoachReportMd(basePlan);
    expect(without).not.toContain('**Дата:**');
    expect(without).not.toMatch(/\b20\d{2}-\d{2}-\d{2}\b/);
    expect(buildArmCoachReportMd(basePlan)).toBe(without);

    const withDate = buildArmCoachReportMd(basePlan, { todayIso: '2026-12-18', athleteName: 'Иван' });
    expect(withDate).toContain('**Дата:** 2026-12-18');
    expect(withDate).toContain('**Атлет:** Иван');
  });

  it('битый план: null/{}/weeks не массив — без throw, минимальный markdown', () => {
    for (const bad of [null, undefined, {}, { weeks: 'x' }, { weeks: [] }, 42, 'oops']) {
      let md = '';
      expect(() => {
        md = buildArmCoachReportMd(bad as any);
      }).not.toThrow();
      expect(md).toContain('# ARM-план');
      expect(md).toContain('План не передан/не собран');
      expect(md).toContain('Отчёт сформирован ARM-планировщиком (локально)');
    }
  });

  it('план без pattern/дисциплины/уровня: честные «—» и пустые недели', () => {
    const bare: any = { weeks: [{ week: 1, sessions: [] }] };
    const md = buildArmCoachReportMd(bare);
    expect(md).toContain('# ARM-план: —');
    expect(md).toContain('**Дисциплина:** —');
    expect(md).toContain('**Уровень:** —');
    expect(md).toContain('### Неделя 1');
    expect(md).toContain('- нет сессий');
  });

  it('санитизация: переводы строк в имени упражнения/сессии не создают markdown-заголовки', () => {
    const clone = clonePlan();
    const sess = firstSessionWithExercises(clone);
    sess.sessionTag = 'A\n## evil';
    sess.exercises[0].name = 'x\n## hack';
    const md = buildArmCoachReportMd(clone);
    expect(md).toContain('x ## hack');
    expect(md).not.toContain('x\n## hack');
    expect(md.split('\n').some((l: string) => l.startsWith('## hack'))).toBe(false);
    expect(md.split('\n').some((l: string) => l.startsWith('## evil'))).toBe(false);
  });

  it('маркеры недели: deload/taper/peak/block в заголовке', () => {
    const clone = clonePlan();
    clone.weeks[0] = {
      ...clone.weeks[0],
      phase: 'deload',
      deload: true,
      taper: true,
      block: 'Блок 1',
      peak: { priority: 'A', name: 'Чемпионат' },
    };
    const md = buildArmCoachReportMd(clone);
    const heading = md.split('\n').find((l: string) => l.startsWith('### Неделя 1'));
    expect(heading).toBeTruthy();
    expect(heading).toContain('делод');
    expect(heading).toContain('тейпер');
    expect(heading).toContain('старт A «Чемпионат»');
    expect(heading).toContain('блок: Блок 1');
  });

  it('дисклеймер в обычном и минимальном отчёте', () => {
    const md = buildArmCoachReportMd(basePlan);
    expect(md).toContain('Отчёт сформирован ARM-планировщиком (локально).');
    expect(md).toContain('практика/эвристика репозитория, не медицинская норма');
    expect(md).toContain('при боли/травме — к врачу');
    expect(md).toContain('WAF-правила — сверяйте с организаторами.');
    expect(buildArmCoachReportMd(null)).toContain('WAF-правила — сверяйте с организаторами.');
  });

  it('исходник новых функций чистый: без Date.now / new Date / Math.random', () => {
    const src = readFileSync(resolve(__dirname, '../arm-export.engine.ts'), 'utf8');
    const start = src.indexOf('export function buildArmCoachReportMd');
    expect(start).toBeGreaterThan(-1);
    const region = src.slice(start);
    expect(region).toContain('export function armCoachReportFileName');
    expect(region).not.toMatch(/Date\.now|new\s+Date|Math\.random/);
  });

  it('имя файла: arm-plan-<slug>-<weeks>w-<today>.md, безопасный ASCII', () => {
    const name = armCoachReportFileName(basePlan, '2026-12-18');
    expect(name.endsWith('.md')).toBe(true);
    expect(name).toMatch(/^arm-plan-[a-z0-9-]+-2w-2026-12-18\.md$/);
    expect(name).not.toMatch(/[\s/\\:*?"<>|\u0000-\u001f]/);
    expect(name).not.toMatch(/[а-яё]/i);
    const noDate = armCoachReportFileName(basePlan);
    expect(noDate).toMatch(/^arm-plan-[a-z0-9-]+-2w-report\.md$/);
  });

  it('lookup-карты: __proto__/constructor/toString не дают [object Object]/function, а честный фолбэк', () => {
    const clone = clonePlan();
    delete clone.discipline;
    delete clone.level;
    clone.inputSnapshot = {
      ...(clone.inputSnapshot && typeof clone.inputSnapshot === 'object' ? clone.inputSnapshot : {}),
      discipline: '__proto__',
      level: 'constructor',
    };
    clone.weeks[0].phase = 'toString';
    clone.weeks[1].phase = 'constructor';
    const md = buildArmCoachReportMd(clone);
    expect(md).not.toContain('[object Object]');
    expect(md).not.toContain('function');
    expect(md).toContain('**Дисциплина:** __proto__');
    expect(md).toContain('**Уровень:** constructor');
    expect(md).toContain('toString');
    expect(md).toContain('### Неделя 2 — constructor');
  });

  it('злые числовые поля (week/sets/weight с бросающими valueOf/toString): без throw, фолбэк недели', () => {
    const evil = {
      valueOf() {
        throw new Error('bad valueOf');
      },
      toString() {
        throw new Error('bad toString');
      },
    };
    const clone = clonePlan();
    clone.weeks[0].week = evil;
    const sess = firstSessionWithExercises(clone);
    const ex = sess.exercises[0];
    const exName = ex.name;
    ex.sets = evil;
    if (ex.workSets?.[0]) ex.workSets[0].weight = evil;
    let md = '';
    expect(() => {
      md = buildArmCoachReportMd(clone);
    }).not.toThrow();
    expect(md).toContain('# ARM-план:');
    expect(md).toContain('## Недели');
    expect(md).toContain('### Неделя 1');
    expect(md).toContain('### Неделя 2');
    expect(md).toContain(`: ${exName} — 0×`);
    expect(md).not.toContain('NaN');
  });

  it('злые opts: todayIso с бросающим toString и athleteName-getter — без throw', () => {
    const hostileOpts: any = {
      todayIso: {
        valueOf() {
          throw new Error('date valueOf boom');
        },
        toString() {
          throw new Error('date toString boom');
        },
      },
    };
    Object.defineProperty(hostileOpts, 'athleteName', {
      enumerable: true,
      get() {
        throw new Error('name getter boom');
      },
    });
    let md = '';
    expect(() => {
      md = buildArmCoachReportMd(basePlan, hostileOpts);
    }).not.toThrow();
    expect(md).toContain('# ARM-план:');
    expect(md).toContain('## Недели');
    expect(md).not.toContain('**Дата:**');
    expect(md).not.toContain('**Атлет:**');
  });

  it('злые toString/геттеры в name/athleteName/todayIso: без throw, безопасные фолбэки', () => {
    const evil = {
      toString() {
        throw new Error('boom');
      },
    };
    const clone = clonePlan();
    clone.pattern = { ...clone.pattern, name: evil, id: evil };
    clone.weeks[0].phase = evil;
    const sess = firstSessionWithExercises(clone);
    sess.sessionTag = evil;
    sess.exercises[0].name = evil;
    const hostileOpts = {
      get todayIso(): string {
        throw new Error('date boom');
      },
      athleteName: evil,
    };
    let md = '';
    expect(() => {
      md = buildArmCoachReportMd(clone, hostileOpts as any);
    }).not.toThrow();
    expect(md).toContain('# ARM-план:');
    expect(md).toContain('## Недели');
    expect(md).not.toContain('**Атлет:**');
    expect(md).not.toContain('**Дата:**');

    let fileName = '';
    expect(() => {
      fileName = armCoachReportFileName(clone, evil as any);
    }).not.toThrow();
    expect(fileName).toBe('arm-plan-2w-report.md');
  });

  it('валидация: счётчики равны уникальным непустым строкам (дубли/пустые не считаются)', () => {
    const dup = {
      ...basePlan,
      validation: {
        valid: false,
        errors: ['a', 'a', '', '   ', 'b'],
        warnings: ['w', ' w ', 'w', ''],
        blocked: ['q', 'q', ' '],
        status: 'blocked',
      },
    };
    const md = buildArmCoachReportMd(dup);
    expect(md).toContain('ошибки: 2 · блокировки: 1 · предупреждения: 1');
    expect(md.split('\n').filter((l: string) => l.startsWith('  - ошибка: '))).toEqual([
      '  - ошибка: a',
      '  - ошибка: b',
    ]);
    expect(md.split('\n').filter((l: string) => l.startsWith('  - блокировка: '))).toEqual(['  - блокировка: q']);
    expect(md.split('\n').filter((l: string) => l.startsWith('  - предупреждение: '))).toEqual([
      '  - предупреждение: w',
    ]);
    expect(md).toContain('**Экспорт заблокирован:**');
    expect(md.split('\n').filter((l: string) => l === '- q')).toHaveLength(1);
  });

  it('валидация: >10 уникальных строк — показ 10 и «… ещё 3» для ошибок/блокировок/предупреждений', () => {
    const errors = Array.from({ length: 13 }, (_, i) => `E${i + 1}`);
    const blocked = Array.from({ length: 13 }, (_, i) => `B${i + 1}`);
    const warnings = Array.from({ length: 13 }, (_, i) => `W${i + 1}`);
    const plan = {
      ...basePlan,
      validation: {
        valid: false,
        status: 'blocked',
        errors: [...errors, errors[0], errors[1]],
        blocked: [...blocked, blocked[0]],
        warnings: [...warnings, '', '   '],
      },
    };
    const md = buildArmCoachReportMd(plan);
    expect(md).toContain('ошибки: 13 · блокировки: 13 · предупреждения: 13');
    expect(md.split('\n').filter((l: string) => l.startsWith('  - ошибка: '))).toHaveLength(10);
    expect(md.split('\n').filter((l: string) => l.startsWith('  - блокировка: '))).toHaveLength(10);
    expect(md.split('\n').filter((l: string) => l.startsWith('  - предупреждение: '))).toHaveLength(10);
    expect(md).toContain('  - ошибка: E1');
    expect(md).toContain('  - блокировка: B1');
    expect(md).toContain('  - предупреждение: W1');
    expect(md).not.toContain('  - ошибка: E11');
    expect(md).not.toContain('  - блокировка: B11');
    expect(md).not.toContain('  - предупреждение: W11');
    expect(md).toContain('  - … ещё 3 ошибок');
    expect(md).toContain('  - … ещё 3 блокировок');
    expect(md).toContain('  - … ещё 3 предупреждений');
  });

  it('подшкалы: показываются 5 слабейших из 8 — есть явная пометка', () => {
    const md = buildArmCoachReportMd(basePlan);
    expect(md).toContain('Показаны 5 из 8 слабейших подшкал.');
  });

  it('имя файла: кириллица транслитерируется, битый план/злой todayIso санитизируются', () => {
    const cyr = armCoachReportFileName(
      { pattern: { name: 'Арм 4×/нед — Тест' }, weeks: [{ week: 1 }] },
      '2026/12/18 10:00',
    );
    expect(cyr).toBe('arm-plan-arm-4-ned-test-1w-2026-12-18-10-00.md');
    expect(armCoachReportFileName(null)).toBe('arm-plan-0w-report.md');
    const evil = armCoachReportFileName({ weeks: 'x' }, '../../evil\n');
    expect(evil).toMatch(/^[a-z0-9_-]+\.md$/);
    expect(evil).not.toMatch(/[/\\\s]/);
  });
});

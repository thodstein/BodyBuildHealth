import { describe, expect, it } from 'vitest';
import {
  COMBAT_READY_PROGRAMS,
  applyCombatReadyProgram,
  compareCombatReadyPrograms,
  diffCombatReadyProgram,
  findCombatReadyProgram,
  listCombatReadyPrograms,
  validateCombatReadyPrograms,
} from '../combat-ready-programs';
import { COMBAT_CYCLE_LIBRARY } from '../combat-cycle-library';
import { COMBAT_PATTERNS } from '../combat-split-patterns';

describe('combat-ready-programs · библиотека готовых программ', () => {
  it('все 25 шаблонов превращаются в карточки без ошибок валидации', () => {
    expect(COMBAT_READY_PROGRAMS.length).toBe(COMBAT_CYCLE_LIBRARY.length);
    expect(validateCombatReadyPrograms()).toEqual([]);
  });

  it('каждая карточка несёт предпросмотр фаз (недели покрыты 1..weeks), сплит и расписание', () => {
    for (const p of COMBAT_READY_PROGRAMS) {
      expect(p.phases.length).toBeGreaterThan(0);
      expect(p.phases[0].weeks.startsWith('1')).toBe(true);
      const last = p.phases[p.phases.length - 1].weeks.split('–').pop();
      expect(last).toBe(String(p.weeks));
      const pattern = COMBAT_PATTERNS.find((x) => x.id === p.patternId);
      expect(pattern).toBeTruthy();
      expect(p.schedulePreview).toContain('отдых');
      expect(p.trainingDays.length).toBe(p.daysPerWeek);
      expect(p.sourceNote).toContain('Авторская школа');
      expect(p.sourceNote).toContain('недельный предпросмотр');
    }
  });

  it('C-P1-1: weeksPreview — честный скелет 1..weeks (фаза + теги тренировочных слотов, без undefined)', () => {
    for (const p of COMBAT_READY_PROGRAMS) {
      expect(p.weeksPreview.length).toBe(p.weeks);
      expect(p.weeksPreview.map((w) => w.week)).toEqual(Array.from({ length: p.weeks }, (_, i) => i + 1));
      const pattern = COMBAT_PATTERNS.find((x) => x.id === p.patternId)!;
      const trainingSlots = pattern.schedule.filter((d) => d.kind === 'тренировка');
      for (const wp of p.weeksPreview) {
        expect(wp.phase).toBeTruthy();
        expect(wp.phaseLabel).toBeTruthy();
        expect(wp.sessions.length).toBe(trainingSlots.length);
        expect(wp.sessions.length).toBe(p.daysPerWeek);
        wp.sessions.forEach((s, i) => {
          expect(s.tag).toBe(trainingSlots[i].sessionTag);
          expect(s.label).toBeTruthy();
          expect(['тяж', 'памп', 'лёг']).toContain(s.character);
          expect(`${s.tag} ${s.label} ${s.character}`).not.toMatch(/undefined|null|NaN/i);
        });
      }
    }
  });

  it('фильтры: дисциплина + цель + дни + поиск', () => {
    const boxCamp = listCombatReadyPrograms({ discipline: 'boxing', goal: 'camp' });
    expect(boxCamp.length).toBeGreaterThan(0);
    expect(boxCamp.every((p) => p.discipline === 'boxing' && p.goal === 'camp')).toBe(true);

    const days2 = listCombatReadyPrograms({ daysPerWeek: 2 });
    expect(days2.length).toBeGreaterThan(0);
    expect(days2.every((p) => p.daysPerWeek === 2)).toBe(true);

    const short = listCombatReadyPrograms({ weeksMax: 6 });
    expect(short.length).toBeGreaterThan(0);
    expect(short.every((p) => p.weeks <= 6)).toBe(true);

    const q = listCombatReadyPrograms({ query: 'БОКС' });
    expect(q.length).toBeGreaterThan(0);
    expect(q.every((p) => /бокс/i.test(`${p.name} ${p.disciplineLabel} ${p.tags.join(' ')}`))).toBe(true);

    expect(listCombatReadyPrograms({ query: 'такой-программы-нет-123' })).toEqual([]);
  });

  it('сравнение двух программ возвращает полную таблицу строк', () => {
    const a = COMBAT_READY_PROGRAMS[0];
    const b = COMBAT_READY_PROGRAMS[COMBAT_READY_PROGRAMS.length - 1];
    const rows = compareCombatReadyPrograms(a.id, b.id);
    expect(rows).toBeTruthy();
    const labels = rows!.map((r) => r.label);
    for (const l of ['Дисциплина', 'Цель', 'Уровень', 'Недель', 'Дней в неделю', 'Периодизация', 'Сплит', 'Фазы']) {
      expect(labels).toContain(l);
    }
    expect(rows!.find((r) => r.label === 'Недель')!.a).toBe(String(a.weeks));
    expect(compareCombatReadyPrograms('нет-1', 'нет-2')).toBeNull();
  });

  it('faithful возвращает параметры шаблона без изменений + sourceTemplate', () => {
    const p = COMBAT_READY_PROGRAMS[0];
    const r = applyCombatReadyProgram(p.id, { daysPerWeek: 2, level: 'beginner' }, 'faithful');
    expect(r).toBeTruthy();
    expect(r!.mode).toBe('faithful');
    expect(r!.patch).toEqual({
      discipline: p.discipline,
      goal: p.goal,
      level: p.level,
      weeks: p.weeks,
      daysPerWeek: p.daysPerWeek,
      periodizationModel: p.periodizationModel,
      patternId: p.patternId,
      sourceTemplate: { id: p.id, mode: 'faithful', notes: r!.notes },
    });
    expect(r!.notes[0]).toContain('без изменений');
    expect(r!.patch.sourceTemplate.notes).toEqual(r!.notes);
    expect(r!.patch.sourceTemplate.notes).not.toBe(r!.notes);
  });

  it('adapted меняет дни/уровень/недели/цель и объясняет каждое изменение', () => {
    const p = findCombatReadyProgram('cb-box-champion-10')!;
    expect(p).toBeTruthy();
    const r = applyCombatReadyProgram(p.id, {
      daysPerWeek: 2,
      level: 'beginner',
      weeks: 4,
      goal: 'maintenance',
      injuries: [{ area: 'shoulder' }],
      age: 15,
      sex: 'female',
      travelMode: 'hotel',
      fightDate: '2027-01-15',
    });
    expect(r).toBeTruthy();
    expect(r!.mode).toBe('adapted');
    expect(r!.patch.daysPerWeek).toBe(2);
    expect(r!.patch.level).toBe('beginner');
    expect(r!.patch.weeks).toBe(4);
    expect(r!.patch.goal).toBe('maintenance');
    const chosen = COMBAT_PATTERNS.find((x) => x.id === r!.patch.patternId)!;
    expect(chosen.sessionsPerRotation).toBe(2);
    expect(chosen.level).toContain('beginner');
    const joined = r!.notes.join('\n');
    expect(joined).toContain('Дней в неделю');
    expect(joined).toContain('Уровень адаптирован');
    expect(joined).toContain('Длина цикла');
    expect(joined).toContain('Цель адаптирована');
    expect(joined).toContain('Травмы');
    expect(joined).toContain('Подростковый гейт');
    expect(joined).toContain('Женские');
    expect(joined).toContain('отеля');
    expect(joined).toContain('Дата боя');
  });

  it('adapted без отличий даёт честную заметку «изменений нет» и клампит недели 2..12', () => {
    const p = COMBAT_READY_PROGRAMS[0];
    const same = applyCombatReadyProgram(p.id, {
      daysPerWeek: p.daysPerWeek,
      level: p.level,
      weeks: p.weeks,
      goal: p.goal,
    });
    expect(same!.notes).toEqual(['Совпадение с параметрами шаблона — изменений под атлета нет']);
    const clamped = applyCombatReadyProgram(p.id, { weeks: 99 });
    expect(clamped!.patch.weeks).toBe(12);
    expect(applyCombatReadyProgram('нет-программы')).toBeNull();
  });

  it('адаптация 4 дня для новичка не нарушает инвариант дни = sessionsPerRotation', () => {
    // Запрошено 4 дня, но для новичка допустимый сплит — 3×/нед: частота тоже 3.
    const threeDay = COMBAT_READY_PROGRAMS.find((p) => p.daysPerWeek === 3)!;
    expect(threeDay).toBeTruthy();
    const r = applyCombatReadyProgram(threeDay.id, { daysPerWeek: 4, level: 'beginner' });
    expect(r).toBeTruthy();
    const pat = COMBAT_PATTERNS.find((p) => p.id === r!.patch.patternId)!;
    expect(r!.patch.daysPerWeek).toBe(pat.sessionsPerRotation);
    expect(r!.patch.daysPerWeek).toBeLessThanOrEqual(3);
    expect(pat.level).toContain('beginner');
    expect(r!.notes.join('\n')).toContain('доступно');
    // И когда дни те же, но уровень меняется на новичка — частота тоже синхронизируется.
    const adv4 = COMBAT_READY_PROGRAMS.find((p) => p.daysPerWeek === 4 && p.level === 'advanced')!;
    expect(adv4).toBeTruthy();
    const r2 = applyCombatReadyProgram(adv4.id, { level: 'beginner' });
    const pat2 = COMBAT_PATTERNS.find((p) => p.id === r2!.patch.patternId)!;
    expect(r2!.patch.daysPerWeek).toBe(pat2.sessionsPerRotation);
    expect(pat2.level).toContain('beginner');
    expect(r2!.notes.join('\n')).toContain('не для уровня');
  });

  it('поиск игнорирует пробелы по краям запроса', () => {
    expect(listCombatReadyPrograms({ query: '  бокс  ' }).length).toBeGreaterThan(0);
    expect(listCombatReadyPrograms({ query: ' бокс ' }).length).toBe(listCombatReadyPrograms({ query: 'бокс' }).length);
  });

  it('C-P1-1: adapted кладёт sourceTemplate со снимком обновлённых заметок', () => {
    const p = findCombatReadyProgram('cb-box-champion-10')!;
    const r = applyCombatReadyProgram(p.id, { daysPerWeek: 2, level: 'beginner', weeks: 4, goal: 'maintenance' });
    expect(r).toBeTruthy();
    expect(r!.patch.sourceTemplate).toEqual({ id: p.id, mode: 'adapted', notes: r!.notes });
    expect(r!.patch.sourceTemplate.notes).toEqual(r!.notes);
    expect(r!.patch.sourceTemplate.notes).not.toBe(r!.notes);
    expect(r!.patch.sourceTemplate.notes!.join('\n')).toContain('Дней в неделю');
    expect(r!.patch.sourceTemplate.notes!.join('\n')).toContain('Уровень адаптирован');
  });

  it('C-P1-1: diffCombatReadyProgram — без изменений все строки changed=false, с адаптацией — changed=true', () => {
    const unchanged = findCombatReadyProgram('cb-box-base-8')!;
    const same = diffCombatReadyProgram(unchanged.id, {
      goal: unchanged.goal,
      level: unchanged.level,
      weeks: unchanged.weeks,
      daysPerWeek: unchanged.daysPerWeek,
    });
    expect(same).toBeTruthy();
    expect(same!.map((r) => r.label)).toEqual([
      'Дисциплина',
      'Цель',
      'Уровень',
      'Недель',
      'Дней в неделю',
      'Сплит',
      'Периодизация',
      'Заметки',
    ]);
    expect(same!.every((r) => r.changed === false)).toBe(true);
    expect(same!.find((r) => r.label === 'Заметки')!.adapted).toBe('—');

    const changed = diffCombatReadyProgram('cb-box-champion-10', {
      goal: 'maintenance',
      level: 'beginner',
      weeks: 4,
      daysPerWeek: 2,
    });
    expect(changed).toBeTruthy();
    const byLabel = Object.fromEntries(changed!.map((r) => [r.label, r]));
    expect(byLabel['Цель'].changed).toBe(true);
    expect(byLabel['Уровень'].changed).toBe(true);
    expect(byLabel['Недель'].changed).toBe(true);
    expect(byLabel['Дней в неделю'].changed).toBe(true);
    expect(byLabel['Сплит'].changed).toBe(true);
    expect(byLabel['Заметки'].changed).toBe(true);
    expect(byLabel['Заметки'].adapted).toContain('Цель адаптирована');
    expect(byLabel['Дисциплина'].changed).toBe(false);
    expect(diffCombatReadyProgram('нет-программы')).toBeNull();
  });
});

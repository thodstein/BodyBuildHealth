import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UserWeek } from '../../user-program/user-program.types';
import type { ExecutionCorrection } from '../../bb/bb-execution-corrections.engine';
import {
  applyExecutionCorrectionsToUserWeeks,
  EXECUTION_CORRECTIONS_STORAGE_KEY,
  loadStoredExecutionCorrections,
} from '../manual-bb-corrections.engine';

function makeWeeks(): UserWeek[] {
  return [1, 2].map((wk) => ({
    week: wk,
    phase: 'accumulation' as const,
    deload: false,
    sessions: [
      {
        id: `s-${wk}`,
        name: 'День 1',
        focus: 'Upper',
        blocks: [
          {
            id: `bench-${wk}`,
            type: 'compound' as const,
            exerciseName: 'Жим штанги лёжа',
            muscle: 'chest',
            role: 'primary' as const,
            comment: wk === 1 ? 'базовый комментарий' : undefined,
            sets: [
              { reps: 8, rir: 2, weight: 80, restSec: 120 },
              { reps: 6, rir: 1, weight: 85 },
            ],
          },
          {
            id: `squat-${wk}`,
            type: 'compound' as const,
            exerciseName: 'Присед со штангой на спине',
            muscle: 'quads',
            role: 'primary' as const,
            sets: [{ reps: 5, rir: 2, weight: 120 }],
          },
        ],
      },
    ],
  }));
}

afterEach(() => {
  localStorage.removeItem(EXECUTION_CORRECTIONS_STORAGE_KEY);
  vi.restoreAllMocks();
});

describe('manual-bb-corrections.engine — modifyTempo', () => {
  it('применяет темп по targetId/targetName: tempoSpec, сетам, comment; вход не мутируется', () => {
    const weeks = makeWeeks();
    const snapshot = JSON.parse(JSON.stringify(weeks));
    const corr: ExecutionCorrection = {
      type: 'modifyTempo',
      tempo: '3-1-1-0',
      targetId: 'bench_bar',
      targetName: 'Жим штанги лёжа',
    };
    const res = applyExecutionCorrectionsToUserWeeks(weeks, [corr]);

    expect(JSON.parse(JSON.stringify(weeks))).toEqual(snapshot);
    expect(res.weeks).not.toBe(weeks);
    expect(res.touched).toBe(2);
    expect(res.applied).toEqual(['Жим штанги лёжа']);

    const w1Bench = res.weeks[0].sessions[0].blocks[0];
    const w2Bench = res.weeks[1].sessions[0].blocks[0];
    expect(w1Bench.tempoSpec).toBe('3-1-1-0');
    expect(w2Bench.tempoSpec).toBe('3-1-1-0');
    expect(w1Bench.sets.every((s) => s.tempo === '3-1-1-0')).toBe(true);
    expect(w2Bench.sets.every((s) => s.tempo === '3-1-1-0')).toBe(true);
    expect(w1Bench.comment).toBe('базовый комментарий · 🧬 PROF темп 3-1-1-0');
    expect(w2Bench.comment).toBe('🧬 PROF темп 3-1-1-0');

    // Присед не тронут.
    for (const w of res.weeks) {
      const squat = w.sessions[0].blocks[1];
      expect(squat.tempoSpec).toBeUndefined();
      expect(squat.comment).toBeUndefined();
      expect(squat.sets[0].tempo).toBeUndefined();
    }
  });

  it('идемпотентность: повторная коррекция → touched 0, маркер/темп не дублируются', () => {
    const weeks = makeWeeks();
    const corr: ExecutionCorrection = { type: 'modifyTempo', tempo: '3-1-1-0', targetId: 'bench_bar' };
    const first = applyExecutionCorrectionsToUserWeeks(weeks, [corr]);
    expect(first.touched).toBe(2);
    const firstJson = JSON.stringify(first.weeks);

    const second = applyExecutionCorrectionsToUserWeeks(first.weeks, [corr]);
    expect(second.touched).toBe(0);
    expect(second.applied).toEqual([]);
    expect(JSON.stringify(first.weeks)).toBe(firstJson);
    expect(JSON.parse(JSON.stringify(second.weeks))).toEqual(JSON.parse(firstJson));
    const markerMax = second.weeks[0].sessions[0].blocks[0].comment || '';
    expect((markerMax.match(/🧬 PROF темп 3-1-1-0/g) || []).length).toBe(1);
  });

  it('targetId без targetName резолвится через каталог; targetName матчит только своё упражнение', () => {
    const byId = applyExecutionCorrectionsToUserWeeks(makeWeeks(), [
      { type: 'modifyTempo', tempo: '4-1-1-0', targetId: 'bench_bar' },
    ]);
    expect(byId.touched).toBe(2);
    expect(byId.applied).toEqual(['Жим штанги лёжа']);
    expect(byId.weeks[0].sessions[0].blocks[0].tempoSpec).toBe('4-1-1-0');
    expect(byId.weeks[0].sessions[0].blocks[1].tempoSpec).toBeUndefined();

    const byName = applyExecutionCorrectionsToUserWeeks(makeWeeks(), [
      { type: 'modifyTempo', tempo: '2-0-2-0', targetName: 'Присед со штангой на спине' },
    ]);
    expect(byName.touched).toBe(2);
    expect(byName.applied).toEqual(['Присед со штангой на спине']);
    expect(byName.weeks[0].sessions[0].blocks[1].tempoSpec).toBe('2-0-2-0');
    expect(byName.weeks[0].sessions[0].blocks[0].tempoSpec).toBeUndefined();
  });

  it('цель не найдена / неизвестный тип / пустое значение / пустой массив → 0 без изменений', () => {
    const weeks = makeWeeks();
    const snapshot = JSON.parse(JSON.stringify(weeks));
    const miss = applyExecutionCorrectionsToUserWeeks(weeks, [
      { type: 'modifyTempo', tempo: '3-1-1-0', targetId: 'nope_bar' },
    ]);
    expect(miss.touched).toBe(0);
    expect(miss.applied).toEqual([]);
    expect(JSON.parse(JSON.stringify(miss.weeks))).toEqual(snapshot);

    const unknown = applyExecutionCorrectionsToUserWeeks(weeks, [{ type: 'unknown' }]);
    expect(unknown.touched).toBe(0);
    expect(JSON.parse(JSON.stringify(unknown.weeks))).toEqual(snapshot);

    const noTempo = applyExecutionCorrectionsToUserWeeks(weeks, [{ type: 'modifyTempo', tempo: '   ' }]);
    expect(noTempo.touched).toBe(0);

    const empty = applyExecutionCorrectionsToUserWeeks(weeks, []);
    expect(empty.touched).toBe(0);
    expect(empty.applied).toEqual([]);
    expect(JSON.parse(JSON.stringify(empty.weeks))).toEqual(snapshot);
    expect(JSON.parse(JSON.stringify(weeks))).toEqual(snapshot);
  });

  it('legacy без цели применяется ко всем блокам выбранной области', () => {
    const res = applyExecutionCorrectionsToUserWeeks(makeWeeks(), [{ type: 'modifyTempo', tempo: '3-0-3-0' }]);
    expect(res.touched).toBe(4);
    expect(res.applied).toEqual(['Жим штанги лёжа', 'Присед со штангой на спине']);
    for (const w of res.weeks) {
      for (const b of w.sessions[0].blocks) {
        expect(b.comment).toContain('🧬 PROF темп 3-0-3-0');
        expect(b.tempoSpec).toBe('3-0-3-0');
        expect(b.sets.every((s) => s.tempo === '3-0-3-0')).toBe(true);
      }
    }
  });

  it('weekOnly ограничивает выбранной неделей', () => {
    const res = applyExecutionCorrectionsToUserWeeks(
      makeWeeks(),
      [{ type: 'modifyTempo', tempo: '5-1-1-0', targetId: 'bench_bar' }],
      { weekOnly: 2 },
    );
    expect(res.touched).toBe(1);
    expect(res.weeks[0].sessions[0].blocks[0].tempoSpec).toBeUndefined();
    expect(res.weeks[1].sessions[0].blocks[0].tempoSpec).toBe('5-1-1-0');

    const none = applyExecutionCorrectionsToUserWeeks(
      makeWeeks(),
      [{ type: 'modifyTempo', tempo: '5-1-1-0', targetId: 'bench_bar' }],
      { weekOnly: 99 },
    );
    expect(none.touched).toBe(0);
  });

  it('блок с пустыми sets получает tempoSpec+marker; legacy-имя-как-id матчится напрямую', () => {
    const weeks: UserWeek[] = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            id: 's',
            name: 'День',
            focus: '',
            blocks: [
              {
                id: 'b1',
                type: 'compound',
                exerciseName: 'bench_bar',
                muscle: 'chest',
                role: 'primary',
                sets: [],
              },
            ],
          },
        ],
      },
    ];
    const res = applyExecutionCorrectionsToUserWeeks(weeks, [
      { type: 'modifyTempo', tempo: '2-1-2-0', targetId: 'bench_bar' },
    ]);
    expect(res.touched).toBe(1);
    expect(res.weeks[0].sessions[0].blocks[0].tempoSpec).toBe('2-1-2-0');
    expect(res.weeks[0].sessions[0].blocks[0].comment).toBe('🧬 PROF темп 2-1-2-0');
    const again = applyExecutionCorrectionsToUserWeeks(res.weeks, [
      { type: 'modifyTempo', tempo: '2-1-2-0', targetId: 'bench_bar' },
    ]);
    expect(again.touched).toBe(0);
  });
});

describe('manual-bb-corrections.engine — modifyExecution / modifyROM', () => {
  it('modifyExecution: первые 2 cues в comment и technique; третий cue отбрасывается; повтор не дублирует', () => {
    const weeks = makeWeeks();
    const corr: ExecutionCorrection = {
      type: 'modifyExecution',
      execCues: ['локти под 45°', 'пауза внизу', 'третий cue'],
      targetName: 'Жим штанги лёжа',
    };
    const res = applyExecutionCorrectionsToUserWeeks(weeks, [corr]);
    expect(res.touched).toBe(2);
    const block = res.weeks[0].sessions[0].blocks[0];
    expect(block.comment).toContain('🧬 PROF локти под 45° · пауза внизу');
    expect(block.comment).not.toContain('третий cue');
    expect(block.technique).toContain('локти под 45° · пауза внизу');
    expect(block.technique).not.toContain('третий cue');
    expect(res.weeks[0].sessions[0].blocks[1].comment).toBeUndefined();
    expect(res.weeks[0].sessions[0].blocks[1].technique).toBeUndefined();

    const second = applyExecutionCorrectionsToUserWeeks(res.weeks, [corr]);
    expect(second.touched).toBe(0);
    const again = second.weeks[0].sessions[0].blocks[0];
    expect((String(again.comment).match(/🧬 PROF локти под 45°/g) || []).length).toBe(1);
    expect((String(again.technique).match(/локти под 45°/g) || []).length).toBe(1);

    const emptyCues = applyExecutionCorrectionsToUserWeeks(weeks, [{ type: 'modifyExecution', execCues: ['', '  '] }]);
    expect(emptyCues.touched).toBe(0);
    const noCues = applyExecutionCorrectionsToUserWeeks(weeks, [{ type: 'modifyExecution' }]);
    expect(noCues.touched).toBe(0);
  });

  it('modifyROM: структурные pauseSeconds=1/stretchPhase=true + маркер в comment + cue в technique; default-подпись; идемпотентность', () => {
    const weeks = makeWeeks();
    const corr: ExecutionCorrection = {
      type: 'modifyROM',
      rom: 'глубокий наклон',
      targetId: 'bench_bar',
    };
    const res = applyExecutionCorrectionsToUserWeeks(weeks, [corr]);
    expect(res.touched).toBe(2);
    const block = res.weeks[0].sessions[0].blocks[0];
    expect(block.comment).toBe('базовый комментарий · 🧬 PROF глубокий наклон');
    expect(block.technique).toBe('глубокий наклон');
    expect(block.pauseSeconds).toBe(1);
    expect(block.stretchPhase).toBe(true);
    const block2 = res.weeks[1].sessions[0].blocks[0];
    expect(block2.pauseSeconds).toBe(1);
    expect(block2.stretchPhase).toBe(true);
    // Присед не тронут.
    expect(res.weeks[0].sessions[0].blocks[1].pauseSeconds).toBeUndefined();
    expect(res.weeks[0].sessions[0].blocks[1].stretchPhase).toBeUndefined();

    const second = applyExecutionCorrectionsToUserWeeks(res.weeks, [corr]);
    expect(second.touched).toBe(0);
    expect(JSON.stringify(second.weeks)).toBe(JSON.stringify(res.weeks));
    const again = second.weeks[0].sessions[0].blocks[0];
    expect((String(again.technique).match(/глубокий наклон/g) || []).length).toBe(1);
    expect((String(again.comment).match(/🧬 PROF глубокий наклон/g) || []).length).toBe(1);
    expect(again.pauseSeconds).toBe(1);
    expect(again.stretchPhase).toBe(true);

    const def = applyExecutionCorrectionsToUserWeeks(makeWeeks(), [
      { type: 'modifyROM', targetName: 'Присед со штангой на спине' },
    ]);
    expect(def.touched).toBe(2);
    const squat = def.weeks[0].sessions[0].blocks[1];
    expect(squat.comment).toContain('🧬 PROF пауза 1с в растянутой');
    expect(squat.technique).toBe('пауза 1с в растянутой');
    expect(squat.pauseSeconds).toBe(1);
    expect(squat.stretchPhase).toBe(true);
    expect(def.weeks[0].sessions[0].blocks[0].comment).toBe('базовый комментарий');
    expect(def.weeks[0].sessions[0].blocks[0].pauseSeconds).toBeUndefined();
  });

  it('modifyROM: несколько целей/все блоки; существующий pauseSeconds не перетирается; corr.pauseSeconds учитывается', () => {
    const weeks = makeWeeks();
    weeks[0].sessions[0].blocks[0].pauseSeconds = 2;
    weeks[0].sessions[0].blocks[0].stretchPhase = true;

    const targeted = applyExecutionCorrectionsToUserWeeks(weeks, [
      { type: 'modifyROM', targetId: 'bench_bar', pauseSeconds: 3 },
    ]);
    expect(targeted.touched).toBe(2);
    // Неделя 1 уже имела паузу 2 с — сохраняем её; stretchPhase уже был true.
    const w1 = targeted.weeks[0].sessions[0].blocks[0];
    expect(w1.pauseSeconds).toBe(2);
    expect(w1.stretchPhase).toBe(true);
    expect(w1.comment).toContain('🧬 PROF пауза 1с в растянутой');
    // Неделя 2 получает значение коррекции 3 с.
    const w2 = targeted.weeks[1].sessions[0].blocks[0];
    expect(w2.pauseSeconds).toBe(3);
    expect(w2.stretchPhase).toBe(true);
    // Вход не мутирован.
    expect(weeks[1].sessions[0].blocks[0].pauseSeconds).toBeUndefined();

    const legacy = applyExecutionCorrectionsToUserWeeks(makeWeeks(), [{ type: 'modifyROM' }]);
    expect(legacy.touched).toBe(4);
    expect(legacy.applied).toEqual(['Жим штанги лёжа', 'Присед со штангой на спине']);
    for (const w of legacy.weeks) {
      for (const b of w.sessions[0].blocks) {
        expect(b.pauseSeconds).toBe(1);
        expect(b.stretchPhase).toBe(true);
        expect(b.comment).toContain('🧬 PROF пауза 1с в растянутой');
        expect(b.technique).toBe('пауза 1с в растянутой');
      }
    }
    const legacyAgain = applyExecutionCorrectionsToUserWeeks(legacy.weeks, [{ type: 'modifyROM' }]);
    expect(legacyAgain.touched).toBe(0);
    expect(JSON.stringify(legacyAgain.weeks)).toBe(JSON.stringify(legacy.weeks));
  });

  it('technique/comment с существующим текстом дополняются через разделитель « · »', () => {
    const weeks = makeWeeks();
    weeks[0].sessions[0].blocks[0].technique = 'старый cue';
    weeks[0].sessions[0].blocks[0].comment = 'заметка';
    const res = applyExecutionCorrectionsToUserWeeks(weeks, [
      { type: 'modifyExecution', execCues: ['новый cue'], targetName: 'Жим штанги лёжа' },
    ]);
    const block = res.weeks[0].sessions[0].blocks[0];
    expect(block.comment).toBe('заметка · 🧬 PROF новый cue');
    expect(block.technique).toBe('старый cue · новый cue');
  });
});

describe('manual-bb-corrections.engine — loadStoredExecutionCorrections', () => {
  it('читает валидные объекты из he_bb_execution_corrections, мусор фильтрует', () => {
    localStorage.setItem(
      EXECUTION_CORRECTIONS_STORAGE_KEY,
      JSON.stringify([
        { type: 'modifyTempo', tempo: '2-0-2-0', targetId: 'bench_bar' },
        null,
        'строка',
        42,
        [],
        { type: '' },
        { type: 'modifyROM', rom: 'пауза' },
      ]),
    );
    const loaded = loadStoredExecutionCorrections();
    expect(loaded).toHaveLength(2);
    expect(loaded[0]).toMatchObject({ type: 'modifyTempo', tempo: '2-0-2-0', targetId: 'bench_bar' });
    expect(loaded[1]).toMatchObject({ type: 'modifyROM', rom: 'пауза' });
  });

  it('битый JSON / не-массив / пусто / getItem бросает → []', () => {
    localStorage.setItem(EXECUTION_CORRECTIONS_STORAGE_KEY, '{bad json');
    expect(loadStoredExecutionCorrections()).toEqual([]);

    localStorage.setItem(EXECUTION_CORRECTIONS_STORAGE_KEY, JSON.stringify({ a: 1 }));
    expect(loadStoredExecutionCorrections()).toEqual([]);

    localStorage.removeItem(EXECUTION_CORRECTIONS_STORAGE_KEY);
    expect(loadStoredExecutionCorrections()).toEqual([]);

    vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    expect(loadStoredExecutionCorrections()).toEqual([]);
  });

  it('read-only: не пишет и не удаляет ключ', () => {
    const raw = JSON.stringify([{ type: 'modifyTempo', tempo: '3-1-1-0', targetId: 'bench_bar' }]);
    localStorage.setItem(EXECUTION_CORRECTIONS_STORAGE_KEY, raw);
    const setSpy = vi.spyOn(localStorage, 'setItem');
    const removeSpy = vi.spyOn(localStorage, 'removeItem');
    const loaded = loadStoredExecutionCorrections();
    expect(loaded).toHaveLength(1);
    expect(setSpy).not.toHaveBeenCalled();
    expect(removeSpy).not.toHaveBeenCalled();
    expect(localStorage.getItem(EXECUTION_CORRECTIONS_STORAGE_KEY)).toBe(raw);
  });
});

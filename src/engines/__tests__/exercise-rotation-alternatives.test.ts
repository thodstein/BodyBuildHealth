/**
 * exercise-rotation-alternatives.test.ts — альтернативы для РОТАЦИИ упражнений.
 *
 * Контекст бага: карточки «🔄 Ротация» в ручном редакторе вызывали
 * `findSubstitutions(name, muscle, new Set())`. Без травм функция возвращает
 * только само упражнение, поэтому список замен всегда был пуст («нет замен» /
 * «Аналоги не найдены») даже при реальных аналогах в каталоге.
 */
import { describe, it, expect } from 'vitest';
import { findRotationAlternatives } from '../exercise-substitution.engine';

describe('findRotationAlternatives', () => {
  it('возвращает аналоги и никогда — само упражнение', () => {
    const subs = findRotationAlternatives('Жим штанги лёжа', 4);

    expect(subs.length).toBeGreaterThan(0);
    for (const sub of subs) {
      expect(sub.exercise.name).toBeTruthy();
      expect(sub.exercise.name).not.toBe('Жим штанги лёжа');
      expect(sub.exercise.id).not.toBe('bench_bar');
    }
  });

  it('берёт прямые замены из canReplace первыми', () => {
    const subs = findRotationAlternatives('bench_bar', 4);
    // В каталоге у bench_bar canReplace = [bench_db, dumbbell_press_floor]
    expect(subs[0].exercise.name).toBe('Жим гантелей лёжа');
    expect(subs[0].reason).toContain('canReplace');
  });

  it('не дублирует упражнения в ответе', () => {
    const subs = findRotationAlternatives('Приседания со штангой', 6);
    const ids = subs.map((s) => s.exercise.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('уважает лимит', () => {
    expect(findRotationAlternatives('Жим штанги лёжа', 2)).toHaveLength(2);
    expect(findRotationAlternatives('Жим штанги лёжа', 1)).toHaveLength(1);
  });

  it('неизвестное упражнение и нулевой лимит — пусто', () => {
    expect(findRotationAlternatives('Упражнение из ниоткуда')).toEqual([]);
    expect(findRotationAlternatives('Жим штанги лёжа', 0)).toEqual([]);
  });

  it('все предложения сохраняют объём и рабочий вес (ротация, не травма)', () => {
    for (const sub of findRotationAlternatives('Становая тяга (классика)', 4)) {
      expect(sub.weightPct).toBe(1);
      expect(sub.volumePct).toBe(1);
    }
  });
});

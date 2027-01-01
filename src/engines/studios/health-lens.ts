/**
 * health-lens.ts — P5 «Линза ААС» студии «Здоровье» (HS-волна 1).
 *
 * Определяет контекст фармакологического статуса пользователя по данным профиля
 * (`settings.pharma`) и отдаёт короткий бейдж + пояснение, который студия показывает
 * рядом с диапазонами анализов и статусами систем (на курсе нормы одни, вне курса — другие).
 *
 * Чистый модуль без React и без обращений к localStorage.
 */
import { ruForm } from '../ru-plural';

export type HealthAasLensId = 'natural' | 'on_cycle' | 'pct' | 'post_course' | 'bridge' | 'fertility';

export interface HealthAasLens {
  id: HealthAasLensId;
  /** Короткий бейдж (1–2 слова). */
  label: string;
  /** Пояснение в одну строку: почему такая линза и что это меняет. */
  detail: string;
}

export interface HealthLensPharmaInput {
  phase?: string;
  currentSubstances?: Array<{ id?: string; name?: string }>;
  monthsSinceLastCourse?: number;
}

const SUBSTANCE_FORMS = ['вещество', 'вещества', 'веществ'] as const;
const MONTH_FORMS = ['месяц', 'месяца', 'месяцев'] as const;

/**
 * Фаза фармы → линза. Приоритет: активные вещества/фаза курса → ПКТ → мост →
 * фертильность → после курса (месяцы с последнего курса) → натурал.
 */
export function resolveHealthAasLens(pharma: HealthLensPharmaInput | null | undefined): HealthAasLens {
  const p = (pharma || {}) as HealthLensPharmaInput;
  const phase = String(p.phase || '').toLowerCase();
  const substances = Array.isArray(p.currentSubstances) ? p.currentSubstances.filter(Boolean) : [];
  const n = substances.length;
  const months = Number(p.monthsSinceLastCourse);

  if (phase === 'course' || n > 0) {
    const count = n > 0 ? `${n} ${ruForm(n, SUBSTANCE_FORMS)}` : 'активная фаза';
    return {
      id: 'on_cycle',
      label: 'На курсе',
      detail: `Линза «На курсе» (${count}): референсы гормонов и HCT сдвинуты — смотрите колонку «на курсе».`,
    };
  }
  if (phase === 'pct') {
    return {
      id: 'pct',
      label: 'ПКТ',
      detail: 'Линза «ПКТ»: восстановление оси — гормоны и липиды ожидаемо вне обычных норм.',
    };
  }
  if (phase === 'bridge') {
    return {
      id: 'bridge',
      label: 'Мост',
      detail: 'Линза «Мост»: поддерживающие дозы — часть маркеров ещё сдвинута, часть уже вернулась.',
    };
  }
  if (phase === 'fertility') {
    return {
      id: 'fertility',
      label: 'Фертильность',
      detail: 'Линза «Фертильность»: приоритет — спермограмма, ФСГ/ЛГ и тестостерон.',
    };
  }
  if ((Number.isFinite(months) && months > 0) || phase === 'post_pct') {
    const detail =
      Number.isFinite(months) && months > 0
        ? `После курса: ${months} ${ruForm(Math.round(months), MONTH_FORMS)} без фармы — нормы обычные.`
        : 'После курса: нормы обычные.';
    return { id: 'post_course', label: 'После курса', detail };
  }
  return {
    id: 'natural',
    label: 'Натурал',
    detail: 'Линза «Натурал»: без фармы — обычные референсы анализов.',
  };
}

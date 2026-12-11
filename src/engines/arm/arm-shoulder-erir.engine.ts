/**
 * arm-shoulder-erir.engine.ts — баланс ротаторов плеча (ER:IR) для армрестлинга.
 *
 * Зачем: Gonzaga/Pascoa et al. (2026, PMID 41696553, PMC12904635) на 17 спортсменах
 * международного уровня замерили на Biodex пиковый момент вращателей плеча:
 * ER/IR **57% в тесте мощности** (p=0.001) и **58% в тесте силы** (p=0.064)
 * против нормативных 66% и 64% — внешние ротаторы у армрестлеров отстают.
 * Перелом плеча при армрестлинге объясняют torsional-нагрузкой на дистальную
 * треть плеча (Kruczyński 2012, PMID 22534710); что перекос ER:IR сам по себе —
 * доказанная причина перелома, не утверждаем.
 *
 * Мы не лечим, а ЧЕСТНО показываем: «внешняя ротация отстаёт — добавьте ER-работу»
 * (плечо — стабилизатор side/hook). Оговорка: мета-анализ Ismaily 2026
 * (PMID 43091336) чёткого эффекта ER-упражнений на силу ER и ER:IR не находит
 * (very low certainty) — ER-работа остаётся практикой, а не доказанным
 * вмешательством.
 *
 * Чистый модуль: без UI/storage.
 */

export interface ErIrInput {
  /** Пиковый момент/сила внешней ротации (Нм или кг — важно одно измерение). */
  erKg?: number | null;
  /** Пиковый момент/сила внутренней ротации (тем же способом). */
  irKg?: number | null;
}

export type ErIrZone = 'ok' | 'watch' | 'risk' | 'no_data';

export interface ErIrVerdict {
  ratio: number | null;
  zone: ErIrZone;
  /** Короткая строка для UI-чипа: «ER:IR 0.62 — отстаёт внешняя ротация». */
  line: string;
  /** Что делать (одна переменная): упражнения внешней ротации 2×/нед. */
  fix: string | null;
  /** Показывать ли предупреждение в findings (>=watch). */
  warn: boolean;
}

/**
 * Нормативы (подписаны источниками, не выдуманы):
 * - 0.66 — нижняя граница нормативного ER:IR в тесте мощности (Gonzaga/Pascoa 2026, PMID 41696553);
 * - 0.64 — нижняя граница нормативного ER:IR в тесте силы (там же) → ниже 0.64 — risk;
 * - 1.15 — эвристика проверки замера (практика): ER не может быть >> IR → проверить методику.
 */
export const ERIR_RATIO_MIN = 0.66;
export const ERIR_ATHELETE_MIN = 0.64;
export const ERIR_RATIO_HIGH = 1.15;

export function erIrRatio(er?: number | null, ir?: number | null): number | null {
  const e = Number(er);
  const i = Number(ir);
  if (!Number.isFinite(e) || !Number.isFinite(i) || e <= 0 || i <= 0) return null;
  return Math.round((e / i) * 100) / 100;
}

export function erIrVerdict(input: ErIrInput): ErIrVerdict {
  const ratio = erIrRatio(input.erKg, input.irKg);
  if (ratio == null) {
    return {
      ratio: null,
      zone: 'no_data',
      line: 'ER:IR — нет замера (внешняя/внутренняя ротация)',
      fix: null,
      warn: false,
    };
  }
  if (ratio > ERIR_RATIO_HIGH) {
    return {
      ratio,
      zone: 'watch',
      line: `ER:IR ${ratio} — проверьте замер: внешняя ротация не может быть намного больше внутренней`,
      fix: 'Перепроверьте методику (одинаковое положение, одинаковая амплитуда).',
      warn: true,
    };
  }
  if (ratio < ERIR_ATHELETE_MIN) {
    return {
      ratio,
      zone: 'risk',
      line: `ER:IR ${ratio} — внешняя ротация отстаёт сильно (норма 0.64–0.66; у армрестлеров 0.57–0.58 — Gonzaga/Pascoa 2026, PMID 41696553)`,
      fix: 'Внешняя ротация (face-pull/отведение с резиной) 2–3×5–15 в каждую сессию плеча 4 недели, затем перезамер — практика; эффект на ER:IR не доказан (Ismaily 2026, PMID 43091336, very low certainty).',
      warn: true,
    };
  }
  if (ratio < ERIR_RATIO_MIN) {
    return {
      ratio,
      zone: 'watch',
      line: `ER:IR ${ratio} — в нижней полосе 0.64–0.66 (ниже нормы мощности 0.66, но не risk): добавьте работу внешней ротации`,
      fix: 'Внешняя ротация (band/кабель) 3×12–15 в разминочном блоке 2×/нед — практика; эффект на ER:IR не доказан (Ismaily 2026, PMID 43091336, very low certainty).',
      warn: true,
    };
  }
  return { ratio, zone: 'ok', line: `ER:IR ${ratio} — баланс ротаторов в норме`, fix: null, warn: false };
}

/** RU-зона для чипов/отчётов. */
export const ERIR_ZONE_RU: Record<ErIrZone, string> = {
  ok: 'норма',
  watch: 'внимание',
  risk: 'отстаёт внешняя ротация',
  no_data: 'нет замера',
};

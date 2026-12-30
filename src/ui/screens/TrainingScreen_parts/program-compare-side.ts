/** program-compare-side.ts — проекция UserProgram в `CompareProgramSide`
 *  для `ProgramCompare` (L-Q3): заголовок, скор v2 (тот же движок, что в
 *  качестве), дни/частота, сеты, мышцы и оборудование. Без выдуманных чисел:
 *  нет данных — поле не заполняется («—» в таблице).
 *
 *  PL-программа из шаблона цикла (`sourceCycleId` без `customWeeks`) получает
 *  синтезированные недели тем же `programForDivision` + `getCycleById`, что и
 *  «Качество программы» (CalcQualityTab), — иначе скор v2 был бы пустым.
 */
import type { UserProgram } from '../../../engines/user-program/user-program.types';
import { composeQualityScoreV2 } from '../../../engines/quality-score-v2.engine';
import { MUSCLE_LABEL_RU } from '../../../engines/volume-landmarks.engine';
import { equipmentLabelRu } from '../../../engines/studios/exercise-catalog-v2.engine';
import { getCycleById } from '../../../data/lms-cycles/lms-cycle-index';
import { deriveV2InputFromProgram, programForDivision } from './quality-hub-helpers';
import type { CompareProgramSide } from './StudioQualityExtras';

type ProgramLike = Parameters<typeof deriveV2InputFromProgram>[0];

/** Направление программы: PL → 'pl', всё остальное оцениваем как 'bb' (как в качестве). */
export function divisionForProgram(program: UserProgram | null | undefined): 'bb' | 'pl' {
  const dir = String((program as any)?.meta?.direction || '').toLowerCase();
  return dir === 'pl' ? 'pl' : 'bb';
}

/** Состояние выбора сторон A/B для `ProgramCompare`. */
export interface CompareSideIds {
  aId: string;
  bId: string;
}

/**
 * Чистый guard выбора программы в сравнении A/B (`ProgramCompare`):
 * одна и та же программа не может стоять с двух сторон.
 *
 * Правила:
 * - выбор программы, уже стоящей на другой стороне, меняет стороны местами;
 * - выбор текущего значения той же стороны — no-op (пара не меняется);
 * - если выбранная сторона пуста (вырожденное состояние), обмена нет: программа
 *   просто ставится на эту сторону;
 * - пустой или отсутствующий в `programs` id игнорируется.
 */
export function pickCompareSide(
  programs: ReadonlyArray<{ id: string }>,
  aId: string,
  bId: string,
  side: 'a' | 'b',
  pickedId: string,
): CompareSideIds {
  const next: CompareSideIds = { aId, bId };
  if (!pickedId || !programs.some((p) => p.id === pickedId)) return next;
  const currentId = side === 'a' ? aId : bId;
  const otherId = side === 'a' ? bId : aId;
  if (pickedId === currentId) return next;
  if (pickedId === otherId && currentId !== '') {
    return side === 'a' ? { aId: pickedId, bId: currentId } : { aId: currentId, bId: pickedId };
  }
  return side === 'a' ? { aId: pickedId, bId } : { aId, bId: pickedId };
}

export function programToCompareSide(
  program: UserProgram | null | undefined,
  division?: 'bb' | 'pl',
  level?: string,
): CompareProgramSide {
  if (!program) return { title: '—' };
  const meta: any = (program as any).meta || {};
  const title = String(meta.title || (program as any).title || 'Программа');
  const daysRaw = Number(meta.daysPerWeek);
  const days = Number.isFinite(daysRaw) && daysRaw > 0 ? daysRaw : undefined;
  const div: 'bb' | 'pl' = division || divisionForProgram(program);
  const lvl = String(level || meta.level || 'intermediate');

  let score: number | null = null;
  let muscles: { name: string; sets: number }[] | undefined;
  let sets: number | undefined;
  let frequency: number | null | undefined = days;
  try {
    // PL из шаблона цикла: тот же синтез недель, что в CalcQualityTab (programForDivision).
    const prepared = programForDivision(program, div, (id: string) => getCycleById(id));
    const input = deriveV2InputFromProgram((prepared ?? program) as unknown as ProgramLike, div, lvl);
    if (input) {
      const v2 = composeQualityScoreV2(input);
      if (v2 && Number.isFinite(v2.score)) score = Math.round(v2.score);
      const pm = Array.isArray(v2?.perMuscle) ? v2.perMuscle : [];
      if (pm.length > 0) {
        muscles = pm.map((m) => {
          const key = String(m.muscle || '');
          return {
            name: MUSCLE_LABEL_RU[key] || key,
            sets: Number.isFinite(Number(m.weeklySets)) ? Number(m.weeklySets) : 0,
          };
        });
        sets = muscles.reduce((n, m) => n + (Number.isFinite(m.sets) ? m.sets : 0), 0);
        const freqs = pm.map((m) => Number(m.frequency)).filter((n) => Number.isFinite(n) && n > 0);
        if (freqs.length > 0) frequency = Math.max(...freqs);
      }
    }
  } catch {
    /* без оценки — остаются только название/дни */
  }

  const rawEquipment = (program as any)?.bb?.constraints?.equipment;
  const equipment = Array.isArray(rawEquipment)
    ? rawEquipment.map(String).filter(Boolean).map(equipmentLabelRu)
    : undefined;

  const side: CompareProgramSide = { title };
  if (score != null) side.score = score;
  if (days != null) side.days = days;
  if (sets != null) side.sets = sets;
  if (muscles && muscles.length > 0) side.muscles = muscles;
  if (equipment && equipment.length > 0) side.equipment = equipment;
  if (frequency != null) side.frequency = frequency;
  return side;
}

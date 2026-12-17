/**
 * manual-dup.engine.ts — DUP-оверлей для ручного конструктора.
 *
 * Переиспользует канон BB-движка (`bb-dup.engine.ts`): DUP_PRESETS, recommendDUPMode,
 * DUPMode/DUPConfig. Применяет волновую периодизацию поверх ручной программы
 * (bb / hybrid): характер блока/сессии, диапазон повторов, RIR, пересчёт веса по e1RM
 * и отдых. Чистая детерминированная функция — без RNG/Date, исходная программа не мутируется.
 */
import type { UserProgram, UserWeek, UserBlock, UserSet } from '../user-program/user-program.types';
import { DUP_PRESETS, recommendDUPMode, type DUPConfig, type DUPMode } from '../bb/bb-dup.engine';
import { toBBGoal } from '../goals';
import { hybridPlEmbeddedInBbWeeks } from './hybrid-export.shared';

export type { DUPConfig, DUPMode } from '../bb/bb-dup.engine';

/** Человекочитаемые подписи режимов DUP (UI-селект и подсказка рекомендации). */
export const DUP_MODE_LABELS: Record<DUPMode, string> = {
  none: 'Выкл',
  heavy_light: 'Тяжёлый/Лёгкий',
  strength_hypertrophy: 'Сила/Гипертрофия',
  full_dup: 'Полный DUP (3 дня)',
};

export interface ApplyDupToManualProgramResult {
  program: UserProgram;
  changedBlocks: number;
  changedSessions: number;
  note?: string;
}

/** Недели, которые DUP не трогает (делод/пик/тейпер). */
function isSkippedWeek(w: UserWeek): boolean {
  const x = w as unknown as Record<string, unknown>;
  return !!w.deload || w.phase === 'deload' || w.phase === 'peaking' || !!w.taperApplied || !!x.taper;
}

/** Спец-протоколы (DC/BFR/…): зеркало guard из bb-dup.engine — DUP их не переписывает. */
const PROTOCOL_COMMENT_RE = /DC Rest-Pause|DoggCrapp|widowmaker|BFR|30-15-15-15/i;

/** Фокусы тяжёлых ПЛ-сессий в embedded-гибриде (HybridPlanPanel.apply). */
const EMBEDDED_PL_FOCUS = new Set(['squat', 'bench', 'deadlift', 'other']);

function hasActiveTechnique(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const v = value.trim().toLowerCase();
  return v !== '' && v !== 'none';
}

function isProtocolBlock(block: UserBlock): boolean {
  const x = block as unknown as Record<string, unknown>;
  if (x.techniqueTag === 'widowmaker') return true;
  if (PROTOCOL_COMMENT_RE.test(String(block.comment || ''))) return true;
  if (Number(x.schemeAssignedSets) > 0) return true;
  return (block.sets ?? []).some((set) => {
    const s = set as unknown as { technique?: unknown; techniques?: unknown };
    if (hasActiveTechnique(s.technique)) return true;
    return Array.isArray(s.techniques) && s.techniques.some((t) => hasActiveTechnique(t));
  });
}

/** Первое целое из reps (число или строка/диапазон). Пустые/0/без цифр → null. */
function parseSetReps(reps: UserSet['reps']): number | null {
  if (typeof reps === 'number') {
    return Number.isFinite(reps) && reps > 0 ? reps : null;
  }
  if (typeof reps === 'string') {
    const m = reps.match(/\d+/);
    if (!m) return null;
    const n = parseInt(m[0], 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  return null;
}

/**
 * Рекомендация DUP для ручной программы: канонизируем цель под BB-движок
 * (hypertrophy ↔ mass, strength → strength_mass, hybrid pb_* → BB-цель)
 * и делегируем в recommendDUPMode.
 */
export function recommendDupForProgram(program: UserProgram): DUPConfig {
  const rawGoal = String(program.meta.goal ?? '');
  const goalMap: Record<string, string> = {
    pb_mass: 'mass',
    pb_strength: 'strength_mass',
  };
  const goal = goalMap[rawGoal] ?? toBBGoal(rawGoal);
  return recommendDUPMode(goal, program.meta.level, program.meta.daysPerWeek);
}

/**
 * Применить DUP-оверлей к ручной программе (bb / hybrid).
 * Для остальных направлений и для новичков — no-op с пояснением в `note`.
 */
export function applyDupToManualProgram(
  program: UserProgram,
  config: DUPConfig,
  opts?: { level?: string },
): ApplyDupToManualProgramResult {
  if (config.mode === 'none') {
    return { program, changedBlocks: 0, changedSessions: 0 };
  }
  const dir = program.meta.direction;
  if (dir !== 'bb' && dir !== 'hybrid') {
    return {
      program,
      changedBlocks: 0,
      changedSessions: 0,
      note: 'DUP доступен только для ББ-программ (bb/hybrid)',
    };
  }
  const sourceWeeks = dir === 'bb' ? program.bb?.weeks : program.hybrid?.bbWeeks;
  if (!sourceWeeks) {
    return {
      program,
      changedBlocks: 0,
      changedSessions: 0,
      note: 'В программе нет недель для DUP',
    };
  }
  const level = opts?.level ?? program.meta.level;
  if (level === 'beginner') {
    return {
      program,
      changedBlocks: 0,
      changedSessions: 0,
      note: 'DUP не применяется новичкам — сначала база',
    };
  }
  const preset = DUP_PRESETS[config.mode];
  if (!preset) {
    return { program, changedBlocks: 0, changedSessions: 0 };
  }

  const dupMuscles = Array.isArray(config.muscles) && config.muscles.length > 0 ? new Set(config.muscles) : null;
  const rirFloor = level === 'intermediate' ? 1 : 0;

  const clonedWeeks = JSON.parse(JSON.stringify(sourceWeeks)) as UserWeek[];
  const dupCounterByMuscle: Record<string, number> = {};
  const workingWeeks = clonedWeeks.filter((w) => !isSkippedWeek(w)).length;
  // Embedded-гибрид (`plInBbWeeks`): тяжёлые ПЛ-сессии уже лежат в bbWeeks
  // (focus squat/bench/deadlift/other) — DUP-оверлей обещает «ПЛ-цикл не
  // меняется», поэтому их пропускаем целиком (блоки/счётчики не трогаем).
  // Форма (2) (plRef + ББ-недели) идёт прежним путём: меняются только ББ-сессии.
  const skipEmbeddedPlSessions = dir === 'hybrid' && hybridPlEmbeddedInBbWeeks(program.hybrid);
  let workingWeekIdx = 0;
  let changedBlocks = 0;
  let changedSessions = 0;

  for (const w of clonedWeeks) {
    if (isSkippedWeek(w)) continue;
    // Прогрессия RIR к концу блока: во 2-й половине рабочих недель (≥4) target RIR −1.
    const rirProgressShift = workingWeeks >= 4 && workingWeekIdx >= Math.floor(workingWeeks / 2) ? -1 : 0;
    workingWeekIdx++;
    const weekRirFloor = (w as unknown as { cruiseWeek?: boolean }).cruiseWeek ? Math.max(2, rirFloor) : rirFloor;

    for (const s of w.sessions) {
      if (skipEmbeddedPlSessions && EMBEDDED_PL_FOCUS.has(String((s as { focus?: unknown }).focus ?? ''))) {
        continue;
      }
      let sessionChar: UserBlock['character'] | null = null;
      const seenMusclesInSession = new Set<string>();
      const sessionBefore = JSON.stringify(s);

      for (const block of s.blocks) {
        if (block.warmupActivator || block.role !== 'primary') continue;
        if (isProtocolBlock(block)) continue;
        if (dupMuscles && !dupMuscles.has(block.muscle)) continue;
        // Пустой блок (нет сетов) DUP менять не может — не аннотируем и не крутим счётчик.
        if (!Array.isArray(block.sets) || block.sets.length === 0) continue;

        const mKey = String(block.muscle || 'other');
        const mIdx = dupCounterByMuscle[mKey] ?? 0;
        const dupDay = preset[mIdx % preset.length];
        // Счётчик ротации двигаем для каждого кандидата (даже если сет не изменился) —
        // иначе повторное применение DUP сдвигало бы дни для следующих блоков мышцы.
        seenMusclesInSession.add(mKey);

        const blockBefore = JSON.stringify(block);
        const oldBlockRir = (block as unknown as { rir?: number }).rir;
        const [repMin, repMax] = dupDay.repTarget;
        const targetRir = Math.max(weekRirFloor, Math.min(5, dupDay.rirTarget + rirProgressShift));

        let convertedReps = false;
        let anySetChanged = false;

        for (const set of block.sets) {
          const setBefore = JSON.stringify(set);
          const applyRest = () => {
            if (dupDay.character === 'тяж' && (set.restSec ?? 90) < 120) set.restSec = 150;
            else if (dupDay.character === 'памп' && (set.restSec ?? 90) > 120) set.restSec = 75;
          };
          const oldReps = parseSetReps(set.reps);
          if (oldReps == null) {
            // AMRAP/непарсимые повторы: конверсию reps/weight/pct пропускаем,
            // но целевой RIR и правило отдыха применяем — иначе [DUP]-метка врала бы сету.
            set.rir = targetRir;
            applyRest();
            if (JSON.stringify(set) !== setBefore) anySetChanged = true;
            continue;
          }
          convertedReps = true;
          const oldRir = Math.max(0, Math.min(5, Number(set.rir ?? oldBlockRir ?? 2)));
          const oldW = typeof set.weight === 'number' && Number.isFinite(set.weight) ? set.weight : 0;
          const oldPct =
            typeof set.pctOf1RM === 'number' && Number.isFinite(set.pctOf1RM) && set.pctOf1RM > 0 ? set.pctOf1RM : 0;
          const newReps = Math.max(repMin, Math.min(repMax, oldReps));
          if ((oldW > 0 || oldPct > 0) && (newReps !== oldReps || targetRir !== oldRir)) {
            const est1rmFactor = 1 + (oldReps + oldRir) / 30;
            const nextE1rmFactor = 1 + (newReps + targetRir) / 30;
            if (oldW > 0) {
              const scaled = (oldW * est1rmFactor) / nextE1rmFactor;
              set.weight = Math.max(2.5, Math.round(scaled * 10) / 10);
            }
            if (oldPct > 0) {
              // %1RM масштабируем той же e1RM-пропорцией; точность — как в каноне
              // manual-progression.engine.ts: округление до 4 знаков (0.0001), потолок 1.5.
              const newPct = (oldPct * est1rmFactor) / nextE1rmFactor;
              set.pctOf1RM = Math.min(1.5, Math.round(newPct * 10000) / 10000);
            }
          }
          set.reps = newReps;
          set.rir = targetRir;
          applyRest();
          if (JSON.stringify(set) !== setBefore) anySetChanged = true;
        }

        if (!convertedReps && !anySetChanged) {
          // Репы не преобразуются, а RIR/отдых уже совпадают с целью — блок не меняем.
          continue;
        }
        if (!sessionChar) sessionChar = dupDay.character;

        block.character = dupDay.character;
        (block as unknown as { rir?: number }).rir = targetRir;
        if (convertedReps) {
          block.repsRange = [repMin, repMax];
          // DUP-метка в комментарии (идемпотентно, заменяя прежнюю). Если репы не
          // преобразованы — диапазон не обещаем и метку с диапазоном не ставим.
          const dupLabel = `[DUP: ${dupDay.label}]`;
          const cleaned = String(block.comment || '')
            .replace(/\[DUP:[^\]]*\]\s*/g, '')
            .trim();
          block.comment = `${dupLabel} ${cleaned}`.trim();
        } else {
          // Непарсимые повторы: убираем устаревшие диапазон/метку прежнего DUP, чтобы
          // метаданные блока не противоречили сетам.
          const rawComment = String(block.comment || '');
          const cleaned = rawComment.replace(/\[DUP:[^\]]*\]\s*/g, '').trim();
          if (cleaned !== rawComment) {
            if (cleaned) block.comment = cleaned;
            else delete block.comment;
          }
          if (block.repsRange !== undefined) delete block.repsRange;
        }

        if (JSON.stringify(block) !== blockBefore) changedBlocks++;
      }

      for (const mKey of seenMusclesInSession) {
        dupCounterByMuscle[mKey] = (dupCounterByMuscle[mKey] ?? 0) + 1;
      }

      if (!dupMuscles && sessionChar) {
        s.character = sessionChar;
      }
      if (JSON.stringify(s) !== sessionBefore) changedSessions++;
    }
  }

  const newProgram: UserProgram =
    dir === 'bb'
      ? { ...program, bb: { ...program.bb!, weeks: clonedWeeks } }
      : { ...program, hybrid: { ...program.hybrid!, bbWeeks: clonedWeeks } };

  return { program: newProgram, changedBlocks, changedSessions };
}

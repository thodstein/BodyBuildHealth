/**
 * manual-bb-corrections.engine.ts — PROF-коррекции выполнения (темп/ROM/техника)
 * для ручного ББ/hybrid-контура (`UserWeek[]`).
 *
 * Перенос `applyExecutionCorrections` (bb-execution-corrections.engine.ts) на ручную модель:
 *  - вход не мутируется (глубокий клон недель/блоков/сетов);
 *  - матчинг цели: `targetId` (id каталога / имя) и `targetName` (имя упражнения) против
 *    `block.exerciseName`; без цели (legacy) — все блоки выбранной области;
 *  - идемпотентность: повторная коррекция не дублирует маркер/темп/cue и возвращает `touched: 0`;
 *  - ROM (`modifyROM`) выставляет структурные флаги `UserBlock.pauseSeconds` (по умолчанию 1 с;
 *    существующее значение не перетирается) и `stretchPhase: true` (как BBExercise в BB-авто),
 *    плюс маркер в `comment` и cue в `block.technique`; поля пробрасываются в `RuntimeExercise`.
 */
import type { UserBlock, UserWeek } from '../user-program/user-program.types';
import type { ExecutionCorrection } from '../bb/bb-execution-corrections.engine';
import { EXERCISE_CATALOG } from '../../core/exercise-catalog';
import { catalogIdByName } from './manual-bb-shared';

export const EXECUTION_CORRECTIONS_STORAGE_KEY = 'he_bb_execution_corrections';

export interface ApplyManualCorrectionsOptions {
  /** Ограничить одной неделей (номер недели); без него — все недели. */
  weekOnly?: number;
}

export interface ManualCorrectionsResult {
  weeks: UserWeek[];
  /** Число реально изменённых блоков (повторная коррекция → 0). */
  touched: number;
  /** Уникальные названия упражнений, которые были изменены. */
  applied: string[];
}

/** Защитное чтение PROF-коррекций из ББ-авто/диагностики (read-only, без записи). */
export function loadStoredExecutionCorrections(): ExecutionCorrection[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(EXECUTION_CORRECTIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (c): c is ExecutionCorrection =>
        !!c &&
        typeof c === 'object' &&
        !Array.isArray(c) &&
        typeof (c as { type?: unknown }).type === 'string' &&
        String((c as { type?: unknown }).type || '').trim() !== '',
    );
  } catch {
    return [];
  }
}

function catalogNameById(id: string): string | null {
  const norm = String(id || '')
    .toLowerCase()
    .trim();
  if (!norm) return null;
  const hit = (EXERCISE_CATALOG as Array<{ id?: string; name?: string }>).find(
    (c) =>
      String(c.id || '')
        .toLowerCase()
        .trim() === norm,
  );
  return hit?.name ? String(hit.name) : null;
}

function matchesBlockTarget(block: UserBlock, tid: string, tname: string): boolean {
  // Без цели — legacy-поведение: применяем ко всем упражнениям выбранной области.
  if (!tid && !tname) return true;
  const name = String(block.exerciseName || '')
    .toLowerCase()
    .trim();
  const catId = String(catalogIdByName(block.exerciseName) || '')
    .toLowerCase()
    .trim();
  const matchesId = (v: string): boolean =>
    !!v && (name === v || name === catalogNameById(v) || (!!catId && catId === v));
  const matchesName = (v: string): boolean => !!v && name === v;
  if (tid && (matchesId(tid) || matchesName(tid))) return true;
  if (tname && (matchesName(tname) || matchesId(tname))) return true;
  return false;
}

function appendComment(comment: string | undefined, marker: string): { next: string; changed: boolean } {
  const cur = String(comment || '');
  if (cur.includes(marker)) return { next: cur, changed: false };
  return { next: cur ? `${cur} · ${marker}` : marker, changed: true };
}

function appendTechnique(technique: string | undefined, cue: string): { next: string; changed: boolean } {
  const cur = String(technique || '');
  if (!cue || cur.includes(cue)) return { next: cur, changed: false };
  return { next: cur ? `${cur} · ${cue}` : cue, changed: true };
}

/**
 * Применить PROF-коррекции выполнения к ручным неделям.
 * Вход `weeks` не мутируется; возвращаются новые недели + число затронутых блоков.
 */
export function applyExecutionCorrectionsToUserWeeks(
  weeks: UserWeek[],
  corrections: ExecutionCorrection[],
  opts: ApplyManualCorrectionsOptions = {},
): ManualCorrectionsResult {
  const cloned: UserWeek[] = Array.isArray(weeks) ? structuredClone(weeks) : [];
  if (!Array.isArray(corrections) || corrections.length === 0) {
    return { weeks: cloned, touched: 0, applied: [] };
  }
  const weekOnly = opts.weekOnly != null && Number.isFinite(Number(opts.weekOnly)) ? Number(opts.weekOnly) : null;
  let touched = 0;
  const applied: string[] = [];
  const markApplied = (name: string) => {
    const n = String(name || '').trim();
    if (n && !applied.includes(n)) applied.push(n);
  };

  const forEachBlock = (fn: (block: UserBlock) => void) => {
    for (const week of cloned) {
      if (!week) continue;
      if (weekOnly != null && week.week !== weekOnly) continue;
      for (const session of week.sessions || []) {
        if (!session) continue;
        for (const block of session.blocks || []) {
          if (block) fn(block);
        }
      }
    }
  };

  for (const corr of corrections) {
    if (!corr || typeof corr !== 'object') continue;
    const t = String(corr.type || '').toLowerCase();
    const tid = String(corr.targetId ?? '')
      .toLowerCase()
      .trim();
    const tname = String(corr.targetName ?? '')
      .toLowerCase()
      .trim();

    if (t === 'modifytempo') {
      const tempo = String(corr.tempo ?? '').trim();
      if (!tempo) continue;
      const marker = `🧬 PROF темп ${tempo}`;
      forEachBlock((block) => {
        if (!matchesBlockTarget(block, tid, tname)) return;
        let changed = false;
        if (block.tempoSpec !== tempo) {
          block.tempoSpec = tempo;
          changed = true;
        }
        for (const set of block.sets || []) {
          if (set && set.tempo !== tempo) {
            set.tempo = tempo;
            changed = true;
          }
        }
        const cm = appendComment(block.comment, marker);
        if (cm.changed) {
          block.comment = cm.next;
          changed = true;
        }
        if (changed) {
          touched++;
          markApplied(block.exerciseName);
        }
      });
    } else if (t === 'modifyrom') {
      const romLabel = String(corr.rom ?? '').trim() || 'пауза 1с в растянутой';
      const marker = `🧬 PROF ${romLabel}`;
      // Пауза по умолчанию 1 с (как bb-execution-corrections.engine); явное положительное
      // значение коррекции допускается, отсутствующее/битое → 1.
      const corrPause = Number((corr as { pauseSeconds?: unknown }).pauseSeconds);
      const defaultPause = Number.isFinite(corrPause) && corrPause > 0 ? corrPause : 1;
      forEachBlock((block) => {
        if (!matchesBlockTarget(block, tid, tname)) return;
        let changed = false;
        // Структурные ROM-флаги: существующее значение pauseSeconds не перетираем.
        if (block.pauseSeconds == null) {
          block.pauseSeconds = defaultPause;
          changed = true;
        }
        if (block.stretchPhase !== true) {
          block.stretchPhase = true;
          changed = true;
        }
        const cm = appendComment(block.comment, marker);
        if (cm.changed) {
          block.comment = cm.next;
          changed = true;
        }
        const tm = appendTechnique(block.technique, romLabel);
        if (tm.changed) {
          block.technique = tm.next;
          changed = true;
        }
        if (changed) {
          touched++;
          markApplied(block.exerciseName);
        }
      });
    } else if (t === 'modifyexecution') {
      if (!Array.isArray(corr.execCues)) continue;
      const cues = corr.execCues
        .map((c) => String(c ?? '').trim())
        .filter(Boolean)
        .slice(0, 2)
        .join(' · ');
      if (!cues) continue;
      const marker = `🧬 PROF ${cues}`;
      forEachBlock((block) => {
        if (!matchesBlockTarget(block, tid, tname)) return;
        let changed = false;
        const cm = appendComment(block.comment, marker);
        if (cm.changed) {
          block.comment = cm.next;
          changed = true;
        }
        const tm = appendTechnique(block.technique, cues);
        if (tm.changed) {
          block.technique = tm.next;
          changed = true;
        }
        if (changed) {
          touched++;
          markApplied(block.exerciseName);
        }
      });
    }
  }

  return { weeks: cloned, touched, applied };
}

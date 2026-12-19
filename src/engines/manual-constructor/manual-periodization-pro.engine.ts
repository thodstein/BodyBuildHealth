/**
 * manual-periodization-pro.engine.ts — PRO-периодизация для ручного конструктора.
 *
 * Фаза 5: DUP внутри недели, block inheritance, specialization/tradeoff, taper/peak, cycleLength 5-9.
 * Переиспользует bb-dup, bb-specialization, bb-tradeoff, bb-peak логику адаптированную для UserProgram.
 */

import type { UserProgram, UserWeek, UserBlock, Phase } from '../user-program/user-program.types';
import { getVolumeLandmarks } from '../volume-landmarks.engine';
import { loadManualMevCalibration, manualLandmarksFor, usesManualMevCalibration } from './manual-landmarks';
import { shoulderHeadForBlock } from './manual-volume.engine';

/**
 * Эффективная мышца блока для специализации: shoulders-блок с распознанной головкой
 * дельты считается как delt_front/delt_mid/delt_rear, остальные — по сырому muscle.
 */
function effectiveMuscleForBlock(block: UserBlock): string {
  const raw = (block.muscle || '').trim().toLowerCase();
  if (raw === 'shoulders') {
    const head = shoulderHeadForBlock(block.exerciseName);
    if (head) return head;
  }
  return raw;
}

/** Блок относится к мышце, если совпадает сырой muscle (в т.ч. shoulders) или эффективная головка. */
function blockMatchesMuscle(block: UserBlock, muscle: string): boolean {
  const raw = (block.muscle || '').trim().toLowerCase();
  return raw === muscle || effectiveMuscleForBlock(block) === muscle;
}

// ── DUP ───────────────────────────────────────────────────────────────
export type DupPreset = 'heavy_light' | 'strength_hypertrophy' | 'full_dup' | 'none';

export const DUP_PRESETS: Record<
  DupPreset,
  { label: string; description: string; characters: Array<'тяж' | 'памп' | 'лёг'> }
> = {
  heavy_light: {
    label: 'Тяж/Лёг',
    description: 'Чётные дни тяж (RIR1), нечётные лёг (RIR3) — для начинающих-средних',
    characters: ['тяж', 'лёг'],
  },
  strength_hypertrophy: {
    label: 'Сила/Гипертрофия',
    description: 'День 1-2 тяж 3-5×RIR1, день 3-4 памп 10-15×RIR3',
    characters: ['тяж', 'тяж', 'памп', 'памп'],
  },
  full_dup: {
    label: 'Full DUP',
    description: 'Тяж/Средний/Лёг ротация (RIR 1/2/3) — для продвинутых',
    characters: ['тяж', 'памп', 'лёг', 'тяж', 'памп'],
  },
  none: { label: 'Без DUP', description: 'Все сессии по фазе недели', characters: [] },
};

/** Недели, которые DUP/специализация не трогают (делод/пик/тейпер). */
function isPreservedWeek(w: UserWeek): boolean {
  return w.deload || w.phase === 'deload' || w.phase === 'peaking' || !!w.taperApplied;
}

/** Применить DUP к программе: проставить session.character + phaseOverride + RIR по preset. */
export function applyDUPToProgram(
  program: UserProgram,
  preset: DupPreset,
  fromWeek: number,
  toWeek: number,
): UserProgram {
  if (preset === 'none') return program;
  // hasOwnProperty: неизвестный ключ (в т.ч. prototype-имя вроде 'toString') — no-op, не TypeError.
  const cfg = Object.prototype.hasOwnProperty.call(DUP_PRESETS, preset) ? DUP_PRESETS[preset] : undefined;
  if (!cfg || !Array.isArray(cfg.characters) || cfg.characters.length === 0) return program;
  const weeks = program.bb?.weeks ?? (program.hybrid?.bbWeeks as UserWeek[] | undefined);
  if (!weeks) return program;
  const cloned = JSON.parse(JSON.stringify(weeks)) as UserWeek[];
  for (const w of cloned) {
    if (w.week < fromWeek || w.week > toWeek) continue;
    if (isPreservedWeek(w)) continue; // deload/peaking/taper не трогаем
    w.sessions.forEach((s, si) => {
      const ch = cfg.characters[si % cfg.characters.length];
      (s as any).character = ch;
      // phaseOverride для RIR/tempo в manual-phase
      if (ch === 'тяж') (s as any).phaseOverride = 'intensification';
      else if (ch === 'лёг') (s as any).phaseOverride = 'deload';
      else (s as any).phaseOverride = 'accumulation';
      // Корректируем RIR в блоках
      for (const b of s.blocks) {
        for (const st of b.sets) {
          if (ch === 'тяж') st.rir = Math.max(0, Math.min(2, st.rir ?? 1));
          else if (ch === 'памп') st.rir = 2;
          else if (ch === 'лёг') st.rir = Math.max(3, st.rir ?? 3);
        }
        b.character = ch;
      }
    });
  }
  const newProg: UserProgram = JSON.parse(JSON.stringify(program));
  if (newProg.bb) newProg.bb.weeks = cloned as UserWeek[];
  else if (newProg.hybrid) (newProg.hybrid as any).bbWeeks = cloned;
  return newProg;
}

// ── Specialization / Tradeoff ───────────────────────────────────────
export interface SpecializationConfig {
  targets: string[]; // 1-2 целевые мышцы
  donorMuscles?: string[]; // мышцы-доноры (если не указаны — автоматически)
  mode?: 'reduce_direct_to_floor' | 'remove_direct_when_indirect_covers_floor';
  floorMult?: number; // MEV × floorMult (по умолчанию 1.0)
}

/** Рекомендуемые доноры по цели (из bb-specialization-registry). Упрощённый мап. */
const DONOR_MAP: Record<string, string[]> = {
  chest: ['triceps', 'shoulders'],
  chest_upper: ['triceps', 'shoulders'],
  back: ['biceps', 'delt_rear'],
  back_width: ['biceps'],
  quads: ['hamstrings', 'glutes'],
  hamstrings: ['quads'],
  glutes: ['quads'],
  shoulders: ['chest', 'back'],
  delt_mid: ['chest', 'shoulders'],
  delt_rear: ['back'],
  biceps: ['back'],
  triceps: ['chest'],
};

export function suggestDonorsForTargets(targets: string[]): string[] {
  const normTargets = (targets || []).map((t) => String(t).trim().toLowerCase()).filter(Boolean);
  const set = new Set<string>();
  for (const t of normTargets) {
    const donors = DONOR_MAP[t] || [];
    donors.forEach((d) => set.add(d));
  }
  // Убираем сами таргеты из доноров
  normTargets.forEach((t) => set.delete(t));
  return Array.from(set).slice(0, 2);
}

/** Применить специализацию: увеличить объём целей, срезать доноров до floor. */
export function applySpecializationToProgram(
  program: UserProgram,
  spec: SpecializationConfig,
  fromWeek: number,
  toWeek: number,
  level: string,
): UserProgram {
  const targets = (spec.targets || []).map((s) => String(s).trim().toLowerCase()).filter(Boolean);
  if (targets.length === 0) return program;
  const donors = (spec.donorMuscles ?? suggestDonorsForTargets(targets))
    .map((s) => String(s).trim().toLowerCase())
    .filter(Boolean);
  const floorMult = spec.floorMult ?? 1.0;
  const weeks = program.bb?.weeks ?? (program.hybrid?.bbWeeks as UserWeek[] | undefined);
  if (!weeks) return program;
  const useCalibration = usesManualMevCalibration(program);
  const cal = useCalibration ? loadManualMevCalibration() : null;
  const cloned = JSON.parse(JSON.stringify(weeks)) as UserWeek[];
  for (const w of cloned) {
    if (w.week < fromWeek || w.week > toWeek) continue;
    if (isPreservedWeek(w)) continue;
    // Доноры: сравниваем НЕДЕЛЬНЫЙ объём мышцы с MEV-полом (раньше с MEV сравнивалось
    // число подходов одного блока — доноры никогда не урезались).
    for (const donor of donors) {
      const lm = useCalibration ? manualLandmarksFor(level, donor, cal) : getVolumeLandmarks(level, donor);
      if (!lm) continue;
      const floor = Math.max(1, Math.round(lm.mev * floorMult));
      const donorBlocks = w.sessions.flatMap((s) => s.blocks.filter((b) => blockMatchesMuscle(b, donor)));
      let total = donorBlocks.reduce((sum, b) => sum + b.sets.length, 0);
      if (total <= floor) continue;
      for (let i = donorBlocks.length - 1; i >= 0 && total > floor; i--) {
        const b = donorBlocks[i];
        while (b.sets.length > 1 && total > floor) {
          b.sets.pop();
          total--;
          b.comment = b.comment ? `${b.comment} · 🔻 Спец-донор` : '🔻 Спец-донор';
        }
      }
    }
    // Цели: добавляем подходы, пока недельный объём мышцы ниже MAV (кап 5 подходов
    // на упражнение), а не «+1 сет каждому блоку в каждой сессии».
    for (const target of targets) {
      const lm = useCalibration ? manualLandmarksFor(level, target, cal) : getVolumeLandmarks(level, target);
      if (!lm) continue;
      const targetBlocks = w.sessions.flatMap((s) => s.blocks.filter((b) => blockMatchesMuscle(b, target)));
      if (targetBlocks.length === 0) continue;
      let total = targetBlocks.reduce((sum, b) => sum + b.sets.length, 0);
      const targetWeekly = Math.max(1, Math.round(lm.mav));
      while (total < targetWeekly) {
        let progressed = false;
        for (const b of targetBlocks) {
          if (total >= targetWeekly) break;
          if (b.sets.length >= 5) continue; // per-exercise cap 5 (натурал)
          const tmpl = b.sets[b.sets.length - 1] ?? ({ reps: 10, rir: 1, weight: 0 } as any);
          b.sets.push({ ...tmpl });
          b.comment = b.comment ? `${b.comment} · 🔥 Спец-объём` : '🔥 Спец-объём';
          total++;
          progressed = true;
        }
        if (!progressed) break;
      }
    }
  }
  const newProg: UserProgram = JSON.parse(JSON.stringify(program));
  newProg.meta.specialization = targets;
  if (newProg.bb) newProg.bb.weeks = cloned as UserWeek[];
  else if (newProg.hybrid) (newProg.hybrid as any).bbWeeks = cloned;
  return newProg;
}

// ── Taper / Peak ───────────────────────────────────────────────────
export interface TaperOpts {
  weeks: number; // 1-2 обычно, 3 для пика
  mode: 'classic' | 'linear' | 'step';
  volumeMultLast?: number; // по умолчанию 0.45 финал, 0.65 предфинал
  rirAddLast?: number; // +2 финал
}

export function applyTaperToProgram(program: UserProgram, opts: TaperOpts): UserProgram {
  const weeks = program.bb?.weeks ?? (program.hybrid?.bbWeeks as UserWeek[] | undefined);
  if (!weeks || weeks.length < 4) return program;
  const total = weeks.length;
  const taperWeeks = Math.max(1, Math.min(opts.weeks, 3));
  const cloned = JSON.parse(JSON.stringify(weeks)) as UserWeek[];
  // Последние taperWeeks недель — тейпер
  for (let i = 0; i < cloned.length; i++) {
    const w = cloned[i];
    const isLast = i === cloned.length - 1;
    const isPreLast = i === cloned.length - 2;
    if (i < total - taperWeeks) continue;
    if (w.taperApplied === true) {
      // Повторный taper не режет подходы второй раз; флаги пиковой недели держим согласованными.
      if (isLast) {
        w.phase = 'peaking';
        w.deload = false;
      }
      // Тейпер/пик — уже не делод: снимаем deloadApplied, чтобы повторное включение
      // делода не считало протокол применённым к другой фазе.
      delete w.deloadApplied;
      continue;
    }
    const volMult = isLast ? (opts.volumeMultLast ?? 0.45) : isPreLast ? 0.65 : 0.85;
    const rirAdd = isLast ? (opts.rirAddLast ?? 2) : isPreLast ? 1 : 0;
    if (isLast) {
      // Пик не может нести конфликтующий deload-флаг (phase='peaking' + deload=true).
      w.phase = 'peaking';
      w.deload = false;
      w.note = (w.note ? w.note + ' · ' : '') + 'Пик-неделя';
    } else {
      w.note = (w.note ? w.note + ' · ' : '') + 'Taper';
    }
    for (const s of w.sessions) {
      for (const b of s.blocks) {
        const sourceSets = b.sets ?? [];
        if (sourceSets.length === 0) continue; // пустой блок: не добавляем {} и не режем
        const newLen = Math.max(1, Math.round(sourceSets.length * volMult));
        b.sets = sourceSets.slice(0, newLen);
        while (b.sets.length < newLen) {
          const template = b.sets[0] ?? sourceSets[0];
          if (!template) break;
          b.sets.push({ ...template });
        }
        for (const st of b.sets) {
          if (typeof st.rir === 'number' || rirAdd !== 0) {
            const baseRir = typeof st.rir === 'number' ? st.rir : 2;
            st.rir = Math.min(5, baseRir + rirAdd);
          }
        }
        b.comment = b.comment ? `${b.comment} · 📉 Taper` : '📉 Taper';
      }
    }
    w.taperApplied = true;
    delete w.deloadApplied;
  }
  const newProg: UserProgram = JSON.parse(JSON.stringify(program));
  if (newProg.bb) newProg.bb.weeks = cloned as UserWeek[];
  else if (newProg.hybrid) (newProg.hybrid as any).bbWeeks = cloned;
  return newProg;
}

// ── Block inheritance (base → custom) ──────────────────────────────
/** Клонировать неделю с переиспользованием base движений, кроме переопределённых. */
export function inheritWeekBlocks(baseWeek: UserWeek, customWeek: Partial<UserWeek> & { week: number }): UserWeek {
  // Если customWeek.sessions заданы — используем их, иначе base
  if (customWeek.sessions && customWeek.sessions.length > 0) {
    // Мержим блоки: для каждой сессии base — если custom имеет сессию с тем же dayOfWeek — берём custom.blocks, иначе base.blocks
    const baseByDow = new Map<number, (typeof baseWeek.sessions)[0]>();
    baseWeek.sessions.forEach((s) => {
      if (s.dayOfWeek != null) baseByDow.set(s.dayOfWeek, s);
    });
    const mergedSessions = customWeek.sessions.map((cs) => {
      if (cs.dayOfWeek != null && baseByDow.has(cs.dayOfWeek) && (!cs.blocks || cs.blocks.length === 0)) {
        // Пустая custom сессия — наследуем base
        const base = baseByDow.get(cs.dayOfWeek)!;
        return { ...base, id: cs.id, name: cs.name || base.name, dayOfWeek: cs.dayOfWeek, note: cs.note ?? base.note };
      }
      return cs as UserWeek['sessions'][0];
    });
    return { ...baseWeek, ...customWeek, sessions: mergedSessions } as UserWeek;
  }
  return { ...baseWeek, ...customWeek } as UserWeek;
}

/** Cycle length 5-9: пересчитать dayOfWeek для недели по календарю (неделя 1 = понедельник). */
export function recalcDayOfWeekForCycleLength(
  program: UserProgram,
  cycleLength: 5 | 6 | 7 | 8 | 9,
  startDay: number = 0, // 0=Пн
): UserProgram {
  const weeks = program.bb?.weeks ?? (program.hybrid?.bbWeeks as UserWeek[] | undefined);
  if (!weeks) return program;
  const cloned = JSON.parse(JSON.stringify(weeks)) as UserWeek[];
  let globalDay = 0;
  for (const w of cloned) {
    for (const s of w.sessions) {
      s.dayOfWeek = (startDay + globalDay) % 7;
      globalDay++;
      if (globalDay % cycleLength === 0) {
        // конец микроцикла — сброс? Для cycleLength≠7 календарь идёт непрерывно, без сброса недели
        // globalDay продолжает расти, dayOfWeek циклично 0-6
      }
    }
    // Если сессий меньше чем cycleLength — остальные дни отдых (не меняем)
  }
  const newProg: UserProgram = JSON.parse(JSON.stringify(program));
  newProg.meta.cycleLength = cycleLength;
  if (newProg.bb) newProg.bb.weeks = cloned as UserWeek[];
  else if (newProg.hybrid) (newProg.hybrid as any).bbWeeks = cloned;
  return newProg;
}

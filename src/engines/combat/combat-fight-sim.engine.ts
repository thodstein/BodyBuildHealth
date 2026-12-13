/**
 * combat-fight-sim.engine.ts — G14: структурная симуляция боя в кондиции.
 *
 * Раньше «раунды» жили только текстом в `intervals`/`description` сессии, и UI
 * не мог показать формат боя без парсинга строки. Здесь — чистый слой данных:
 * `ConditioningSession.fightSim` собирается из УЖЕ посчитанной длительности
 * сессии и канона репозитория `cardio-combat-8` (симуляция раундов: 5×3 мин
 * работы / 1 мин отдыха; `src/data/cardio-cycles/cardio-combat-8.ts`).
 *
 * Границы честности:
 *  - это канон формата (раунды/EMOM), а не индивидуальный медицинский норматив:
 *    пульс/МПК/пороги здесь не заявляются;
 *  - числа не выдумываются: нет длительности сессии — нет блока (null);
 *  - блок включается только явным флагом входа `fightSim === true`, поэтому
 *    старые планы остаются байт-в-байт.
 *
 * Изолировано: не трогает builder/дневник/конструктор.
 */
import type { CombatInput } from './combat.types';
import type { ConditioningPlan, ConditioningSession } from './combat-conditioning.engine';

/** Что именно кладём в `ConditioningSession.fightSim` (тип объявлен в conditioning-движке). */
export type CombatFightSim = NonNullable<ConditioningSession['fightSim']>;

/** Канон `cardio-combat-8`: работа раунда — 3 мин. */
export const FIGHT_SIM_WORK_SEC = 180;
/** Канон `cardio-combat-8`: отдых между раундами — 1 мин. */
export const FIGHT_SIM_REST_SEC = 60;
/** Рамки длительности поединка (мин) для `fightMinutes` — формат, не физиологический порог. */
export const FIGHT_MINUTES_MIN = 1;
export const FIGHT_MINUTES_MAX = 12;
/** Рамки числа раундов: ниже 3 — не «бой», выше 8 — уже не симуляция раундов. */
export const FIGHT_SIM_ROUNDS_MIN = 3;
export const FIGHT_SIM_ROUNDS_MAX = 8;

/** Сессия, по которой можно вывести блок: нужна модальность и длительность. */
export type FightSimSession = Pick<ConditioningSession, 'modality' | 'durationMin'>;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

const fmtMin = (sec: number): string => String(Math.round((sec / 60) * 10) / 10);

/**
 * G14: `rounds`/`emom`-блок для ОДНОЙ сессии кондиции.
 *
 * Правила:
 *  1. только при `fightSim === true` во входе (флаг читается структурно: типы
 *     общие с дневником/конструктором, поле может появиться отдельной правкой);
 *  2. только lactic/mixed — alactic/аэробная работа раундами не описывается;
 *  3. раунды не переполняют сессию: `floor(durationMin*60 / (workSec+restSec))`,
 *     кап 8; если в сессию влезает меньше 3 раундов — null (не выдумываем);
 *  4. работа/отдых — канон `cardio-combat-8` (180/60 с); если во входе есть
 *     `fightMinutes`, он становится рабочим отрезком (кламп 1..12 мин);
 *  5. EMOM — формат «каждую минуту», поэтому он выбирается только когда работа
 *     укладывается в минуту; длинная работа — раунды с отдыхом.
 */
export function buildCombatFightSim(
  input: CombatInput | null | undefined,
  session: FightSimSession | null | undefined,
): ConditioningSession['fightSim'] | null {
  // G14: структурное чтение флага — CombatInput.fightSim добавляется отдельной
  // правкой общих типов; до неё `input.fightSim` в типах может отсутствовать.
  if ((input as any)?.fightSim !== true) return null;
  if (!session) return null;
  const modality = session.modality;
  if (modality !== 'lactic' && modality !== 'mixed') return null;

  const durationMin = Number(session.durationMin);
  if (!Number.isFinite(durationMin) || durationMin <= 0) return null;

  const rawFightMinutes = Number((input as any)?.fightMinutes);
  const hasFightMinutes = Number.isFinite(rawFightMinutes) && rawFightMinutes > 0;
  const workSec = hasFightMinutes
    ? Math.round(clamp(rawFightMinutes, FIGHT_MINUTES_MIN, FIGHT_MINUTES_MAX) * 60)
    : FIGHT_SIM_WORK_SEC;
  const restSec = FIGHT_SIM_REST_SEC;
  // Честное число: сколько полных циклов «работа+отдых» реально влезает в сессию.
  const fitsRounds = Math.floor((durationMin * 60) / (workSec + restSec));
  if (fitsRounds < FIGHT_SIM_ROUNDS_MIN) return null;
  const rounds = Math.min(FIGHT_SIM_ROUNDS_MAX, fitsRounds);
  const mode: CombatFightSim['mode'] = workSec <= 60 ? 'emom' : 'rounds';
  const note = 'Канон раундов/EMOM (cardio-combat-8); индивидуальный норматив не заявляем.';

  return { mode, rounds, workSec, restSec, note };
}

/** UI/печать: одна строка формата боя. EMOM не показывает отдых — его задаёт минута. */
export function formatCombatFightSimLine(fightSim: CombatFightSim | null | undefined): string {
  if (!fightSim) return '';
  const work = fmtMin(fightSim.workSec);
  if (fightSim.mode === 'emom') return `EMOM: ${fightSim.rounds}×${work} мин`;
  return `Раунды: ${fightSim.rounds}×${work} мин / ${fmtMin(fightSim.restSec)} мин`;
}

/**
 * XLSX-мета: сводка по ФАКТИЧЕСКИМ блокам плана (не по входу). Одинаковые
 * форматы сворачиваются в диапазон раундов; разных форматов может быть
 * несколько (например, разные `fightMinutes` по неделям).
 */
export function combatFightSimSummary(conditioning: ConditioningPlan | null | undefined): string | null {
  const groups = new Map<
    string,
    { mode: CombatFightSim['mode']; workSec: number; restSec: number; min: number; max: number }
  >();
  for (const week of conditioning?.sessions || []) {
    for (const session of week || []) {
      const fightSim = session?.fightSim;
      if (!fightSim) continue;
      const key = `${fightSim.mode}|${fightSim.workSec}|${fightSim.restSec}`;
      const group = groups.get(key);
      if (!group) {
        groups.set(key, { ...fightSim, min: fightSim.rounds, max: fightSim.rounds });
      } else {
        group.min = Math.min(group.min, fightSim.rounds);
        group.max = Math.max(group.max, fightSim.rounds);
      }
    }
  }
  if (groups.size === 0) return null;
  return [...groups.values()]
    .map((g) => {
      const work = fmtMin(g.workSec);
      const rounds = g.min === g.max ? String(g.min) : `${g.min}–${g.max}`;
      return g.mode === 'emom'
        ? `EMOM: ${rounds}×${work} мин`
        : `Раунды: ${rounds}×${work} мин / ${fmtMin(g.restSec)} мин`;
    })
    .join(' · ');
}

/** XLSX-мета строка «Бой»: сводка + честная граница (норматив не заявляем). */
export function combatFightSimMetaValue(conditioning: ConditioningPlan | null | undefined): string | null {
  const summary = combatFightSimSummary(conditioning);
  if (!summary) return null;
  return `${summary} · канон раундов/EMOM; индивидуальный норматив не заявляем`;
}

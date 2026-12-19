/**
 * arm-selector.engine.ts — подбор арм-сплита по параметрам.
 * Зеркало bb-selector.engine.ts / lms-selector.
 */
import { ARM_SPLIT_PATTERNS, type SplitPattern } from './arm-split-patterns';
import { ruCount, RU_MUSCLES } from '../ru-plural';
import { TAG_MUSCLES_ARM } from './arm-day-types';
import { ARM_MUSCLES, ARM_MUSCLE_RU } from './arm-types';
import { normLevel } from '../volume-landmarks.engine';

/** Русские подписи для rationale/warnings сплита (в UI не должно быть сырых токенов). */
const SEL_LEVEL_RU: Record<string, string> = {
  beginner: 'Новичок',
  intermediate: 'Средний',
  advanced: 'Продвинутый',
  enhanced: 'На курсе',
};
const SEL_TECH_RU: Record<string, string> = {
  balanced: 'сбалансировано',
  hook: 'хук',
  toproll: 'топролл',
  press: 'пресс',
};
const SEL_GRIP_RU: Record<string, string> = {
  support: 'поддержка',
  pinch: 'щипок',
  crush: 'дробление',
  hub: 'хаб',
};
const selLvl = (x: string) => SEL_LEVEL_RU[x] || x;
const selTech = (x: string) => SEL_TECH_RU[x] || x;
const selMuscle = (x: string) => ARM_MUSCLE_RU[x] || x;

export type ArmGoal = 'strength' | 'peaking' | 'hypertrophy' | 'endurance' | 'maintenance';

export interface ArmSelectorInput {
  level: string;
  goal?: ArmGoal | string;
  technique?: string; // hook/toproll/press/balanced
  discipline?: string; // armwrestling/armlifting/hybrid
  daysPerWeek?: number;
  gripFocus?: string;
  weakPoints?: string[];
  equipment?: string[];
  injuries?: Array<{ muscle: string; exclude?: boolean }>;
  mobilityRestrictions?: string[];
  donorMuscles?: string[];
  specialization?: boolean;
  /** 26.10.2026 (§8 п.3): перекос ротаторов плеча из диагностики (ER:IR < 0.64 —
   *  Gonzaga/Pascoa 2026, PMID 41696553) — сплит, дающий shoulder_stab чаще,
   *  получает бонус. Пусто = без бонуса. */
  shoulderRisk?: boolean;
}

export interface ArmRankedPattern {
  pattern: SplitPattern;
  score: number;
  rationale: string[];
  warnings: string[];
  /** 26.10.2026: максимум уникальных мышц в одном дне сплита (ёмкость дня). */
  maxSessionMuscles?: number;
  /** Ёмкость по уровню (сколько мышц день реально потянет). */
  levelCapacity?: number;
}

/**
 * Отчёт по частоте и ёмкости дня (26.10.2026 §11 п.2): раньше частота и ёмкость
 * жили только внутри скоринга rankArmSplits — пользователь их не видел. Теперь
 * чистая функция превращает их в человеческие строки для шага «Сплит».
 */
export interface ArmSplitReport {
  splitName: string;
  capacity: { maxSessionMuscles: number; levelCapacity: number; over: boolean };
  freq: Record<string, number>;
  lines: string[];
}

// 28.11.2026 было→стало: список держал ключи, которых нет в TAG_MUSCLES_ARM
// (rising/pronation/supination/cup/biceps/triceps/shoulders/back) — freq по ним всегда
// 0, и строка «Частота» теряла реальные мышцы. Теперь канон ARM_MUSCLES: любая мышца
// сплита (TAG_MUSCLES_ARM) в отчёт попадает.
const REPORT_MUSCLES: readonly string[] = ARM_MUSCLES;

export function armSplitReport(r: ArmRankedPattern, level: string): ArmSplitReport {
  const freq = r.pattern ? muscleFreq(r.pattern) : {};
  const cap = r.maxSessionMuscles ?? (r.pattern ? splitMaxSessionMuscles(r.pattern) : 0);
  const lvlCap = r.levelCapacity ?? levelSessionCapacity(level);
  const over = cap > lvlCap;
  const parts = REPORT_MUSCLES.filter((m) => (freq[m] ?? 0) > 0)
    .sort((a, b) => (freq[b] ?? 0) - (freq[a] ?? 0))
    .slice(0, 4)
    .map((m) => `${m} ×${Math.round((freq[m] ?? 0) * 10) / 10}/нед`);
  const lines: string[] = [];
  if (parts.length > 0) lines.push(`Частота: ${parts.join(' · ')}`);
  lines.push(
    over
      ? `Ёмкость дня: ${ruCount(cap, RU_MUSCLES)} > вашей ${lvlCap} (уровень ${level}) — сессия может выйти давной, стимул размоется`
      : `Ёмкость дня: ${ruCount(cap, RU_MUSCLES)} ≤ вашей ${lvlCap} (уровень ${level}) — нагрузка распределится`,
  );
  return {
    splitName: r.pattern?.name ?? '',
    capacity: { maxSessionMuscles: cap, levelCapacity: lvlCap, over },
    freq,
    lines,
  };
}

/**
 * Ёмкость дня по уровню: сколько УНИКАЛЬНЫХ мышц сессия реально нагрузит
 * (зеркало BB `sessionMuscleRealism` + arm-практика). Ёмкость — не запрет,
 * а скоринг: перебор = давняя сессия и расплывчатый стимул (RP-подход:
 * 3–6 упражнений на мышечную группу в день).
 */
const LEVEL_SESSION_CAPACITY: Record<string, number> = {
  beginner: 5,
  intermediate: 6,
  advanced: 8,
  enhanced: 9,
};

export function levelSessionCapacity(level: string): number {
  return LEVEL_SESSION_CAPACITY[normLevel(level)] ?? 6;
}

/** Уникальные мышцы самого плотного дня сплита. */
export function splitMaxSessionMuscles(p: SplitPattern): number {
  let best = 0;
  for (const d of p.schedule) {
    if (d.kind !== 'тренировка' || !d.sessionTag) continue;
    const muscles = TAG_MUSCLES_ARM[d.sessionTag] || [d.sessionTag];
    const uniq = new Set(muscles).size;
    if (uniq > best) best = uniq;
  }
  return best;
}

function muscleFreq(p: SplitPattern): Record<string, number> {
  const tagCounts: Record<string, number> = {};
  for (const d of p.schedule) {
    if (d.kind !== 'тренировка' || !d.sessionTag) continue;
    tagCounts[d.sessionTag] = (tagCounts[d.sessionTag] || 0) + 1;
  }
  const freq: Record<string, number> = {};
  for (const [tag, count] of Object.entries(tagCounts)) {
    const muscles = TAG_MUSCLES_ARM[tag] || [tag];
    for (const m of muscles) {
      freq[m] = (freq[m] || 0) + (count * 7) / p.rotationDays;
    }
  }
  return freq;
}

export function rankArmSplits(input: ArmSelectorInput): ArmRankedPattern[] {
  const lvl = normLevel(input.level);
  const out: ArmRankedPattern[] = [];
  const goal = (input.goal || 'strength').toString().toLowerCase();
  const technique = (input.technique || 'balanced').toLowerCase();
  const discipline = (input.discipline || 'armwrestling').toLowerCase();

  for (const p of ARM_SPLIT_PATTERNS) {
    let score = 0;
    const rationale: string[] = [];
    const warnings: string[] = [];

    // level
    // 28.11.2026 было→стало: `else if (p.level.some(l => l.toLowerCase() === lvl))` был
    // недостижим — lvl уже lower-case через normLevel, и первая ветка includes(lvl)
    // проверяет то же самое. Мёртвая ветвь удалена, поведение не изменилось.
    if (p.level.includes(lvl)) {
      score += 30;
      rationale.push(`уровень ${selLvl(lvl)} подходит`);
    } else {
      score -= 15;
      warnings.push(`уровень ${selLvl(lvl)} вне ${p.level.map((l) => selLvl(String(l))).join('/')}`);
    }

    // daysPerWeek
    if (input.daysPerWeek != null) {
      const eff = (p.sessionsPerRotation * 7) / p.rotationDays;
      const over = eff - input.daysPerWeek;
      const abs = Math.abs(over);
      if (abs < 0.6) {
        score += 25;
        rationale.push(`дней ${eff.toFixed(1)} ~ ${input.daysPerWeek}`);
      } else if (abs <= 1.2) {
        score += 10;
        rationale.push(`дней ${eff.toFixed(1)} близко к ${input.daysPerWeek}`);
      } else if (abs <= 2) {
        score -= 5;
        warnings.push(`дней ${eff.toFixed(1)} далеко от ${input.daysPerWeek}`);
      } else {
        score -= 15;
        warnings.push(`дней ${eff.toFixed(1)} сильно мимо ${input.daysPerWeek}`);
      }
    }

    // ёмкость дня (26.10.2026): перебор мышц в одном дне при вашем уровне = давняя
    // сессия и расплывчатый стимул. Сплит, влезающий в ёмкость, получает бонус.
    const capacity = levelSessionCapacity(lvl);
    const maxMuscles = splitMaxSessionMuscles(p);
    if (maxMuscles > capacity + 2) {
      score -= 18;
      warnings.push(
        `день несёт ${ruCount(maxMuscles, RU_MUSCLES)} — при уровне ${selLvl(lvl)} ёмкость ~${capacity}: сессия слишком плотная (расплывчатый стимул)`,
      );
    } else if (maxMuscles > capacity) {
      score -= 8;
      warnings.push(
        `день несёт ${ruCount(maxMuscles, RU_MUSCLES)} при ёмкости ~${capacity} — плотновато для ${selLvl(lvl)}`,
      );
    } else if (maxMuscles <= capacity - 2) {
      score += 8;
      rationale.push(`день ${ruCount(maxMuscles, RU_MUSCLES)} — с запасом для доборов`);
    } else {
      score += 4;
      rationale.push(`день ${ruCount(maxMuscles, RU_MUSCLES)} ~ ёмкость ${capacity} (${selLvl(lvl)})`);
    }

    // goal bias
    if (goal === 'strength' || goal === 'peaking') {
      if (p.id.includes('arm_5') || p.id.includes('arm_4')) {
        score += 10;
        rationale.push('тяж-дни для силы');
      }
      if (p.id.includes('grip_')) {
        if (discipline === 'armlifting') {
          score += 12;
          rationale.push('хват-сплит для армлифтинга');
        } else {
          score -= 5;
          warnings.push('хват-сплит при армрестлинге');
        }
      } else if (p.id.includes('armlifting')) {
        if (discipline === 'armlifting') {
          score += 12;
          rationale.push('армлифтинг-сплит для армлифтинга');
        } else if (discipline === 'armwrestling') {
          score -= 5;
          warnings.push('армлифтинг-сплит при армрестлинге');
        }
      }
      if (goal === 'peaking' && p.id.includes('peaking')) {
        score += 8;
        rationale.push('пик-сплит под цель «Пик к старту»');
      }
    } else if (goal === 'hypertrophy') {
      if (p.id.includes('arm_3') || p.id.includes('arm_4')) {
        score += 8;
        rationale.push('объём для массы');
      }
    } else if (goal === 'endurance') {
      if (p.schedule.some((s) => s.character === 'памп')) {
        score += 8;
        rationale.push('памп для выносливости');
      }
    }

    // technique
    if (technique === 'hook') {
      if (['TableHeavy', 'Hammer', 'TableSupination'].some((t) => p.schedule.some((s) => s.sessionTag === t))) {
        score += 8;
        rationale.push('хук → молот/супинация есть');
      }
    } else if (technique === 'toproll') {
      if (['TableHeavy', 'TablePronation', 'GripHeavy'].some((t) => p.schedule.some((s) => s.sessionTag === t))) {
        score += 8;
        rationale.push('топролл → пронация/хват есть');
      }
    } else if (technique === 'press') {
      // 26.10.2026: тега 'SidePress' не было в сплитах — боковое живёт и в Support/TableHeavy;
      // с новой библиотекой SidePress-тег тоже учитывается.
      if (
        p.schedule.some(
          (s) =>
            s.sessionTag === 'Support' ||
            s.sessionTag === 'TableHeavy' ||
            s.sessionTag === 'TableTech' ||
            s.sessionTag === 'SidePress',
        )
      ) {
        score += 8;
        rationale.push('пресс → боковое есть');
      }
    }
    // Акцентные сплиты (hook/toproll/press): при несовпадающей технике не должны
    // вытеснять универсальный сплит — акцент оправдан под выбранную технику.
    const accent = p.id.includes('_hook_')
      ? 'hook'
      : p.id.includes('_toproll_')
        ? 'toproll'
        : p.id.includes('_press_')
          ? 'press'
          : null;
    if (accent && technique !== accent) {
      score -= 12;
      warnings.push(`акцент сплита ${selTech(accent)} ≠ техника ${selTech(technique)}`);
    }

    // discipline
    if (discipline === 'armwrestling' && (p.id.startsWith('grip_') || p.id.includes('armlifting'))) {
      score -= 10;
      warnings.push(
        p.id.startsWith('grip_')
          ? 'grip-сплит не для армрестлинга'
          : 'армлифтинг/гибрид-сплит не для чистого армрестлинга',
      );
    }
    if (discipline === 'armlifting' && p.id.startsWith('arm_2')) {
      score -= 5;
      warnings.push('стол-сплит не для армлифтинга');
    }
    if (discipline === 'hybrid' && p.id.includes('hybrid')) {
      score += 12;
      rationale.push('гибрид-сплит');
    }

    // gripFocus
    // 26.10.2026 было→стало: бонусы pinch/crush были недостижимы — ни один id сплита
    // не содержит 'pinch'/'crush' (id: arm_*, grip_3_support, grip_4_mixed, hybrid_*).
    // Теперь матчинг идёт по МЫШЦАМ сплита (TAG_MUSCLES_ARM), как и вся остальная логика.
    if (input.gripFocus) {
      const gf = input.gripFocus.toLowerCase();
      const gripMuscles: Record<string, string[]> = {
        support: ['grip_support'],
        pinch: ['grip_pinch'],
        crush: ['grip_crush'],
        hub: ['grip_pinch'],
      };
      const wanted = gripMuscles[gf];
      if (wanted) {
        const hasMuscle = p.schedule.some((s) =>
          wanted.some((m) => (TAG_MUSCLES_ARM[s.sessionTag || ''] || []).includes(m)),
        );
        if (hasMuscle) {
          score += 8;
          rationale.push(`акцент хвата: ${SEL_GRIP_RU[gf] || gf}`);
        }
      }
    }

    // 26.10.2026 (§8 п.3): при перекосе ротаторов плеча (ER:IR) чаще тренируем
    // стабилизаторы плеча — сплит с shoulder_stab в расписании получает бонус.
    if (input.shoulderRisk) {
      const hasShoulder = p.schedule.some((s) => (TAG_MUSCLES_ARM[s.sessionTag || ''] || []).includes('shoulder_stab'));
      if (hasShoulder) {
        score += 10;
        rationale.push('стабилизаторы плеча в сплице — баланс ротаторов (ER:IR)');
      }
    }

    // weakPoints boost (granular → canonical via lower)
    if (input.weakPoints && input.weakPoints.length > 0) {
      const freq = muscleFreq(p);
      for (const wp of input.weakPoints) {
        const key = wp.toLowerCase();
        if (freq[key] && freq[key] >= 1.5) {
          score += 6;
          rationale.push(`слабое место «${selMuscle(key)}» часто в сплите`);
        }
      }
    }

    // donor penalty
    if (input.donorMuscles && input.donorMuscles.length > 0) {
      const freq = muscleFreq(p);
      for (const d of input.donorMuscles) {
        const key = d.toLowerCase();
        if (freq[key] && freq[key] >= 2) {
          score -= 8;
          warnings.push(`донор «${selMuscle(key)}» часто встречается — штраф`);
        }
      }
    }

    // equipment
    if (input.equipment && input.equipment.length > 0) {
      const hasTable = input.equipment.some((e) => /стол|table/i.test(e));
      const hasGrip = input.equipment.some((e) => /grip|хват|hub|pinch/i.test(e));
      if (!hasTable && p.schedule.some((s) => s.sessionTag?.toLowerCase().includes('table'))) {
        score -= 12;
        warnings.push('нет стола, но сплит требует стол');
      }
      if (!hasGrip && (p.id.startsWith('grip_') || p.id.includes('armlifting'))) {
        score -= 12;
        warnings.push('нет хвата-оборудования');
      }
    }

    // injuries
    if (input.injuries && input.injuries.length > 0) {
      const injured = new Set(input.injuries.filter((i) => i.exclude).map((i) => i.muscle.toLowerCase()));
      const freq = muscleFreq(p);
      for (const im of injured) {
        if (freq[im] && freq[im] > 0) {
          score -= 20;
          warnings.push(`травма «${selMuscle(im)}» — сплит нагружает`);
        }
        // 26.10.2026: 'SidePress' не было как тега сплита — штраф был недостижим.
        // Теперь SidePress/Support/TableHeavy несут side_pressure в TAG_MUSCLES_ARM.
        if (
          im === 'side_pressure' &&
          p.schedule.some((s) => (TAG_MUSCLES_ARM[s.sessionTag || ''] || []).includes('side_pressure'))
        ) {
          score -= 25;
          warnings.push('травма бокового давления + side-сплит');
        }
      }
    }

    // specialization: FullArm/2× не дефолт
    if (input.specialization && (p.id === 'arm_2_table_support' || p.id === 'arm_2_maintenance')) {
      score -= 6;
      warnings.push('специализация → 2× недостаточно');
    }

    out.push({ pattern: p, score, rationale, warnings, maxSessionMuscles: maxMuscles, levelCapacity: capacity });
  }

  out.sort((a, b) => b.score - a.score);
  return out;
}

export function selectBestArmSplit(input: ArmSelectorInput): SplitPattern {
  const ranked = rankArmSplits(input);
  return ranked[0]?.pattern || ARM_SPLIT_PATTERNS[0];
}

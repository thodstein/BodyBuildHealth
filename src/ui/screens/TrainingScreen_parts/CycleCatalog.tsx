/** CycleCatalog.tsx — структурированный каталог тренировочных циклов (Библиотека › Каталог циклов).
 * Разделение на Силовые / Бодибилдинг / Все, подфильтры (специализация/направление,
 * уровень, период, длительность, частота, автор), поиск, группировка по фокусу с
 * метаданными-чипами и блок «Рекомендуемые для меня» (через существующий rankCycles).
 * Новая модель данных НЕ требуется — все оси уже в SRCycleMeta. */
import React from 'react';
import './library-zone.css';
import { NativeIcon } from '../../native/NativeIcons';
import { LMS_CYCLES, normalizeCycleDirection } from '../../../data/lms-cycles/lms-cycle-index';
import type { SRCycleTemplate } from '../../../data/lms-cycles/lms-types';
import { ARM_CYCLE_LIBRARY } from '../../../engines/arm/arm-cycle-library.engine';
import type { ArmCycleTemplate } from '../../../engines/arm/arm-cycle-library.engine';
import { SS_CYCLES } from '../../../data/ss-cycles/ss-cycle-index';
import type { SSCycleTemplate } from '../../../data/ss-cycles/ss-types';
import { CARDIO_CYCLES } from '../../../data/cardio-cycles/cardio-cycle-index';
import type { CardioCycleTemplate } from '../../../data/cardio-cycles/cardio-cycle-types';
import { COMBAT_CYCLE_LIBRARY } from '../../../engines/combat/combat-cycle-library';
import type { CombatCycleTemplate } from '../../../engines/combat/combat-cycle-library';
import { requestCardioTemplateBuild } from '../../../engines/lms/cardio-cycle-bridge';
import { rankCardioCycles, type CardioSelectorInput } from '../../../engines/lms/cardio-cycle-selector.engine';
import { rankCycles } from '../../../engines/lms/lms-selector.engine';
import { ExpandableCard } from '../SRCBBScreen_parts/TrainingPopups';
import { applyToPlanner, getPlannerApply } from './planner-bridge';
import { ruCount, RU_CYCLES } from '../../../engines/ru-plural';

type CatFilter = 'all' | 'strength' | 'bodybuilding' | 'arm' | 'strong' | 'cardio' | 'combat';
type UserGoal = 'strength' | 'mass' | 'endurance' | 'peak' | 'mixed' | 'speed';
type UserLevel = 'novice' | 'II-KMS' | 'KMS-MS' | 'MS-MSMK' | 'II-MS' | 'intermediate';

/** LMS-категории: только к ним применимы female/named/author-фильтры. */
const isLmsCat = (c: CatFilter): boolean => c === 'all' || c === 'strength' || c === 'bodybuilding';
/** Период применим ко всем разделам, кроме арм и единоборств. */
const periodApplicableFor = (c: CatFilter): boolean => c !== 'arm' && c !== 'combat';

interface Props {
  goal: string;
  level: string;
  daysPerWeek: number;
  linked?: unknown;
}

// ── Читаемые подписи фокуса (direction ∪ targetFocus ∪ arm/SS) ──
const FOCUS_LABELS: Record<string, string> = {
  powerlifting: 'Троеборье',
  bench: 'Жим',
  deadlift_bench: 'Тяга+Жим',
  armwrestling: 'Армрестлинг',
  armlifting: 'Армлифтинг',
  strongman: 'Стронг',
  weightlifting: 'Тяжёлая атлетика',
  hybrid: 'Гибрид',
  any: 'Любая',
  bodybuilding: 'Бодибилдинг',
  push: 'Грудь / Жим',
  pull: 'Спина / Тяга',
  legs: 'Ноги',
  upper: 'Верх тела',
  lower: 'Низ тела',
  fullbody: 'Всё тело',
  arms: 'Руки',
  shoulders: 'Плечи',
  back: 'Спина',
  chest: 'Грудь',
  mixed: 'Смешанный',
  specialization: 'Спец-блок',
  contest: 'Контест-подготовка',
};

// ── Маппинг LMS-уровня фильтра на PRO-уровни арм/SS-библиотек ──
function proLevelsFor(levelF: string): string[] {
  if (levelF === 'novice') return ['beginner'];
  if (levelF === 'intermediate') return ['intermediate'];
  if (levelF === 'MS-MSMK') return ['advanced', 'enhanced'];
  // II-KMS / KMS-MS / II-MS — средний уровень
  return ['beginner', 'intermediate', 'advanced'];
}
/** Совпадение арм-цикла с LMS-фильтром уровня (level — массив). */
export function matchArmLevel(c: ArmCycleTemplate, levelF: string): boolean {
  if (levelF === 'all') return true;
  return c.level.some((l) => proLevelsFor(levelF).includes(l));
}
/** Совпадение SS-цикла с LMS-фильтром уровня (level — массив). */
export function matchSSLevel(c: SSCycleTemplate, levelF: string): boolean {
  if (levelF === 'all') return true;
  return c.meta.level.some((l) => proLevelsFor(levelF).includes(l));
}
/** Совпадение SS-цикла с фильтром периода (SS-шкала base/build/peak/mixed). */
export function matchSSPeriod(c: SSCycleTemplate, period: string): boolean {
  if (period === 'all') return true;
  if (period === 'strength' || period === 'mass') return c.meta.period === 'base' || c.meta.period === 'build';
  if (period === 'peak') return c.meta.period === 'peak';
  if (period === 'endurance') return false;
  if (period === 'mixed') return c.meta.period === 'mixed';
  return true;
}
/** Совпадение combat-цикла с LMS-фильтром уровня (level — одиночный). */
export function matchCombatLevel(c: CombatCycleTemplate, levelF: string): boolean {
  if (levelF === 'all') return true;
  return proLevelsFor(levelF).includes(String(c.level));
}
/** Совпадение кардио-цикла с LMS-фильтром уровня (шкала beginner/intermediate/advanced). */
export function matchCardioLevel(c: CardioCycleTemplate, levelF: string): boolean {
  if (levelF === 'all') return true;
  return c.meta.level.some((l) => proLevelsFor(levelF).includes(l));
}
/** Совпадение кардио-цикла с фильтром периода (LMS-шкала → кардио-фазы). */
export function matchCardioPeriod(c: CardioCycleTemplate, period: string): boolean {
  if (period === 'all') return true;
  if (period === 'strength' || period === 'mass') return c.meta.period === 'base' || c.meta.period === 'build';
  if (period === 'peak') return c.meta.period === 'peak';
  if (period === 'endurance') return c.meta.period === 'base';
  if (period === 'mixed') return c.meta.period === 'mixed' || c.meta.period === 'taper' || c.meta.period === 'recovery';
  return true;
}

/**
 * Профессиональная библиотека (docs/BB-AUTO-PROFESSIONAL-CYCLES-PLAN.md):
 * именная система — meta несёт схему/методику, либо тег системы (classic/nubret/…).
 */
export function isNamedSystemCycle(c: { meta?: any }): boolean {
  const m = c?.meta || {};
  if (m.volumeScheme || m.methodology) return true;
  const tags: string[] = m.tags || [];
  return tags.some((t) =>
    [
      'classic',
      'nubret',
      'rp',
      'dc',
      'hit',
      'periodization',
      'bro',
      'gvt',
      'gironda',
      'fst7',
      'meadows',
      'yates',
    ].includes(t),
  );
}

// ── Нормализация цели/уровня профиля под union движка rankCycles ──
function normalizeGoal(g: string): UserGoal {
  const s = (g || '').toLowerCase();
  if (/(speed|скорость|координ)/.test(s)) return 'speed';
  if (/(mass|масс|гипертроф|набор|muscle)/.test(s)) return 'mass';
  if (/(strength|сил)/.test(s)) return 'strength';
  if (/(endurance|выносл)/.test(s)) return 'endurance';
  if (/(peak|пик|соревн)/.test(s)) return 'peak';
  return 'mixed';
}
function normalizeLevel(l: string): UserLevel {
  const known: UserLevel[] = ['novice', 'II-KMS', 'KMS-MS', 'MS-MSMK', 'II-MS', 'intermediate'];
  if ((known as string[]).includes(l)) return l as UserLevel;
  const s = (l || '').toLowerCase();
  if (/(novice|beginner|начин|нович)/.test(s)) return 'novice';
  if (/(intermediate|средн)/.test(s)) return 'intermediate';
  if (/(adv|pro|продвин|мастер|мсмк|msmk)/.test(s)) return 'MS-MSMK';
  return 'KMS-MS';
}

// ── Ключ фокуса цикла с учётом выбранной категории ──
function focusKeyOf(c: SRCycleTemplate, cat: CatFilter): string {
  const m = c.meta;
  if (cat === 'bodybuilding') return m.targetFocus ?? 'mixed';
  if (cat === 'strength') return m.direction;
  return normalizeCycleDirection(m.direction) === 'bodybuilding' ? (m.targetFocus ?? 'mixed') : m.direction;
}

// ── Доступные значения для подфильтров (только те, что есть в базе) ──
function uniqKeys(cycles: SRCycleTemplate[], cat: CatFilter): string[] {
  const set = new Set<string>();
  cycles.forEach((c) => set.add(focusKeyOf(c, cat)));
  return [...set].sort((a, b) => (FOCUS_LABELS[a] || a).localeCompare(FOCUS_LABELS[b] || b, 'ru'));
}

const LEVELS: UserLevel[] = ['novice', 'II-KMS', 'KMS-MS', 'MS-MSMK', 'II-MS', 'intermediate'];
const PERIODS = ['strength', 'peak', 'mass', 'endurance', 'mixed'];
const AUTHORS = ['lms', 'bodybuilding', 'surovetsky', 'sheiko', 'solovyov', 'muravyov'];
/** Доступные частоты фильтра (дн/нед) — 5-дневные циклы обязаны быть выбираемыми. */
export const CYCLE_FREQ_OPTS = ['2', '3', '4', '5', '6'];

function weeksBucket(w: number): string {
  if (w <= 8) return 'w8';
  if (w <= 12) return 'w12';
  return 'w13';
}
const WEEKS_LABELS: Record<string, string> = { w8: '≤ 8 нед', w12: '9–12 нед', w13: '13+ нед' };
const PERIOD_LABELS: Record<string, string> = {
  strength: 'Сила',
  peak: 'Выход на пик',
  mass: 'Масса',
  endurance: 'Выносливость',
  mixed: 'Смешанный',
};
// ── Подписи SS-периодов (base/build/peak/mixed) — маппятся на те же ключи фильтра ──
const SS_PERIOD_LABELS: Record<string, string> = { base: 'База', build: 'Напор', peak: 'Пик', mixed: 'Смешанный' };
const SS_MODE_LABELS: Record<string, string> = {
  weightlifting: 'Тяжёлая атлетика',
  strongman: 'Стронг',
  hybrid: 'Гибрид',
};
const ARM_DISC_LABELS: Record<string, string> = {
  armwrestling: 'Армрестлинг',
  armlifting: 'Армлифтинг',
  hybrid: 'Гибрид',
  any: 'Любая',
};
// ── Подписи видов кардио (sport-ось раздела) ──
const CARDIO_SPORT_LABELS: Record<string, string> = {
  run: 'Бег',
  row: 'Гребля',
  bike: 'Вело',
  mixed: 'Смешанные',
  hiit: 'HIIT',
};
// ── Подписи дисциплин единоборств (ось раздела combat) ──
const COMBAT_DISC_LABELS: Record<string, string> = {
  boxing: 'Бокс',
  mma: 'ММА',
  wrestling: 'Борьба',
  kickboxing: 'Кикбоксинг',
  general: 'Общая',
};
const CARDIO_PERIOD_LABELS: Record<string, string> = {
  base: 'База',
  build: 'Напор',
  peak: 'Пик',
  mixed: 'Смешанный',
  taper: 'Тапер',
  recovery: 'Восстановление',
};
const CARDIO_TYPE_LABELS: Record<string, string> = { zone2: 'Zone 2', miss: 'MISS', hiit: 'HIIT', recovery: 'Rec' };

// ── Просмотр раскладки цикла (дни → упражнения → подходы/повторы/%ПМ) ──
export const CycleLayoutView: React.FC<{ cycle: SRCycleTemplate }> = ({ cycle }) => {
  const explicit = cycle.weeks && cycle.weeks.length > 0 ? cycle.weeks : undefined;
  const [weekIdx, setWeekIdx] = React.useState(0);
  React.useEffect(() => {
    setWeekIdx(0);
  }, [cycle.meta.id]);
  const days = explicit ? explicit[Math.min(weekIdx, explicit.length - 1)] : cycle.week1;
  if (!days || days.length === 0)
    return <div style={{ fontSize: 11, color: 'var(--lz-text, #fff)' }}>Раскладка цикла не задана.</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {explicit && (
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--lz-text, #fff)', marginBottom: 4 }}>
            Неделя раскладки:
          </div>
          <div className="lib-weeks">
            {explicit.map((_, i) => (
              <button
                key={i}
                type="button"
                data-active={weekIdx === i ? 'true' : 'false'}
                onClick={() => setWeekIdx(i)}
                style={{
                  minWidth: 44,
                  minHeight: 44,
                  padding: '8px 12px',
                  borderRadius: 12,
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                  border:
                    weekIdx === i
                      ? '1px solid var(--accent, #00e68a)'
                      : '1px solid var(--lz-border, rgba(255,255,255,0.08))',
                  background:
                    weekIdx === i
                      ? 'var(--lz-accent-soft, rgba(0,230,138,0.14))'
                      : 'var(--lz-surface-2, rgba(255,255,255,0.04))',
                  color: weekIdx === i ? 'var(--accent, #00e68a)' : 'var(--lz-text, #fff)',
                }}
              >
                Неделя {i + 1}
              </button>
            ))}
          </div>
        </div>
      )}
      {!explicit && cycle.meta.weeks > 1 && (
        <div style={{ fontSize: 10, color: 'var(--lz-text-2, rgba(255,255,255,0.74))' }}>
          Показана неделя 1 из {cycle.meta.weeks}. Недели 2..N генерируются прогрессией (коррекция ПМ{' '}
          {Math.round((cycle.meta.correctionPct || 0) * 1000) / 10}%/нед).
        </div>
      )}
      {days.map((day, di) => (
        <div
          key={di}
          style={{
            borderRadius: 8,
            background: 'var(--lz-surface-2, rgba(255,255,255,0.04))',
            border: '1px solid var(--lz-border, rgba(255,255,255,0.08))',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              fontSize: 10,
              fontWeight: 800,
              color: 'var(--accent, #00e68a)',
              textTransform: 'uppercase',
              letterSpacing: 0.3,
              padding: '5px 8px',
              background: 'var(--lz-accent-soft, rgba(0,230,138,0.06))',
              borderBottom: '1px solid var(--lz-border, rgba(255,255,255,0.08))',
            }}
          >
            День {di + 1}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3, padding: '5px 8px' }}>
            {day.exercises.map((ex, ei) => (
              <div
                key={ei}
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'baseline',
                  gap: 4,
                  fontSize: 11,
                  lineHeight: 1.5,
                }}
              >
                <span style={{ color: 'var(--lz-text, #fff)' }}>{ex.name}</span>
                {ex.load && (
                  <span
                    style={{
                      fontSize: 10,
                      color:
                        ex.load === 'Тяжелая'
                          ? 'var(--lz-danger, #ef4444)'
                          : ex.load === 'Средняя'
                            ? 'var(--lz-warning, #eab308)'
                            : 'var(--lz-success, #22c55e)',
                    }}
                  >
                    {ex.load}
                  </span>
                )}
                <span style={{ color: 'var(--lz-text-2, rgba(255,255,255,0.74))', fontSize: 10 }}>
                  {(ex.sets || [])
                    .map(
                      (s, si) =>
                        `${s.sets}×${s.reps} @${Math.round(s.pct * 100)}%${s.rir !== undefined ? ` · RIR ${s.rir}` : ''}`,
                    )
                    .join(' + ')}
                </span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};

// ── Раскладка SS-цикла (ТА/стронг): явные недели → дни → упражнения ──
export const SSCycleLayoutView: React.FC<{ cycle: SSCycleTemplate }> = ({ cycle }) => {
  const total = cycle.weeks ? cycle.weeks.length : 0;
  const [weekIdx, setWeekIdx] = React.useState(0);
  React.useEffect(() => {
    setWeekIdx(0);
  }, [cycle.meta.id]);
  const days =
    cycle.weeks && cycle.weeks.length > 0 ? cycle.weeks[Math.min(weekIdx, cycle.weeks.length - 1)] : cycle.week1;
  if (!days || days.length === 0)
    return <div style={{ fontSize: 11, color: 'var(--lz-text, #fff)' }}>Раскладка цикла не задана.</div>;
  return (
    <div className="lib-ss-layout" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {total > 1 && (
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--lz-text, #fff)', marginBottom: 4 }}>
            Неделя раскладки:
          </div>
          <div className="lib-weeks">
            {cycle.weeks.map((_, i) => (
              <button
                key={i}
                type="button"
                data-active={weekIdx === i ? 'true' : 'false'}
                onClick={() => setWeekIdx(i)}
                style={{
                  minWidth: 44,
                  minHeight: 44,
                  padding: '8px 12px',
                  borderRadius: 12,
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                  border:
                    weekIdx === i
                      ? '1px solid var(--accent, #00e68a)'
                      : '1px solid var(--lz-border, rgba(255,255,255,0.08))',
                  background:
                    weekIdx === i
                      ? 'var(--lz-accent-soft, rgba(0,230,138,0.14))'
                      : 'var(--lz-surface-2, rgba(255,255,255,0.04))',
                  color: weekIdx === i ? 'var(--accent, #00e68a)' : 'var(--lz-text, #fff)',
                }}
              >
                Неделя {i + 1}
              </button>
            ))}
          </div>
        </div>
      )}
      {days.map((day, di) => (
        <div
          key={di}
          style={{
            borderRadius: 8,
            background: 'var(--lz-surface-2, rgba(255,255,255,0.04))',
            border: '1px solid var(--lz-border, rgba(255,255,255,0.08))',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              fontSize: 10,
              fontWeight: 800,
              color: 'var(--accent, #00e68a)',
              textTransform: 'uppercase',
              letterSpacing: 0.3,
              padding: '5px 8px',
              background: 'var(--lz-accent-soft, rgba(0,230,138,0.06))',
              borderBottom: '1px solid var(--lz-border, rgba(255,255,255,0.08))',
            }}
          >
            День {di + 1} · {day.character}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3, padding: '5px 8px' }}>
            {day.exercises.map((ex, ei) => (
              <div
                key={ei}
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'baseline',
                  gap: 4,
                  fontSize: 11,
                  lineHeight: 1.5,
                }}
              >
                <span style={{ color: 'var(--lz-text, #fff)' }}>{ex.name}</span>
                <span style={{ color: 'var(--lz-text-2, rgba(255,255,255,0.74))', fontSize: 10 }}>
                  {ex.sets
                    .map(
                      (s, si) =>
                        `${s.sets}×${s.reps} @${Math.round(s.pct * 100)}%${s.distanceM ? ` · ${s.distanceM}м` : ''}${s.timeCapS ? ` · ${s.timeCapS}с` : ''}`,
                    )
                    .join(' + ')}
                </span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};

// ── Фазовая карта арм-цикла: мини-полоска недель (библиотека фаз, не раскладка) ──
export const ArmPhaseStrip: React.FC<{ cycle: ArmCycleTemplate }> = ({ cycle }) => {
  // Непрозрачные тона: белая литера «Б/Н/П/Д» (9px, 800) держит AA в обеих темах.
  const phaseColor = (ph: string): string =>
    ph === 'accumulation' ? '#0b6e4f' : ph === 'intensification' ? '#8a5a00' : ph === 'peaking' ? '#b42318' : '#1d4ed8';
  const phaseShort = (ph: string): string =>
    ph === 'accumulation' ? 'Б' : ph === 'intensification' ? 'Н' : ph === 'peaking' ? 'П' : 'Д';
  const weeks = Object.keys(cycle.phases)
    .map(Number)
    .sort((a, b) => a - b);
  if (weeks.length === 0) return null;
  return (
    <div className="lib-phase-strip" style={{ display: 'flex', gap: 2, marginTop: 6 }} aria-label="Фазовая карта цикла">
      {weeks.map((w) => (
        <span
          key={w}
          title={`Неделя ${w}: ${cycle.phases[w]}`}
          style={{
            flex: 1,
            minWidth: 0,
            textAlign: 'center',
            fontSize: 9,
            fontWeight: 800,
            color: '#ffffff',
            background: phaseColor(cycle.phases[w]),
            borderRadius: 4,
            padding: '3px 0',
          }}
        >
          {phaseShort(cycle.phases[w])}
        </span>
      ))}
    </div>
  );
};

// ── Чип-кнопка: вид задаёт .lib-chip в library-zone.css
function Chip({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className="lib-chip"
      data-active={active ? 'true' : 'false'}
      aria-pressed={active}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

/** Безопасное чтение избранного: битый storage (объект/строка/число) → [] вместо краша рендера. */
export function readCycleFavs(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem('he_cycle_fav') || '[]');
    if (!Array.isArray(v)) return [];
    return v.filter((x): x is string => typeof x === 'string');
  } catch {
    return [];
  }
}

export const CycleCatalog: React.FC<Props> = (p) => {
  const [cat, setCat] = React.useState<CatFilter>('all');
  const [search, setSearch] = React.useState('');
  const [focus, setFocus] = React.useState('all');
  const [levelF, setLevelF] = React.useState('all');
  const [period, setPeriod] = React.useState('all');
  const [weeks, setWeeks] = React.useState('all');
  const [freq, setFreq] = React.useState('all');
  const [author, setAuthor] = React.useState('all');
  // ♀ Женские (тег female, Ф5 CYCLE-SYSTEM-FULL-AUDIT) — LMS-only фильтр
  const [femaleOnly, setFemaleOnly] = React.useState(false);
  const [namedOnly, setNamedOnly] = React.useState(false);
  const [showRec, setShowRec] = React.useState(false);
  // ── Фильтры сворачиваются: за длинной панелью должны быть видны сами циклы ──
  const [showFilters, setShowFilters] = React.useState(false);
  // ⭐ Избранные циклы (he_cycle_fav)
  const [favs, setFavs] = React.useState<string[]>(readCycleFavs);
  const [favOnly, setFavOnly] = React.useState(false);
  // ── Баннер моста/ошибок и таймер его автоскрытия ──
  const [bridgeMsg, setBridgeMsg] = React.useState<{
    text: string;
    kind: 'ok' | 'err';
  } | null>(null);
  const bridgeTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(
    () => () => {
      if (bridgeTimerRef.current !== null) clearTimeout(bridgeTimerRef.current);
      bridgeTimerRef.current = null;
    },
    [],
  );
  const showBridgeMsg = (text: string, kind: 'ok' | 'err' = 'ok') => {
    if (bridgeTimerRef.current !== null) clearTimeout(bridgeTimerRef.current);
    setBridgeMsg({ text, kind });
    bridgeTimerRef.current = setTimeout(() => {
      setBridgeMsg(null);
      bridgeTimerRef.current = null;
    }, 5000);
  };
  // Честное избранное: сначала пишем в localStorage и только при успехе
  // меняем state (при отказе хранилища звезда не загорается).
  const toggleFav = (id: string) => {
    const prev = Array.isArray(favs) ? favs : [];
    const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
    try {
      localStorage.setItem('he_cycle_fav', JSON.stringify(next));
      setFavs(next);
    } catch {
      showBridgeMsg('⚠ Не удалось сохранить избранное — локальное хранилище недоступно', 'err');
    }
  };
  const BRIDGE_ERR = '⚠ Не удалось передать цикл в конструктор — локальное хранилище недоступно';
  // ── Мост «Библиотека → конструктор»: именной цикл уходит в planner-bridge
  // (kind arm_cycle/ss_cycle), конструктор подхватывает при открытии + живьём.
  const sendCycle = (kind: 'arm_cycle' | 'ss_cycle' | 'combat_cycle', cycleId: string, title: string) => {
    try {
      applyToPlanner({ kind, label: title, data: { cycleId } });
      const applied = getPlannerApply();
      if (!applied || applied.kind !== kind || applied.data?.cycleId !== cycleId) {
        showBridgeMsg(BRIDGE_ERR, 'err');
        return;
      }
      const track = kind === 'arm_cycle' ? 'arm' : kind === 'combat_cycle' ? 'combat' : 'strength';
      try {
        localStorage.setItem('he_training_planning_track', track);
      } catch {
        /* ignore */
      }
      try {
        window.dispatchEvent(new CustomEvent('planning-track-open', { detail: track }));
      } catch {
        /* ignore */
      }
      showBridgeMsg(
        `✅ «${title}» → ${kind === 'arm_cycle' ? 'арм-конструктор' : kind === 'combat_cycle' ? 'combat-конструктор' : 'конструктор ТА/стронга'}`,
      );
    } catch {
      showBridgeMsg(BRIDGE_ERR, 'err');
    }
  };
  // ── Мост «Библиотека → кардио-конструктор»: свой канал (cardio-bridge),
  // трек открывается тем же событием planning-track-open (track 'cardio'
  // уже поддерживается TrainingScreen). Конструктор подхватывает заявку
  // при монтировании + живьём, planner-bridge не тронут.
  const sendCardioCycle = (cycleId: string, title: string) => {
    try {
      requestCardioTemplateBuild(cycleId);
      let pendingId: unknown = null;
      try {
        const raw = localStorage.getItem('he_cardio_template_pending');
        pendingId = raw ? (JSON.parse(raw) as { templateId?: unknown } | null)?.templateId : null;
      } catch {
        pendingId = null;
      }
      if (pendingId !== cycleId) {
        showBridgeMsg(BRIDGE_ERR, 'err');
        return;
      }
      try {
        localStorage.setItem('he_training_planning_track', 'cardio');
      } catch {
        /* ignore */
      }
      try {
        window.dispatchEvent(new CustomEvent('planning-track-open', { detail: 'cardio' }));
      } catch {
        /* ignore */
      }
      showBridgeMsg(`✅ «${title}» → кардио-конструктор`);
    } catch {
      showBridgeMsg(BRIDGE_ERR, 'err');
    }
  };
  const favCycles = React.useMemo(
    () => (Array.isArray(favs) ? LMS_CYCLES.filter((c) => favs.includes(c.meta.id)) : []),
    [favs],
  );
  const favArmCycles = React.useMemo(
    () => (Array.isArray(favs) ? ARM_CYCLE_LIBRARY.filter((c) => favs.includes(`arm:${c.id}`)) : []),
    [favs],
  );
  const favSSCycles = React.useMemo(
    () => (Array.isArray(favs) ? SS_CYCLES.filter((c) => favs.includes(`ss:${c.meta.id}`)) : []),
    [favs],
  );
  const favCardioCycles = React.useMemo(
    () => (Array.isArray(favs) ? CARDIO_CYCLES.filter((c) => favs.includes(`cardio:${c.meta.id}`)) : []),
    [favs],
  );
  const favCombatCycles = React.useMemo(
    () => (Array.isArray(favs) ? COMBAT_CYCLE_LIBRARY.filter((c) => favs.includes(`combat:${c.id}`)) : []),
    [favs],
  );
  const favTotal =
    favCycles.length + favArmCycles.length + favSSCycles.length + favCardioCycles.length + favCombatCycles.length;

  const base = React.useMemo(() => {
    if (cat === 'all') return LMS_CYCLES;
    if (cat === 'arm' || cat === 'strong' || cat === 'cardio') return LMS_CYCLES;
    return LMS_CYCLES.filter((c) =>
      cat === 'bodybuilding'
        ? normalizeCycleDirection(c.meta.direction) === 'bodybuilding'
        : normalizeCycleDirection(c.meta.direction) !== 'bodybuilding',
    );
  }, [cat]);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return base.filter((c) => {
      const m = c.meta;
      if (favOnly && !favs.includes(m.id)) return false;
      if (femaleOnly && !(m.tags || []).includes('female')) return false;
      if (namedOnly && !isNamedSystemCycle(c)) return false;
      if (focus !== 'all' && focusKeyOf(c, cat) !== focus) return false;
      if (levelF !== 'all' && m.level !== levelF) return false;
      if (period !== 'all' && m.period !== period) return false;
      if (weeks !== 'all' && weeksBucket(m.weeks) !== weeks) return false;
      if (freq !== 'all' && String(m.sessionsPerWeek) !== freq) return false;
      if (author !== 'all' && !(m.tags || []).includes(author)) return false;
      if (q && !`${m.title || ''} ${m.description || ''} ${m.howItWorks || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [base, focus, levelF, period, weeks, freq, author, search, favOnly, favs, femaleOnly, namedOnly]);

  // ── Арм-библиотека (19 именных циклов): фильтры поиска/фокуса/уровня/недель/частоты ──
  const armFiltered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return ARM_CYCLE_LIBRARY.filter((c) => {
      if (favOnly && !favs.includes(`arm:${c.id}`)) return false;
      // Фокус-ось арм-раздела (дисциплина) применяется только внутри раздела;
      // в «Все» LMS-фокус арм-циклы не прячет.
      if (cat === 'arm' && focus !== 'all' && c.discipline !== focus) return false;
      if (!matchArmLevel(c, levelF)) return false;
      if (weeks !== 'all' && weeksBucket(c.weeks) !== weeks) return false;
      if (freq !== 'all' && String(c.daysPerWeek) !== freq) return false;
      if (q && !`${c.name || ''} ${c.note || ''} ${c.rpe || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [search, focus, levelF, weeks, freq, favOnly, favs, cat]);

  // ── Кардио-библиотека (35 именных циклов): фильтры поиска/вида/уровня/периода/недель/частоты ──
  const cardioFiltered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return CARDIO_CYCLES.filter((c) => {
      const m = c.meta;
      if (favOnly && !favs.includes(`cardio:${m.id}`)) return false;
      // Вид спорта применяется только внутри раздела; в «Все» LMS-фокус кардио не прячет.
      if (cat === 'cardio' && focus !== 'all' && m.sport !== focus) return false;
      if (!matchCardioLevel(c, levelF)) return false;
      if (!matchCardioPeriod(c, period)) return false;
      if (weeks !== 'all' && weeksBucket(m.weeks) !== weeks) return false;
      if (
        freq !== 'all' &&
        String(m.sessionsPerWeek) !== freq &&
        String(m.sessionsPerWeekMax ?? m.sessionsPerWeek) !== freq
      )
        return false;
      if (
        q &&
        !`${m.title || ''} ${m.description || ''} ${m.howItWorks || ''} ${(m.tags || []).join(' ')} ${m.sourceLabel || ''}`
          .toLowerCase()
          .includes(q)
      )
        return false;
      return true;
    });
  }, [search, focus, levelF, period, weeks, freq, favOnly, favs, cat]);
  // ── Combat-библиотека (13 именных циклов): фильтры поиска/дисциплины/уровня/недель/частоты ──
  // (период/автор/female — не применяются, как у арм-раздела; в «Все» LMS-фокус combat не прячет)
  const combatFiltered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return COMBAT_CYCLE_LIBRARY.filter((c) => {
      if (favOnly && !favs.includes(`combat:${c.id}`)) return false;
      if (cat === 'combat' && focus !== 'all' && c.discipline !== focus) return false;
      if (!matchCombatLevel(c, levelF)) return false;
      if (weeks !== 'all' && weeksBucket(c.weeks) !== weeks) return false;
      if (freq !== 'all' && String(c.daysPerWeek) !== freq) return false;
      if (q && !`${c.name || ''} ${c.blurb || ''} ${c.author || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [search, focus, levelF, weeks, freq, favOnly, favs, cat]);
  // ── SS-библиотека (ТА/стронг, 15 циклов): фильтры поиска/режима/уровня/периода/недель/частоты ──
  const ssFiltered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return SS_CYCLES.filter((c) => {
      const m = c.meta;
      if (favOnly && !favs.includes(`ss:${m.id}`)) return false;
      // Режим SS применяется только внутри раздела; в «Все» LMS-фокус SS не прячет.
      if (cat === 'strong' && focus !== 'all' && m.mode !== focus) return false;
      if (!matchSSLevel(c, levelF)) return false;
      if (!matchSSPeriod(c, period)) return false;
      if (weeks !== 'all' && weeksBucket(m.weeks) !== weeks) return false;
      if (freq !== 'all' && String(m.sessionsPerWeek) !== freq) return false;
      if (q && !`${m.title || ''} ${m.description || ''} ${m.howItWorks || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [search, focus, levelF, period, weeks, freq, favOnly, favs, cat]);

  const grouped = React.useMemo(() => {
    const map = new Map<string, SRCycleTemplate[]>();
    for (const c of filtered) {
      const k = focusKeyOf(c, cat);
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(c);
    }
    return [...map.entries()].sort((a, b) =>
      (FOCUS_LABELS[a[0]] || a[0]).localeCompare(FOCUS_LABELS[b[0]] || b[0], 'ru'),
    );
  }, [filtered, cat]);

  const armGrouped = React.useMemo(() => {
    const map = new Map<string, ArmCycleTemplate[]>();
    for (const c of armFiltered) {
      if (!map.has(c.discipline)) map.set(c.discipline, []);
      map.get(c.discipline)!.push(c);
    }
    return [...map.entries()].sort((a, b) =>
      (ARM_DISC_LABELS[a[0]] || a[0]).localeCompare(ARM_DISC_LABELS[b[0]] || b[0], 'ru'),
    );
  }, [armFiltered]);

  const ssGrouped = React.useMemo(() => {
    const map = new Map<string, SSCycleTemplate[]>();
    for (const c of ssFiltered) {
      if (!map.has(c.meta.mode)) map.set(c.meta.mode, []);
      map.get(c.meta.mode)!.push(c);
    }
    return [...map.entries()].sort((a, b) =>
      (SS_MODE_LABELS[a[0]] || a[0]).localeCompare(SS_MODE_LABELS[b[0]] || b[0], 'ru'),
    );
  }, [ssFiltered]);

  const cardioGrouped = React.useMemo(() => {
    const map = new Map<string, CardioCycleTemplate[]>();
    for (const c of cardioFiltered) {
      if (!map.has(c.meta.sport)) map.set(c.meta.sport, []);
      map.get(c.meta.sport)!.push(c);
    }
    return [...map.entries()].sort((a, b) =>
      (CARDIO_SPORT_LABELS[a[0]] || a[0]).localeCompare(CARDIO_SPORT_LABELS[b[0]] || b[0], 'ru'),
    );
  }, [cardioFiltered]);

  const combatGrouped = React.useMemo(() => {
    const map = new Map<string, CombatCycleTemplate[]>();
    for (const c of combatFiltered) {
      if (!map.has(c.discipline)) map.set(c.discipline, []);
      map.get(c.discipline)!.push(c);
    }
    return [...map.entries()].sort((a, b) =>
      (COMBAT_DISC_LABELS[a[0]] || a[0]).localeCompare(COMBAT_DISC_LABELS[b[0]] || b[0], 'ru'),
    );
  }, [combatFiltered]);

  const availableFocus = React.useMemo(() => {
    if (cat === 'arm')
      return [...new Set(ARM_CYCLE_LIBRARY.map((c) => c.discipline))].sort((a, b) =>
        (ARM_DISC_LABELS[a] || a).localeCompare(ARM_DISC_LABELS[b] || b, 'ru'),
      );
    if (cat === 'combat')
      return [...new Set(COMBAT_CYCLE_LIBRARY.map((c) => c.discipline))].sort((a, b) =>
        (COMBAT_DISC_LABELS[a] || a).localeCompare(COMBAT_DISC_LABELS[b] || b, 'ru'),
      );
    if (cat === 'strong')
      return [...new Set(SS_CYCLES.map((c) => c.meta.mode))].sort((a, b) =>
        (SS_MODE_LABELS[a] || a).localeCompare(SS_MODE_LABELS[b] || b, 'ru'),
      );
    if (cat === 'cardio')
      return [...new Set(CARDIO_CYCLES.map((c) => c.meta.sport))].sort((a, b) =>
        (CARDIO_SPORT_LABELS[a] || a).localeCompare(CARDIO_SPORT_LABELS[b] || b, 'ru'),
      );
    return uniqKeys(base, cat);
  }, [base, cat]);
  const availableAuthors = React.useMemo(
    () => AUTHORS.filter((a) => base.some((c) => (c.meta.tags || []).includes(a))),
    [base],
  );

  const lmsCat = isLmsCat(cat);
  const periodApplicable = periodApplicableFor(cat);
  const showAuthor = lmsCat && availableAuthors.length > 0;
  // «N акт.» = ровно те активные фильтры, чипы которых видны в текущем разделе.
  const activeFilters =
    (focus !== 'all' ? 1 : 0) +
    (levelF !== 'all' ? 1 : 0) +
    (periodApplicable && period !== 'all' ? 1 : 0) +
    (weeks !== 'all' ? 1 : 0) +
    (freq !== 'all' ? 1 : 0) +
    (showAuthor && author !== 'all' && availableAuthors.includes(author) ? 1 : 0) +
    (lmsCat && femaleOnly ? 1 : 0) +
    (lmsCat && namedOnly ? 1 : 0) +
    (favOnly ? 1 : 0);

  // ── Сколько всего видно в текущей категории (LMS + арм + SS + кардио) ──
  const visibleCount =
    cat === 'arm'
      ? armFiltered.length
      : cat === 'strong'
        ? ssFiltered.length
        : cat === 'cardio'
          ? cardioFiltered.length
          : cat === 'combat'
            ? combatFiltered.length
            : cat === 'all'
              ? filtered.length + armFiltered.length + ssFiltered.length + cardioFiltered.length + combatFiltered.length
              : filtered.length;
  const totalCount =
    cat === 'arm'
      ? ARM_CYCLE_LIBRARY.length
      : cat === 'strong'
        ? SS_CYCLES.length
        : cat === 'cardio'
          ? CARDIO_CYCLES.length
          : cat === 'combat'
            ? COMBAT_CYCLE_LIBRARY.length
            : cat === 'all'
              ? LMS_CYCLES.length +
                ARM_CYCLE_LIBRARY.length +
                SS_CYCLES.length +
                CARDIO_CYCLES.length +
                COMBAT_CYCLE_LIBRARY.length
              : LMS_CYCLES.length;

  const recommendations = React.useMemo(() => {
    const ranked = rankCycles({
      goal: normalizeGoal(p.goal),
      level: normalizeLevel(p.level),
      daysPerWeek: p.daysPerWeek,
      direction: cat === 'strength' ? 'powerlifting' : cat === 'bodybuilding' ? 'bodybuilding' : undefined,
    });
    return ranked.filter((r) => r.score > 0).slice(0, 5);
  }, [p.goal, p.level, p.daysPerWeek, cat]);

  // ── Кардио в «Рекомендуемых»: маппинг цели/уровня каталога на селектор ──
  const cardioRecommendations = React.useMemo(() => {
    const g = normalizeGoal(p.goal);
    const goalMap: Record<UserGoal, CardioSelectorInput['goal']> = {
      strength: 'pl_prep',
      mass: 'health',
      endurance: 'health',
      peak: 'bb_taper',
      mixed: 'maintenance',
      speed: 'health',
    };
    const lvl = normalizeLevel(p.level);
    const levelMap: Record<UserLevel, CardioSelectorInput['level']> = {
      novice: 'beginner',
      intermediate: 'intermediate',
      'II-KMS': 'intermediate',
      'KMS-MS': 'intermediate',
      'MS-MSMK': 'advanced',
      'II-MS': 'advanced',
    };
    return rankCardioCycles({
      goal: goalMap[g],
      level: levelMap[lvl],
      daysPerWeek: p.daysPerWeek,
    })
      .filter((r) => r.score > 0)
      .slice(0, 3);
  }, [p.goal, p.level, p.daysPerWeek]);

  const resetFilters = () => {
    setFocus('all');
    setLevelF('all');
    setPeriod('all');
    setWeeks('all');
    setFreq('all');
    setAuthor('all');
    setSearch('');
    setFavOnly(false);
    setFemaleOnly(false);
    setNamedOnly(false);
  };

  const focusLabel =
    cat === 'strength'
      ? 'Направление'
      : cat === 'bodybuilding'
        ? 'Специализация'
        : cat === 'arm'
          ? 'Дисциплина'
          : cat === 'combat'
            ? 'Дисциплина'
            : cat === 'cardio'
              ? 'Вид спорта'
              : cat === 'strong'
                ? 'Режим'
                : 'Специализация / направление';
  const focusChipLabel = (k: string): string => {
    if (cat === 'arm') return ARM_DISC_LABELS[k] || k;
    if (cat === 'combat') return COMBAT_DISC_LABELS[k] || k;
    if (cat === 'strong') return SS_MODE_LABELS[k] || k;
    if (cat === 'cardio') return CARDIO_SPORT_LABELS[k] || k;
    return FOCUS_LABELS[k] || k;
  };

  // ── Опции подфильтров без гарантированно-пустых значений ──
  // (чип, который в текущем разделе не может ничего дать — напр. «Выносливость»,
  // «2 дн/нед», «13+ нед» в ТА·Стронг, где таких циклов нет в данных, — прячем,
  // иначе пользователь получает «Ничего не найдено» без своей вины)
  const periodOpts = React.useMemo(
    () =>
      cat === 'strong'
        ? PERIODS.filter((p2) => SS_CYCLES.some((c) => matchSSPeriod(c, p2)))
        : cat === 'cardio'
          ? PERIODS.filter((p2) => CARDIO_CYCLES.some((c) => matchCardioPeriod(c, p2)))
          : PERIODS,
    [cat],
  );
  const freqOpts = React.useMemo(() => {
    if (cat === 'strong')
      return CYCLE_FREQ_OPTS.filter((f) => SS_CYCLES.some((c) => String(c.meta.sessionsPerWeek) === f));
    if (cat === 'arm') return CYCLE_FREQ_OPTS.filter((f) => ARM_CYCLE_LIBRARY.some((c) => String(c.daysPerWeek) === f));
    if (cat === 'combat')
      return CYCLE_FREQ_OPTS.filter((f) => COMBAT_CYCLE_LIBRARY.some((c) => String(c.daysPerWeek) === f));
    if (cat === 'cardio')
      return CYCLE_FREQ_OPTS.filter((f) =>
        CARDIO_CYCLES.some(
          (c) =>
            String(c.meta.sessionsPerWeek) === f || String(c.meta.sessionsPerWeekMax ?? c.meta.sessionsPerWeek) === f,
        ),
      );
    return CYCLE_FREQ_OPTS;
  }, [cat]);
  const weeksOpts = React.useMemo(() => {
    const keys = Object.keys(WEEKS_LABELS);
    if (cat === 'strong') return keys.filter((w) => SS_CYCLES.some((c) => weeksBucket(c.meta.weeks) === w));
    if (cat === 'arm') return keys.filter((w) => ARM_CYCLE_LIBRARY.some((c) => weeksBucket(c.weeks) === w));
    if (cat === 'combat') return keys.filter((w) => COMBAT_CYCLE_LIBRARY.some((c) => weeksBucket(c.weeks) === w));
    if (cat === 'cardio') return keys.filter((w) => CARDIO_CYCLES.some((c) => weeksBucket(c.meta.weeks) === w));
    return keys;
  }, [cat]);

  // ── Смена раздела: сбрасываем несочетаемые остатки прошлого раздела ──
  // (period/freq/weeks/author/female/named персистят в стейте; без клампа переход
  // «Все + Выносливость» → «ТА·Стронг» давал гарантированное пусто)
  const switchCat = (id: CatFilter) => {
    setCat(id);
    setFocus('all');
    if (!isLmsCat(id)) {
      setFemaleOnly(false);
      setNamedOnly(false);
    }
    if (!periodApplicableFor(id)) setPeriod('all');
    if (id === 'strong') {
      if (period !== 'all' && !SS_CYCLES.some((c) => matchSSPeriod(c, period))) setPeriod('all');
      if (freq !== 'all' && !SS_CYCLES.some((c) => String(c.meta.sessionsPerWeek) === freq)) setFreq('all');
      if (weeks !== 'all' && !SS_CYCLES.some((c) => weeksBucket(c.meta.weeks) === weeks)) setWeeks('all');
      setAuthor('all');
    } else if (id === 'arm') {
      if (freq !== 'all' && !ARM_CYCLE_LIBRARY.some((c) => String(c.daysPerWeek) === freq)) setFreq('all');
      if (weeks !== 'all' && !ARM_CYCLE_LIBRARY.some((c) => weeksBucket(c.weeks) === weeks)) setWeeks('all');
      setAuthor('all');
    } else if (id === 'combat') {
      if (freq !== 'all' && !COMBAT_CYCLE_LIBRARY.some((c) => String(c.daysPerWeek) === freq)) setFreq('all');
      if (weeks !== 'all' && !COMBAT_CYCLE_LIBRARY.some((c) => weeksBucket(c.weeks) === weeks)) setWeeks('all');
      setAuthor('all');
    } else if (id === 'cardio') {
      if (period !== 'all' && !CARDIO_CYCLES.some((c) => matchCardioPeriod(c, period))) setPeriod('all');
      if (
        freq !== 'all' &&
        !CARDIO_CYCLES.some(
          (c) =>
            String(c.meta.sessionsPerWeek) === freq ||
            String(c.meta.sessionsPerWeekMax ?? c.meta.sessionsPerWeek) === freq,
        )
      )
        setFreq('all');
      if (weeks !== 'all' && !CARDIO_CYCLES.some((c) => weeksBucket(c.meta.weeks) === weeks)) setWeeks('all');
      setAuthor('all');
    } else if (author !== 'all') {
      const nextBase =
        id === 'bodybuilding'
          ? LMS_CYCLES.filter((c) => normalizeCycleDirection(c.meta.direction) === 'bodybuilding')
          : id === 'strength'
            ? LMS_CYCLES.filter((c) => normalizeCycleDirection(c.meta.direction) !== 'bodybuilding')
            : LMS_CYCLES;
      if (!nextBase.some((c) => (c.meta.tags || []).includes(author))) setAuthor('all');
    }
  };

  return (
    <div className="train-cycles lib-cycles">
      <div className="lib-intro">
        Готовые циклы: ПЛ/ББ ({LMS_CYCLES.length}), арм ({ARM_CYCLE_LIBRARY.length}), ТА/стронг ({SS_CYCLES.length}),
        кардио ({CARDIO_CYCLES.length}), единоборства ({COMBAT_CYCLE_LIBRARY.length}). Выберите раздел и уточните
        фильтры — каталог перестроится сам.
      </div>

      {/* ── Сегмент-контрол: Все / Силовые / Бодибилдинг / Арм / ТА·Стронг / Кардио / Единоборства ── */}
      <div className="lib-seg">
        {[
          { id: 'all' as CatFilter, label: 'Все', icon: '📚' },
          { id: 'strength' as CatFilter, label: 'Силовые', icon: '🏆' },
          { id: 'bodybuilding' as CatFilter, label: 'Бодибилдинг', icon: '💪' },
          { id: 'arm' as CatFilter, label: 'Арм', icon: '💪' },
          { id: 'strong' as CatFilter, label: 'ТА·Стронг', icon: '🏋️' },
          { id: 'cardio' as CatFilter, label: 'Кардио', icon: '🏃' },
          { id: 'combat' as CatFilter, label: 'Единоборства', icon: '🥋' },
        ].map((s) => (
          <button
            key={s.id}
            type="button"
            data-active={cat === s.id ? 'true' : 'false'}
            aria-pressed={cat === s.id}
            onClick={() => switchCat(s.id)}
          >
            <span aria-hidden="true">{s.icon}</span>
            <span>{s.label}</span>
          </button>
        ))}
      </div>

      {/* ── Поиск ── */}
      <input
        className="lib-search"
        aria-label="Поиск циклов"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="🔎 Поиск по названию и описанию…"
      />

      {/* ── Подфильтры (сворачиваются — циклы должны быть видны сразу) ── */}
      <button
        type="button"
        className="lib-filter-toggle"
        aria-expanded={showFilters}
        aria-label={showFilters ? 'Скрыть фильтры' : 'Показать фильтры'}
        onClick={() => setShowFilters((v) => !v)}
      >
        <span>
          {showFilters ? '▾' : '▸'} 🎛 Фильтры
          {activeFilters > 0 ? ` · ${activeFilters} акт.` : ''}
        </span>
        <span>{ruCount(visibleCount, RU_CYCLES)}</span>
      </button>
      <div className="lib-filters" style={{ display: showFilters ? 'flex' : 'none' }}>
        <div>
          <div className="lib-filter-label">{focusLabel}</div>
          <div className="lib-chips">
            <Chip label="Все" active={focus === 'all'} onClick={() => setFocus('all')} />
            {availableFocus.map((k) => (
              <Chip
                key={k}
                label={focusChipLabel(k)}
                active={focus === k}
                onClick={() => setFocus(focus === k ? 'all' : k)}
              />
            ))}
          </div>
        </div>

        <div>
          <div className="lib-filter-label">Уровень</div>
          <div className="lib-chips">
            <Chip label="Все" active={levelF === 'all'} onClick={() => setLevelF('all')} />
            {LEVELS.map((l) => (
              <Chip key={l} label={l} active={levelF === l} onClick={() => setLevelF(levelF === l ? 'all' : l)} />
            ))}
          </div>
        </div>

        {periodApplicable && (
          <div>
            <div className="lib-filter-label">Период</div>
            <div className="lib-chips">
              <Chip label="Все" active={period === 'all'} onClick={() => setPeriod('all')} />
              {periodOpts.map((p2) => (
                <Chip
                  key={p2}
                  label={PERIOD_LABELS[p2]}
                  active={period === p2}
                  onClick={() => setPeriod(period === p2 ? 'all' : p2)}
                />
              ))}
            </div>
          </div>
        )}

        {lmsCat && (
          <div>
            <div className="lib-filter-label">Особые</div>
            <div className="lib-chips">
              {/* ♀ Женские (Ф5): тег female */}
              <Chip label="♀ Женские" active={femaleOnly} onClick={() => setFemaleOnly((v) => !v)} />
              {/* 🏛 Именные системы (профессиональная библиотека) */}
              <Chip label="🏛 Именные" active={namedOnly} onClick={() => setNamedOnly((v) => !v)} />
            </div>
          </div>
        )}

        <div>
          <div className="lib-filter-label">Длительность</div>
          <div className="lib-chips">
            <Chip label="Все" active={weeks === 'all'} onClick={() => setWeeks('all')} />
            {weeksOpts.map((w) => (
              <Chip
                key={w}
                label={WEEKS_LABELS[w]}
                active={weeks === w}
                onClick={() => setWeeks(weeks === w ? 'all' : w)}
              />
            ))}
          </div>
        </div>

        <div>
          <div className="lib-filter-label">Частота</div>
          <div className="lib-chips">
            <Chip label="Все" active={freq === 'all'} onClick={() => setFreq('all')} />
            {freqOpts.map((f) => (
              <Chip key={f} label={`${f} дн/нед`} active={freq === f} onClick={() => setFreq(freq === f ? 'all' : f)} />
            ))}
          </div>
        </div>

        {showAuthor && (
          <div>
            <div className="lib-filter-label">Автор / источник</div>
            <div className="lib-chips">
              <Chip label="Все" active={author === 'all'} onClick={() => setAuthor('all')} />
              {availableAuthors.map((a) => (
                <Chip key={a} label={a} active={author === a} onClick={() => setAuthor(author === a ? 'all' : a)} />
              ))}
            </div>
          </div>
        )}

        <div className="lib-chips">
          <span className="lib-badge">
            Найдено: <b>{visibleCount}</b> циклов
          </span>
          <Chip label={`⭐ Избранное (${favTotal})`} active={favOnly} onClick={() => setFavOnly((v) => !v)} />
          <button type="button" className="lib-btn lib-btn-ghost lib-btn-sm" onClick={resetFilters}>
            ↺ Сбросить
          </button>
        </div>
      </div>

      {/* ── Подтверждение моста в конструктор / ошибки действий ── */}
      {bridgeMsg && (
        <div role="status" className={`lib-banner ${bridgeMsg.kind === 'err' ? 'lib-banner-err' : 'lib-banner-ok'}`}>
          {bridgeMsg.text}
        </div>
      )}

      {/* ⭐ Избранные циклы (ПЛ/ББ + арм + ТА/стронг + кардио + единоборства) */}
      {favTotal > 0 && (
        <div className="lib-fav">
          <div className="lib-fav-title">⭐ Избранные циклы ({favTotal})</div>
          {favCycles.map((c) => {
            const m = c.meta;
            return (
              <div key={m.id} className="lib-fav-row">
                <div className="lib-group">
                  <div className="lib-fav-title">{m.title}</div>
                  <div className="lib-plan-meta">
                    {m.level} · {m.weeks} нед · {m.sessionsPerWeek} дн/нед · {PERIOD_LABELS[m.period] || m.period}
                  </div>
                </div>
                <button
                  type="button"
                  className="lib-fav-btn"
                  aria-label={`Убрать из избранного ${m.title}`}
                  data-fav="true"
                  onClick={() => toggleFav(m.id)}
                  title="Убрать из избранного"
                >
                  <NativeIcon name="star" size={16} />
                </button>
              </div>
            );
          })}
          {favArmCycles.map((c) => (
            <div key={`arm:${c.id}`} className="lib-fav-row">
              <div className="lib-group">
                <div className="lib-fav-title">{c.name}</div>
                <div className="lib-plan-meta">
                  💪 {ARM_DISC_LABELS[c.discipline] || c.discipline} · {c.weeks} нед · {c.daysPerWeek} дн/нед
                </div>
              </div>
              <button
                type="button"
                className="lib-fav-btn"
                aria-label={`Убрать из избранного ${c.name}`}
                data-fav="true"
                onClick={() => toggleFav(`arm:${c.id}`)}
                title="Убрать из избранного"
              >
                <NativeIcon name="star" size={16} />
              </button>
            </div>
          ))}
          {favSSCycles.map((c) => {
            const m = c.meta;
            return (
              <div key={`ss:${m.id}`} className="lib-fav-row">
                <div className="lib-group">
                  <div className="lib-fav-title">{m.title}</div>
                  <div className="lib-plan-meta">
                    🏋️ {SS_MODE_LABELS[m.mode] || m.mode} · {m.weeks} нед · {m.sessionsPerWeek} дн/нед ·{' '}
                    {SS_PERIOD_LABELS[m.period] || m.period}
                  </div>
                </div>
                <button
                  type="button"
                  className="lib-fav-btn"
                  aria-label={`Убрать из избранного ${m.title}`}
                  data-fav="true"
                  onClick={() => toggleFav(`ss:${m.id}`)}
                  title="Убрать из избранного"
                >
                  <NativeIcon name="star" size={16} />
                </button>
              </div>
            );
          })}
          {favCardioCycles.map((c) => {
            const m = c.meta;
            return (
              <div key={`cardio:${m.id}`} className="lib-fav-row">
                <div className="lib-group">
                  <div className="lib-fav-title">{m.title}</div>
                  <div className="lib-plan-meta">
                    🏃 {CARDIO_SPORT_LABELS[m.sport] || m.sport} · {m.weeks} нед · {m.sessionsPerWeek} дн/нед ·{' '}
                    {CARDIO_PERIOD_LABELS[m.period] || m.period}
                  </div>
                </div>
                <button
                  type="button"
                  className="lib-fav-btn"
                  aria-label={`Убрать из избранного ${m.title}`}
                  data-fav="true"
                  onClick={() => toggleFav(`cardio:${m.id}`)}
                  title="Убрать из избранного"
                >
                  <NativeIcon name="star" size={16} />
                </button>
              </div>
            );
          })}
          {favCombatCycles.map((c) => (
            <div key={`combat:${c.id}`} className="lib-fav-row">
              <div className="lib-group">
                <div className="lib-fav-title">{c.name}</div>
                <div className="lib-plan-meta">
                  🥋 {COMBAT_DISC_LABELS[c.discipline] || c.discipline} · {c.weeks} нед · {c.daysPerWeek} дн/нед
                </div>
              </div>
              <button
                type="button"
                className="lib-fav-btn"
                aria-label={`Убрать из избранного ${c.name}`}
                data-fav="true"
                onClick={() => toggleFav(`combat:${c.id}`)}
                title="Убрать из избранного"
              >
                <NativeIcon name="star" size={16} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* ── Рекомендуемые для меня ── */}
      <div className="lib-rec">
        <button type="button" className="lib-rec-toggle" aria-expanded={showRec} onClick={() => setShowRec((v) => !v)}>
          {showRec ? '▼' : '▶'} 💡 Рекомендуемые для меня
        </button>
        {showRec && (
          <>
            {recommendations.length === 0 && cardioRecommendations.length === 0 && (
              <div className="lib-banner">Нет подходящих — уточните цель/уровень в профиле.</div>
            )}
            {recommendations.map((r) => (
              <div key={r.cycle.meta.id} className="lib-rec-item">
                <div className="lib-rec-title">{r.cycle.meta.title}</div>
                <div className="lib-card-meta">
                  Скоринг подбора: <b>{r.score}</b>
                </div>
                <div className="lib-card-meta">
                  {r.rationale.slice(0, 2).map((x, i) => (
                    <span key={i}>✓ {x}</span>
                  ))}
                </div>
              </div>
            ))}
            {cardioRecommendations.map((r) => (
              <div key={`cardio:${r.template.meta.id}`} className="lib-rec-item">
                <div className="lib-rec-title">🏃 {r.template.meta.title}</div>
                <div className="lib-card-meta">
                  Скоринг подбора: <b>{r.score}</b> · {r.reasons.slice(0, 3).join(', ')}
                </div>
                <button
                  type="button"
                  className="lib-apply lib-btn-block"
                  onClick={() => sendCardioCycle(r.template.meta.id, r.template.meta.title)}
                >
                  🏃 Собрать в кардио-конструкторе →
                </button>
              </div>
            ))}
          </>
        )}
      </div>

      {/* ── Сгруппированный список ── */}
      {visibleCount === 0 && (
        <div className="lib-empty">
          <div className="lib-empty-icon" aria-hidden="true">
            🗂
          </div>
          <div className="lib-empty-title">Ничего не найдено</div>
          <div>
            {favOnly && favTotal === 0
              ? 'Включён фильтр «⭐ Избранное», а избранных циклов пока нет — нажмите ⭐ на карточке цикла.'
              : 'По выбранным фильтрам циклов не найдено — ослабьте условия поиска.'}
          </div>
          <button type="button" className="lib-btn lib-btn-sm" onClick={resetFilters}>
            Показать всё ({totalCount})
          </button>
        </div>
      )}

      {/* ── Арм-циклы (именная библиотека: стол, хват, тейпер-пресеты) ── */}
      {(cat === 'arm' || cat === 'all') && armFiltered.length > 0 && (
        <div className="lib-group lib-arm-group">
          <div className="lib-group-head">
            <span>💪 Армрестлинг / армлифтинг</span>
            <span className="lib-group-count">{armFiltered.length}</span>
          </div>
        </div>
      )}
      {(cat === 'arm' || cat === 'all' ? armGrouped : []).map(([dk, cycles]) => (
        <div key={`arm-${dk}`} className="lib-group lib-cat-arm">
          <div className="lib-group-head">
            <span>{ARM_DISC_LABELS[dk] || dk}</span>
            <span className="lib-group-count">{cycles.length}</span>
          </div>
          {cycles.map((c) => {
            const favId = `arm:${c.id}`;
            const isFav = favs.includes(favId);
            const chips = [`${c.weeks} нед`, `${c.daysPerWeek} дн/нед`, c.rpe, `Стол ${c.tablePerWeek}×/нед`];
            return (
              <ExpandableCard
                key={favId}
                title={c.name}
                icon=""
                accent="var(--lz-amber, #f59e0b)"
                short={
                  <div>
                    <div className="lib-card-head">
                      <div className="lib-badge-wrap">
                        {chips.map((ch, i) => (
                          <span key={i} className="lib-badge">
                            {ch}
                          </span>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="lib-fav-btn"
                        aria-label={isFav ? `Убрать из избранного ${c.name}` : `В избранное ${c.name}`}
                        data-fav={isFav ? 'true' : 'false'}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFav(favId);
                        }}
                        title={isFav ? 'Убрать из избранного' : 'В избранное'}
                      >
                        <NativeIcon name="star" size={16} />
                      </button>
                    </div>
                    <div>{c.note}</div>
                    <ArmPhaseStrip cycle={c} />
                  </div>
                }
                full={
                  <div className="lib-detail">
                    <div>{c.note}</div>
                    <div className="lib-card-meta">
                      <span>
                        <b>Уровень:</b> {c.level.join(', ')}
                      </span>
                      <span>
                        <b>Стол:</b> {c.tablePerWeek}×/нед
                      </span>
                      <span>
                        <b>Тейпер-пресет:</b> {c.taperPreset}
                      </span>
                      <span>
                        <b>Делод:</b> {c.deloadRule}
                      </span>
                      <span>
                        <b>Прогрессия:</b> {c.correctionPctDefault}%/нед
                      </span>
                    </div>
                    <div className="lib-arm-note lib-banner lib-banner-warn">
                      💪 Именной цикл — одной кнопкой уходит в конструктор (блок «📚 Именной цикл»).
                    </div>
                    <button
                      type="button"
                      className="lib-apply lib-btn-block"
                      onClick={() => sendCycle('arm_cycle', c.id, c.name)}
                    >
                      💪 Собрать в арм-конструкторе →
                    </button>
                  </div>
                }
              />
            );
          })}
        </div>
      ))}

      {/* ── ТА/стронг-циклы (явные недели из источника) ── */}
      {(cat === 'strong' || cat === 'all') && ssFiltered.length > 0 && (
        <div className="lib-group lib-strong-group">
          <div className="lib-group-head">
            <span>🏋️ Тяжёлая атлетика / стронг</span>
            <span className="lib-group-count">{ssFiltered.length}</span>
          </div>
        </div>
      )}
      {(cat === 'strong' || cat === 'all' ? ssGrouped : []).map(([mk, cycles]) => (
        <div key={`ss-${mk}`} className="lib-group lib-cat-strong">
          <div className="lib-group-head">
            <span>{SS_MODE_LABELS[mk] || mk}</span>
            <span className="lib-group-count">{cycles.length}</span>
          </div>
          {cycles.map((c) => {
            const m = c.meta;
            const favId = `ss:${m.id}`;
            const isFav = favs.includes(favId);
            const chips = [
              `${m.weeks} нед`,
              `${m.sessionsPerWeek} дн/нед`,
              SS_PERIOD_LABELS[m.period] || m.period,
              (m.level || []).join('/'),
            ];
            return (
              <ExpandableCard
                key={favId}
                title={m.title}
                icon=""
                accent="var(--lz-info, #38bdf8)"
                short={
                  <div>
                    <div className="lib-card-head">
                      <div className="lib-badge-wrap">
                        {chips.map((ch, i) => (
                          <span key={i} className="lib-badge">
                            {ch}
                          </span>
                        ))}
                        {m.needsSpecialty && (
                          <span className="lib-equip-badge lib-badge lib-badge-warn">🎪 Спец-снаряды</span>
                        )}
                      </div>
                      <button
                        type="button"
                        className="lib-fav-btn"
                        aria-label={isFav ? `Убрать из избранного ${m.title}` : `В избранное ${m.title}`}
                        data-fav={isFav ? 'true' : 'false'}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFav(favId);
                        }}
                        title={isFav ? 'Убрать из избранного' : 'В избранное'}
                      >
                        <NativeIcon name="star" size={16} />
                      </button>
                    </div>
                    <div>{m.description}</div>
                  </div>
                }
                full={
                  <div className="lib-detail">
                    <div>{m.howItWorks}</div>
                    {m.conditions.length > 0 && (
                      <div className="lib-card-meta">
                        <b>Условия:</b>
                        {m.conditions.map((cond, i) => (
                          <span key={i}>• {cond}</span>
                        ))}
                      </div>
                    )}
                    {m.equipment && m.equipment.length > 0 && (
                      <div className="lib-card-meta">Снаряжение: {m.equipment.join(', ')}</div>
                    )}
                    <div>
                      <div className="lib-filter-label">📅 Раскладка тренировок</div>
                      <SSCycleLayoutView cycle={c} />
                    </div>
                    <button
                      type="button"
                      className="lib-apply lib-btn-block"
                      onClick={() => sendCycle('ss_cycle', m.id, m.title)}
                    >
                      🏋️ Собрать в ТА/стронг-конструкторе →
                    </button>
                  </div>
                }
              />
            );
          })}
        </div>
      ))}

      {/* ── Кардио-циклы (именная библиотека: бег/гребля/вело/триатлон, дословно по источникам) ── */}
      {(cat === 'cardio' || cat === 'all') && cardioFiltered.length > 0 && (
        <div className="lib-group lib-cardio-group">
          <div className="lib-group-head">
            <span>🏃 Кардио</span>
            <span className="lib-group-count">{cardioFiltered.length}</span>
          </div>
        </div>
      )}
      {(cat === 'cardio' || cat === 'all' ? cardioGrouped : []).map(([sk, cycles]) => (
        <div key={`cardio-${sk}`} className="lib-group lib-cat-cardio">
          <div className="lib-group-head">
            <span>{CARDIO_SPORT_LABELS[sk] || sk}</span>
            <span className="lib-group-count">{cycles.length}</span>
          </div>
          {cycles.map((c) => {
            const m = c.meta;
            const favId = `cardio:${m.id}`;
            const isFav = favs.includes(favId);
            const days =
              m.sessionsPerWeekMax && m.sessionsPerWeekMax !== m.sessionsPerWeek
                ? `${m.sessionsPerWeek}–${m.sessionsPerWeekMax} дн/нед`
                : `${m.sessionsPerWeek} дн/нед`;
            const chips = [
              `${m.weeks} нед`,
              days,
              CARDIO_PERIOD_LABELS[m.period] || m.period,
              (m.level || []).join('/'),
            ];
            const week1 =
              c.meta.kind === 'explicit' && c.weeks && c.weeks[0]
                ? c.weeks[0].sessions
                    .map((s) => `${CARDIO_TYPE_LABELS[s.type] || s.type} ${s.durationMin} мин`)
                    .join(' · ')
                : null;
            return (
              <ExpandableCard
                key={favId}
                title={m.title}
                icon=""
                accent="var(--lz-info, #06b6d4)"
                short={
                  <div>
                    <div className="lib-card-head">
                      <div className="lib-badge-wrap">
                        {chips.map((ch, i) => (
                          <span key={i} className="lib-badge">
                            {ch}
                          </span>
                        ))}
                        {m.lowImpact && <span className="lib-equip-badge lib-badge lib-badge-accent">🦵 Щадящий</span>}
                      </div>
                      <button
                        type="button"
                        className="lib-fav-btn"
                        aria-label={isFav ? `Убрать из избранного ${m.title}` : `В избранное ${m.title}`}
                        data-fav={isFav ? 'true' : 'false'}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFav(favId);
                        }}
                        title={isFav ? 'Убрать из избранного' : 'В избранное'}
                      >
                        <NativeIcon name="star" size={16} />
                      </button>
                    </div>
                    <div>{m.description}</div>
                  </div>
                }
                full={
                  <div className="lib-detail">
                    <div>{m.howItWorks}</div>
                    {m.conditions.length > 0 && (
                      <div className="lib-card-meta">
                        <b>Условия:</b>
                        {m.conditions.map((cond, i) => (
                          <span key={i}>• {cond}</span>
                        ))}
                      </div>
                    )}
                    {m.equipment && m.equipment.length > 0 && (
                      <div className="lib-card-meta">Снаряжение: {m.equipment.join(', ')}</div>
                    )}
                    <div className="lib-card-meta">📖 Источник: {m.sourceLabel}</div>
                    {week1 && (
                      <div>
                        <div className="lib-filter-label">📅 Неделя 1</div>
                        <div className="lib-card-meta">{week1}</div>
                      </div>
                    )}
                    <div className="lib-cardio-note lib-banner lib-banner-info">
                      🏃 Именной цикл — одной кнопкой уходит в конструктор (таб «📖 Каталог»).
                    </div>
                    <button
                      type="button"
                      className="lib-apply lib-btn-block"
                      onClick={() => sendCardioCycle(m.id, m.title)}
                    >
                      🏃 Собрать в кардио-конструкторе →
                    </button>
                  </div>
                }
              />
            );
          })}
        </div>
      ))}

      {/* ── Combat-циклы (именная библиотека единоборств: бокс/ММА/борьба/кик, ATR/linear/conjugate) ── */}
      {(cat === 'combat' || cat === 'all') && combatFiltered.length > 0 && (
        <div className="lib-group lib-combat-group">
          <div className="lib-group-head">
            <span>🥋 Единоборства</span>
            <span className="lib-group-count">{combatFiltered.length}</span>
          </div>
        </div>
      )}
      {(cat === 'combat' || cat === 'all' ? combatGrouped : []).map(([dk, cycles]) => (
        <div key={`combat-${dk}`} className="lib-group lib-cat-combat">
          <div className="lib-group-head">
            <span>{COMBAT_DISC_LABELS[dk] || dk}</span>
            <span className="lib-group-count">{cycles.length}</span>
          </div>
          {cycles.map((c) => {
            const favId = `combat:${c.id}`;
            const isFav = favs.includes(favId);
            const chips = [`${c.weeks} нед`, `${c.daysPerWeek} дн/нед`, c.level, c.periodizationModel];
            return (
              <ExpandableCard
                key={favId}
                title={c.name}
                icon=""
                accent="var(--lz-violet, #a855f7)"
                short={
                  <div>
                    <div className="lib-card-head">
                      <div className="lib-badge-wrap">
                        {chips.map((ch, i) => (
                          <span key={i} className="lib-badge">
                            {ch}
                          </span>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="lib-fav-btn"
                        aria-label={isFav ? `Убрать из избранного ${c.name}` : `В избранное ${c.name}`}
                        data-fav={isFav ? 'true' : 'false'}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFav(favId);
                        }}
                        title={isFav ? 'Убрать из избранного' : 'В избранное'}
                      >
                        <NativeIcon name="star" size={16} />
                      </button>
                    </div>
                    <div>{c.blurb}</div>
                  </div>
                }
                full={
                  <div className="lib-detail">
                    <div>{c.blurb}</div>
                    <div className="lib-card-meta">
                      <span>
                        <b>Автор:</b> {c.author}
                      </span>
                      <span>
                        <b>Цель:</b> {c.goal}
                      </span>
                      <span>
                        <b>Уровень:</b> {c.level}
                      </span>
                      <span>
                        <b>Сплит:</b> {c.patternId}
                      </span>
                    </div>
                    <div className="lib-combat-note lib-banner">
                      🥋 Именной цикл — одной кнопкой уходит в combat-конструктор.
                    </div>
                    <button
                      type="button"
                      className="lib-apply lib-btn-block"
                      onClick={() => sendCycle('combat_cycle', c.id, c.name)}
                    >
                      🥋 Собрать в combat-конструкторе →
                    </button>
                  </div>
                }
              />
            );
          })}
        </div>
      ))}

      {(cat === 'all' || cat === 'strength' || cat === 'bodybuilding') &&
        grouped.map(([fk, cycles]) => (
          <div key={fk} className="lib-group">
            <div className="lib-group-head">
              <span>{FOCUS_LABELS[fk] || fk}</span>
              <span className="lib-group-count">{cycles.length}</span>
            </div>
            {cycles.map((c) => {
              const m = c.meta;
              const isFav = favs.includes(m.id);
              // Ф5: ♀-бейдж на женских циклах (с розовым акцентом)
              const isFemale = (m.tags || []).includes('female');
              // Профессиональная библиотека: 🏛-бейдж на именных системах.
              const isNamed = isNamedSystemCycle(c);
              const chips: Array<{ label: string; cls?: string }> = [
                ...(isNamed ? [{ label: '🏛 Система', cls: 'lib-badge-violet' }] : []),
                ...(isFemale ? [{ label: '♀ Женский', cls: 'lib-badge-pink' }] : []),
                { label: m.level },
                { label: `${m.weeks} нед` },
                { label: `${m.sessionsPerWeek} дн/нед` },
                { label: PERIOD_LABELS[m.period] || m.period },
                {
                  label: FOCUS_LABELS[focusKeyOf(c, cat)] || focusKeyOf(c, cat),
                },
              ];
              return (
                <ExpandableCard
                  key={m.id}
                  title={m.title}
                  icon=""
                  accent={
                    isFemale
                      ? 'var(--lz-pink, #f472b6)'
                      : isNamed
                        ? 'var(--lz-violet, #a78bfa)'
                        : 'var(--lz-accent, #00e68a)'
                  }
                  short={
                    <div>
                      <div className="lib-card-head">
                        <div className="lib-badge-wrap">
                          {chips.map((ch, i) => (
                            <span key={i} className={`lib-badge${ch.cls ? ` ${ch.cls}` : ''}`}>
                              {ch.label}
                            </span>
                          ))}
                        </div>
                        <button
                          type="button"
                          className="lib-fav-btn"
                          aria-label={isFav ? `Убрать из избранного ${m.title}` : `В избранное ${m.title}`}
                          data-fav={isFav ? 'true' : 'false'}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFav(m.id);
                          }}
                          title={isFav ? 'Убрать из избранного' : 'В избранное'}
                        >
                          <NativeIcon name="star" size={16} />
                        </button>
                      </div>
                      <div>{m.description}</div>
                    </div>
                  }
                  full={
                    <div className="lib-detail">
                      <div>{m.howItWorks}</div>
                      {m.conditions.length > 0 && (
                        <div className="lib-card-meta">
                          <b>Условия:</b>
                          {m.conditions.map((cond, i) => (
                            <span key={i}>• {cond}</span>
                          ))}
                        </div>
                      )}
                      <div>
                        <div className="lib-filter-label">📅 Раскладка тренировок</div>
                        <CycleLayoutView cycle={c} />
                      </div>
                    </div>
                  }
                />
              );
            })}
          </div>
        ))}
      {/* Запас прокрутки: последнюю карточку не должна съедать нижняя навигация */}
      <div className="lib-bottom-space" aria-hidden="true" />
    </div>
  );
};

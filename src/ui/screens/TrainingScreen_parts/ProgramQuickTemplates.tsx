/**
 * ProgramQuickTemplates.tsx — пресеты быстрого старта для ручного конструктора.
 *
 * F4.1 (lite): вынесено из ProgramManagerPanel.tsx для снижения монолита.
 * Единый источник QUICK_TEMPLATES для пустого хаба и списка программ:
 * ББ-шаблоны покрывают цели/уровни/дни/семейства сплитов (id из SPLIT_PATTERNS),
 * ПЛ-шаблоны подбирают только силовые LMS-циклы, гибрид — powerbuilder.
 */
import React from 'react';
import { DIM_STRONG, DIM } from './ManualUI';

export interface QuickTemplate {
  id: string;
  title: string;
  icon: string;
  desc: string;
  dir: 'bb' | 'pl' | 'hybrid' | 'arm';
  goal: string;
  level: string;
  days: number;
  weeks: number;
  color: string;
  /** Сплит-паттерн ББ-движка — id из SPLIT_PATTERNS (пусто = авто-подбор). */
  splitPattern?: string;
  /** Training focus ББ (RIR/reps/tempo), как в ББ-авто. */
  trainingFocus?: 'strength' | 'hypertrophy' | 'endurance';
  /** Стратегия прогрессии нагрузки (double_progression|linear|wave|rpe_based). */
  loadStrategy?: string;
  /** Целевой объём мезоцикла (MEV/MAV/MRV). */
  volumeGoal?: 'mev' | 'mav' | 'mrv';
  /** Группа-фокус (специализация) для ББ-шаблонов: glutes/back/chest/shoulders… */
  focusGroup?: string;
  /** Режим специализации (фокус-группа получает акцент объёма). */
  specialization?: boolean;
  /** Короткая заметка/пояснение к шаблону. */
  note?: string;
}

export const QUICK_TEMPLATES: QuickTemplate[] = [
  // ── Базовые ББ/ПЛ/гибрид (id сохранены: на них опираются тесты и привычный UI) ──
  {
    id: 'mass3',
    title: 'Масса 3д/нед',
    icon: '💪',
    desc: 'Full Body, 8 нед, новичок',
    dir: 'bb',
    goal: 'hypertrophy',
    level: 'beginner',
    days: 3,
    weeks: 8,
    color: '#22c55e',
    splitPattern: 'fullbody_3',
    trainingFocus: 'hypertrophy',
    loadStrategy: 'double_progression',
    volumeGoal: 'mav',
  },
  {
    id: 'mass4',
    title: 'Масса 4д/нед',
    icon: '🏋️',
    desc: 'Upper/Lower, 12 нед, средний',
    dir: 'bb',
    goal: 'hypertrophy',
    level: 'intermediate',
    days: 4,
    weeks: 12,
    color: 'var(--accent, #00e68a)',
    splitPattern: 'upper_lower_4',
    trainingFocus: 'hypertrophy',
    loadStrategy: 'linear',
    volumeGoal: 'mav',
  },
  {
    id: 'strength4',
    title: 'Сила 4д/нед',
    icon: '🏆',
    desc: 'ПЛ-база, 12 нед, средний',
    dir: 'pl',
    goal: 'powerlifting',
    level: 'intermediate',
    days: 4,
    weeks: 12,
    color: 'var(--accent-purple, #a78bfa)',
  },
  {
    id: 'mass5',
    title: 'Масса 5д/нед',
    icon: '🔥',
    desc: 'Bro split, 16 нед, опытный',
    dir: 'bb',
    goal: 'hypertrophy',
    level: 'advanced',
    days: 5,
    weeks: 16,
    color: 'var(--warning, #f59e0b)',
    splitPattern: 'bro_5',
    trainingFocus: 'hypertrophy',
    loadStrategy: 'double_progression',
    volumeGoal: 'mrv',
  },
  {
    id: 'cut4',
    title: 'Сушка 4д/нед',
    icon: '✂️',
    desc: 'Upper/Lower, 8 нед, средний',
    dir: 'bb',
    goal: 'cut',
    level: 'intermediate',
    days: 4,
    weeks: 8,
    color: '#3b82f6',
    splitPattern: 'upper_lower_3',
    trainingFocus: 'hypertrophy',
    loadStrategy: 'double_progression',
    volumeGoal: 'mev',
  },
  {
    id: 'powerbuilding4',
    title: 'Powerbuilder 4д/нед',
    icon: '⚡',
    desc: 'ПЛ+ББ гибрид, 12 нед',
    dir: 'hybrid',
    goal: 'strength_mass',
    level: 'intermediate',
    days: 4,
    weeks: 12,
    color: '#ec4899',
  },
  // ── ББ: гипертрофия (6д PPL, PHUL) ──
  {
    id: 'mass6',
    title: 'Масса 6д/нед',
    icon: '🔥',
    desc: 'PPL×2, 12 нед, опытный',
    dir: 'bb',
    goal: 'hypertrophy',
    level: 'advanced',
    days: 6,
    weeks: 12,
    color: '#f97316',
    splitPattern: 'ppl_6',
    trainingFocus: 'hypertrophy',
    loadStrategy: 'wave',
    volumeGoal: 'mrv',
  },
  {
    id: 'mass4_phul',
    title: 'PHUL 4д/нед',
    icon: '🏋️',
    desc: 'Power+Hypertrophy, 12 нед, средний',
    dir: 'bb',
    goal: 'hypertrophy',
    level: 'intermediate',
    days: 4,
    weeks: 12,
    color: '#10b981',
    splitPattern: 'phul_4',
    trainingFocus: 'hypertrophy',
    loadStrategy: 'double_progression',
    volumeGoal: 'mav',
  },
  // ── ББ: сушка (3д новичок) ──
  {
    id: 'cut3',
    title: 'Сушка 3д/нед',
    icon: '✂️',
    desc: 'Upper/Lower, 8 нед, новичок',
    dir: 'bb',
    goal: 'cut',
    level: 'beginner',
    days: 3,
    weeks: 8,
    color: '#0ea5e9',
    splitPattern: 'upper_lower_rest_3',
    trainingFocus: 'hypertrophy',
    loadStrategy: 'double_progression',
    volumeGoal: 'mev',
  },
  // ── ББ: сила / сила+масса ──
  {
    id: 'strength3',
    title: 'Сила 3д/нед (ББ)',
    icon: '💪',
    desc: 'Full Body, 8 нед, новичок',
    dir: 'bb',
    goal: 'strength',
    level: 'beginner',
    days: 3,
    weeks: 8,
    color: '#22c55e',
    splitPattern: 'fullbody_3',
    trainingFocus: 'strength',
    loadStrategy: 'linear',
    volumeGoal: 'mav',
  },
  {
    id: 'strength4_bb',
    title: 'Сила 4д/нед (ББ)',
    icon: '🏋️',
    desc: 'PHUL, 12 нед, средний',
    dir: 'bb',
    goal: 'strength',
    level: 'intermediate',
    days: 4,
    weeks: 12,
    color: '#14b8a6',
    splitPattern: 'phul_4',
    trainingFocus: 'strength',
    loadStrategy: 'wave',
    volumeGoal: 'mav',
  },
  {
    id: 'strength_mass4',
    title: 'Сила+масса 4д/нед',
    icon: '⚖️',
    desc: 'Upper/Lower, 12 нед, средний',
    dir: 'bb',
    goal: 'strength_mass',
    level: 'intermediate',
    days: 4,
    weeks: 12,
    color: '#eab308',
    splitPattern: 'upper_lower_4',
    trainingFocus: 'strength',
    loadStrategy: 'linear',
    volumeGoal: 'mav',
  },
  {
    id: 'strength_mass5',
    title: 'Сила+масса 5д/нед',
    icon: '⚖️',
    desc: 'Upper/Lower, 12 нед, опытный',
    dir: 'bb',
    goal: 'strength_mass',
    level: 'advanced',
    days: 5,
    weeks: 12,
    color: '#f97316',
    splitPattern: 'upper_lower_5',
    trainingFocus: 'strength',
    loadStrategy: 'wave',
    volumeGoal: 'mrv',
  },
  // ── ББ: атлетизм / рекомпозиция ──
  {
    id: 'athletic4',
    title: 'Атлетизм 4д/нед',
    icon: '🏃',
    desc: 'Торс/Конечности, 8 нед, средний',
    dir: 'bb',
    goal: 'athletic',
    level: 'intermediate',
    days: 4,
    weeks: 8,
    color: '#06b6d4',
    splitPattern: 'torso_limb_4',
    trainingFocus: 'endurance',
    loadStrategy: 'rpe_based',
    volumeGoal: 'mav',
  },
  {
    id: 'recomp4',
    title: 'Рекомпозиция 4д/нед',
    icon: '🔁',
    desc: 'PPL, 10 нед, средний',
    dir: 'bb',
    goal: 'recomp',
    level: 'intermediate',
    days: 4,
    weeks: 10,
    color: '#8b5cf6',
    splitPattern: 'push_pull_legs_4',
    trainingFocus: 'hypertrophy',
    loadStrategy: 'double_progression',
    volumeGoal: 'mev',
  },
  // ── ПЛ: только силовые LMS-циклы (3д новичок / 4д средний / 5д опытный) ──
  {
    id: 'pl3',
    title: 'ПЛ-база 3д/нед',
    icon: '🏋️',
    desc: 'ПЛ-цикл, 12 нед, новичок',
    dir: 'pl',
    goal: 'powerlifting',
    level: 'beginner',
    days: 3,
    weeks: 12,
    color: 'var(--accent-purple, #a78bfa)',
  },
  {
    id: 'pl5',
    title: 'ПЛ-база 5д/нед',
    icon: '🏆',
    desc: 'ПЛ-цикл, 12 нед, опытный',
    dir: 'pl',
    goal: 'powerlifting',
    level: 'advanced',
    days: 5,
    weeks: 12,
    color: '#7c3aed',
  },
  // ── Гибрид: powerbuilder ──
  {
    id: 'powerbuilding5',
    title: 'Powerbuilder 5д/нед',
    icon: '⚡',
    desc: 'ПЛ+ББ гибрид, 12 нед, опытный',
    dir: 'hybrid',
    goal: 'strength_mass',
    level: 'advanced',
    days: 5,
    weeks: 12,
    color: '#db2777',
  },
  // ── ARM: армрестлинг / армлифтинг ──
  {
    id: 'arm3',
    title: 'Арм 3д/нед',
    icon: '🦾',
    desc: 'Стол + кисть + хват, 8 нед, средний',
    dir: 'arm',
    goal: 'strength',
    level: 'intermediate',
    days: 3,
    weeks: 8,
    color: 'var(--warning, #f59e0b)',
    note: 'ARM-каркас: стол, кисть, хват — заполните упражнения в редакторе',
  },
  // ── ББ: специализация (focusGroup) ──
  // Профильные сплиты с focusGroup: кап 10 упражнений/день теперь принудительно
  // применяется в посте-обработке авто-сборки (capWeekSessionsToDayLimit), поэтому
  // движок больше не ломает validateProgram (DAY_CAP_EXCEEDED) на этих сплитах.
  {
    id: 'glutes4',
    title: 'Ягодицы 4д/нед',
    icon: '🍑',
    desc: 'Glute Focus, 8 нед, средний',
    dir: 'bb',
    goal: 'hypertrophy',
    level: 'intermediate',
    days: 4,
    weeks: 8,
    color: '#ec4899',
    splitPattern: 'glute_focus_4',
    trainingFocus: 'hypertrophy',
    loadStrategy: 'double_progression',
    volumeGoal: 'mav',
    focusGroup: 'glutes',
    specialization: true,
    note: 'Фокус: ягодицы (специализация)',
  },
  {
    id: 'glutes3',
    title: 'Ягодицы 3д/нед',
    icon: '🍑',
    desc: 'Glute Focus, 8 нед, новичок',
    dir: 'bb',
    goal: 'hypertrophy',
    level: 'beginner',
    days: 3,
    weeks: 8,
    color: '#f472b6',
    splitPattern: 'female_glute_3',
    trainingFocus: 'hypertrophy',
    loadStrategy: 'double_progression',
    volumeGoal: 'mav',
    focusGroup: 'glutes',
    specialization: true,
    note: 'Фокус: ягодицы (специализация)',
  },
  {
    id: 'back4',
    title: 'Спина 4д/нед',
    icon: '🔙',
    desc: 'PPL, 8 нед, средний',
    dir: 'bb',
    goal: 'hypertrophy',
    level: 'intermediate',
    days: 4,
    weeks: 8,
    color: '#0ea5e9',
    splitPattern: 'upper_lower_4',
    trainingFocus: 'hypertrophy',
    loadStrategy: 'double_progression',
    volumeGoal: 'mav',
    focusGroup: 'back',
    specialization: true,
    note: 'Фокус: спина (специализация)',
  },
  {
    id: 'chest4',
    title: 'Грудь 4д/нед',
    icon: '🛡️',
    desc: 'PPL, 8 нед, средний',
    dir: 'bb',
    goal: 'hypertrophy',
    level: 'intermediate',
    days: 4,
    weeks: 8,
    color: '#14b8a6',
    splitPattern: 'upper_lower_4',
    trainingFocus: 'hypertrophy',
    loadStrategy: 'double_progression',
    volumeGoal: 'mav',
    focusGroup: 'chest',
    specialization: true,
    note: 'Фокус: грудь (специализация)',
  },
];

export type QuickTemplateDir = QuickTemplate['dir'];
export type QuickTemplateDirFilter = 'all' | QuickTemplateDir;

/** Направления быстрых шаблонов для чипов-фильтров (порядок = порядок в UI). */
export const QUICK_TEMPLATE_DIRS: ReadonlyArray<{ id: QuickTemplateDirFilter; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'bb', label: 'ББ' },
  { id: 'pl', label: 'ПЛ' },
  { id: 'hybrid', label: 'Гибрид' },
  { id: 'arm', label: 'ARM' },
];

/** Рекомендация шаблона под профиль — прежняя формула isRecommended 1-в-1. */
export function isQuickTemplateRecommended(
  tpl: QuickTemplate,
  prof: { daysPerWeek?: number; level?: string },
): boolean {
  if (!prof) return false;
  return tpl.days === prof.daysPerWeek && tpl.level === prof.level;
}

export interface QuickTemplateFilterOptions {
  /** Направление (`all`/пусто = все). */
  dir?: string;
  /** Поиск (case-insensitive) по title/desc/note. */
  query?: string;
  /** Оставить только рекомендованные под профиль. */
  onlyRecommended?: boolean;
  prof?: { daysPerWeek?: number; level?: string };
}

/** Фильтр быстрых шаблонов без сортировки: порядок QUICK_TEMPLATES сохраняется. */
export function filterQuickTemplates(list: QuickTemplate[], opts: QuickTemplateFilterOptions = {}): QuickTemplate[] {
  const dir = (opts.dir ?? '').trim();
  const dirFilter = dir === 'all' ? '' : dir;
  const query = (opts.query ?? '').trim().toLowerCase();
  const prof = opts.prof ?? {};
  return list.filter((tpl) => {
    if (dirFilter && tpl.dir !== dirFilter) return false;
    if (opts.onlyRecommended && !isQuickTemplateRecommended(tpl, prof)) return false;
    if (query) {
      const haystack = (tpl.title + ' ' + tpl.desc + ' ' + (tpl.note ?? '')).toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}

export const QuickTemplatesGrid: React.FC<{
  onApply: (tpl: QuickTemplate) => void;
}> = ({ onApply }) => (
  <div
    className="train-quicktpl"
    style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 6 }}
  >
    {QUICK_TEMPLATES.map((tpl) => (
      <button
        key={tpl.id}
        data-quick-tpl={tpl.id}
        onClick={() => onApply(tpl)}
        style={{
          padding: '10px 8px',
          borderRadius: 'var(--ath-radius-sm, 10px)',
          cursor: 'pointer',
          textAlign: 'left',
          background: tpl.color + '08',
          border: '1px solid ' + tpl.color + '25',
          color: DIM_STRONG,
          display: 'flex',
          flexDirection: 'column',
          gap: 3,
          minHeight: 70,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <span style={{ fontSize: 16 }}>{tpl.icon}</span>
          <span style={{ fontSize: 12, fontWeight: 800, color: tpl.color }}>{tpl.title}</span>
        </div>
        <div style={{ fontSize: 10, color: DIM }}>{tpl.desc}</div>
      </button>
    ))}
  </div>
);

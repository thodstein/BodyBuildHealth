import React, { useEffect, useMemo, useState } from 'react';
import type { ArmPlan } from '../../../engines/arm/arm-types';
import { ARM_READY_PROGRAMS } from '../../../engines/arm/arm-ready-programs';
import type { ArmReadyProgram } from '../../../engines/arm/arm-ready-program.types';
import { compileArmReadyProgram } from '../../../engines/arm/arm-ready-program.engine';
import { attachArmExplanations } from '../../../engines/arm/arm-rationale.engine';
import { refreshArmPlanSnapshot } from '../../../engines/arm/arm-plan-snapshot.engine';
import { getArmFeatureFlags } from '../../../engines/arm/arm-feature-flags';
import { recommendArmPrograms } from '../../../engines/arm/arm-compat';
import { ARM_EXERCISES } from '../../../core/exercise-catalog-arm';
import { ArmBadge, ArmEmptyState, ArmNotice, armScrollTop } from './arm-ui-states';
import {
  ARM_DISCIPLINE_LABEL,
  ARM_GOAL_LABEL,
  ARM_MUSCLE_RU,
  ARM_TECHNIQUE_LABEL,
} from '../../../engines/arm/arm-types';
import {
  ARM_DISC_RU,
  ARM_EQUIP_PROFILE_RU,
  ARM_GOAL_RU,
  ARM_IMPLEMENT_RU,
  ARM_LEVEL_RU,
  ARM_PHASE_RU,
  ARM_PROVENANCE_RU,
  ARM_ROLE_RU,
  ARM_TECH_RU,
  armContraindicationsRu,
  armEquipmentProfilesRu,
  armImplementsRu,
  armReadyLoadText,
  armRu,
  armSessionLabelRu,
} from './arm-labels-ru';
import { parseArmIsoDay } from '../../../engines/arm/arm-plan-progress';

const ARM_EX_NAME_BY_ID: Record<string, string> = Object.fromEntries(ARM_EXERCISES.map((e) => [e.id, e.name]));

const FAV_KEY = 'he_arm_ready_favorites_v1';
const RECENT_KEY = 'he_arm_ready_recent_v1';

const PROGRAM_TITLE_BY_ID = new Map(ARM_READY_PROGRAMS.map((p) => [p.id, p.title] as const));

export interface ArmLibraryProfile {
  goal?: string;
  level?: string;
  technique?: string;
  weeks?: number;
  discipline?: string;
  daysPerWeek?: number;
  equipment?: string[];
  gymProfileId?: 'full_gym' | 'home_minimal' | 'travel';
  injuries?: string[];
  weakPoints?: string[];
  sex?: 'male' | 'female';
  ageYears?: number;
  maxSessionMinutes?: number;
  workMax?: Record<string, number>;
  bench?: Record<string, number>;
}

function compatReasonRu(reason: string): string {
  const raw = String(reason || '');
  const mEq = /^оборудование\s+(.+)$/.exec(raw);
  if (mEq) return `оборудование: ${armRu(ARM_EQUIP_PROFILE_RU, mEq[1])}`;
  const mLevel = /^уровень\s+(.+)$/.exec(raw);
  if (mLevel) return `уровень: ${levelLabel(mLevel[1])}`;
  const mGoal = /^цель\s+(.+)$/.exec(raw);
  if (mGoal)
    return `цель: ${armRu({ strength: 'Сила', peaking: 'Пик к старту', hypertrophy: 'Гипертрофия', endurance: 'Выносливость', maintenance: 'Поддержание' }, mGoal[1])}`;
  const mTech = /^стиль\s+(.+)$/.exec(raw);
  if (mTech)
    return `стиль: ${armRu({ balanced: 'Универсальный', hook: 'Крюк', toproll: 'Верх', press: 'Пресс' }, mTech[1])}`;
  const mDisc = /^дисциплина\s+(.+)$/.exec(raw);
  if (mDisc)
    return `дисциплина: ${armRu({ armwrestling: 'Армрестлинг', armlifting: 'Армлифтинг', hybrid: 'Гибрид' }, mDisc[1])}`;
  return raw;
}

const DEFAULT_LIBRARY_PROFILE: ArmLibraryProfile = {
  goal: 'strength',
  level: 'intermediate',
  technique: 'balanced',
  weeks: 8,
  discipline: 'armwrestling',
};

function readList(key: string): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(key);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeList(key: string, ids: string[]) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify(ids.slice(-20)));
  } catch {
    /* ignore */
  }
}

function levelLabel(l: string): string {
  return l === 'beginner'
    ? 'новичок'
    : l === 'intermediate'
      ? 'средний'
      : l === 'advanced'
        ? 'продвинутый'
        : l === 'enhanced'
          ? 'на курсе'
          : l;
}

const MUSCLE_TOKEN_RE = new RegExp(`\\b(${Object.keys(ARM_MUSCLE_RU).join('|')})\\b`, 'g');

/** Мягко переводит служебные enum-токены в сообщениях diff/warning в русские подписи. */
function humanizeArmText(text: unknown): string {
  return String(text ?? '')
    .replace(/wrist_ext\b/g, 'wrist_extensors')
    .replace(MUSCLE_TOKEN_RE, (m) => ARM_MUSCLE_RU[m] || m)
    .replace(/\b(beginner|intermediate|advanced|enhanced)\b/g, (m) => levelLabel(m))
    .replace(/\b(full_gym|home_minimal|travel)\b/g, (m) => armRu(ARM_EQUIP_PROFILE_RU, m))
    .replace(/\b(armwrestling|armlifting|hybrid)\b/g, (m) => armRu(ARM_DISC_RU, m))
    .replace(/\b(strength|peaking|hypertrophy|endurance|maintenance)\b/g, (m) => armRu(ARM_GOAL_RU, m))
    .replace(/\b(balanced|hook|toproll|press)\b/g, (m) => armRu(ARM_TECH_RU, m))
    .replace(
      /\b(official_rules|evidence|practice|project_method|faithful|catalog|finalizer|coach|manual|imported)\b/g,
      (m) => armRu(ARM_PROVENANCE_RU, m),
    );
}

export function ArmProgramLibraryV2(props: {
  onBack?: () => void;
  onPickPlan?: (plan: ArmPlan, program?: ArmReadyProgram, meta?: any) => void;
  onToast?: (msg: string) => void;
  profile?: ArmLibraryProfile;
}) {
  const [flags] = useState(() => getArmFeatureFlags());
  const [q, setQ] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(() => typeof window !== 'undefined' && window.innerWidth >= 900);
  const [sortRec, setSortRec] = useState(false);
  const [disc, setDisc] = useState<'all' | 'armwrestling' | 'armlifting' | 'hybrid'>('all');
  const [goal, setGoal] = useState<'all' | 'strength' | 'peaking' | 'hypertrophy' | 'endurance' | 'maintenance'>('all');
  const [level, setLevel] = useState<'all' | 'beginner' | 'intermediate' | 'advanced' | 'enhanced'>('all');
  const [weeksKey, setWeeksKey] = useState<'all' | '4' | '6' | '8' | '12' | '12+'>('all');
  const [equip, setEquip] = useState<'all' | 'full_gym' | 'home_minimal' | 'travel'>('all');
  const [onlyFav, setOnlyFav] = useState(false);
  const [fav, setFav] = useState<string[]>(() => readList(FAV_KEY));
  const [recent, setRecent] = useState<string[]>(() => readList(RECENT_KEY));
  const [selected, setSelected] = useState<ArmReadyProgram | null>(null);
  const [compare, setCompare] = useState<string[]>([]);
  const [showCompare, setShowCompare] = useState(false);
  const [detailWeek, setDetailWeek] = useState(1);
  const [adaptMode, setAdaptMode] = useState<'faithful' | 'adapt'>('faithful');
  const [targetWeeks, setTargetWeeks] = useState<string>('');
  const [startDate, setStartDate] = useState('');
  const [adaptEquip, setAdaptEquip] = useState<'full_gym' | 'home_minimal' | 'travel' | ''>('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [diff, setDiff] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDetailWeek(1);
    setWarnings([]);
    setDiff([]);
    setError(null);
    armScrollTop();
  }, [selected?.id]);

  const compatById = useMemo(() => {
    const profile = props.profile || DEFAULT_LIBRARY_PROFILE;
    const targets = ARM_READY_PROGRAMS.map((p) => ({ ...p, level: p.levels as string[] }));
    const rec = recommendArmPrograms(profile, targets, ARM_READY_PROGRAMS.length);
    const out: Record<string, { score: number; reasons: string[] }> = {};
    for (const r of rec) out[r.id] = { score: r.compatScore, reasons: r.compatReasons };
    return out;
  }, [props.profile]);

  const list = useMemo(() => {
    const query = q.trim().toLowerCase();
    const filtered = ARM_READY_PROGRAMS.filter((p) => {
      if (onlyFav && !fav.includes(p.id)) return false;
      if (disc !== 'all' && p.discipline !== disc && !(disc === 'hybrid' && p.discipline === 'hybrid')) return false;
      if (goal !== 'all' && !p.goals.includes(goal)) return false;
      if (level !== 'all' && !p.levels.includes(level)) return false;
      if (equip !== 'all' && !p.equipmentProfiles.includes(equip)) return false;
      if (weeksKey === '4' && p.weeks !== 4) return false;
      if (weeksKey === '6' && p.weeks !== 6) return false;
      if (weeksKey === '8' && p.weeks !== 8) return false;
      if (weeksKey === '12' && p.weeks !== 12) return false;
      if (weeksKey === '12+' && p.weeks < 12) return false;
      if (query) {
        const hay =
          `${p.title} ${p.subtitle || ''} ${p.description} ${p.tags.join(' ')} ${p.weeks} ${p.goals.join(' ')} ${p.goals
            .map((g) => armRu(ARM_GOAL_RU, g))
            .join(' ')} ${p.levels
            .map((l) => levelLabel(l))
            .join(' ')} ${p.implements.map((i) => armRu(ARM_IMPLEMENT_RU, i)).join(' ')} ${p.equipmentProfiles
            .map((e) => armRu(ARM_EQUIP_PROFILE_RU, e))
            .join(' ')}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
    if (!sortRec) return filtered;
    return filtered.slice().sort((a, b) => {
      const ca = compatById[a.id]?.score ?? 0;
      const cb = compatById[b.id]?.score ?? 0;
      return cb - ca || a.title.localeCompare(b.title);
    });
  }, [q, disc, goal, level, weeksKey, equip, onlyFav, fav, sortRec, compatById]);

  const toggleFav = (id: string) => {
    const next = fav.includes(id) ? fav.filter((x) => x !== id) : [...fav, id];
    setFav(next);
    writeList(FAV_KEY, next);
  };
  const toggleCompare = (id: string) => {
    setCompare((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= 4 ? prev : [...prev, id]));
  };
  const rememberRecent = (id: string) => {
    const next = [...recent.filter((x) => x !== id), id];
    setRecent(next);
    writeList(RECENT_KEY, next);
  };
  const compile = (program: ArmReadyProgram) => {
    try {
      setError(null);
      const prof = props.profile || DEFAULT_LIBRARY_PROFILE;
      if (startDate && parseArmIsoDay(startDate) == null) {
        setError('Дата старта должна быть в формате ГГГГ-ММ-ДД (например, 2027-01-04).');
        return;
      }
      if (targetWeeks !== '' && adaptMode === 'adapt') {
        const tw = Number(targetWeeks);
        if (!Number.isFinite(tw) || tw < 2 || tw > 24) {
          setError('Целевая длина: от 2 до 24 недель (оставьте пустым, чтобы сохранить длину программы).');
          return;
        }
      }
      const injuries = Array.isArray(prof.injuries)
        ? prof.injuries
            .map((x: any) =>
              typeof x === 'string'
                ? { muscle: x, volumePct: 50 }
                : x && typeof x === 'object' && x.muscle
                  ? { muscle: String(x.muscle), volumePct: Number(x.volumePct) || 50 }
                  : null,
            )
            .filter(Boolean)
        : undefined;
      const opts: any = {
        mode: adaptMode,
        ...(adaptMode === 'adapt' && prof.level ? { level: prof.level } : {}),
        ...(adaptMode === 'adapt' && prof.goal ? { goal: prof.goal } : {}),
        ...(adaptMode === 'adapt' && prof.technique ? { technique: prof.technique } : {}),
        ...(adaptMode === 'adapt' && prof.daysPerWeek ? { daysPerWeek: prof.daysPerWeek } : {}),
        ...(Array.isArray(prof.equipment) && prof.equipment.length ? { equipment: prof.equipment } : {}),
        ...(prof.maxSessionMinutes ? { maxSessionMinutes: prof.maxSessionMinutes } : {}),
        ...(prof.workMax && Object.keys(prof.workMax).length ? { workMax: prof.workMax } : {}),
        ...(injuries && injuries.length ? { injuries } : {}),
        ...(startDate ? { planStartDate: startDate } : {}),
        ...(adaptMode === 'adapt' && targetWeeks && Number(targetWeeks) > 0
          ? { targetWeeks: Number(targetWeeks) }
          : {}),
        ...(adaptMode === 'adapt' && adaptEquip
          ? { equipmentProfile: adaptEquip }
          : prof.gymProfileId
            ? { equipmentProfile: prof.gymProfileId }
            : {}),
      };
      const res: any = compileArmReadyProgram(program, opts);
      let plan: ArmPlan = res?.plan || res;
      const w: string[] = Array.isArray(res?.warnings) ? res.warnings : [];
      const d: any[] = Array.isArray(res?.diff) ? res.diff : [];
      setWarnings(w);
      setDiff(d);
      rememberRecent(program.id);
      if (plan && Array.isArray(plan.weeks)) {
        if (flags.armExplanations) {
          try {
            plan = attachArmExplanations(plan, (plan as any).inputSnapshot || undefined);
          } catch {
            /* объяснения не должны ломать компиляцию */
          }
        }
        try {
          // Снимок считаем после attach explanations — planSnapshotId совпадает с планом.
          const level = String((plan as any).level || (plan as any).inputSnapshot?.level || 'intermediate');
          plan = refreshArmPlanSnapshot(plan, level) as ArmPlan;
        } catch {
          /* снимок не должен ломать компиляцию */
        }
        setSelected(program);
        props.onPickPlan?.(plan, program, { warnings: w, diff: d, mode: adaptMode, flags });
        props.onToast?.(
          `Программа «${program.title}» собрана (${adaptMode === 'faithful' ? 'точно' : 'адаптировано'}).`,
        );
      } else {
        setError('Компилятор не вернул план.');
      }
    } catch (e: any) {
      setError(String(e?.message || e));
    }
  };

  const selectedWeek =
    selected?.weeksPlan?.find((w) => Number(w.week) === Number(detailWeek)) || selected?.weeksPlan?.[0];
  const compareList = ARM_READY_PROGRAMS.filter((p) => compare.includes(p.id));
  const activeFilterCount =
    (disc !== 'all' ? 1 : 0) +
    (goal !== 'all' ? 1 : 0) +
    (level !== 'all' ? 1 : 0) +
    (weeksKey !== 'all' ? 1 : 0) +
    (equip !== 'all' ? 1 : 0) +
    (onlyFav ? 1 : 0);

  if (!flags.armReadyPrograms) {
    return (
      <div data-arm="v2-library">
        <ArmNotice tone="info">Готовые программы отключены флагом (armReadyPrograms).</ArmNotice>
      </div>
    );
  }

  return (
    <div data-arm="v2-library">
      <div className="av2-header">
        <div>
          <h2 className="av2-title">Готовые программы · {ARM_READY_PROGRAMS.length}</h2>
          <p className="av2-sub">
            Полные программы с неделями/днями/упражнениями. «Точно» — как написано, «Адаптировать» — под ваши условия и
            diff.
          </p>
        </div>
        <div className="av2-actions">
          {props.onBack ? (
            <button type="button" className="av2-btn av2-btn-ghost" onClick={props.onBack}>
              ← На главную
            </button>
          ) : null}
          {compare.length ? (
            <button type="button" className="av2-btn" onClick={() => setShowCompare((v) => !v)}>
              Сравнить ({compare.length})
            </button>
          ) : null}
        </div>
      </div>

      {selected ? (
        <div data-arm="v2-program-detail">
          <div className="av2-card av2-detail-hero">
            <div className="av2-row av2-row-between">
              <div>
                <h3 className="av2-card-title">{selected.title}</h3>
                <p className="av2-sub">{selected.subtitle || selected.description}</p>
              </div>
              <button type="button" className="av2-btn av2-btn-ghost" onClick={() => setSelected(null)}>
                ← К списку
              </button>
            </div>
            <div className="av2-row" style={{ marginBottom: 10 }}>
              <ArmBadge tone="info">{armRu(ARM_DISC_RU, selected.discipline)}</ArmBadge>
              {selected.goals.map((g) => (
                <ArmBadge key={g}>{armRu(ARM_GOAL_RU, g, ARM_GOAL_LABEL[g] || g)}</ArmBadge>
              ))}
              {selected.levels.map((l) => (
                <ArmBadge key={l}>{levelLabel(l)}</ArmBadge>
              ))}
              <ArmBadge>
                {selected.weeks} нед · {selected.daysPerWeek} дн/нед
              </ArmBadge>
              {selected.techniques.map((t) => (
                <ArmBadge key={t}>{armRu(ARM_TECH_RU, t, ARM_TECHNIQUE_LABEL[t] || t)}</ArmBadge>
              ))}
              <ArmBadge tone="ok">{armRu(ARM_PROVENANCE_RU, selected.provenance.kind)}</ArmBadge>
            </div>
            <div className="av2-stat-grid av2-stat-grid-4">
              <div className="av2-stat">
                <div className="av2-stat-val">{selected.weeks}</div>
                <div className="av2-cap">недель</div>
              </div>
              <div className="av2-stat">
                <div className="av2-stat-val">{selected.daysPerWeek}</div>
                <div className="av2-cap">дней в неделю</div>
              </div>
              <div className="av2-stat">
                <div className="av2-stat-val">
                  {selected.sessionMinutes ||
                    Math.round(
                      selected.weeksPlan[0]?.sessions?.reduce((a, s) => a + (Number(s.durationMin) || 0), 0) /
                        Math.max(1, selected.weeksPlan[0]?.sessions?.length || 1),
                    ) ||
                    '—'}
                </div>
                <div className="av2-cap">минут на сессию</div>
              </div>
              <div className="av2-stat">
                <div className="av2-stat-val">{selected.levels.map((l) => levelLabel(l)).join(' / ')}</div>
                <div className="av2-cap">уровень</div>
              </div>
            </div>
            <dl className="av2-kv" style={{ marginTop: 10 }}>
              <dt>Мин. уровень</dt>
              <dd>{selected.requires?.minLevel ? levelLabel(selected.requires.minLevel) : '—'}</dd>
              <dt>Оборудование</dt>
              <dd>{armEquipmentProfilesRu(selected.equipmentProfiles)}</dd>
              <dt>Снаряды</dt>
              <dd>{armImplementsRu(selected.implements)}</dd>
              <dt>Ограничения</dt>
              <dd>{armContraindicationsRu(selected.contraindications)}</dd>
              <dt>Источник</dt>
              <dd>
                {selected.provenance.author || 'методика проекта'} — {selected.provenance.note}
                {selected.provenance.url ? ` (${selected.provenance.url})` : ''}
              </dd>
            </dl>
            {selected.whyForWhom?.length ? (
              <>
                <h4 className="av2-sub-title">Кому подходит</h4>
                <ul className="av2-list">
                  {selected.whyForWhom.map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
              </>
            ) : null}
            {selected.tradeoffs?.length ? (
              <p className="av2-sub">Компромиссы: {selected.tradeoffs.join(' · ')}</p>
            ) : null}
          </div>

          <div className="av2-card">
            <h3 className="av2-card-title">Структура · неделя</h3>
            <div className="av2-weeks av2-scroll-row" style={{ marginBottom: 10 }}>
              {selected.weeksPlan.map((w) => (
                <button
                  key={w.week}
                  type="button"
                  className="av2-week-btn"
                  aria-pressed={Number(detailWeek) === Number(w.week)}
                  onClick={() => setDetailWeek(Number(w.week))}
                >
                  <span>Н{w.week}</span>
                  <span>{armRu(ARM_PHASE_RU, w.phase)}</span>
                </button>
              ))}
            </div>
            {selectedWeek ? (
              <div>
                <p className="av2-sub">
                  Неделя {selectedWeek.week} · фаза {armRu(ARM_PHASE_RU, selectedWeek.phase)} · {selectedWeek.focus}
                  {selectedWeek.note ? ` · ${selectedWeek.note}` : ''}
                </p>
                {selectedWeek.sessions.map((sess, si) => (
                  <div key={si} className="av2-session">
                    <strong>{sess.title}</strong>{' '}
                    <span className="av2-sub">
                      · день {sess.dayIndex + 1} · {armSessionLabelRu(sess.sessionTag)}{' '}
                      {sess.durationMin ? `· ~${sess.durationMin} мин` : ''}
                    </span>
                    {sess.exercises.map((ex, ei) => (
                      <div key={ei} className="av2-ex">
                        <div className="av2-ex-head">
                          <span className="av2-ex-name">{ARM_EX_NAME_BY_ID[ex.exerciseId] || 'Упражнение ARM'}</span>
                          <span className="av2-ex-meta">
                            {ex.sets}×
                            {Array.isArray(ex.repsRange)
                              ? `${ex.repsRange[0]}–${ex.repsRange[1]}`
                              : `${ex.repsRange.holdSec} с`}{' '}
                            · RIR {Array.isArray(ex.rir) ? `${ex.rir[0]}–${ex.rir[1]}` : ex.rir} ·{' '}
                            {armReadyLoadText(ex.load)}
                          </span>
                        </div>
                        <div className="av2-row" style={{ gap: 6 }}>
                          {ex.role ? <ArmBadge>{armRu(ARM_ROLE_RU, ex.role)}</ArmBadge> : null}
                          {ex.tempo ? <ArmBadge>темп {ex.tempo}</ArmBadge> : null}
                          {ex.restSec ? <ArmBadge>отдых {ex.restSec} с</ArmBadge> : null}
                        </div>
                        {ex.cues?.length ? (
                          <p className="av2-hint" style={{ margin: '4px 0 0' }}>
                            Подсказки: {ex.cues.join(' · ')}
                          </p>
                        ) : null}
                        {ex.note ? (
                          <p className="av2-hint" style={{ margin: '2px 0 0' }}>
                            {ex.note}
                          </p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <div className="av2-card">
            <h3 className="av2-card-title">Применить</h3>
            <p className="av2-sub">
              Профиль: {armRu(ARM_LEVEL_RU, props.profile?.level || 'intermediate')} ·{' '}
              {props.profile?.daysPerWeek || selected.daysPerWeek} дн/нед ·{' '}
              {armRu(ARM_EQUIP_PROFILE_RU, props.profile?.gymProfileId || selected.equipmentProfiles[0])}
              {Array.isArray(props.profile?.injuries) && props.profile.injuries.length
                ? ` · ограничения: ${props.profile.injuries.length}`
                : ''}
            </p>
            <div className="av2-row" role="group" aria-label="Режим компиляции">
              <button
                type="button"
                className="av2-chip"
                aria-pressed={adaptMode === 'faithful'}
                onClick={() => setAdaptMode('faithful')}
              >
                Точно (faithful)
              </button>
              <button
                type="button"
                className="av2-chip"
                aria-pressed={adaptMode === 'adapt'}
                onClick={() => setAdaptMode('adapt')}
              >
                Адаптировать
              </button>
            </div>
            <div className="av2-grid3" style={{ marginTop: 8 }}>
              <label className="av2-field">
                <span className="av2-label">Дата старта плана</span>
                <input
                  className="av2-input"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value.trim())}
                  aria-label="Дата старта программы"
                />
                <span className="av2-hint">Необязательно; нужна для календаря и недель «сейчас».</span>
              </label>
              {adaptMode === 'adapt' ? (
                <>
                  <label className="av2-field">
                    <span className="av2-label">Целевая длина, нед</span>
                    <input
                      className="av2-input"
                      inputMode="numeric"
                      value={targetWeeks}
                      onChange={(e) => setTargetWeeks(e.target.value.replace(/[^\d]/g, ''))}
                      placeholder={String(selected.weeks)}
                    />
                  </label>
                  <div className="av2-field">
                    <span className="av2-label">Оборудование</span>
                    <div className="av2-row">
                      {(
                        [
                          ['', 'как в программе'],
                          ['full_gym', 'зал'],
                          ['home_minimal', 'дом'],
                          ['travel', 'минимум'],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          className="av2-chip"
                          aria-pressed={adaptEquip === id}
                          onClick={() => setAdaptEquip(id as any)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : null}
            </div>
            <p className="av2-hint" style={{ marginTop: 6 }}>
              Травмы и ограничения из профиля учитываются в обоих режимах как safety-фильтр; адаптация покажет изменения
              до применения.
            </p>
            <div className="av2-row" style={{ marginTop: 10 }}>
              <button type="button" className="av2-btn av2-btn-primary" onClick={() => compile(selected)}>
                Собрать план
              </button>
              <button type="button" className="av2-btn" onClick={() => toggleCompare(selected.id)}>
                {compare.includes(selected.id) ? 'Убрать из сравнения' : 'В сравнение'}
              </button>
              <button type="button" className="av2-btn av2-btn-ghost" onClick={() => toggleFav(selected.id)}>
                {fav.includes(selected.id) ? '★ В избранном' : '☆ В избранное'}
              </button>
            </div>
            {error ? <ArmNotice tone="danger">{error}</ArmNotice> : null}
            {warnings.length ? (
              <ArmNotice tone="warn">Предупреждения: {warnings.map(humanizeArmText).join(' · ')}</ArmNotice>
            ) : null}
            {diff.length ? (
              <ArmNotice tone="info">
                Изменения (adapt):{' '}
                {diff
                  .map((d: any) =>
                    typeof d === 'string'
                      ? d
                      : typeof d?.message === 'string' && d.message
                        ? d.message
                        : 'структурное изменение',
                  )
                  .map(humanizeArmText)
                  .join(' · ')}
              </ArmNotice>
            ) : null}
          </div>
        </div>
      ) : null}

      {!selected ? (
        <>
          <div className="av2-card av2-card-tight av2-filter-card">
            <div className="av2-filter-row">
              <input
                className="av2-input"
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Поиск: hook, axle, 8 недель…"
                aria-label="Поиск готовых программ"
              />
              <button
                type="button"
                className="av2-chip"
                aria-expanded={filtersOpen}
                aria-pressed={filtersOpen}
                onClick={() => setFiltersOpen((v) => !v)}
              >
                Фильтры{activeFilterCount ? ` · ${activeFilterCount}` : ''}
              </button>
              <button type="button" className="av2-chip" aria-pressed={onlyFav} onClick={() => setOnlyFav((v) => !v)}>
                ★ Избранное ({fav.length})
              </button>
              <button
                type="button"
                className="av2-chip"
                data-arm="v2-library-sort-recommended"
                aria-pressed={sortRec}
                onClick={() => setSortRec((v) => !v)}
              >
                ★ Сначала рекомендованные
              </button>
            </div>
            {filtersOpen ? (
              <div className="av2-filter-panel" data-arm="v2-library-filters">
                <div className="av2-filter-group">
                  <span className="av2-label">Дисциплина</span>
                  <div className="av2-scroll-row av2-chip-scroll" role="group" aria-label="Дисциплина">
                    {(
                      [
                        ['all', 'Все'],
                        ['armwrestling', 'Армрестлинг'],
                        ['armlifting', 'Армлифтинг'],
                        ['hybrid', 'Гибрид'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        className="av2-chip av2-chip-sm"
                        aria-pressed={disc === id}
                        onClick={() => setDisc(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="av2-filter-group">
                  <span className="av2-label">Цель</span>
                  <div className="av2-scroll-row av2-chip-scroll" role="group" aria-label="Цель">
                    {(
                      [
                        ['all', 'Все цели'],
                        ['strength', 'Сила'],
                        ['peaking', 'Пик'],
                        ['hypertrophy', 'Гипертрофия'],
                        ['endurance', 'Выносливость'],
                        ['maintenance', 'Поддержание'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        className="av2-chip av2-chip-sm"
                        aria-pressed={goal === id}
                        onClick={() => setGoal(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="av2-filter-group">
                  <span className="av2-label">Уровень</span>
                  <div className="av2-scroll-row av2-chip-scroll" role="group" aria-label="Уровень">
                    {(
                      [
                        ['all', 'Любой уровень'],
                        ['beginner', 'Новичок'],
                        ['intermediate', 'Средний'],
                        ['advanced', 'Продвинутый'],
                        ['enhanced', 'На курсе'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        className="av2-chip av2-chip-sm"
                        aria-pressed={level === id}
                        onClick={() => setLevel(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="av2-filter-group">
                  <span className="av2-label">Длина</span>
                  <div className="av2-scroll-row av2-chip-scroll" role="group" aria-label="Длина">
                    {(
                      [
                        ['all', 'Любая длина'],
                        ['4', '4 нед'],
                        ['6', '6 нед'],
                        ['8', '8 нед'],
                        ['12', '12 нед'],
                        ['12+', '12+ нед'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        className="av2-chip av2-chip-sm"
                        aria-pressed={weeksKey === id}
                        onClick={() => setWeeksKey(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="av2-filter-group">
                  <span className="av2-label">Оборудование</span>
                  <div className="av2-scroll-row av2-chip-scroll" role="group" aria-label="Оборудование">
                    {(
                      [
                        ['all', 'Любое оборудование'],
                        ['full_gym', 'Зал'],
                        ['home_minimal', 'Дом'],
                        ['travel', 'Минимум/поездка'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        className="av2-chip av2-chip-sm"
                        aria-pressed={equip === id}
                        onClick={() => setEquip(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
            <p className="av2-sub" style={{ marginTop: 8 }} data-arm="v2-library-count">
              Найдено: {list.length} из {ARM_READY_PROGRAMS.length}
              {recent.length
                ? ` · недавние: ${recent
                    .slice(-3)
                    .reverse()
                    .map((id) => PROGRAM_TITLE_BY_ID.get(id) || id)
                    .join(', ')}`
                : ''}
            </p>
          </div>

          {showCompare && compareList.length ? (
            <div className="av2-card" data-arm="v2-program-compare">
              <h3 className="av2-card-title">Сравнение программ</h3>
              <div style={{ overflowX: 'auto' }}>
                <table className="av2-cap" style={{ borderCollapse: 'collapse', minWidth: 480 }}>
                  <thead>
                    <tr>
                      <th style={{ textAlign: 'left', padding: 6 }}>Параметр</th>
                      {compareList.map((p) => (
                        <th key={p.id} style={{ textAlign: 'left', padding: 6 }} scope="col">
                          {p.title}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(
                      [
                        ['Недели', (p: ArmReadyProgram) => String(p.weeks)],
                        ['Дней/нед', (p: ArmReadyProgram) => String(p.daysPerWeek)],
                        ['Дисциплина', (p: ArmReadyProgram) => armRu(ARM_DISC_RU, p.discipline)],
                        ['Уровни', (p: ArmReadyProgram) => p.levels.map(levelLabel).join(', ')],
                        ['Цели', (p: ArmReadyProgram) => p.goals.map((g) => armRu(ARM_GOAL_RU, g)).join(', ')],
                        ['Оборудование', (p: ArmReadyProgram) => armEquipmentProfilesRu(p.equipmentProfiles)],
                        ['Снаряды', (p: ArmReadyProgram) => armImplementsRu(p.implements)],
                        ['Источник', (p: ArmReadyProgram) => armRu(ARM_PROVENANCE_RU, p.provenance.kind)],
                      ] as Array<[string, (p: ArmReadyProgram) => string]>
                    ).map(([label, fn]) => (
                      <tr key={label}>
                        <th style={{ textAlign: 'left', padding: 6 }} scope="row">
                          {label}
                        </th>
                        {compareList.map((p) => (
                          <td key={p.id} style={{ padding: 6 }}>
                            {fn(p)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button type="button" className="av2-btn" onClick={() => setCompare([])}>
                Очистить сравнение
              </button>
            </div>
          ) : null}

          {list.length === 0 ? (
            <ArmEmptyState
              title="Ничего не найдено"
              text="Сбросьте фильтры или соберите программу по своим данным на главной."
              actionLabel="Сбросить фильтры"
              onAction={() => {
                setQ('');
                setDisc('all');
                setGoal('all');
                setLevel('all');
                setWeeksKey('all');
                setEquip('all');
                setOnlyFav(false);
              }}
            />
          ) : (
            <div className="av2-program-list">
              {list.map((p) => {
                const compat = compatById[p.id];
                return (
                  <div key={p.id} className="av2-card av2-program-card" data-arm="v2-program-card">
                    <div className="av2-program-main">
                      <h3 className="av2-card-title" style={{ marginBottom: 4 }}>
                        {p.title}
                      </h3>
                      <div className="av2-row" style={{ gap: 6 }}>
                        <ArmBadge tone="info">{armRu(ARM_DISC_RU, p.discipline)}</ArmBadge>
                        <ArmBadge>
                          {p.weeks} нед · {p.daysPerWeek} дн/нед
                        </ArmBadge>
                        <ArmBadge>{p.levels.map(levelLabel).join('/')}</ArmBadge>
                        <ArmBadge>{armEquipmentProfilesRu(p.equipmentProfiles)}</ArmBadge>
                        {p.goals.slice(0, 2).map((g) => (
                          <ArmBadge key={g}>{armRu(ARM_GOAL_RU, g)}</ArmBadge>
                        ))}
                        {compat ? (
                          <span data-arm="v2-compat-badge">
                            <ArmBadge tone="ok">★ {compat.score}</ArmBadge>
                          </span>
                        ) : null}
                      </div>
                      {compat && compat.reasons.length ? (
                        <p className="av2-hint" data-arm="v2-compat-reasons" style={{ margin: '6px 0 0' }}>
                          Совпадение: {compat.reasons.map(compatReasonRu).join(' · ')}
                        </p>
                      ) : null}
                      <p className="av2-sub" style={{ marginBottom: 0 }}>
                        {p.description}
                      </p>
                    </div>
                    <div className="av2-program-actions">
                      <button
                        type="button"
                        className="av2-btn av2-btn-ghost"
                        onClick={() => toggleFav(p.id)}
                        aria-label={`Избранное: ${p.title}`}
                      >
                        {fav.includes(p.id) ? '★' : '☆'}
                      </button>
                      <button
                        type="button"
                        className="av2-chip av2-chip-sm"
                        aria-pressed={compare.includes(p.id)}
                        onClick={() => toggleCompare(p.id)}
                      >
                        {compare.includes(p.id) ? 'В сравнении' : 'Сравнить'}
                      </button>
                      <button type="button" className="av2-btn av2-btn-primary" onClick={() => setSelected(p)}>
                        Подробнее
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}

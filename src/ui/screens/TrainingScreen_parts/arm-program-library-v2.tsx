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
import { ARM_PHASE_RU, ARM_PROVENANCE_RU, armLoadKindRu, armRu } from './arm-labels-ru';
import { ArmBadge, ArmEmptyState, ArmNotice } from './arm-ui-states';
import { ARM_DISCIPLINE_LABEL, ARM_GOAL_LABEL, ARM_TECHNIQUE_LABEL } from '../../../engines/arm/arm-types';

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

export function ArmProgramLibraryV2(props: {
  onBack?: () => void;
  onPickPlan?: (plan: ArmPlan, program?: ArmReadyProgram, meta?: any) => void;
  onToast?: (msg: string) => void;
  profile?: ArmLibraryProfile;
}) {
  const [flags] = useState(() => getArmFeatureFlags());
  const [q, setQ] = useState('');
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
          `${p.title} ${p.subtitle || ''} ${p.description} ${p.tags.join(' ')} ${p.weeks} ${p.goals.join(' ')}`.toLowerCase();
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
      const opts: any = {
        mode: adaptMode,
        ...(startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate) ? { planStartDate: startDate } : {}),
        ...(targetWeeks && Number(targetWeeks) > 0 ? { targetWeeks: Number(targetWeeks) } : {}),
        ...(adaptEquip ? { equipmentProfile: adaptEquip } : {}),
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
          <div className="av2-card">
            <div className="av2-row av2-row-between">
              <div>
                <h3 className="av2-card-title">{selected.title}</h3>
                <p className="av2-sub">{selected.subtitle || selected.description}</p>
              </div>
              <button type="button" className="av2-btn av2-btn-ghost" onClick={() => setSelected(null)}>
                ← К списку
              </button>
            </div>
            <div className="av2-row" style={{ marginBottom: 8 }}>
              <ArmBadge tone="info">{ARM_DISCIPLINE_LABEL[selected.discipline]}</ArmBadge>
              {selected.goals.map((g) => (
                <ArmBadge key={g}>{ARM_GOAL_LABEL[g] || g}</ArmBadge>
              ))}
              {selected.levels.map((l) => (
                <ArmBadge key={l}>{levelLabel(l)}</ArmBadge>
              ))}
              <ArmBadge>
                {selected.weeks} нед · {selected.daysPerWeek} дн/нед
              </ArmBadge>
              {selected.techniques.map((t) => (
                <ArmBadge key={t}>{ARM_TECHNIQUE_LABEL[t] || t}</ArmBadge>
              ))}
              <ArmBadge tone="ok">
                {String(selected.provenance.kind) === 'faithful'
                  ? 'Точно (faithful)'
                  : armRu(ARM_PROVENANCE_RU, selected.provenance.kind)}
              </ArmBadge>
            </div>
            <p className="av2-sub">
              Требования: уровень {selected.requires?.minLevel ? levelLabel(selected.requires.minLevel) : '—'};
              оборудование: {selected.equipmentProfiles.join(', ')}; имплементы: {selected.implements.join(', ') || '—'}
              ; противопоказания: {selected.contraindications.length ? selected.contraindications.join(', ') : 'нет'}.
              Источник: {selected.provenance.author || 'методика проекта'} — {selected.provenance.note}
            </p>
            {selected.whyForWhom?.length ? (
              <ul>
                {selected.whyForWhom.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            ) : null}
            {selected.tradeoffs?.length ? (
              <p className="av2-sub">Компромиссы: {selected.tradeoffs.join(' · ')}</p>
            ) : null}
          </div>

          <div className="av2-card">
            <h3 className="av2-card-title">Структура · неделя</h3>
            <div className="av2-weeks" style={{ marginBottom: 10 }}>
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
                  Неделя {selectedWeek.week} · фаза {selectedWeek.phase} · {selectedWeek.focus}
                  {selectedWeek.note ? ` · ${selectedWeek.note}` : ''}
                </p>
                {selectedWeek.sessions.map((sess, si) => (
                  <div key={si} className="av2-session">
                    <strong>{sess.title}</strong>{' '}
                    <span className="av2-sub">
                      · день {sess.dayIndex + 1} · {sess.sessionTag}{' '}
                      {sess.durationMin ? `· ~${sess.durationMin} мин` : ''}
                    </span>
                    {sess.exercises.map((ex, ei) => (
                      <div key={ei} className="av2-ex">
                        <div className="av2-ex-head">
                          <span className="av2-ex-name">{ARM_EX_NAME_BY_ID[ex.exerciseId] || ex.exerciseId}</span>
                          <span className="av2-ex-meta">
                            {ex.sets}×
                            {Array.isArray(ex.repsRange)
                              ? `${ex.repsRange[0]}–${ex.repsRange[1]}`
                              : `${ex.repsRange.holdSec} с`}{' '}
                            · RIR {Array.isArray(ex.rir) ? `${ex.rir[0]}–${ex.rir[1]}` : ex.rir} ·{' '}
                            {armLoadKindRu(ex.load?.kind)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <div className="av2-card">
            <h3 className="av2-card-title">Применить</h3>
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
            {adaptMode === 'adapt' ? (
              <div className="av2-grid3" style={{ marginTop: 8 }}>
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
                <label className="av2-field">
                  <span className="av2-label">Дата старта (YYYY-MM-DD)</span>
                  <input
                    className="av2-input"
                    inputMode="numeric"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value.trim())}
                    placeholder="2027-01-04"
                  />
                </label>
                <label className="av2-field">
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
                </label>
              </div>
            ) : null}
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
            {warnings.length ? <ArmNotice tone="warn">Предупреждения: {warnings.join(' · ')}</ArmNotice> : null}
            {diff.length ? (
              <ArmNotice tone="info">
                Изменения (adapt):{' '}
                {diff.map((d: any) => (typeof d === 'string' ? d : d.message || JSON.stringify(d))).join(' · ')}
              </ArmNotice>
            ) : null}
          </div>
        </div>
      ) : null}

      {!selected ? (
        <>
          <div className="av2-card av2-card-tight">
            <div className="av2-row" style={{ marginBottom: 8 }}>
              <input
                className="av2-input"
                style={{ flex: '1 1 220px' }}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Поиск: hook, axle, 8 недель…"
                aria-label="Поиск готовых программ"
              />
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
            <div className="av2-row" role="group" aria-label="Дисциплина">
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
                  className="av2-chip"
                  aria-pressed={disc === id}
                  onClick={() => setDisc(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="av2-row" role="group" aria-label="Цель" style={{ marginTop: 8 }}>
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
                  className="av2-chip"
                  aria-pressed={goal === id}
                  onClick={() => setGoal(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="av2-row" role="group" aria-label="Уровень" style={{ marginTop: 8 }}>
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
                  className="av2-chip"
                  aria-pressed={level === id}
                  onClick={() => setLevel(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="av2-row" role="group" aria-label="Длина" style={{ marginTop: 8 }}>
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
                  className="av2-chip"
                  aria-pressed={weeksKey === id}
                  onClick={() => setWeeksKey(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="av2-row" role="group" aria-label="Оборудование" style={{ marginTop: 8 }}>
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
                  className="av2-chip"
                  aria-pressed={equip === id}
                  onClick={() => setEquip(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="av2-sub" style={{ marginTop: 8 }}>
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
                        ['Дисциплина', (p: ArmReadyProgram) => ARM_DISCIPLINE_LABEL[p.discipline]],
                        ['Уровни', (p: ArmReadyProgram) => p.levels.map(levelLabel).join(', ')],
                        ['Цели', (p: ArmReadyProgram) => p.goals.map((g) => ARM_GOAL_LABEL[g] || g).join(', ')],
                        ['Оборудование', (p: ArmReadyProgram) => p.equipmentProfiles.join(', ')],
                        ['Имплементы', (p: ArmReadyProgram) => p.implements.join(', ') || '—'],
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
            list.map((p) => {
              const compat = compatById[p.id];
              return (
                <div key={p.id} className="av2-card" data-arm="v2-program-card">
                  <div className="av2-row av2-row-between">
                    <div style={{ minWidth: 0 }}>
                      <h3 className="av2-card-title" style={{ marginBottom: 4 }}>
                        {p.title}
                      </h3>
                      <div className="av2-row">
                        <ArmBadge tone="info">{ARM_DISCIPLINE_LABEL[p.discipline]}</ArmBadge>
                        <ArmBadge>
                          {p.weeks} нед · {p.daysPerWeek} дн
                        </ArmBadge>
                        <ArmBadge>{p.levels.map(levelLabel).join('/')}</ArmBadge>
                        {p.goals.slice(0, 2).map((g) => (
                          <ArmBadge key={g}>{ARM_GOAL_LABEL[g] || g}</ArmBadge>
                        ))}
                        {compat ? (
                          <span data-arm="v2-compat-badge">
                            <ArmBadge tone="ok">★ {compat.score}</ArmBadge>
                          </span>
                        ) : null}
                      </div>
                      {compat && compat.reasons.length ? (
                        <p className="av2-sub" data-arm="v2-compat-reasons" style={{ marginBottom: 0 }}>
                          Совпадение: {compat.reasons.join(' · ')}
                        </p>
                      ) : null}
                      <p className="av2-sub">{p.description}</p>
                    </div>
                    <div className="av2-actions">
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
                        className="av2-chip"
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
                </div>
              );
            })
          )}
        </>
      ) : null}
    </div>
  );
}

/** ExerciseLabProSubstitute.tsx — объединённый Шаг 3: ПРО-анализ + Замена без дублей.
 *  Считает groupExercises один раз, переиспользует для обоих блоков.
 *  selectedId → подсвечивает выбранное упражнение в таблице.
 */
import React, { useMemo, useState } from 'react';
import { getSubstitutes } from '../../../core/exercise-catalog';
import {
  EXERCISE_LAB_CATALOG,
  canLabReplace,
  getLabExerciseById,
  getLabSubstitutes,
  isArmOnlyLabExercise,
} from '../../../core/exercise-catalog-lab';
import type { Exercise } from '../../../core/types';
import { assessSafety } from '../../../engines/movement-engines';
import { forceVector, lengthenedPartials } from '../../../engines/pro/exercise-prescription.engine';
import { PopupSelect } from '../SRCBBScreen_parts/TrainingPopups';
import {
  ACCENT,
  DIM,
  CARD,
  GROUPS,
  GROUP_RU,
  GROUP_ICON,
  SUBREGION_DEFS,
  calcTechniqueScore,
  getRiskColor,
  broadGroupOf,
} from './ExerciseLabShared';
import { getLabResistanceProfile, groupSubregionCoverage } from '../../../engines/lab-exercise-profile.engine';
import { rankSubstitutesByDelta } from '../../../engines/lab-exercise-correction.engine';
import { readLabAthleteCtx, readLabPlanBundle, diagnoseLabWithPlan, useLabRefresh } from './lab-athlete-ctx';

const DIRECT_SUB_REASON = 'Прямая замена из каталога';

/**
 * Явные canReplace-связи FULL-каталога для `subEx`: и прямые (`subEx.canReplace`),
 * и обратные (`cand.canReplace` содержит `subEx.id`). Каждый кандидат проходит
 * `canReplace(subEx.id, cand.id)` — учитывает substitutionGroup и cannotReplace-запреты.
 */
function explicitCatalogReplacements(subEx: Exercise): Exercise[] {
  const out: Exercise[] = [];
  const seen = new Set<string>([subEx.id]);
  const add = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    if (!canLabReplace(subEx.id, id)) return;
    const r = getLabExerciseById(id);
    if (r) out.push(r);
  };
  for (const id of subEx.canReplace ?? []) add(id);
  for (const e of EXERCISE_LAB_CATALOG) {
    if (e.id !== subEx.id && e.canReplace?.includes(subEx.id)) add(e.id);
  }
  return out;
}

const ProSubstituteTab: React.FC<{ selectedId?: string | null }> = ({ selectedId }) => {
  const [proGroup, setProGroup] = useState('chest');
  const [subExId, setSubExId] = useState<string>(selectedId || '');
  // синхронизация если выбрано в шаге 1/2
  React.useEffect(() => {
    if (selectedId) {
      const ex = getLabExerciseById(selectedId);
      if (ex) {
        setProGroup(broadGroupOf(ex.group));
        setSubExId(selectedId);
      }
    }
  }, [selectedId]);

  // Epic F: профиль сопротивления из данных (Epic A), травмы — из профиля атлета.
  const labTick = useLabRefresh();
  const labCtx = useMemo(() => {
    try {
      return readLabAthleteCtx();
    } catch {
      return null;
    }
  }, [proGroup, subExId, labTick]);
  const labBundle = useMemo(() => {
    try {
      return labCtx ? readLabPlanBundle(labCtx) : null;
    } catch {
      return null;
    }
  }, [labCtx, proGroup, subExId, labTick]);

  const groupExercises = useMemo(
    () =>
      EXERCISE_LAB_CATALOG.filter((e) => broadGroupOf(e.group) === proGroup)
        .map((ex) => {
          const lab = getLabResistanceProfile({ id: ex.id, name: ex.name });
          const injuries = (labCtx?.injuries || [])
            .map((x) => (typeof x === 'string' ? x : String(x?.muscle || '')).toLowerCase())
            .filter(Boolean);
          return {
            exercise: ex,
            rp: lab,
            fv: forceVector(ex.group, ex.type, ex.name),
            score: calcTechniqueScore(ex),
            safety: assessSafety(ex.id, injuries, calcTechniqueScore(ex).total / 100),
            lp: lengthenedPartials(ex.group),
          };
        })
        .sort((a, b) => (b.rp.sfr ?? 0) - (a.rp.sfr ?? 0)),
    [proGroup, labCtx],
  );

  const fvDist = useMemo(() => {
    const map: Record<string, number> = {};
    groupExercises.forEach((g) => {
      map[g.fv] = (map[g.fv] || 0) + 1;
    });
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [groupExercises]);

  // Добивка-2 п.1+7: диагнозы строк с план-контекстом, мемо (не при каждом рендере).
  const dxScores = useMemo(() => {
    const m = new Map<string, number>();
    if (!labCtx) return m;
    for (const g of groupExercises.slice(0, 20)) {
      try {
        m.set(
          g.exercise.id,
          diagnoseLabWithPlan(labBundle, labCtx, { id: g.exercise.id, name: g.exercise.name, group: proGroup }).d.score,
        );
      } catch {}
    }
    return m;
  }, [groupExercises, labCtx, labBundle, proGroup]);

  const stretchLeaders = useMemo(
    () => groupExercises.filter((g) => g.rp.profile === 'lengthened').slice(0, 5),
    [groupExercises],
  );
  const synergyPairs = useMemo(() => {
    const pairs: Array<{ a: string; b: string; type: string; reason: string }> = [];
    const seen = new Set<string>();
    const antagonistMap: Record<string, string[]> = {
      horizontal_push: ['horizontal_pull'],
      horizontal_pull: ['horizontal_push'],
      vertical_push: ['vertical_pull'],
      vertical_pull: ['vertical_push'],
      knee_dominant: ['hip_dominant'],
      hip_dominant: ['knee_dominant'],
      core_anti: [],
      other: [],
    };
    groupExercises.forEach((a) => {
      groupExercises.forEach((b) => {
        if (a.exercise.id === b.exercise.id) return;
        const key = [a.exercise.id, b.exercise.id].sort().join('|');
        if (seen.has(key)) return;
        const agn = antagonistMap[a.fv] || [];
        if (agn.includes(b.fv)) {
          seen.add(key);
          pairs.push({
            a: a.exercise.name,
            b: b.exercise.name,
            type: 'антагонист',
            reason: `${a.fv} ↔ ${b.fv} — суперсет`,
          });
        } else if (a.fv === b.fv && a.rp.profile !== b.rp.profile) {
          seen.add(key);
          pairs.push({
            a: a.exercise.name,
            b: b.exercise.name,
            type: 'вариация',
            reason: `${a.fv}, ${a.rp.profile} vs ${b.rp.profile}`,
          });
        }
      });
    });
    return pairs.slice(0, 8);
  }, [groupExercises]);

  // Epic F: честное покрытие — матчинг по bio+имя+целевая (Epic A), а не по короткой строке.
  const regionalCoverage = useMemo(() => {
    const cov = groupSubregionCoverage(
      proGroup,
      groupExercises.map((g) => ({ id: g.exercise.id, name: g.exercise.name })),
    );
    const nameOf = (id: string) => (SUBREGION_DEFS[proGroup] || []).find((r) => r.id === id)?.name || id;
    return { covered: cov.covered.map(nameOf), uncovered: cov.uncovered.map(nameOf), total: cov.total };
  }, [proGroup, groupExercises]);

  // — Замена —
  const subEx = useMemo(() => getLabExerciseById(subExId), [subExId]);
  const subs = useMemo(() => {
    if (!subEx) return [];
    const sub = isArmOnlyLabExercise(subEx) ? getLabSubstitutes(subEx.id) : getSubstitutes(subEx.id);
    const opts: Array<{ id: string; name: string; reason: string }> = [];
    const seen = new Set<string>([subEx.id]);
    const push = (id: string, name: string, reason: string) => {
      if (seen.has(id)) return;
      seen.add(id);
      opts.push({ id, name, reason });
    };
    if (sub) {
      for (const s of sub.substitutes) {
        if (!canLabReplace(subEx.id, s.id)) continue;
        const r = getLabExerciseById(s.id);
        push(s.id, r?.name || s.id, s.reason);
      }
    }
    // P2: явные canReplace-связи записей FULL/ARM-каталога (TA/SS-дополнения, другие группы).
    for (const r of explicitCatalogReplacements(subEx)) push(r.id, r.name, DIRECT_SUB_REASON);
    if (opts.length === 0) {
      EXERCISE_LAB_CATALOG.filter(
        (c) =>
          broadGroupOf(c.group) === broadGroupOf(subEx.group) && c.id !== subEx.id && canLabReplace(subEx.id, c.id),
      )
        .slice(0, 8)
        .forEach((c) => push(c.id, c.name, 'Альтернатива той же группы'));
    }
    return opts;
  }, [subEx]);
  const forbidden = useMemo(() => {
    if (!subEx) return [];
    const out: Array<{ id: string; name: string; reason: string }> = [];
    const seen = new Set<string>([subEx.id]);
    const push = (id: string, reason: string) => {
      if (seen.has(id)) return;
      seen.add(id);
      const fex = getLabExerciseById(id);
      out.push({ id, name: fex?.name || id, reason });
    };
    const raw = (isArmOnlyLabExercise(subEx) ? getLabSubstitutes(subEx.id) : getSubstitutes(subEx.id))?.forbidden ?? [];
    for (const f of raw) push(f.id, f.reason);
    // cannotReplace записей FULL/ARM — явный запрет (в т.ч. у TA/SS-дополнений).
    for (const id of subEx.cannotReplace ?? []) push(id, 'Запрещено для этого упражнения');
    return out;
  }, [subEx]);

  const subExList = useMemo(() => {
    if (!subEx) return [];
    const list: Exercise[] = [];
    const seen = new Set<string>();
    const push = (e: Exercise) => {
      if (seen.has(e.id)) return;
      seen.add(e.id);
      list.push(e);
    };
    for (const e of EXERCISE_LAB_CATALOG) {
      if (broadGroupOf(e.group) === broadGroupOf(subEx.group)) push(e);
    }
    // P2: явные canReplace-кандидаты FULL (могут быть из другой группы) — после базового порядка.
    for (const e of explicitCatalogReplacements(subEx)) push(e);
    push(subEx);
    return list;
  }, [subEx]);

  // Добивка 3: ранжир допустимых замен по Δ на плане (рост SFR → снижение усталости).
  const rankedSubs = useMemo(() => {
    if (!subEx) return [];
    try {
      return rankSubstitutesByDelta(labBundle?.plan ?? null, subEx.id, subs);
    } catch {
      return subs.map((s) => ({
        ...s,
        sfrDelta: null as number | null,
        fatigueDelta: null as number | null,
        deltaSummary: null as string | null,
      }));
    }
  }, [subEx, subs, labBundle]);
  // Добивка-2 п.3: «Все в группе» — разрешённые первыми по Δ, остальные в порядке каталога.
  const groupRanked = useMemo(() => {
    if (!subEx) return { order: subExList, deltas: new Map<string, string | null>() };
    try {
      const ok = subExList.filter((e) => e.id !== subEx.id && canLabReplace(subEx.id, e.id));
      const ranked = rankSubstitutesByDelta(
        labBundle?.plan ?? null,
        subEx.id,
        ok.map((e) => ({ id: e.id, name: e.name, reason: '' })),
      );
      const deltas = new Map<string, string | null>(ranked.map((r) => [r.id, r.deltaSummary]));
      const rest = subExList.filter((e) => e.id === subEx.id || !canLabReplace(subEx.id, e.id));
      const byId = new Map(subExList.map((e) => [e.id, e]));
      const ordered = [...ranked.map((r) => byId.get(r.id)!).filter(Boolean), ...rest];
      return { order: ordered, deltas };
    } catch {
      return { order: subExList, deltas: new Map<string, string | null>() };
    }
  }, [subEx, subExList, labBundle]);

  return (
    <div className="train-exlabsub" style={{ maxWidth: 720, margin: '0 auto', color: '#fff' }}>
      <div
        style={{
          padding: 8,
          borderRadius: 8,
          background: 'rgba(255,255,255,0.02)',
          border: '1px solid rgba(255,255,255,0.04)',
          marginBottom: 8,
          fontSize: 10,
          color: DIM,
          lineHeight: 1.4,
        }}
      >
        <b style={{ color: '#fff' }}>Как читать графики Шага 3:</b> Force-векторы — направление нагрузки (гориз./верт.
        жим/тяга, колено/доминант). Stretch-лидеры — где пик в растянутой фазе (лучше для роста). Подрегионы — какие
        части мышцы покрыты упражнениями группы. Синергия — пары для суперсетов (антагонисты). Замена — зелёные
        `canReplace` безопасны, жёлтые проверить, красные запрещены. Таблица — свод всех упр. группы с
        профилем/техникой/безопасностью.
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
        <PopupSelect
          label="Группа (ПРО)"
          value={proGroup}
          options={GROUPS.filter((g) => g !== 'all').map((g) => ({
            id: g,
            label: `${GROUP_ICON[g] || ''} ${GROUP_RU[g]}`,
          }))}
          onChange={(v) => setProGroup(v)}
        />
        <PopupSelect
          label="Упражнение для замены"
          value={subExId}
          options={EXERCISE_LAB_CATALOG.filter((e) => broadGroupOf(e.group) === proGroup).map((e) => ({
            id: e.id,
            label: e.name,
          }))}
          hint="Выберите"
          onChange={(v) => setSubExId(v)}
        />
      </div>
      {selectedId && (
        <div style={{ fontSize: 10, color: DIM, marginBottom: 8 }}>
          Выбрано в Шаге 1: <b style={{ color: ACCENT }}>{getLabExerciseById(selectedId)?.name}</b> — синхронизировано.
        </div>
      )}

      {/* ПРО */}
      <div style={{ ...CARD, marginBottom: 10, border: '1px solid rgba(168,85,247,0.18)' }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#a855f7', marginBottom: 6 }}>
          📐 Force-векторы · {GROUP_RU[proGroup]}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {fvDist.map(([fv, count]) => (
            <div
              key={fv}
              style={{
                padding: '6px 10px',
                borderRadius: 8,
                background: 'rgba(168,85,247,0.08)',
                border: '1px solid rgba(168,85,247,0.15)',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: 10, color: '#c084fc' }}>{fv.replace(/_/g, ' ')}</div>
              <div style={{ fontSize: 18, fontWeight: 800, color: '#c084fc' }}>{count}</div>
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
        <div style={{ ...CARD, border: '1px solid rgba(34,197,94,0.18)' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#22c55e', marginBottom: 4 }}>🏆 Stretch-лидеры</div>
          {stretchLeaders.length ? (
            stretchLeaders.map((g, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, padding: '2px 0' }}>
                <span>
                  #{i + 1} {g.exercise.name}
                </span>
                <span style={{ color: '#22c55e' }}>
                  {g.rp.profile === 'lengthened' ? 'lengthened' : g.rp.profile}
                  {g.rp.source === 'estimated' ? '~' : ''}
                </span>
              </div>
            ))
          ) : (
            <div style={{ fontSize: 10, color: DIM }}>Нет stretch-mediated</div>
          )}
        </div>
        <div style={{ ...CARD, border: '1px solid rgba(251,146,60,0.18)' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#fb923c', marginBottom: 4 }}>🔗 Синергия (топ)</div>
          {synergyPairs.length ? (
            synergyPairs.slice(0, 4).map((p, i) => (
              <div key={i} style={{ fontSize: 10, padding: '2px 0', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                <b style={{ color: '#fff' }}>
                  {p.a} + {p.b}
                </b>
                <div style={{ color: DIM }}>{p.type}</div>
              </div>
            ))
          ) : (
            <div style={{ fontSize: 10, color: DIM }}>Нет пар</div>
          )}
        </div>
      </div>

      <div style={{ ...CARD, marginBottom: 10, border: '1px solid rgba(59,130,246,0.18)' }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: '#60a5fa', marginBottom: 4 }}>
          📍 Подрегионы: {regionalCoverage.covered.length}/{regionalCoverage.total}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
          {regionalCoverage.covered.map((r) => (
            <span
              key={r}
              style={{
                padding: '2px 6px',
                borderRadius: 10,
                fontSize: 10,
                background: 'rgba(34,197,94,0.1)',
                color: '#22c55e',
              }}
            >
              {r}
            </span>
          ))}{' '}
          {regionalCoverage.uncovered.map((r) => (
            <span
              key={r}
              style={{
                padding: '2px 6px',
                borderRadius: 10,
                fontSize: 10,
                background: 'rgba(239,68,68,0.08)',
                color: '#ef4444',
              }}
            >
              {r}
            </span>
          ))}
        </div>
      </div>

      {/* Таблица (+ колонка диагноза по контексту атлета) */}
      <div style={{ ...CARD, marginBottom: 12, border: '1px solid rgba(255,255,255,0.06)' }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: DIM, marginBottom: 6 }}>
          📋 Таблица {GROUP_RU[proGroup]} — {groupExercises.length} упр.
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '2fr 1fr 1fr 1fr 1fr',
            gap: 4,
            fontSize: 10,
            color: DIM,
            borderBottom: '1px solid rgba(255,255,255,0.06)',
            paddingBottom: 4,
          }}
        >
          <span>Упражнение</span>
          <span style={{ textAlign: 'center' }}>Профиль</span>
          <span style={{ textAlign: 'center' }}>Техника</span>
          <span style={{ textAlign: 'center' }}>Безоп.</span>
          <span style={{ textAlign: 'center' }}>Диагноз</span>
        </div>
        {groupExercises.slice(0, 20).map((g, i) => {
          const dxScore = dxScores.get(g.exercise.id) ?? null;
          const dxColor = dxScore == null ? DIM : dxScore >= 70 ? '#22c55e' : dxScore >= 45 ? '#f59e0b' : '#ef4444';
          return (
            <div
              key={i}
              style={{
                display: 'grid',
                gridTemplateColumns: '2fr 1fr 1fr 1fr 1fr',
                gap: 4,
                padding: '3px 0',
                fontSize: 10,
                borderBottom: '1px solid rgba(255,255,255,0.02)',
                background: g.exercise.id === selectedId ? 'rgba(0,230,138,0.06)' : 'transparent',
              }}
            >
              <span
                style={{
                  fontWeight: g.exercise.id === selectedId ? 700 : 400,
                  color: g.exercise.id === selectedId ? ACCENT : '#fff',
                }}
              >
                {g.exercise.name}
              </span>
              <span style={{ textAlign: 'center', color: g.rp.profile === 'lengthened' ? '#22c55e' : '#60a5fa' }}>
                SFR {g.rp.sfr ?? '—'}
                {g.rp.source === 'estimated' ? '~' : ''}
              </span>
              <span style={{ textAlign: 'center', color: getRiskColor(g.score.level) }}>{g.score.total}</span>
              <span style={{ textAlign: 'center', color: getRiskColor(g.safety.level) }}>{g.safety.score}</span>
              <span style={{ textAlign: 'center', color: dxColor, fontWeight: 700 }}>{dxScore ?? '—'}</span>
            </div>
          );
        })}
      </div>

      {/* ЗАМЕНА */}
      <div style={{ borderTop: '2px solid rgba(168,85,247,0.2)', paddingTop: 10, marginTop: 12 }}>
        <div style={{ fontSize: 13, fontWeight: 800, color: '#c084fc', marginBottom: 6 }}>
          🔄 Замена упражнения {subEx ? `— ${subEx.name}` : '(выберите выше)'}
        </div>
        {!subEx ? (
          <div style={{ fontSize: 11, color: DIM, textAlign: 'center', padding: 12 }}>
            Выберите упражнение — покажу допустимые/запретные замены без дублирования расчётов.
          </div>
        ) : (
          <>
            <div style={{ fontSize: 11, fontWeight: 700, color: ACCENT, marginBottom: 4 }}>
              ✅ Допустимые ({rankedSubs.length})
            </div>
            {rankedSubs.length ? (
              rankedSubs.map((o) => (
                <div
                  key={o.id}
                  style={{
                    padding: 8,
                    borderRadius: 8,
                    background: 'rgba(255,255,255,0.03)',
                    border: '1px solid rgba(255,255,255,0.06)',
                    borderLeft: '3px solid rgba(0,230,138,0.4)',
                    marginBottom: 4,
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 700 }}>{o.name}</div>
                  <div style={{ fontSize: 10, color: DIM }}>{o.reason}</div>
                  {o.deltaSummary && (
                    <div style={{ fontSize: 10, color: '#60a5fa', marginTop: 2 }}>Δ на плане: {o.deltaSummary}</div>
                  )}
                </div>
              ))
            ) : (
              <div style={{ fontSize: 10, color: DIM }}>Нет явных — ниже все из группы</div>
            )}
            {forbidden.length > 0 && (
              <>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#ef4444', margin: '8px 0 4px' }}>
                  🚫 Запретные ({forbidden.length})
                </div>
                {forbidden.map((f, i) => (
                  <div
                    key={i}
                    style={{
                      padding: 6,
                      borderRadius: 8,
                      background: 'rgba(239,68,68,0.05)',
                      border: '1px solid rgba(239,68,68,0.15)',
                      marginBottom: 4,
                    }}
                  >
                    <div style={{ fontSize: 10, fontWeight: 700, color: '#fca5a5' }}>{f.name}</div>
                    <div style={{ fontSize: 10, color: DIM }}>{f.reason}</div>
                  </div>
                ))}
              </>
            )}
            <div style={{ fontSize: 11, fontWeight: 700, color: '#60a5fa', margin: '8px 0 4px' }}>
              📋 Все в группе {subExList.length - 1} шт
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              {groupRanked.order
                .filter((e) => e.id !== subEx.id)
                .slice(0, 10)
                .map((e) => {
                  const ok = canLabReplace(subEx.id, e.id);
                  const delta = groupRanked.deltas.get(e.id);
                  return (
                    <div
                      key={e.id}
                      style={{
                        padding: '6px 8px',
                        borderRadius: 6,
                        fontSize: 10,
                        background: ok ? 'rgba(34,197,94,0.04)' : 'rgba(245,158,11,0.04)',
                        border: `1px solid ${ok ? 'rgba(34,197,94,0.15)' : 'rgba(245,158,11,0.15)'}`,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>{e.name}</span>
                        <span style={{ color: ok ? '#22c55e' : '#f59e0b', fontWeight: 700 }}>{ok ? '✅' : '⚠️'}</span>
                      </div>
                      {delta && <div style={{ color: '#60a5fa', marginTop: 2 }}>Δ на плане: {delta}</div>}
                    </div>
                  );
                })}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
export default ProSubstituteTab;

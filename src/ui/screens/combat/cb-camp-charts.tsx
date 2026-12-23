/**
 * cb-camp-charts.tsx — E6 «графики лагеря».
 *
 * Данные приходят из combat-graphs (чистая функция), здесь только SVG.
 * Все ряды нормированы движком, поэтому подписи — это факт плана, а не
 * пересчёт на глаз.
 */
import React, { useEffect, useId, useMemo, useState } from 'react';
import { SectionCard, Highlight } from './CombatUI';
import { buildCampSeries, buildAcwrSeries, buildWeightSeries, polylinePoints } from '../../../engines/combat/combat-graphs';
import type { CombatPlan } from '../../../engines/combat/combat.types';
import { loadWeighIns, COMBAT_WIGHINS_KEY } from '../../../engines/combat/combat-measurements.engine';
import { loadDiaryLogsCB } from '../../../engines/combat/combat-diary.engine';
import { ruCount, RU_SETS, RU_WEEKS, RU_MEASUREMENTS, RU_POINTS } from '../../../engines/ru-plural';

const W = 320, H = 96, PAD = 6;

const Series: React.FC<{
  label: string;
  values: number[];
  max: number;
  unit: string;
  color: string;
  points: { deload: boolean; taper: boolean }[];
  fmt?: (v: number) => string;
  /** data-chart-хук; по умолчанию — подпись ряда. */
  id?: string;
  /** Нижняя граница шкалы: вес не рисуем от нуля, иначе линия почти плоская. */
  min?: number;
  /** Единица счёта в aria-label; по умолчанию — недели. */
  countText?: string;
}> = ({ label, values, max, unit, color, points, fmt, id, min, countText }) => {
  const gid = `g${useId().replace(/:/g, '')}`;
  const base = typeof min === 'number' && Number.isFinite(min) ? min : 0;
  const pts = polylinePoints(values.map((v) => v - base), max - base, W, H, PAD);
  const path = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const area = pts.length ? `${path} L${pts[pts.length - 1].x.toFixed(1)} ${H - PAD} L${pts[0].x.toFixed(1)} ${H - PAD} Z` : '';
  const f = fmt || ((v: number) => (max >= 1000 ? `${Math.round(v / 1000)}к` : String(Math.round(v))));
  const count = countText || ruCount(values.length, RU_WEEKS);
  return (
    <div data-cb="chart" data-chart={id || label} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <div style={{ fontSize: 10.5, color: 'var(--text, #f8fafc)', display: 'flex', justifyContent: 'space-between' }}>
        <Highlight color={color}>{label}</Highlight>
        <span style={{ fontVariantNumeric: 'tabular-nums' }}>пик {f(max)} {unit}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" role="img" aria-label={`${label}: максимум ${f(max)} ${unit}, ${count}`}>
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.35" />
            <stop offset="100%" stopColor={color} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {points.map((p, i) => {
          const x = PAD + (values.length > 1 ? (i * (W - PAD * 2)) / (values.length - 1) : 0);
          return p.deload ? <rect key={`d${i}`} x={x - 2} y={PAD} width={4} height={H - PAD * 2} fill="var(--warning, #ffa502)" opacity="0.22" />
            : p.taper ? <rect key={`t${i}`} x={x - 2} y={PAD} width={4} height={H - PAD * 2} fill="var(--info, #1e90ff)" opacity="0.2" /> : null;
        })}
        {area && <path d={area} fill={`url(#${gid})`} />}
        {path && <path d={path} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
        {pts.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r="2" fill={color} />)}
      </svg>
    </div>
  );
};

/** Для рядов без делод/тапер-недель (вес, ACWR) подсветка недель не применима. */
const NO_MARKERS: { deload: boolean; taper: boolean }[] = [];

/**
 * Дневные AU из записей дневника: канон sRPE × минуты (useCombatWizard).
 * Запись без `load`/`sRPE`+`durationMin` НЕ даёт нулевую нагрузку — она просто
 * не считается, иначе ACWR получал бы выдуманные «дни отдыха».
 */
function aggregateDailyLoad(rows: any[]): { date: string; load: number }[] {
  const byDate = new Map<string, number>();
  for (const e of rows || []) {
    const date = String(e?.date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const load = Number(e?.load);
    const rpe = Number(e?.sRPE ?? e?.rpe);
    const dur = Number(e?.durationMin);
    const au =
      Number.isFinite(load) && load > 0
        ? load
        : Number.isFinite(rpe) && rpe > 0 && Number.isFinite(dur) && dur > 0
          ? rpe * dur
          : 0;
    if (au > 0) byDate.set(date, (byDate.get(date) ?? 0) + au);
  }
  return [...byDate.entries()].map(([date, load]) => ({ date, load })).sort((a, b) => a.date.localeCompare(b.date));
}

export const CbCampCharts: React.FC<{ plan: CombatPlan }> = ({ plan }) => {
  const s = buildCampSeries(plan);
  const [revision, setRevision] = useState(0);

  // Журналы лежат в localStorage вне React-дерева: карточка замеров пишет их
  // сама, поэтому график подхватывает запись по событиям (конструктор шлёт
  // he-combat-updated), а не ждёт смены плана. storage — кросс-вкладка.
  useEffect(() => {
    const bump = () => setRevision((v) => v + 1);
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === COMBAT_WIGHINS_KEY || e.key === 'he_srpe_sessions') bump();
    };
    window.addEventListener('he-combat-updated', bump);
    window.addEventListener('he-combat-weighin', bump);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('he-combat-updated', bump);
      window.removeEventListener('he-combat-weighin', bump);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // E6.1/E8.1: вес и дневная нагрузка лежат в localStorage, поэтому читаем их
  // здесь. Ошибка стора не должна ронять уже построенные графики плана.
  const extra = useMemo(() => {
    try {
      const weighins = loadWeighIns().map((w) => ({ date: w.date, kg: w.weightKg }));
      // sRPE-журнал — канонический источник AU; loadDiaryLogsCB — фолбэк для
      // легаси-логов, где session-level sRPE сохранился в плоских записях.
      let srpeRows: any[] = [];
      try {
        const raw = JSON.parse(localStorage.getItem('he_srpe_sessions') || '[]');
        if (Array.isArray(raw)) srpeRows = raw;
      } catch { /* no-op */ }
      const srpeDaily = aggregateDailyLoad(srpeRows);
      const daily = srpeDaily.length ? srpeDaily : aggregateDailyLoad(loadDiaryLogsCB());
      // Цель — лимит выбранной категории (конечное число > 30 кг), а не
      // производная от «текущий вес − сгонка»: подменять цель нельзя.
      const limit = Number((plan.inputSnapshot as any)?.weightClassLimitKg);
      const targetKg = Number.isFinite(limit) && limit > 30 ? limit : null;
      return { weight: buildWeightSeries(weighins, { targetKg }), targetKg, acwr: buildAcwrSeries(daily) };
    } catch {
      return { weight: buildWeightSeries([]), targetKg: null, acwr: [] };
    }
  }, [plan, revision]);

  if (!s.points.length) return null;
  const weightValues = extra.weight.points.map((p) => p.kg);
  const acwrValues = extra.acwr.map((p) => p.ratio);
  const showWeight = weightValues.length >= 2;
  const showAcwr = acwrValues.length >= 7;
  return (
    <SectionCard icon="📈" title="Динамика лагеря" subtitle={`пик нед. ${s.peakWeek} · среднее ${ruCount(Math.round(s.avgSets), RU_SETS)} · деload ${s.deloadWeeks} · тапер ${s.taperWeeks}`} accent>
      <div className="cb-camp-charts" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <Series label="Сеты/нед" values={s.points.map(p => p.sets)} max={s.maxSets} unit="сетов" color="var(--accent-purple, #a78bfa)" points={s.points} />
        <Series label="Тоннаж/нед" values={s.points.map(p => p.tonnage)} max={s.maxTonnage} unit="кг" color="var(--success, #2ed573)" points={s.points} />
        <Series label="Интенсивность" values={s.points.map(p => p.intensity)} max={Math.max(0.01, ...s.points.map(p => p.intensity))} unit="" color="var(--info, #1e90ff)" points={s.points} fmt={(v) => `${Math.round(v * 100)}%`} />
        {showWeight && (
          <>
            <Series
              id="Вес"
              label="Вес, кг"
              values={weightValues}
              max={Math.max(...weightValues)}
              min={Math.min(...weightValues)}
              unit="кг"
              color="var(--accent-pink, #f472b6)"
              points={NO_MARKERS}
              fmt={(v) => v.toFixed(1)}
              countText={ruCount(weightValues.length, RU_MEASUREMENTS)}
            />
            <div data-cb="chart-note" style={{ fontSize: 10, color: 'var(--text, #f8fafc)', opacity: 0.8 }}>
              {extra.weight.note}
            </div>
            {extra.targetKg !== null && (
              <div data-cb="weight-eta" style={{ fontSize: 10, color: 'var(--text, #f8fafc)', opacity: 0.8 }}>
                {extra.weight.etaToTargetDays !== null
                  ? `До цели ${extra.targetKg} кг ≈ ${extra.weight.etaToTargetDays} дн.`
                  : `До цели ${extra.targetKg} кг: темп не позволяет прогноз (нужно ≥3 замеров и снижение).`}
              </div>
            )}
          </>
        )}
        {showAcwr && (
          <Series
            id="ACWR"
            label="ACWR 7/28"
            values={acwrValues}
            max={Math.max(0.01, ...acwrValues)}
            unit=""
            color="var(--accent-cyan, #38bdf8)"
            points={NO_MARKERS}
            fmt={(v) => v.toFixed(2)}
            countText={ruCount(acwrValues.length, RU_POINTS)}
          />
        )}
        {showAcwr && (() => {
          const last = extra.acwr[extra.acwr.length - 1];
          const col =
            last.zone === 'dangerous' ? '#ff4757' : last.zone === 'caution' ? '#ffa502' : last.zone === 'undertrained' ? '#38bdf8' : '#2ed573';
          return (
            <div data-cb="acwr-zone" style={{ fontSize: 10.5, color: 'var(--text, #f8fafc)' }}>
              <Highlight color={col}>зона {last.zone}</Highlight> · последний {last.ratio.toFixed(2)} · ориентир, не прогноз травмы
            </div>
          );
        })()}
        <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <span><Highlight color="var(--warning, #ffa502)">▮</Highlight> деload</span>
          <span><Highlight color="var(--info, #1e90ff)">▮</Highlight> тапер</span>
          <span>размах объёма <Highlight>{s.volumeRange}</Highlight> сетов</span>
        </div>
      </div>
    </SectionCard>
  );
};

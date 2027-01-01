import React, { useEffect, useState, useMemo } from 'react';
import {
  type EnrichedEntry,
  type TimeSlot,
  type SubstanceTiming,
  TIMING_SLOTS,
  CATEGORY_TIMING,
  buildBioavailabilityCatalog,
} from './SupportBioavailabilityData';
import { timingHintsFor } from '../../../engines/support-hub-timing.engine';
import { migratedGet, migratedSet } from '../../../engines/support-hub-evidence.engine';
import { isTimingZoneSubstance } from '../../../engines/support-hub-aas.engine';
import { aasTimingFor, fmtHalfLife, AAS_TIMING_DISCLAIMER } from '../../../engines/support-hub-aas-timing.engine';
import {
  buildPlasmaTimeline,
  listPlasmaSubstances,
  plasmaSummaryText,
  PLASMA_DISCLAIMER,
  PLASMA_LIMITS,
  type PlasmaSubstance,
  type PlasmaTimeline,
} from '../../../engines/studios/plasma-timeline.engine';
import { PHARMA_DB, getPharmaDetail } from '../../../core/pharma-database';
import { SUPPORT_CATALOG_DATA } from '../../../data/support-database';
import { S } from './SupportShared';
import { useCalcT } from '../support-calc-i18n';

// ─── Build enriched catalog ───
// P5/P8: единый каталог — делегируем buildBioavailabilityCatalog (дедуп id, один источник truth).
// Локальный тройной билд удалён осознанно (дрейфовал от канона).
function buildCatalog(): EnrichedEntry[] {
  return buildBioavailabilityCatalog();
}

// ─── Plasma timeline (полувыведение) ───
const PLASMA_INPUT_STYLE: React.CSSProperties = {
  width: '100%',
  minHeight: 44,
  padding: '8px 10px',
  borderRadius: 10,
  border: '1px solid var(--border)',
  background: 'var(--bg-primary)',
  color: 'var(--text-light)',
  fontSize: 13,
  boxSizing: 'border-box',
};

const PLASMA_FIELD_STYLE: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  flex: '1 1 120px',
  minWidth: 0,
};

const PLASMA_FIELD_LABEL_STYLE: React.CSSProperties = {
  fontSize: 10,
  fontWeight: 700,
  color: 'var(--text-dim)',
};

const PLASMA_CHART_W = 320;
const PLASMA_CHART_H = 176;

const PlasmaChart: React.FC<{ timeline: PlasmaTimeline; substanceName: string }> = ({ timeline, substanceName }) => {
  const padL = 36;
  const padR = 12;
  const padT = 12;
  const padB = 26;
  const plotW = PLASMA_CHART_W - padL - padR;
  const plotH = PLASMA_CHART_H - padT - padB;
  const lastPoint = timeline.points[timeline.points.length - 1];
  const duration = lastPoint && lastPoint.tHours > 0 ? lastPoint.tHours : 1;
  const maxLevel = timeline.peakLevel > 0 ? timeline.peakLevel : 1;
  const yMax = maxLevel * 1.08;
  const xOf = (t: number): number => padL + (Math.min(Math.max(t, 0), duration) / duration) * plotW;
  const yOf = (level: number): number => padT + plotH - (Math.min(Math.max(level, 0), yMax) / yMax) * plotH;
  const linePath = timeline.points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(p.tHours).toFixed(2)} ${yOf(p.level).toFixed(2)}`)
    .join(' ');
  const steadyInWindow = timeline.steadyStateHours > 0 && timeline.steadyStateHours <= duration;
  const yTicks = [0, maxLevel / 2, maxLevel];
  const xTicks = [0, duration / 2, duration];
  const fmtTick = (v: number): string => (v >= 10 ? String(Math.round(v)) : v.toFixed(2));
  const fmtHoursTick = (v: number): string => `${Math.round(v * 10) / 10} ч`;
  const aria = `График относительной концентрации: ${substanceName}; пик ${timeline.peakLevel.toFixed(2)} отн. ед. через ${Math.round(timeline.peakAtHours * 10) / 10} ч; равновесие около ${Math.round(timeline.steadyStateHours * 10) / 10} ч`;

  return (
    <svg
      data-plasma-svg
      data-points={timeline.points.length}
      role="img"
      aria-label={aria}
      viewBox={`0 0 ${PLASMA_CHART_W} ${PLASMA_CHART_H}`}
      style={{ width: '100%', height: 'auto', display: 'block', maxWidth: '100%' }}
    >
      <title>{substanceName}</title>
      {yTicks.map((tick) => (
        <g key={`y-${tick}`}>
          <line
            x1={padL}
            y1={yOf(tick)}
            x2={PLASMA_CHART_W - padR}
            y2={yOf(tick)}
            stroke="var(--border)"
            strokeWidth={0.6}
          />
          <text x={padL - 4} y={yOf(tick) + 3} textAnchor="end" fontSize={10} fill="var(--text-dim)">
            {fmtTick(tick)}
          </text>
        </g>
      ))}
      {xTicks.map((tick) => (
        <g key={`x-${tick}`}>
          <line x1={xOf(tick)} y1={padT} x2={xOf(tick)} y2={padT + plotH} stroke="var(--border)" strokeWidth={0.6} />
          <text
            x={xOf(tick)}
            y={PLASMA_CHART_H - 8}
            textAnchor={tick === 0 ? 'start' : tick === duration ? 'end' : 'middle'}
            fontSize={10}
            fill="var(--text-dim)"
          >
            {fmtHoursTick(tick)}
          </text>
        </g>
      ))}
      {steadyInWindow && (
        <g>
          <line
            x1={xOf(timeline.steadyStateHours)}
            y1={padT}
            x2={xOf(timeline.steadyStateHours)}
            y2={padT + plotH}
            stroke="var(--info)"
            strokeWidth={1}
            strokeDasharray="3 3"
          />
          <text
            x={xOf(timeline.steadyStateHours) - 3}
            y={padT + 9}
            textAnchor="end"
            fontSize={10}
            fill="var(--info)"
            data-plasma-steady
          >
            5·T½
          </text>
        </g>
      )}
      {timeline.doses.map((doseAt, idx) => (
        <line
          key={`dose-${idx}`}
          data-plasma-dose={doseAt}
          x1={xOf(doseAt)}
          y1={padT + plotH}
          x2={xOf(doseAt)}
          y2={padT + plotH + 4}
          stroke="var(--info)"
          strokeWidth={1.4}
        />
      ))}
      <path
        d={linePath}
        data-plasma-line
        fill="none"
        stroke="var(--accent)"
        strokeWidth={1.8}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle data-plasma-peak cx={xOf(timeline.peakAtHours)} cy={yOf(timeline.peakLevel)} r={3} fill="var(--accent)" />
      <circle data-plasma-trough cx={xOf(duration)} cy={yOf(timeline.troughLevel)} r={2.5} fill="var(--warning)" />
    </svg>
  );
};

const PlasmaTimelineSection: React.FC = () => {
  const { t, tf } = useCalcT();
  const [substances] = useState<PlasmaSubstance[]>(() => listPlasmaSubstances());
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [intervalText, setIntervalText] = useState('');
  const [dosesText, setDosesText] = useState('');
  const [durationText, setDurationText] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return substances;
    return substances.filter((s) => s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q));
  }, [substances, search]);

  const selected = useMemo(() => substances.find((s) => s.id === selectedId) ?? null, [substances, selectedId]);

  const pick = (sub: PlasmaSubstance) => {
    setSelectedId(sub.id);
    const clamped = Math.min(
      PLASMA_LIMITS.intervalHours.max,
      Math.max(PLASMA_LIMITS.intervalHours.min, sub.halfLifeHours),
    );
    setIntervalText(String(Math.round(clamped * 100) / 100));
    setDosesText('');
    setDurationText('');
  };

  const result = useMemo((): { timeline: PlasmaTimeline | null; error: string | null } => {
    if (!selected) return { timeline: null, error: null };
    const intervalRaw = intervalText.trim().replace(',', '.');
    const intervalNum = Number(intervalRaw);
    if (!intervalRaw || !Number.isFinite(intervalNum) || intervalNum <= 0) {
      return { timeline: null, error: 'Интервал между дозами: укажите число от 0.25 до 720 ч.' };
    }
    let doses: number | undefined;
    const dosesRaw = dosesText.trim().replace(',', '.');
    if (dosesRaw) {
      const n = Number(dosesRaw);
      if (!Number.isFinite(n) || n <= 0) {
        return { timeline: null, error: 'Число доз: укажите целое число от 1 до 60.' };
      }
      doses = n;
    }
    let durationHours: number | undefined;
    const durationRaw = durationText.trim().replace(',', '.');
    if (durationRaw) {
      const d = Number(durationRaw);
      if (!Number.isFinite(d) || d <= 0) {
        return { timeline: null, error: 'Длительность: укажите число от 1 до 1680 ч.' };
      }
      durationHours = d;
    }
    try {
      // Диапазоны (T½ 0.25–720 ч, интервал 0.25–720 ч, дозы 1–60, длительность 1–1680 ч)
      // применяет движок; при выходе за границы он ставит пометку в note → UI показывает предупреждение.
      const timeline = buildPlasmaTimeline({
        halfLifeHours: selected.halfLifeHours,
        intervalHours: intervalNum,
        ...(doses !== undefined ? { doses } : {}),
        ...(durationHours !== undefined ? { durationHours } : {}),
      });
      return { timeline, error: null };
    } catch (err) {
      return {
        timeline: null,
        error: err instanceof Error ? err.message : 'Не удалось построить график.',
      };
    }
  }, [selected, intervalText, dosesText, durationText]);

  const timeline = result.timeline;

  return (
    <section data-plasma-timeline style={{ ...S.card, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div>
        <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--accent)' }}>
          {t('Плазма: таймлайн полувыведения')}
        </div>
        <div style={{ fontSize: 10, color: 'var(--text-dim)', lineHeight: 1.45, marginTop: 2 }}>
          {t(
            'Относительная концентрация по формуле полувыведения (T½ из данных проекта). Только математика: без дозировок и рекомендаций.',
          )}
        </div>
      </div>
      {substances.length === 0 ? (
        <div role="status" data-plasma-empty style={{ fontSize: 11, color: 'var(--text-dim)', lineHeight: 1.45 }}>
          {t('В данных проекта нет веществ с периодом полувыведения — график недоступен.')}
        </div>
      ) : (
        <>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('Поиск вещества (тестостерон, метандиенон...)')}
            aria-label={t('Поиск вещества для графика')}
            data-plasma-input="search"
            style={PLASMA_INPUT_STYLE}
          />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 168, overflowY: 'auto' }}>
            {filtered.map((sub) => {
              const active = sub.id === selectedId;
              return (
                <button
                  key={sub.id}
                  type="button"
                  data-plasma-chip={sub.id}
                  aria-pressed={active}
                  onClick={() => pick(sub)}
                  style={{
                    minHeight: 44,
                    padding: '0 12px',
                    borderRadius: 10,
                    border: active ? '1px solid var(--accent)' : '1px solid var(--border)',
                    background: active ? 'var(--accent)' : 'var(--surface-2)',
                    color: active ? 'var(--accent-contrast)' : 'var(--text-light)',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {sub.name}
                </button>
              );
            })}
            {filtered.length === 0 && (
              <div style={{ fontSize: 11, color: 'var(--text-dim)', padding: '4px 0' }}>{t('Ничего не найдено.')}</div>
            )}
          </div>
          {!selected && (
            <div style={{ fontSize: 11, color: 'var(--text-dim)', lineHeight: 1.45 }}>
              {t('Выберите вещество — график построится автоматически.')}
            </div>
          )}
          {selected && (
            <>
              <div data-plasma-selected style={{ fontSize: 11, color: 'var(--text-light)', lineHeight: 1.5 }}>
                <b>{selected.name}</b> · {t('T½')} {fmtHalfLife(selected.halfLifeHours)} ({selected.halfLifeHours}{' '}
                {t('ч')})
                <div style={{ fontSize: 10, color: 'var(--text-dim)', marginTop: 2 }}>
                  {tf('Источник: {x}', { x: selected.source })}
                </div>
                {selected.halfLifeHours > PLASMA_LIMITS.halfLifeHours.max && (
                  <div style={{ fontSize: 10, color: 'var(--warning)', marginTop: 2 }}>
                    {tf('Для графика T½ ограничен сверху: {x} ч (клэмп).', {
                      x: PLASMA_LIMITS.halfLifeHours.max,
                    })}
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <label style={PLASMA_FIELD_STYLE}>
                  <span style={PLASMA_FIELD_LABEL_STYLE}>{t('Интервал, ч')}</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    data-plasma-input="interval"
                    aria-label={t('Интервал между дозами, часы')}
                    value={intervalText}
                    onChange={(e) => setIntervalText(e.target.value)}
                    style={PLASMA_INPUT_STYLE}
                  />
                </label>
                <label style={PLASMA_FIELD_STYLE}>
                  <span style={PLASMA_FIELD_LABEL_STYLE}>{t('Число доз')}</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    data-plasma-input="doses"
                    aria-label={t('Число доз, 1–60')}
                    placeholder={t('авто')}
                    value={dosesText}
                    onChange={(e) => setDosesText(e.target.value)}
                    style={PLASMA_INPUT_STYLE}
                  />
                </label>
                <label style={PLASMA_FIELD_STYLE}>
                  <span style={PLASMA_FIELD_LABEL_STYLE}>{t('Длительность, ч')}</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    data-plasma-input="duration"
                    aria-label={t('Длительность окна, часы')}
                    placeholder={t('авто')}
                    value={durationText}
                    onChange={(e) => setDurationText(e.target.value)}
                    style={PLASMA_INPUT_STYLE}
                  />
                </label>
              </div>
              {result.error && (
                <div role="alert" data-plasma-error style={{ fontSize: 11, color: 'var(--danger)', lineHeight: 1.45 }}>
                  {result.error}
                </div>
              )}
              {timeline && (
                <>
                  <PlasmaChart timeline={timeline} substanceName={selected.name} />
                  <div data-plasma-summary style={{ fontSize: 11, color: 'var(--text-light)', lineHeight: 1.5 }}>
                    {plasmaSummaryText(timeline)}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {[
                      `${t('Пик')}: ${timeline.peakLevel.toFixed(2)} · ${Math.round(timeline.peakAtHours * 10) / 10} ${t('ч')}`,
                      `${t('Спад')}: ${timeline.troughLevel.toFixed(2)}`,
                      `${t('Равновесие')}: ≈ ${Math.round(timeline.steadyStateHours * 10) / 10} ${t('ч')} (5·T½)`,
                      `${t('Пик/спад')}: ${Number.isFinite(timeline.cmaxCminRatio) ? timeline.cmaxCminRatio.toFixed(2) : '∞'}`,
                      `${t('Доз в окне')}: ${timeline.doses.length}`,
                    ].map((label) => (
                      <span
                        key={label}
                        data-plasma-stat
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: 'var(--text-light)',
                          background: 'var(--surface-2)',
                          border: '1px solid var(--border)',
                          borderRadius: 8,
                          padding: '4px 8px',
                        }}
                      >
                        {label}
                      </span>
                    ))}
                  </div>
                  {timeline.note.includes('границ') && (
                    <div style={{ fontSize: 10, color: 'var(--warning)', lineHeight: 1.4 }}>
                      {t(
                        'Часть параметров приведена к допустимым границам: T½ 0.25–720 ч, интервал 0.25–720 ч, доз 1–60, длительность 1–1680 ч.',
                      )}
                    </div>
                  )}
                  <div
                    data-plasma-disclaimer
                    role="note"
                    style={{
                      fontSize: 10,
                      color: 'var(--text-dim)',
                      lineHeight: 1.45,
                      borderTop: '1px solid var(--border)',
                      paddingTop: 6,
                    }}
                  >
                    {PLASMA_DISCLAIMER}
                  </div>
                </>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
};

// ─── Timing component ───
export const SupportTimingPlanner: React.FC = () => {
  const { t, tf } = useCalcT();
  const [selectedSubs, setSelectedSubs] = useState<string[]>(() => {
    try {
      const parsed: unknown = JSON.parse(
        migratedGet(localStorage, 'he_bio_timing_subs_v1', 'he_bio_timing_subs') || '[]',
      );
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
  const [timingSearch, setTimingSearch] = useState('');
  const [copied, setCopied] = useState(false);

  const catalog = useMemo(() => buildCatalog(), []);

  const toggleSub = (id: string) => {
    const next = selectedSubs.includes(id) ? selectedSubs.filter((x) => x !== id) : [...selectedSubs, id];
    setSelectedSubs(next);
    migratedSet(localStorage, 'he_bio_timing_subs_v1', JSON.stringify(next));
  };

  // AAS-зона: отдельный список, в общее расписание не попадает (не смешиваем)
  const [showAas, setShowAas] = useState(false);
  const [aasSearch, setAasSearch] = useState('');
  const [aasIds, setAasIds] = useState<string[]>(() => {
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem('he_bio_timing_aas_v1') || '[]');
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string').slice(0, 6) : [];
    } catch {
      return [];
    }
  });
  const toggleAas = (id: string) => {
    const next = aasIds.includes(id) ? aasIds.filter((x) => x !== id) : [...aasIds, id].slice(0, 6);
    setAasIds(next);
    try {
      localStorage.setItem('he_bio_timing_aas_v1', JSON.stringify(next));
    } catch {
      /* quota */
    }
  };
  // P2-12: сохранённые id могли исчезнуть из каталога — счётчик «Выбрано: N»
  // не должен расходиться с расписанием.
  useEffect(() => {
    const valid = new Set(catalog.map((e) => e.id));
    setSelectedSubs((prev) => {
      const next = prev.filter((id) => valid.has(id));
      if (next.length === prev.length) return prev;
      migratedSet(localStorage, 'he_bio_timing_subs_v1', JSON.stringify(next));
      return next;
    });
    setAasIds((prev) => {
      const next = prev.filter((id) => valid.has(id));
      if (next.length === prev.length) return prev;
      try {
        localStorage.setItem('he_bio_timing_aas_v1', JSON.stringify(next));
      } catch {
        /* quota */
      }
      return next;
    });
  }, [catalog]);
  // AAS-зона: ААС из любого источника (фарма-БД + записи каталога вроде 'testosterone')
  const aasEntries = useMemo(
    () => catalog.filter((e) => isTimingZoneSubstance(e.category, e.nameRu, e.nameEn).isAAS),
    [catalog],
  );

  // Миграция legacy: ААС, выбранные до гейта, переезжают из общего расписания в AAS-зону
  const migratedAasRef = React.useRef(false);
  React.useEffect(() => {
    if (migratedAasRef.current) return;
    migratedAasRef.current = true;
    try {
      const byId = new Map(catalog.map((e) => [e.id, e] as const));
      const stay: string[] = [];
      const move: string[] = [];
      for (const sid of selectedSubs) {
        const e = byId.get(sid);
        if (e && isTimingZoneSubstance(e.category, e.nameRu, e.nameEn).isAAS) move.push(sid);
        else stay.push(sid);
      }
      if (move.length === 0) return;
      const mergedAas = [...aasIds, ...move.filter((id) => !aasIds.includes(id))].slice(0, 6);
      setSelectedSubs(stay);
      setAasIds(mergedAas);
      migratedSet(localStorage, 'he_bio_timing_subs_v1', JSON.stringify(stay));
      try {
        localStorage.setItem('he_bio_timing_aas_v1', JSON.stringify(mergedAas));
      } catch {
        /* quota */
      }
    } catch {
      /* noop */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const CATEGORY_PRIORITY: Record<string, number> = {
    enzyme: 1,
    fibrinolytic: 1,
    mucolytic: 1,
    proteolytic: 1,
    hemorheologic: 1,
    anticoagulant: 1,
    dopamine: 2,
    peptide: 2,
    gh_secretagogue: 2,
    sleep: 1,
    herb_sedative: 3,
    serotonin: 3,
    herb_adaptogen: 4,
    adaptogen: 4,
    stress: 4,
    b_vitamins: 5,
    energy: 5,
    thyroid: 5,
    nootropic: 5,
    mineral_fe: 6,
    mineral_zn: 6,
    mineral_se: 6,
    mineral: 6,
    mineral_ca: 6,
    mineral_mg: 6,
    iron: 6,
    electrolyte: 6,
    probiotic: 4,
    gi: 4,
    gut: 4,
    detox: 5,
    digestion: 5,
    hepatoprotector: 8,
    liver: 8,
    bile: 8,
    choleretic: 8,
    bile_acid: 8,
    cardioprotector: 9,
    cardio: 9,
    bp: 9,
    heart_rate: 9,
    ace_inhibitor: 9,
    antihypertensive: 9,
    omega: 10,
    omega3: 10,
    amino: 11,
    amino_acid: 11,
    protein: 11,
    anabolic: 11,
    antioxidant: 12,
    mitochondrial: 12,
    anti_aging: 12,
    antioxidant_fat: 12,
    antioxidant_am: 12,
    vitamin: 13,
    bone: 13,
    joint: 13,
    coagulation: 13,
    vitamin_der: 13,
    vitamin_a_d: 13,
    antiinflammatory: 14,
    antiagg: 14,
    hypocholesterolemic: 14,
    lipid_low: 14,
    cholesterol: 14,
    methylation: 15,
    metabolic: 15,
    recovery: 16,
    immunomodulator: 17,
    immune: 17,
    neuro: 18,
    neuroprotector: 18,
    anxiolytic: 18,
    renal: 19,
    nephroprotector: 19,
    endocrine: 20,
    hormonal: 20,
    aromatase_inhibitor: 20,
    androgen: 20,
    aas_derivative: 20,
    pharma: 20,
    skin: 21,
    beauty: 21,
    collagen: 21,
    flavonoid: 22,
    polyphenol: 22,
    venotonic: 22,
    glucosinolate: 22,
    herbal: 22,
    herb: 22,
    creatine: 30,
  };

  const NAME_TIMING_OVERRIDES: { pattern: RegExp; key: keyof typeof CATEGORY_TIMING }[] = [
    { pattern: /серра|serra|серрапептаз|serrapeptas/, key: 'enzyme' },
    { pattern: /натто|natto|наттокиназ|nattokinas/, key: 'fibrinolytic' },
    { pattern: /лумбро|lumbro|люмброкиназ|lumbrokina/, key: 'fibrinolytic' },
    { pattern: /бромелайн|bromelain/, key: 'enzyme' },
    { pattern: /папаин|papain/, key: 'enzyme' },
    { pattern: /tudca|тудц|урсодез|ursodez/, key: 'bile_acid' },
    { pattern: /таурин|taurin/, key: 'amino' },
    { pattern: /кальц|calcium|ca_/, key: 'mineral_ca' },
    { pattern: /магн|magnesium/, key: 'mineral_mg' },
    { pattern: /цинк|zinc/, key: 'mineral_zn' },
    { pattern: /желез|iron|fe_/, key: 'mineral_fe' },
    { pattern: /селен|selen/, key: 'mineral_se' },
    { pattern: /d3|вит.*d|vit.*d/, key: 'fat_soluble' },
    { pattern: /coq10|убихин|ubiquin/, key: 'antioxidant_fat' },
    { pattern: /куркум|curcum/, key: 'antioxidant_fat' },
    { pattern: /омега|omega/, key: 'omega3_any' },
    { pattern: /b12|b-12|фолат|folat|b6|b2|b1/, key: 'b_vitamins' },
    { pattern: /ашваганд|ashwagan|валерьян|valerian|мелатон/, key: 'herb_sedative' },
    { pattern: /родиол|rhodiol|женьшен|ginseng|элеутеро/, key: 'herb_adaptogen' },
    { pattern: /5-htp|гидрокситриптофан|x5htp/, key: 'sleep' },
    { pattern: /креатин|creatin/, key: 'creatine' },
    { pattern: /коллаген|collagen/, key: 'collagen' },
    { pattern: /(про|pro)(био|bio)/, key: 'probiotic' },
    { pattern: /глутатион|glutathione/, key: 'antioxidant_am' },
    { pattern: /nac\b/, key: 'antioxidant_am' },
    { pattern: /ала|ala\b/, key: 'antioxidant_am' },
  ];

  const assignedSlots = useMemo(() => {
    const slots: Record<TimeSlot, { entry: EnrichedEntry; reason: string }[]> = {
      morning_empty: [],
      morning_food: [],
      noon_food: [],
      afternoon_empty: [],
      evening_food: [],
      night_empty: [],
    };
    selectedSubs.forEach((sid) => {
      const entry = catalog.find((e) => e.id === sid);
      if (!entry) return;
      const n = entry.nameRu.toLowerCase();

      for (const ov of NAME_TIMING_OVERRIDES) {
        if (n.match(ov.pattern) && CATEGORY_TIMING[ov.key]) {
          slots[CATEGORY_TIMING[ov.key].slot].push({ entry, reason: CATEGORY_TIMING[ov.key].reason });
          return;
        }
      }

      let bestTiming: SubstanceTiming | undefined;
      let bestPriority = 999;
      for (const cat of entry.category) {
        const catLower = cat.toLowerCase();
        const direct = CATEGORY_TIMING[catLower];
        if (direct) {
          const prio = CATEGORY_PRIORITY[catLower] ?? 50;
          if (prio < bestPriority) {
            bestPriority = prio;
            bestTiming = direct;
          }
        }
      }

      if (!bestTiming) {
        const catJoined = entry.category.join(' ').toLowerCase();
        if (catJoined.includes('fat') || catJoined.includes('жирораствор')) bestTiming = CATEGORY_TIMING.fat_soluble;
        else if (catJoined.includes('amino') || catJoined.includes('аминокислот')) bestTiming = CATEGORY_TIMING.amino;
        else if (catJoined.includes('probiot')) bestTiming = CATEGORY_TIMING.probiotic;
        else bestTiming = CATEGORY_TIMING.default;
      }

      slots[bestTiming.slot].push({ entry, reason: bestTiming.reason });
    });
    return slots;
  }, [selectedSubs, catalog]);

  // Общий пикер: всё, кроме ААС — из ЛЮБОГО источника (ААС есть и в самом
  // каталоге, напр. id 'testosterone' с category ['pharma','hormonal']).
  const suppEntries = useMemo(
    () => catalog.filter((e) => !isTimingZoneSubstance(e.category, e.nameRu, e.nameEn).isAAS),
    [catalog],
  );

  return (
    <div className="sup-timing" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ ...S.card }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent)', marginBottom: 6 }}>
          {t('Тайминг-планировщик приёма БАД')}
        </div>
        <div style={{ fontSize: 9, color: 'var(--text-dim)', marginBottom: 6 }}>
          {t(
            'БАДы + фарма/пептиды (ААС — отдельно, не смешиваются). Система распределит по времени суток с учётом конкуренции.',
          )}
        </div>
        <input
          value={timingSearch}
          onChange={(e) => setTimingSearch(e.target.value)}
          placeholder={t('Поиск БАД...')}
          style={{
            width: '100%',
            padding: '6px 8px',
            borderRadius: 8,
            border: '1px solid var(--border)',
            background: 'var(--bg-primary)',
            color: 'var(--text-light)',
            fontSize: 10,
            marginBottom: 6,
          }}
        />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3, maxHeight: 150, overflowY: 'auto', marginBottom: 6 }}>
          {suppEntries
            .filter(
              (e) =>
                !selectedSubs.includes(e.id) &&
                (!timingSearch || e.nameRu.toLowerCase().includes(timingSearch.toLowerCase())),
            )
            .map((e) => (
              <div
                key={e.id}
                onClick={() => toggleSub(e.id)}
                style={{
                  padding: '3px 6px',
                  borderRadius: 5,
                  cursor: 'pointer',
                  fontSize: 9,
                  border: '1px solid var(--border)',
                  background: 'var(--bg-primary)',
                  color: 'var(--text-light)',
                  whiteSpace: 'nowrap',
                }}
              >
                + {e.nameRu}
              </div>
            ))}
        </div>
        {selectedSubs.length > 0 && (
          <div style={{ fontSize: 9, color: 'var(--text-dim)', marginBottom: 4 }}>
            {tf('Выбрано: {n}. Нажмите для удаления.', { n: selectedSubs.length })}
          </div>
        )}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
          {selectedSubs.map((sid) => {
            const e = catalog.find((x) => x.id === sid);
            return e ? (
              <div
                key={sid}
                onClick={() => toggleSub(sid)}
                style={{
                  padding: '3px 6px',
                  borderRadius: 5,
                  cursor: 'pointer',
                  fontSize: 9,
                  border: '1px solid #00e68a',
                  background: 'rgba(0,230,138,0.1)',
                  color: '#00e68a',
                }}
              >
                {' '}
                {e.nameRu}
              </div>
            ) : null;
          })}
        </div>
      </div>

      {selectedSubs.length > 0 && (
        <div style={{ ...S.card }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#00e68a' }}>{t('Расписание приёма')}</div>
            <button
              data-sup-io="copy-plan"
              onClick={() => {
                let text = `${t('РАСПИСАНИЕ ПРИЁМА БАД')}\n\n`;
                TIMING_SLOTS.forEach((ts) => {
                  const items = assignedSlots[ts.key];
                  if (items.length === 0) return;
                  text += ts.label + ' (' + ts.time + '):\n';
                  items.forEach((item) => {
                    text += '  \u2022 ' + item.entry.nameRu + ' \u2014 ' + item.reason + '\n';
                  });
                  text += '\n';
                });
                const done = () => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                };
                try {
                  const p = navigator.clipboard.writeText(text);
                  if (p && typeof (p as Promise<void>).then === 'function') (p as Promise<void>).then(done, done);
                  else done();
                } catch {
                  done();
                }
              }}
              style={{
                padding: '10px 12px',
                borderRadius: 12,
                fontSize: 12,
                minHeight: 44,
                fontWeight: 700,
                cursor: 'pointer',
                border: copied ? '1px solid rgba(0,230,138,0.5)' : '1px solid rgba(0,230,138,0.3)',
                background: copied ? 'rgba(0,230,138,0.18)' : 'rgba(0,230,138,0.08)',
                color: '#00e68a',
                flexShrink: 0,
              }}
            >
              {copied ? t('✓ Скопировано') : t('Копировать план')}
            </button>
          </div>
          {TIMING_SLOTS.map((ts) => {
            const items = assignedSlots[ts.key];
            if (items.length === 0) return null;
            return (
              <div
                key={ts.key}
                style={{
                  marginBottom: 8,
                  padding: '6px 8px',
                  borderRadius: 6,
                  background: 'rgba(0,230,138,0.03)',
                  border: '1px solid rgba(0,230,138,0.08)',
                }}
              >
                <div style={{ fontSize: 9, fontWeight: 700, color: '#00e68a', marginBottom: 3 }}>
                  {ts.label} ({ts.time})
                </div>
                {items.map((item, i) => (
                  <div
                    key={i}
                    style={{
                      fontSize: 9,
                      color: 'var(--text-dim)',
                      padding: '2px 0',
                      borderBottom: i < items.length - 1 ? '1px solid rgba(255,255,255,0.03)' : 'none',
                    }}
                  >
                    <b style={{ color: 'var(--text-light)' }}>{item.entry.nameRu}</b> {'\u00B7'} {item.reason}
                  </div>
                ))}
              </div>
            );
          })}
          {TIMING_SLOTS.every((ts) => assignedSlots[ts.key].length === 0) && (
            <div style={{ fontSize: 9, color: 'var(--text-dim)', textAlign: 'center', padding: 12 }}>
              {t('Выберите БАДы для составления расписания')}
            </div>
          )}
        </div>
      )}

      {selectedSubs.length >= 2 &&
        (() => {
          const selectedEntries = selectedSubs
            .map((sid) => catalog.find((e) => e.id === sid))
            .filter(Boolean) as EnrichedEntry[];
          const mineralEntries = selectedEntries.filter((e) => e.competitors.length > 0);
          if (mineralEntries.length === 0) return null;
          return (
            <div style={{ ...S.cardPink }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: '#f44336', marginBottom: 4 }}>
                {t('Предупреждения о конкуренции')}
              </div>
              {mineralEntries.map((e) => (
                <div key={e.id} style={{ fontSize: 9, color: 'var(--text-dim)', marginBottom: 3 }}>
                  <b style={{ color: 'var(--text-light)' }}>{e.nameRu}</b>:{' '}
                  {e.competitors.map((c) => c.withLabel).join(', ')}
                </div>
              ))}
            </div>
          );
        })()}

      {/* P5: канон тайминга — утро/вечер, разносы, связки (аддитивно) */}
      {selectedSubs.length > 0 &&
        (() => {
          const hints = selectedSubs
            .map((sid) => catalog.find((e) => e.id === sid))
            .filter(Boolean)
            .flatMap((e) =>
              timingHintsFor((e as EnrichedEntry).nameRu, (e as EnrichedEntry).category).map((r) => ({
                name: (e as EnrichedEntry).nameRu,
                ...r,
              })),
            );
          const uniq = hints.filter((h, i, a) => a.findIndex((x) => x.id + x.name === h.id + h.name) === i);
          if (uniq.length === 0) return null;
          return (
            <div style={{ ...S.card, border: '1px solid rgba(0,230,138,0.2)', background: 'rgba(0,230,138,0.04)' }}>
              <div style={{ fontSize: 10, fontWeight: 800, color: '#00e68a', marginBottom: 4 }}>
                {tf('⏰ Канон тайминга ({n})', { n: uniq.length })}
              </div>
              {uniq.slice(0, 8).map((h, i) => (
                <div key={i} style={{ fontSize: 9, color: 'var(--text-dim)', lineHeight: 1.45, marginBottom: 3 }}>
                  <b style={{ color: 'var(--text-light)' }}>
                    {h.name} · {h.label}:
                  </b>{' '}
                  {h.detail}
                </div>
              ))}
              <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', marginTop: 2 }}>
                {t('Источники: NIH ODS, GoodRx 2026, VitaminDB 2026. На один день эффект мал; на месяцы — значим.')}
              </div>
            </div>
          );
        })()}

      {/* AAS-тайминг: отдельная зона, в общее расписание не попадает */}
      <div
        data-aas="zone"
        style={{ ...S.card, border: '1px solid rgba(239,68,68,0.25)', background: 'rgba(239,68,68,0.04)' }}
      >
        <div
          onClick={() => setShowAas((v) => !v)}
          role="button"
          tabIndex={0}
          aria-expanded={showAas}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setShowAas((v) => !v);
            }
          }}
          style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', minHeight: 44 }}
        >
          <div style={{ fontSize: 10, fontWeight: 800, color: '#f87171', flex: 1 }}>
            {tf('💉 AAS-тайминг (отдельно{n})', { n: showAas ? '' : ` · ${aasEntries.length} преп.` })}
          </div>
          <span style={{ fontSize: 9, color: 'var(--text-dim)' }}>{showAas ? '▲' : '▼'}</span>
        </div>
        {showAas && (
          <div style={{ marginTop: 6 }}>
            <div style={{ fontSize: 9, color: '#f59e0b', lineHeight: 1.45, marginBottom: 6 }}>
              {AAS_TIMING_DISCLAIMER}
            </div>
            <input
              value={aasSearch}
              onChange={(e) => setAasSearch(e.target.value)}
              placeholder={t('Поиск ААС (тестостерон, трен...)...')}
              style={{
                width: '100%',
                padding: '6px 8px',
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'var(--bg-primary)',
                color: 'var(--text-light)',
                fontSize: 10,
                marginBottom: 6,
              }}
            />
            <div
              style={{ display: 'flex', flexWrap: 'wrap', gap: 3, maxHeight: 120, overflowY: 'auto', marginBottom: 6 }}
            >
              {aasEntries
                .filter(
                  (e) =>
                    !aasIds.includes(e.id) && (!aasSearch || e.nameRu.toLowerCase().includes(aasSearch.toLowerCase())),
                )
                .slice(0, 40)
                .map((e) => (
                  <div
                    key={e.id}
                    data-aas="chip"
                    onClick={() => toggleAas(e.id)}
                    style={{
                      padding: '3px 6px',
                      borderRadius: 5,
                      cursor: 'pointer',
                      fontSize: 9,
                      border: '1px solid var(--border)',
                      background: 'var(--bg-primary)',
                      color: 'var(--text-light)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    + {e.nameRu}
                  </div>
                ))}
            </div>
            {aasIds.length > 0 && (
              <div style={{ fontSize: 9, color: 'var(--text-dim)', marginBottom: 4 }}>
                {tf('Выбрано: {n} из 6. Нажмите для удаления.', { n: aasIds.length })}
              </div>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3, marginBottom: 6 }}>
              {aasIds.map((sid) => {
                const e = catalog.find((x) => x.id === sid);
                return e ? (
                  <div
                    key={sid}
                    onClick={() => toggleAas(sid)}
                    style={{
                      padding: '3px 6px',
                      borderRadius: 5,
                      cursor: 'pointer',
                      fontSize: 9,
                      border: '1px solid #f87171',
                      background: 'rgba(239,68,68,0.1)',
                      color: '#f87171',
                    }}
                  >
                    {e.nameRu}
                  </div>
                ) : null;
              })}
            </div>
            {aasIds.map((sid) => {
              const raw: any = (PHARMA_DB as any)[sid];
              const catRaw: any = (SUPPORT_CATALOG_DATA as any)[sid];
              const entry = catalog.find((x) => x.id === sid);
              if (!raw && !entry && !catRaw) return null;
              const det: any = raw ? getPharmaDetail(sid) || {} : {};
              const cls = raw?.class || entry?.category?.[1] || entry?.category?.[0] || '';
              const info = aasTimingFor({
                id: sid,
                name: raw?.name || entry?.nameRu || catRaw?.nameRu || sid,
                cls,
                tHalfHours: raw?.pk?.halfLifeHours ?? det?.pk?.halfLifeHours ?? null,
                dbFrequency:
                  det?.dosageRange?.frequency || raw?.dosageRange?.frequency || catRaw?.dosage?.timing || null,
                instructions: raw?.specialInstructions,
              });
              return (
                <div
                  key={sid}
                  data-aas="card"
                  style={{
                    marginBottom: 6,
                    padding: '6px 8px',
                    borderRadius: 6,
                    background: 'rgba(0,0,0,0.2)',
                    border: '1px solid rgba(239,68,68,0.12)',
                  }}
                >
                  <div style={{ fontSize: 9, fontWeight: 800, color: '#fff', marginBottom: 2 }}>{info.name}</div>
                  <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', marginBottom: 3 }}>
                    <span
                      style={{
                        fontSize: 9,
                        padding: '1px 5px',
                        borderRadius: 4,
                        background: 'rgba(239,68,68,0.12)',
                        color: '#f87171',
                      }}
                    >
                      {info.route === 'inject'
                        ? t('💉 инъекции')
                        : info.route === 'oral'
                          ? t('💊 орально')
                          : t('❓ путь?')}
                    </span>
                    <span
                      style={{
                        fontSize: 9,
                        padding: '1px 5px',
                        borderRadius: 4,
                        background: 'rgba(255,255,255,0.06)',
                        color: '#fff',
                      }}
                    >
                      T½ {info.halfLifeHours !== null ? fmtHalfLife(info.halfLifeHours) : t('— нет в БД')}
                    </span>
                    <span
                      style={{
                        fontSize: 9,
                        padding: '1px 5px',
                        borderRadius: 4,
                        background: 'rgba(0,230,138,0.1)',
                        color: '#00e68a',
                      }}
                    >
                      {info.suggested}
                    </span>
                  </div>
                  <div style={{ fontSize: 9, color: 'var(--text-dim)', lineHeight: 1.4 }}>{info.suggestedDetail}</div>
                  {info.dbFrequency && (
                    <div style={{ fontSize: 9, color: 'var(--text-dim)', marginTop: 2 }}>
                      {tf('В справочнике БД: {x}', { x: info.dbFrequency })}
                    </div>
                  )}
                  {info.splitNote && (
                    <div style={{ fontSize: 9, color: '#f59e0b', marginTop: 2 }}>{info.splitNote}</div>
                  )}
                  {info.instructions.slice(0, 2).map((t, i) => (
                    <div key={i} style={{ fontSize: 9, color: 'var(--text-dim)', marginTop: 1 }}>
                      • {t}
                    </div>
                  ))}
                  <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)', marginTop: 2 }}>
                    {t('🩸 LAB — таб «Синергия» → Мониторинг анализов.')}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Плазма/полувыведение: график относительной концентрации по T½ из данных проекта */}
      <PlasmaTimelineSection />
    </div>
  );
};

export default SupportTimingPlanner;

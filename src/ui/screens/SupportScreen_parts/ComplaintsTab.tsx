import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { L, LF, useLocale } from './support-diary-i18n';
import { SYMPTOM_DB } from '../../../engines/symptom-solver.data';
import { findSymptomById } from '../../../engines/symptom-solver.engine';
import type { SymptomEntry } from '../../../engines/symptom-solver.types';
import {
  getSymptomDiaryStats,
  getSymptomChartData,
  updateSymptomToday,
  getSymptomDiary,
  getTodayDiary,
} from '../../../engines/symptom-diary.engine';
import { computeSymptomSubstanceCorrelations } from '../../../engines/symptom-correlation.engine';
import { SUPPORT_CATALOG_DATA } from '../../../data/support-catalog-data';
import '../../../data/support-catalog-init';
import { printHtmlApk } from '../../../core/apk-share';
import { localIsoDate } from '../../../core/local-date';
import { loadDiaryEntries } from './support-diary-logic';
import { buildSymptomsReportHtml } from './support-report-html';

// ─── Метки категорий (ключи — id категорий SYMPTOM_DB) ───
const CATEGORY_LABELS: Record<string, string> = {
  neuro: '🧠 Нейро',
  cardio: '❤️ Сердце',
  gi: '🍽 ЖКТ',
  psych: '😔 Психика',
  oda: '🦴 ОДА',
  skin: '🩹 Кожа',
  hormonal: '⚖️ Гормоны',
  other: '📋 Прочее',
};

const PILL_BTN: React.CSSProperties = {
  padding: '10px 14px',
  borderRadius: 12,
  border: '1px solid var(--sd-border)',
  background: 'var(--sd-card-soft)',
  color: 'var(--sd-text)',
  cursor: 'pointer',
  fontSize: 12,
  fontWeight: 700,
  fontFamily: 'inherit',
  minHeight: 44,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
};

const GLASS_CARD: React.CSSProperties = {
  background: 'var(--sd-card)',
  borderRadius: 12,
  border: '1px solid var(--sd-border-soft)',
};

function substanceDisplayName(id: string): string {
  if (id.startsWith('custom_')) return id.slice('custom_'.length);
  const cat = SUPPORT_CATALOG_DATA[id];
  return cat?.nameRu || cat?.name || id;
}

function sevColorBg(s: number): string {
  if (s >= 7) return 'var(--sd-danger)';
  if (s >= 4) return 'var(--sd-warn)';
  if (s > 0) return 'var(--sd-green)';
  return 'var(--sd-card-hover)';
}

// ─── Компонент ───
export const ComplaintsTab: React.FC<{
  onOpenSolver?: () => void;
}> = ({ onOpenSolver }) => {
  const locale = useLocale();
  const [mode, setMode] = useState<'overview' | 'diary' | 'chart' | 'correlation'>('overview');
  const [diaryValues, setDiaryValues] = useState<Record<string, number>>({});
  const [refreshTick, setRefreshTick] = useState(0);
  const [mobile, setMobile] = useState(false);
  const [filterSymptom, setFilterSymptom] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const checkMobile = () => setMobile(window.innerWidth <= 480);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // Симптомы по категориям
  const categories = useMemo(() => {
    const cats = new Map<string, SymptomEntry[]>();
    SYMPTOM_DB.forEach((s) => {
      const cat = s.category || 'other';
      if (!cats.has(cat)) cats.set(cat, []);
      cats.get(cat)!.push(s);
    });
    return cats;
  }, []);

  const allSymptomsForDiary = useMemo(() => Array.from(categories.values()).flat(), [categories]);

  // Сегодняшние оценки из дневника (F: после перезагрузки прогресс был 0/N)
  useEffect(() => {
    const map: Record<string, number> = {};
    for (const e of getTodayDiary()) map[e.symptomId] = e.severity;
    setDiaryValues(map);
  }, [refreshTick]);

  const stats = useMemo(() => getSymptomDiaryStats(), [refreshTick]);
  const chartData = useMemo(
    () => ({
      d7: getSymptomChartData(7),
      d30: getSymptomChartData(30),
    }),
    [refreshTick],
  );

  // Прогноз тренда (линейная регрессия; описательная экстраполяция, не диагноз)
  const trendForecast = useMemo(() => {
    const values = chartData.d7.values;
    if (values.length < 3) return null;
    const n = values.length;
    const sumX = (n * (n - 1)) / 2;
    const sumY = values.reduce((a, b) => a + b, 0);
    const sumXY = values.reduce((sum, y, x) => sum + x * y, 0);
    const sumX2 = (n * (n - 1) * (2 * n - 1)) / 6;
    const denom = n * sumX2 - sumX * sumX;
    const slope = denom !== 0 ? (n * sumXY - sumX * sumY) / denom : 0;
    const forecast7 = Math.max(0, Math.min(10, values[n - 1] + slope * 7));
    return {
      slope,
      direction: slope > 0.1 ? 'up' : slope < -0.1 ? 'down' : 'stable',
      forecast7: Math.round(forecast7 * 10) / 10,
    };
  }, [chartData.d7.values]);

  // F-11: корреляции «симптом ↔ вещество» — честный point-biserial + t-test + Holm
  const correlation = useMemo(() => {
    const symptomDays = getSymptomDiary();
    if (symptomDays.length < 5) {
      return { rows: [], testedPairs: 0, minCount: 3, alpha: 0.05, notEnoughDays: true };
    }
    const supportEntries = loadDiaryEntries(
      typeof localStorage !== 'undefined' ? localStorage.getItem('he_support_diary') : null,
    );
    const result = computeSymptomSubstanceCorrelations({
      supportEntries,
      symptomDays: symptomDays.map((d) => ({
        date: String(d.date),
        entries: (d.entries || []).map((e) => ({ symptomId: e.symptomId, severity: Number(e.severity) || 0 })),
      })),
      symptoms: allSymptomsForDiary.slice(0, 15).map((s) => ({ id: s.id, name: s.symptom })),
      resolveSubstanceName: substanceDisplayName,
      alpha: 0.05,
      minCount: 3,
      minAbsR: 0.25,
    });
    return { ...result, notEnoughDays: false };
  }, [allSymptomsForDiary, refreshTick]);

  const totalSymptoms = allSymptomsForDiary.length;
  const diaryValuesCount = Object.keys(diaryValues).length;

  const handleRateSymptom = useCallback((symId: string, severity: number) => {
    updateSymptomToday(symId, severity);
    setDiaryValues((prev) => ({ ...prev, [symId]: severity }));
    setRefreshTick((t) => t + 1);
  }, []);

  // F-16: печать через общий HTML-каркас и printHtmlApk (APK: файл+Share)
  const handlePrintReport = useCallback(() => {
    const todayLabel = new Date().toLocaleDateString(locale === 'en' ? 'en-US' : 'ru-RU');
    const diaryEntries = getSymptomDiary();
    const html = buildSymptomsReportHtml({
      days: diaryEntries.map((d) => ({
        date: String(d.date),
        entries: (d.entries || []).map((v) => ({ symptomId: v.symptomId, severity: Number(v.severity) || 0 })),
      })),
      resolveName: (id) => findSymptomById(id)?.symptom || id,
      todayLabel,
      locale,
    });
    void printHtmlApk(
      html,
      `symptom-diary-${localIsoDate()}.html`,
      LF('Дневник симптомов: записей {n} · не медицинское заключение', { n: diaryEntries.length }),
    );
  }, [locale]);

  return (
    <div className="sup-complaints" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* ЗАГОЛОВОК */}
      <div style={{ ...GLASS_CARD, padding: 16 }}>
        <div
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}
        >
          <div>
            <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--sd-text-strong)', marginBottom: 4 }}>
              {L('📋 Сводка жалоб')}
            </div>
            <div style={{ fontSize: 12, lineHeight: 1.45, color: 'var(--sd-text)' }}>
              {L('Сегодня:')} {stats.activeSymptoms} {L('симптомов · Средняя тяжесть:')} {stats.todayScore}/10
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {onOpenSolver && (
              <button
                type="button"
                className="pill-btn"
                style={{
                  ...PILL_BTN,
                  background: 'var(--sd-info-soft)',
                  color: 'var(--sd-text)',
                  border: '1px solid var(--sd-info-border)',
                }}
                onClick={onOpenSolver}
              >
                {L('🔍 Решить симптом')}
              </button>
            )}
            <button
              type="button"
              className="pill-btn"
              style={{
                ...PILL_BTN,
                background: 'var(--sd-warn-soft)',
                color: 'var(--sd-text)',
                border: '1px solid var(--sd-warn-border)',
              }}
              onClick={handlePrintReport}
            >
              {L('🖨 Отчёт')}
            </button>
          </div>
        </div>
      </div>

      {/* РЕЖИМЫ */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {(['overview', 'diary', 'chart', 'correlation'] as const).map((m) => (
          <button
            key={m}
            type="button"
            className="pill-btn"
            aria-pressed={mode === m}
            style={{
              ...PILL_BTN,
              background: mode === m ? 'var(--sd-accent-solid)' : 'var(--sd-card-soft)',
              border: mode === m ? '1px solid var(--sd-accent)' : '1px solid var(--sd-border)',
              fontWeight: mode === m ? 800 : 600,
            }}
            onClick={() => setMode(m)}
          >
            {m === 'overview'
              ? L('📊 Обзор')
              : m === 'diary'
                ? L('📝 Дневник')
                : m === 'chart'
                  ? L('📈 График')
                  : L('🔗 Корреляции')}
          </button>
        ))}
      </div>

      {/* Режим: обзор */}
      {mode === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ ...GLASS_CARD, padding: 16 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--sd-text-strong)', marginBottom: 10 }}>
              {L('📊 Статистика')}
            </div>
            <div
              className="sd-complaints-stats"
              style={{ display: 'grid', gridTemplateColumns: mobile ? '1fr 1fr' : 'repeat(4, minmax(0, 1fr))', gap: 8 }}
            >
              {[
                { label: L('Активных'), value: stats.activeSymptoms, color: 'var(--sd-warn)' },
                { label: L('Средняя'), value: `${stats.todayScore}/10`, color: 'var(--sd-accent)' },
                { label: L('Улучшаются'), value: stats.improving, color: 'var(--sd-green)' },
                { label: L('Ухудшаются'), value: stats.worsening, color: 'var(--sd-danger)' },
              ].map((item, i) => (
                <div
                  key={i}
                  style={{
                    ...GLASS_CARD,
                    padding: 12,
                    textAlign: 'center',
                    minWidth: 0,
                    background: 'var(--sd-card-soft)',
                    border: '1px solid var(--sd-border-soft)',
                    borderLeft: `3px solid ${item.color}`,
                  }}
                >
                  <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--sd-text)', lineHeight: 1.15 }}>
                    {item.value}
                  </div>
                  <div style={{ fontSize: 10, fontWeight: 600, marginTop: 4 }}>{item.label}</div>
                </div>
              ))}
            </div>
          </div>

          {trendForecast && (
            <div style={{ ...GLASS_CARD, padding: 14 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--sd-text-strong)', marginBottom: 8 }}>
                {L('🔮 Прогноз на 7 дней')}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: '50%',
                    background:
                      trendForecast.direction === 'down'
                        ? 'var(--sd-accent-soft)'
                        : trendForecast.direction === 'up'
                          ? 'var(--sd-danger-soft)'
                          : 'var(--sd-warn-soft)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 24,
                  }}
                >
                  {trendForecast.direction === 'down' ? '📉' : trendForecast.direction === 'up' ? '📈' : '➡️'}
                </div>
                <div>
                  <div style={{ fontSize: 13, color: 'var(--sd-text-soft)', marginBottom: 4 }}>
                    {trendForecast.direction === 'down'
                      ? L('Тренд на улучшение')
                      : trendForecast.direction === 'up'
                        ? L('Тренд на ухудшение')
                        : L('Стабильное состояние')}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--sd-text-dim)' }}>
                    {L('Прогноз через 7 дней (линейная экстраполяция):')}{' '}
                    <span
                      style={{
                        color:
                          trendForecast.forecast7 <= 3
                            ? 'var(--sd-green)'
                            : trendForecast.forecast7 <= 6
                              ? 'var(--sd-warn)'
                              : 'var(--sd-danger)',
                        fontWeight: 600,
                      }}
                    >
                      {trendForecast.forecast7}/10
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Режим: дневник */}
      {mode === 'diary' && (
        <div style={{ ...GLASS_CARD, padding: 14 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--sd-text-strong)', marginBottom: 4 }}>
            {L('📝 Ежедневная оценка симптомов')}
          </div>
          <div style={{ fontSize: 12, color: 'var(--sd-text-dim)', marginBottom: 8 }}>
            {L('Оцените каждый симптом от 0 (нет) до 10 (максимум)')}
          </div>

          <input
            type="text"
            value={filterSymptom}
            onChange={(e) => setFilterSymptom(e.target.value)}
            placeholder={L('🔍 Поиск симптома…')}
            style={{
              width: '100%',
              padding: '10px 12px',
              borderRadius: 10,
              border: '1px solid var(--sd-border)',
              background: 'var(--sd-input-bg)',
              color: 'var(--sd-text-strong)',
              fontSize: 12,
              boxSizing: 'border-box',
              fontFamily: 'inherit',
              marginBottom: 10,
            }}
          />

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 80, height: 6, borderRadius: 3, background: 'var(--sd-track)' }}>
              <div
                style={{
                  height: '100%',
                  borderRadius: 3,
                  background: diaryValuesCount >= totalSymptoms ? 'var(--sd-accent)' : 'var(--sd-warn)',
                  width: `${totalSymptoms > 0 ? (diaryValuesCount / totalSymptoms) * 100 : 0}%`,
                  transition: 'width 0.3s',
                }}
              />
            </div>
            <span style={{ fontSize: 11, color: 'var(--sd-text-dim)', whiteSpace: 'nowrap' }}>
              {diaryValuesCount}/{totalSymptoms}
            </span>
            <button
              type="button"
              onClick={() => {
                // Сброс сегодняшних оценок до «0 — нет симптома»
                for (const id of Object.keys(diaryValues)) updateSymptomToday(id, 0);
                setDiaryValues({});
                setRefreshTick((t) => t + 1);
              }}
              style={{
                padding: '8px 12px',
                borderRadius: 8,
                border: '1px solid var(--sd-danger-border)',
                background: 'var(--sd-danger-soft)',
                color: 'var(--sd-danger)',
                fontWeight: 600,
                fontSize: 10,
                cursor: 'pointer',
                fontFamily: 'inherit',
                minHeight: 44,
              }}
            >
              {L('Сбросить')}
            </button>
          </div>

          {Array.from(categories.entries()).map(([cat, symptoms]) => {
            const filtered = filterSymptom
              ? symptoms.filter((s) => s.symptom.toLowerCase().includes(filterSymptom.toLowerCase()))
              : symptoms;
            if (filtered.length === 0) return null;
            return (
              <div key={cat} style={{ marginTop: 8 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--sd-text-soft)', marginBottom: 4 }}>
                  {L(CATEGORY_LABELS[cat] || cat)}
                  {filterSymptom ? ` (${filtered.length})` : ''}
                </div>
                {filtered.map((sym) => (
                  <SymptomRatingRow
                    key={sym.id}
                    symptom={sym}
                    value={diaryValues[sym.id] ?? 0}
                    onChange={(v) => handleRateSymptom(sym.id, v)}
                    mobile={mobile}
                  />
                ))}
              </div>
            );
          })}
        </div>
      )}

      {/* Режим: график */}
      {mode === 'chart' && (
        <>
          {chartData.d7.values.length === 0 ? (
            <div style={{ ...GLASS_CARD, padding: 24, textAlign: 'center', color: 'var(--sd-text-dim)' }}>
              {L('Нет данных для графика. Начните оценивать симптомы в дневнике.')}
            </div>
          ) : (
            <>
              <div style={{ ...GLASS_CARD, padding: 14 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--sd-text-strong)', marginBottom: 8 }}>
                  {L('📈 Динамика за 7 дней')}
                </div>
                <SimpleBarChart data={chartData.d7} />
              </div>
              {chartData.d30.values.length > 0 && (
                <div style={{ ...GLASS_CARD, padding: 14 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--sd-text-strong)', marginBottom: 8 }}>
                    {L('📈 Динамика за 30 дней')}
                  </div>
                  <SimpleBarChart data={chartData.d30} />
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* Режим: корреляции */}
      {mode === 'correlation' && (
        <div style={{ ...GLASS_CARD, padding: 14 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--sd-text-strong)', marginBottom: 8 }}>
            {L('🔗 Корреляции: симптомы vs вещества')}
          </div>
          <div style={{ fontSize: 12, color: 'var(--sd-text-dim)', marginBottom: 8 }}>
            {L(
              'Наблюдательная связь между приёмом вещества и тяжестью симптома (point-biserial r, t-тест, поправка Holm на множественные сравнения, α = 0.05, минимум 3 дня с приёмом и 3 без).',
            )}
          </div>
          <div
            data-sup="correlation-disclaimer"
            style={{
              fontSize: 10,
              color: 'var(--sd-text-dim)',
              marginBottom: 12,
              padding: '6px 8px',
              borderRadius: 8,
              border: '1px dashed var(--sd-border)',
            }}
          >
            {L(
              'Это не причина и не диагноз: малая выборка и самоотчёт. Обсудите любые связи с врачом; не меняйте приём препаратов самостоятельно.',
            )}
          </div>

          {correlation.notEnoughDays ? (
            <div style={{ padding: 20, textAlign: 'center', color: 'var(--sd-text-dim)', fontSize: 12 }}>
              {L('Недостаточно данных для анализа. Нужно минимум 5 дней записей в дневнике симптомов.')}
            </div>
          ) : correlation.rows.length === 0 ? (
            <div style={{ padding: 20, textAlign: 'center', color: 'var(--sd-text-dim)', fontSize: 12 }}>
              {correlation.testedPairs === 0
                ? L(
                    'Пока недостаточно парных дней с приёмом и оценкой симптома: нужно минимум 3 дня с приёмом и 3 без для каждого вещества.',
                  )
                : LF(
                    'Значимых ассоциаций не найдено (проверено пар: {n}, после поправки Holm ни одна не прошла порог α = 0.05).',
                    { n: correlation.testedPairs },
                  )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {correlation.rows.slice(0, 20).map((corr, i) => (
                <div
                  key={`${corr.substanceId}:${corr.symptomId}:${i}`}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: corr.r < 0 ? 'var(--sd-accent-soft)' : 'var(--sd-danger-soft)',
                    borderLeft: `3px solid ${corr.r < 0 ? 'var(--sd-green)' : 'var(--sd-danger)'}`,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 4,
                      gap: 8,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--sd-text-strong)' }}>
                      {corr.substanceName} → {corr.symptomName}
                    </div>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: corr.r < 0 ? 'var(--sd-green)' : 'var(--sd-danger)',
                      }}
                    >
                      r = {corr.r >= 0 ? '+' : ''}
                      {corr.r}
                    </span>
                  </div>
                  <div
                    style={{ fontSize: 10, color: 'var(--sd-text-dim)', display: 'flex', gap: 12, flexWrap: 'wrap' }}
                  >
                    <span>
                      {L('С веществом:')} {corr.avgWith}/10 (n={corr.countWith})
                    </span>
                    <span>
                      {L('Без:')} {corr.avgWithout}/10 (n={corr.countWithout})
                    </span>
                    <span>
                      p={corr.p}, p Holm={corr.pAdjusted}
                    </span>
                  </div>
                  <div style={{ fontSize: 9, color: 'var(--sd-text-dim)', marginTop: 4 }}>
                    {corr.r < 0
                      ? L('В дни приёма симптом в среднем ниже — наблюдательная ассоциация, не доказательство эффекта.')
                      : L('В дни приёма симптом в среднем выше — повод обсудить с врачом, это не диагноз.')}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/** Строка оценки симптома (контролируемая; тач-цель 44×44) */
function SymptomRatingRow({
  symptom,
  value,
  onChange,
  mobile,
}: {
  symptom: SymptomEntry;
  value: number;
  onChange: (v: number) => void;
  mobile?: boolean;
}) {
  const handleChange = (v: number) => {
    onChange(v);
  };

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: mobile ? 6 : 8,
        padding: mobile ? '10px 0' : '6px 0',
        fontSize: 13,
        borderBottom: '1px solid var(--sd-border-soft)',
        flexWrap: 'wrap',
      }}
    >
      <span
        style={{
          color: 'var(--sd-text-soft)',
          flex: '1 1 120px',
          fontSize: mobile ? 14 : 12,
          cursor: 'default',
          lineHeight: 1.4,
        }}
      >
        {symptom.symptom}
      </span>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
          <button
            key={n}
            type="button"
            aria-label={`${symptom.symptom}: ${n}/10`}
            aria-pressed={value === n}
            style={{
              width: 44,
              height: 44,
              fontSize: 12,
              padding: 0,
              borderRadius: '50%',
              background: value === n ? sevColorBg(n) : 'var(--sd-card-hover)',
              color: value === n ? 'var(--sd-on-chart)' : 'var(--sd-text-dim)',
              border: value === n ? 'none' : '1px solid var(--sd-border)',
              cursor: 'pointer',
              minWidth: 44,
              touchAction: 'manipulation',
            }}
            onClick={() => handleChange(value === n ? 0 : n)}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Простой бар-график с анимацией (без кликабельных div) */
function SimpleBarChart({ data }: { data: { labels: string[]; values: number[] } }) {
  const [mobile, setMobile] = useState(false);
  const [animated, setAnimated] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const check = () => setMobile(window.innerWidth <= 480);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  useEffect(() => {
    setAnimated(false);
    const timer = setTimeout(() => setAnimated(true), 100);
    return () => clearTimeout(timer);
  }, [data]);

  const barW = mobile ? 32 : Math.max(20, Math.min(40, 400 / Math.max(1, data.values.length)));

  return (
    <div>
      <div
        style={{
          overflowX: mobile ? 'auto' : 'visible',
          overflowY: 'hidden',
          msOverflowStyle: 'none',
          scrollbarWidth: 'none',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-end',
            gap: mobile ? 3 : 2,
            height: 100,
            paddingTop: 8,
            minWidth: mobile ? data.values.length * (barW + 3) : undefined,
          }}
        >
          {data.values.map((v, i) => {
            const h = animated ? (v / 10) * 90 : 0;
            return (
              <div
                key={i}
                title={`${data.labels[i]}: ${v}/10`}
                style={{
                  width: barW,
                  height: Math.max(h, 1),
                  background:
                    v >= 7
                      ? 'var(--sd-danger)'
                      : v >= 4
                        ? 'var(--sd-warn)'
                        : v > 0
                          ? 'var(--sd-green)'
                          : 'var(--sd-track)',
                  borderRadius: '3px 3px 0 0',
                  transition: 'height 0.5s ease-out',
                  position: 'relative',
                  flexShrink: 0,
                }}
              >
                <span
                  style={{
                    position: 'absolute',
                    top: -14,
                    left: '50%',
                    transform: 'translateX(-50%)',
                    fontSize: mobile ? 10 : 9,
                    color: 'var(--sd-text-dim)',
                    whiteSpace: 'nowrap',
                    opacity: animated ? 1 : 0,
                    transition: 'opacity 0.3s 0.2s',
                  }}
                >
                  {v}
                </span>
              </div>
            );
          })}
        </div>
        <div
          style={{
            display: 'flex',
            gap: mobile ? 3 : 2,
            minWidth: mobile ? data.values.length * (barW + 3) : undefined,
          }}
        >
          {data.labels.map((l, i) => (
            <div
              key={i}
              style={{
                width: barW,
                textAlign: 'center',
                fontSize: mobile ? 10 : 9,
                color: 'var(--sd-text-dim)',
                flexShrink: 0,
              }}
            >
              {l}
            </div>
          ))}
        </div>
      </div>
      <div
        style={{ display: 'flex', gap: 12, marginTop: 8, fontSize: 10, color: 'var(--sd-text-dim)', flexWrap: 'wrap' }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: 999,
              background: 'var(--sd-green)',
              display: 'inline-block',
              flexShrink: 0,
            }}
          />
          {L('1-3 легко')}
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: 999,
              background: 'var(--sd-warn)',
              display: 'inline-block',
              flexShrink: 0,
            }}
          />
          {L('4-6 средне')}
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: 999,
              background: 'var(--sd-danger)',
              display: 'inline-block',
              flexShrink: 0,
            }}
          />
          {L('7-10 тяжело')}
        </span>
      </div>
    </div>
  );
}

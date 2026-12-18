/**
 * StrengthPelvicFloorCard.tsx — карточка «Тазовое дно» + трекер симптомов (P1-6).
 * Только образование/самонаблюдение; не диагноз и не лечение.
 * Источники — проверенные PMID из docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4/§9.3:
 *  39918585 (SLR: недержание у тяжелоатлеток 36.6–54.1%),
 *  38413133 (РКИ ПФМТ в functional fitness улучшает симптомы),
 *  32661839 (обзор 78 исследований: эффект фазы цикла на exercise performance тривиален, ES −0.06; GRADE low 42%),
 *  42160459 (РКИ: фаза цикла не влияет на силу/гипертрофию),
 *  41605767 (элитные ТА, 24 цикла: сила ниже в поздней лютеиновой на умеренных неделях — наблюдение, низкий).
 * РКИ ПФМТ именно в соревновательной ТА нет — «нет данных».
 */
import React from 'react';
import { SectionCard, Badge, InfoBanner, Highlight, TEXT_3, CHIP, CHIP_ACTIVE, BTN_SMALL } from './StrengthUI';

export const PELVIC_LOG_KEY = 'he_ss_pelvic_log_v1';
export const PELVIC_LOG_CAP = 28;

export interface PelvicCheckEntry {
  date: string; // YYYY-MM-DD
  /** 0 — нет симптомов, 1 — лёгкие, 2 — умеренные, 3 — выраженные (самооценка, не шкала диагноза). */
  level: 0 | 1 | 2 | 3;
  note?: string;
}

export const PELVIC_LEVEL_LABELS: Record<0 | 1 | 2 | 3, string> = {
  0: 'нет',
  1: 'лёгкие',
  2: 'умеренные',
  3: 'выраженные',
};

function localIso(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

export function loadPelvicLog(): PelvicCheckEntry[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(PELVIC_LOG_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((e) => e && typeof e.date === 'string' && Number.isFinite(Number((e as any).level)))
      .map((e) => ({
        date: e.date,
        level: Math.max(0, Math.min(3, Math.round(Number((e as any).level)))) as 0 | 1 | 2 | 3,
        note: e.note,
      }))
      .slice(-PELVIC_LOG_CAP);
  } catch {
    return [];
  }
}

export function savePelvicLog(list: PelvicCheckEntry[]): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(PELVIC_LOG_KEY, JSON.stringify(list.slice(-PELVIC_LOG_CAP)));
    return true;
  } catch {
    return false;
  }
}

/** Добавить/заменить запись дня (один чек в день). Иммутабельно. */
export function pushPelvicCheck(list: PelvicCheckEntry[], level: 0 | 1 | 2 | 3, dateISO?: string): PelvicCheckEntry[] {
  const date = dateISO || localIso();
  const clean = (Array.isArray(list) ? list : []).filter((e) => e && e.date !== date);
  return [...clean, { date, level }].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-PELVIC_LOG_CAP);
}

/** Простая сводка: средний уровень за последние записи и число дней с симптомами (level≥1). */
export function pelvicLogSummary(list: PelvicCheckEntry[]): {
  count: number;
  daysWithSymptoms: number;
  avgLevel: number | null;
} {
  const arr = Array.isArray(list) ? list : [];
  if (!arr.length) return { count: 0, daysWithSymptoms: 0, avgLevel: null };
  const daysWithSymptoms = arr.filter((e) => e.level >= 1).length;
  const avg = arr.reduce((a, e) => a + e.level, 0) / arr.length;
  return { count: arr.length, daysWithSymptoms, avgLevel: Math.round(avg * 10) / 10 };
}

export const StrengthPelvicFloorCard: React.FC = () => {
  const [log, setLog] = React.useState<PelvicCheckEntry[]>(() => loadPelvicLog());
  const [savedMsg, setSavedMsg] = React.useState(false);
  const [saveError, setSaveError] = React.useState(false);
  const summary = pelvicLogSummary(log);

  const mark = (level: 0 | 1 | 2 | 3) => {
    const next = pushPelvicCheck(log, level);
    setLog(next);
    const ok = savePelvicLog(next);
    setSavedMsg(ok);
    setSaveError(!ok);
  };

  return (
    <div data-ss="pelvic-floor-card">
      <SectionCard
        icon="🌸"
        title="Тазовое дно"
        subtitle="ПФМТ-образование и трекер симптомов · не диагноз"
        collapsible
        lazyBody
        defaultOpen={false}
        summary={`записей ${summary.count} · дней с симптомами ${summary.daysWithSymptoms}`}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, color: '#fff', lineHeight: 1.5 }}>
          <div>
            <b>Факты (проверенные источники).</b> Недержание у тяжелоатлеток — <Highlight>36.6–54.1%</Highlight> по
            систематическому обзору (PMID 39918585). В functional fitness РКИ показало, что тренировка мышц тазового дна
            (ПФМТ) улучшает симптомы (PMID 38413133). <b>РКИ ПФМТ именно в соревновательной ТА нет — нет данных.</b>
          </div>
          <div>
            <b>Фаза цикла:</b> обзор 78 исследований — эффект фазы на exercise performance тривиален (ES −0.06; GRADE
            low 42%; PMID 32661839); РКИ — фаза цикла не влияет на силу/гипертрофию (PMID 42160459); отдельное
            наблюдение в элитной ТА (24 цикла, PMID 41605767) — сила ниже в поздней лютеиновой на умеренных неделях
            (низкий уровень, наблюдение). Календарные «фазовые нормы» не доказаны — приложение их не применяет.
          </div>
          <InfoBanner tone="warn">
            Дисклеймер: это не диагноз и не лечение. При симптомах (подтекание при прыжках/максимальных усилиях, тянущая
            боль) обратитесь к врачу или специалисту по тазовому дну; приложение только помогает вести самонаблюдение.
          </InfoBanner>
          <div>
            <div style={{ fontSize: 11, color: TEXT_3, marginBottom: 4 }}>Отметить сегодня (самооценка симптомов):</div>
            <div
              style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
              role="group"
              aria-label="Самооценка симптомов тазового дна"
            >
              {([0, 1, 2, 3] as const).map((lv) => {
                const today = log.find((e) => e.date === localIso());
                const active = today?.level === lv;
                return (
                  <button
                    key={lv}
                    type="button"
                    data-pelvic-level={lv}
                    aria-pressed={active}
                    onClick={() => mark(lv)}
                    style={active ? CHIP_ACTIVE : CHIP}
                  >
                    {lv} · {PELVIC_LEVEL_LABELS[lv]}
                  </button>
                );
              })}
            </div>
            {savedMsg && (
              <div
                data-pelvic-saved
                role="status"
                aria-live="polite"
                style={{ fontSize: 11, color: TEXT_3, marginTop: 4 }}
              >
                Запись сохранена локально.
              </div>
            )}
            {saveError && (
              <div
                data-pelvic-save-error
                role="status"
                aria-live="polite"
                style={{ fontSize: 11, color: '#FF9F0A', marginTop: 4 }}
              >
                ⚠ Не сохранено локально (квота)
              </div>
            )}
          </div>
          <div>
            <Badge>
              записей <Highlight>{summary.count}</Highlight> · дней с симптомами{' '}
              <Highlight>{summary.daysWithSymptoms}</Highlight> · средний уровень{' '}
              <Highlight>{summary.avgLevel == null ? '—' : summary.avgLevel}</Highlight>
            </Badge>
          </div>
          {log.length > 0 && (
            <div data-pelvic-trend style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'flex-end' }}>
              {log.slice(-14).map((e) => (
                <span
                  key={e.date}
                  title={`${e.date}: ${PELVIC_LEVEL_LABELS[e.level]}`}
                  aria-label={`${e.date}: ${PELVIC_LEVEL_LABELS[e.level]}`}
                  style={{
                    width: 12,
                    height: 8 + e.level * 8,
                    borderRadius: 4,
                    background:
                      e.level === 0
                        ? 'rgba(0,230,138,0.55)'
                        : e.level === 1
                          ? '#f59e0b'
                          : e.level === 2
                            ? '#f97316'
                            : '#ef4444',
                    display: 'inline-block',
                  }}
                />
              ))}
            </div>
          )}
          <div style={{ fontSize: 10, color: TEXT_3, lineHeight: 1.45 }}>
            Источники: PubMed PMID 39918585, 38413133, 32661839, 42160459, 41605767 (проверено 2026-12-16). Трекер —
            только для разговора с тренером/врачом; данные не покидают устройство.
          </div>
          <div>
            <button
              type="button"
              onClick={() => setLog(loadPelvicLog())}
              style={{ ...BTN_SMALL, background: 'rgba(255,255,255,0.06)', color: '#fff' }}
            >
              Перечитать отметки
            </button>
          </div>
        </div>
      </SectionCard>
    </div>
  );
};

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
import { useSsT } from './strength-sport-i18n';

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

const PELVIC_LEVEL_LABELS_EN: Record<0 | 1 | 2 | 3, string> = {
  0: 'none',
  1: 'mild',
  2: 'moderate',
  3: 'severe',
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
  const { L } = useSsT();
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
        title={L('Тазовое дно', 'Pelvic floor')}
        subtitle={L(
          'ПФМТ-образование и трекер симптомов · не диагноз',
          'PFMT education and symptom tracker · not a diagnosis',
        )}
        collapsible
        lazyBody
        defaultOpen={false}
        summary={L(
          `записей ${summary.count} · дней с симптомами ${summary.daysWithSymptoms}`,
          `entries ${summary.count} · days with symptoms ${summary.daysWithSymptoms}`,
        )}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.5 }}>
          <div>
            <b>{L('Факты (проверенные источники).', 'Facts (verified sources).')}</b>{' '}
            {L('Недержание у тяжелоатлеток —', 'Incontinence among female weightlifters —')}{' '}
            <Highlight>36.6–54.1%</Highlight>{' '}
            {L(
              'по систематическому обзору (PMID 39918585). В functional fitness РКИ показало, что тренировка мышц тазового дна (ПФМТ) улучшает симптомы (PMID 38413133).',
              'per a systematic review (PMID 39918585). In functional fitness, an RCT showed that pelvic floor muscle training (PFMT) improves symptoms (PMID 38413133).',
            )}{' '}
            <b>
              {L(
                'РКИ ПФМТ именно в соревновательной ТА нет — нет данных.',
                'No RCT of PFMT specifically in competitive Olympic weightlifting — no data.',
              )}
            </b>
          </div>
          <div>
            <b>{L('Фаза цикла:', 'Cycle phase:')}</b>{' '}
            {L(
              'обзор 78 исследований — эффект фазы на exercise performance тривиален (ES −0.06; GRADE low 42%; PMID 32661839); РКИ — фаза цикла не влияет на силу/гипертрофию (PMID 42160459); отдельное наблюдение в элитной ТА (24 цикла, PMID 41605767) — сила ниже в поздней лютеиновой на умеренных неделях (низкий уровень, наблюдение). Календарные «фазовые нормы» не доказаны — приложение их не применяет.',
              'a review of 78 studies — the effect of cycle phase on exercise performance is trivial (ES −0.06; GRADE low 42%; PMID 32661839); an RCT — cycle phase does not affect strength/hypertrophy (PMID 42160459); a separate observation in elite Olympic weightlifting (24 cycles, PMID 41605767) — strength is lower in the late luteal phase in moderate weeks (low level, observation). Calendar “phase norms” are not proven — the app does not apply them.',
            )}
          </div>
          <InfoBanner tone="warn">
            {L(
              'Дисклеймер: это не диагноз и не лечение. При симптомах (подтекание при прыжках/максимальных усилиях, тянущая боль) обратитесь к врачу или специалисту по тазовому дну; приложение только помогает вести самонаблюдение.',
              'Disclaimer: this is not a diagnosis or treatment. If you have symptoms (leaking on jumps/maximal effort, nagging pain), consult a doctor or a pelvic floor specialist; the app only helps you track self-observations.',
            )}
          </InfoBanner>
          <div>
            <div style={{ fontSize: 11, color: TEXT_3, marginBottom: 4 }}>
              {L('Отметить сегодня (самооценка симптомов):', 'Log today (symptom self-assessment):')}
            </div>
            <div
              style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
              role="group"
              aria-label={L('Самооценка симптомов тазового дна', 'Pelvic floor symptom self-assessment')}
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
                    {lv} · {L(PELVIC_LEVEL_LABELS[lv], PELVIC_LEVEL_LABELS_EN[lv])}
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
                {L('Запись сохранена локально.', 'Entry saved locally.')}
              </div>
            )}
            {saveError && (
              <div
                data-pelvic-save-error
                role="status"
                aria-live="polite"
                style={{ fontSize: 11, color: '#FF9F0A', marginTop: 4 }}
              >
                {L('⚠ Не сохранено локально (квота)', '⚠ Not saved locally (quota)')}
              </div>
            )}
          </div>
          <div>
            <Badge>
              {L('записей', 'entries')} <Highlight>{summary.count}</Highlight> ·{' '}
              {L('дней с симптомами', 'days with symptoms')} <Highlight>{summary.daysWithSymptoms}</Highlight> ·{' '}
              {L('средний уровень', 'average level')}{' '}
              <Highlight>{summary.avgLevel == null ? '—' : summary.avgLevel}</Highlight>
            </Badge>
          </div>
          {log.length > 0 && (
            <div data-pelvic-trend style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'flex-end' }}>
              {log.slice(-14).map((e) => {
                const levelLabel = L(PELVIC_LEVEL_LABELS[e.level], PELVIC_LEVEL_LABELS_EN[e.level]);
                return (
                  <span
                    key={e.date}
                    title={`${e.date}: ${levelLabel}`}
                    aria-label={`${e.date}: ${levelLabel}`}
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
                );
              })}
            </div>
          )}
          <div style={{ fontSize: 10, color: TEXT_3, lineHeight: 1.45 }}>
            {L(
              'Источники: PubMed PMID 39918585, 38413133, 32661839, 42160459, 41605767 (проверено 2026-12-16). Трекер — только для разговора с тренером/врачом; данные не покидают устройство.',
              'Sources: PubMed PMID 39918585, 38413133, 32661839, 42160459, 41605767 (verified 2026-12-16). The tracker is only for a conversation with your coach/doctor; data does not leave the device.',
            )}
          </div>
          <div>
            <button
              type="button"
              onClick={() => setLog(loadPelvicLog())}
              style={{ ...BTN_SMALL, background: 'var(--surface-2, #181d26)', color: 'var(--text, #f8fafc)' }}
            >
              {L('Перечитать отметки', 'Reload entries')}
            </button>
          </div>
        </div>
      </SectionCard>
    </div>
  );
};

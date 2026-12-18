/**
 * TaAuditCards.tsx — карточки PRO-аудита ТА-плана: соотношения лифтов,
 * объём/интенсивность, прогноз пика, готовность новичка, masters, женский
 * скрининг и mock-старт. Только отображение уже посчитанных полей плана.
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import { SectionCard, Badge, InfoBanner, Highlight, TEXT_3, ChipToggle, PHASE_RU, ruLabel } from './StrengthUI';
import { buildMeetDayPlan } from '../../../engines/strength-sport/strength-sport-ta-meet-day.engine';
import {
  wlAttemptSuccessNote,
  wlAttemptBandsFor,
} from '../../../engines/strength-sport/strength-sport-attempts.engine';
import {
  attemptLiftProbability,
  attemptLogStats,
  attemptNumberProbability,
  exportAttemptLog,
  importAttemptLog,
  loadAttemptLog,
  pushAttemptEntry,
  removeAttemptEntry,
  saveAttemptLog,
  updateAttemptEntry,
  type AttemptLogEntry,
} from '../../../engines/strength-sport/strength-sport-attempt-log.engine';
import { localIsoDate } from '../../../core/local-date';
import { platesFor, platesLabel } from '../../../engines/strength-sport/strength-sport-plates.engine';
import { TaGamxCard } from './TaGamxCard';
import { TaStrongmanMockCard } from './TaStrongmanMockCard';
import { copyText } from './clipboard';
import {
  evidenceTagText,
  EVIDENCE_TAPER,
  EVIDENCE_OPENER,
  EVIDENCE_BAR_PATH,
  EVIDENCE_POSE,
  EVIDENCE_WEIGHT_CUT,
} from '../../../engines/strength-sport/strength-sport-evidence';

type Props = { plan: StrengthSportPlan | null };

const fmt = (v: number | undefined): string => (typeof v === 'number' && Number.isFinite(v) ? `${v}` : '—');

const pct = (v: number): string => `${Math.round(v * 100)}%`;
const ci80Text = (ci: [number, number]): string => `80% ДИ ${pct(ci[0])}–${pct(ci[1])}`;

const entryBtnStyle: React.CSSProperties = {
  padding: '10px 12px',
  borderRadius: 9,
  border: '0.5px solid rgba(255,255,255,0.18)',
  background: 'rgba(255,255,255,0.06)',
  color: '#fff',
  fontSize: 11,
  fontVariantNumeric: 'tabular-nums',
  cursor: 'pointer',
  minHeight: 44,
  minWidth: 44,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
};

const actionBtnStyle: React.CSSProperties = {
  padding: '10px 14px',
  borderRadius: 10,
  border: '0.5px solid rgba(255,255,255,0.18)',
  background: 'rgba(255,255,255,0.06)',
  color: '#fff',
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
  minHeight: 44,
  minWidth: 44,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
};

export const TaAuditCards: React.FC<Props> = ({ plan }) => {
  if (!plan) return null;
  const ratios = plan.ratioWarnings || [];
  const volume = plan.volumeAudit;
  const inol = plan.inolAudit;
  const forecast = plan.forecast;
  const readiness = plan.readiness;
  const masters = plan.masters;
  const female = plan.female;
  const mock = plan.mockMeet;
  const meet = plan.wlMeetPlan;
  const meetDay = meet
    ? buildMeetDayPlan({ snatchOpener: meet.snatch.opener, cleanJerkOpener: meet.cleanJerk.opener })
    : null;
  const auto = plan.autoregulation;
  // Дневник попыток: личная статистика обновляет групповую априорку (модель).
  const [attemptLog, setAttemptLog] = React.useState<AttemptLogEntry[]>(() => loadAttemptLog());
  const [saveError, setSaveError] = React.useState(false);
  const [snatchWins, setSnatchWins] = React.useState<number[]>([1, 1, 1]);
  const [cjWins, setCjWins] = React.useState<number[]>([1, 1, 1]);
  const [exportFallback, setExportFallback] = React.useState<string | null>(null);
  const [copyStatus, setCopyStatus] = React.useState<'ok' | 'failed' | null>(null);
  const [importError, setImportError] = React.useState<string | null>(null);
  const [importOpen, setImportOpen] = React.useState(false);
  const [importText, setImportText] = React.useState('');
  const [mockHint, setMockHint] = React.useState(false);
  const [clearConfirm, setClearConfirm] = React.useState(false);
  /** Единая честная запись дневника: state меняется всегда, ошибка хранилища — видима. */
  const persistAttempts = (next: AttemptLogEntry[]) => {
    const ok = saveAttemptLog(next);
    setAttemptLog(next);
    setSaveError(!ok);
  };
  // Симулированные (mock) записи по умолчанию не входят в статистику.
  const attemptStats = attemptLogStats(attemptLog);
  const age = (plan.inputSnapshot as any)?.age as number | undefined;
  const groupBands = wlAttemptBandsFor({
    sex: (plan.inputSnapshot as any)?.sex,
    bodyweight: (plan.inputSnapshot as any)?.bodyweight,
    categoryKg: (plan.inputSnapshot as any)?.wlCategoryKg,
    age,
  });
  const groupRows = groupBands.rows;
  const snProb = attemptLiftProbability(
    groupRows?.map((r) => r.snatch),
    attemptStats.snatchMade,
    attemptStats.snatchAttempts,
  );
  const cjProb = attemptLiftProbability(
    groupRows?.map((r) => r.cleanJerk),
    attemptStats.cleanJerkMade,
    attemptStats.cleanJerkAttempts,
  );
  const snHasData = !!groupRows || attemptStats.snatchAttempts > 0;
  const cjHasData = !!groupRows || attemptStats.cleanJerkAttempts > 0;
  const addAttemptMeet = () => {
    const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
    const next = pushAttemptEntry(attemptLog, {
      date: localIsoDate(new Date()),
      snatchMade: sum(snatchWins),
      cleanJerkMade: sum(cjWins),
      snatchWins,
      cleanJerkWins: cjWins,
    });
    persistAttempts(next);
    setMockHint(false);
    setClearConfirm(false);
  };
  const clearAttemptLog = () => {
    persistAttempts([]);
    setClearConfirm(false);
  };
  // Быстрая правка счёта дня: клик циклит зачётные попытки 0→1→2→3,
  // сохраняя попыточные made-флаги (напр. 2 → [1,1,0], 3 → [1,1,1], 0 → [0,0,0]).
  const cycleEntry = (index: number, field: 'snatchMade' | 'cleanJerkMade') => {
    const cur = attemptLog[index]?.[field] ?? 0;
    const n = (cur + 1) % 4;
    const wins = [n >= 1 ? 1 : 0, n >= 2 ? 1 : 0, n >= 3 ? 1 : 0];
    const patch =
      field === 'snatchMade' ? { snatchMade: n, snatchWins: wins } : { cleanJerkMade: n, cleanJerkWins: wins };
    persistAttempts(updateAttemptEntry(attemptLog, index, patch));
  };
  const deleteEntry = (index: number) => {
    persistAttempts(removeAttemptEntry(attemptLog, index));
  };
  const copyExportLog = () => {
    const raw = exportAttemptLog(attemptLog);
    setImportError(null);
    setCopyStatus(null);
    void copyText(raw).then((ok) => {
      setExportFallback(ok ? null : raw);
      setCopyStatus(ok ? 'ok' : 'failed');
    });
  };
  const toggleImportLog = () => {
    setImportOpen((v) => !v);
    setImportError(null);
    setExportFallback(null);
  };
  const applyImportLog = () => {
    setImportError(null);
    setExportFallback(null);
    const parsed = importAttemptLog(importText);
    if (!parsed) {
      setImportError('не удалось импортировать: нужен JSON дневника (version 1)');
      return;
    }
    persistAttempts(parsed);
    setMockHint(false);
    setClearConfirm(false);
    setImportText('');
    setImportOpen(false);
  };
  const takeMockAttempts = () => {
    // mockMeet хранит только симулированные заявки (веса 3+3) и не содержит отметок
    // зачёта: подставлять «3/3 успеха» значило бы выдумать результат. Оставляем
    // переключатели пустыми — зачётные попытки атлет отмечает вручную.
    setSnatchWins([0, 0, 0]);
    setCjWins([0, 0, 0]);
    setMockHint(true);
  };
  // В карточке — последние 5 стартов с реальными индексами дневника.
  const shownEntries = attemptLog.map((entry, index) => ({ entry, index })).slice(-5);

  return (
    <div data-ss="ta-audit" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {ratios.length > 0 && (
        <SectionCard
          icon="⚖️"
          title="Соотношения лифтов"
          subtitle="Мягкая проверка, ПМ не корректируются"
          collapsible
          lazyBody
          defaultOpen={false}
          summary={`${ratios.length} вне коридора`}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {ratios.map((r) => (
              <InfoBanner key={r.id} tone="warn">
                {r.text}
              </InfoBanner>
            ))}
          </div>
        </SectionCard>
      )}

      {volume && volume.weeks.length > 0 && (
        <SectionCard
          icon="📊"
          title="Объём и интенсивность"
          subtitle="Повторы классики, сеты, %-зоны"
          collapsible
          lazyBody
          defaultOpen={false}
          summary={`${volume.weeks.length} нед · high ${volume.highWeeks.join(',') || '—'} / low ${volume.lowWeeks.join(',') || '—'}`}
        >
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 6 }}>
            {volume.highWeeks.map((w) => (
              <Badge key={`h${w}`} color="#f59e0b" bg="rgba(245,158,11,0.12)" border="rgba(245,158,11,0.22)">
                high нед {w}
              </Badge>
            ))}
            {volume.lowWeeks.map((w) => (
              <Badge key={`l${w}`} color="#7dd3fc" bg="rgba(56,189,248,0.10)" border="rgba(56,189,248,0.18)">
                low нед {w}
              </Badge>
            ))}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11 }}>
            {volume.weeks.map((w) => (
              <div
                key={w.week}
                style={{ display: 'flex', gap: 8, flexWrap: 'wrap', color: w.deload ? TEXT_3 : '#fff' }}
              >
                <b style={{ minWidth: 36 }}>Н{w.week}</b>
                <span>рывок {w.snatchReps}</span>
                <span>толчок {w.cleanReps}</span>
                <span>присед {w.squatSets}с</span>
                <span>тяги {w.pullSets}с</span>
                <span>ср. {w.avgPct == null ? '—' : `${w.avgPct}%`}</span>
                <span>≥90%: {w.exposures90}</span>
                {w.deload && <span>делод</span>}
              </div>
            ))}
          </div>
          <div style={{ fontSize: 10, color: TEXT_3, marginTop: 6 }}>{volume.note}</div>
        </SectionCard>
      )}

      {inol && inol.weeks.length > 0 && (
        <SectionCard
          icon="🧮"
          title="INOL: нагрузка классики"
          subtitle="Comp = рывок + толчок, STR отдельно"
          collapsible
          lazyBody
          defaultOpen={false}
          summary={`Comp ${inol.weeks.reduce((a, w) => a + w.compInol, 0).toFixed(1)} · high ${
            inol.weeks
              .filter((w) => w.status === 'high')
              .map((w) => w.week)
              .join(',') || '—'
          }`}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11 }}>
            {inol.weeks.map((w) => (
              <div
                key={w.week}
                style={{ display: 'flex', gap: 8, flexWrap: 'wrap', color: w.status === 'high' ? '#ff9f0a' : '#fff' }}
              >
                <b style={{ minWidth: 36 }}>Н{w.week}</b>
                <span>{ruLabel(PHASE_RU, w.phase)}</span>
                <span>Comp {w.compInol}</span>
                <span>{w.target ? `цель ${w.target[0]}–${w.target[1]}` : 'цель —'}</span>
                <Badge color={w.status === 'high' ? '#ff9f0a' : w.status === 'low' ? '#7dd3fc' : '#30d158'}>
                  {w.status}
                </Badge>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 10, color: TEXT_3, marginTop: 6 }}>{inol.note}</div>
        </SectionCard>
      )}

      {forecast && (
        <SectionCard
          icon="📈"
          title="Прогноз пика"
          subtitle={`Шумовая полоса ±${forecast.noisePct}%`}
          collapsible
          lazyBody
          defaultOpen={false}
          summary={`тотал ${forecast.totalRange[0]}–${forecast.totalRange[1]} кг`}
        >
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 12, marginBottom: 6 }}>
            <Badge>
              Рывок <Highlight color="#30d158">{fmt(forecast.projectedMax.snatch)}</Highlight>
            </Badge>
            <Badge>
              Толчок <Highlight color="#30d158">{fmt(forecast.projectedMax.cleanJerk)}</Highlight>
            </Badge>
            <Badge>
              Присед <Highlight color="#7dd3fc">{fmt(forecast.projectedMax.backSquat)}</Highlight>
            </Badge>
            <Badge>
              Тотал{' '}
              <Highlight color="#f59e0b">
                {forecast.totalRange[0]}–{forecast.totalRange[1]}
              </Highlight>
            </Badge>
          </div>
          <div style={{ fontSize: 10, color: TEXT_3 }}>{forecast.note}</div>
        </SectionCard>
      )}

      {auto && (
        <SectionCard
          icon="🧠"
          title="Авторегуляция"
          subtitle={`Уровень: ${auto.level}`}
          collapsible
          lazyBody
          defaultOpen={false}
          summary={auto.flags.join(' · ') || '—'}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
            {auto.flags.map((f, i) => (
              <div key={i}>
                <b>{f}</b>
              </div>
            ))}
            {auto.advice.map((a, i) => (
              <div key={`a${i}`} style={{ color: '#ff9f0a' }}>
                ↳ {a}
              </div>
            ))}
          </div>
          <div style={{ fontSize: 10, color: TEXT_3, marginTop: 4 }}>{auto.note}</div>
          {auto.evidence &&
            Object.entries(auto.evidence).map(([key, tag]) => (
              <div
                key={key}
                data-evidence-k={key}
                style={{ fontSize: 10, color: TEXT_3, marginTop: 3, lineHeight: 1.45 }}
              >
                {evidenceTagText(tag)}
              </div>
            ))}
        </SectionCard>
      )}
      <SectionCard
        icon="📚"
        title="Уровни доказательности"
        subtitle="низкий/эвристика — не автоправка веса"
        collapsible
        lazyBody
        defaultOpen={false}
        summary="пороги и практики: источник · дизайн · уровень"
      >
        <div
          data-ss="evidence-levels"
          style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 10, color: TEXT_3, lineHeight: 1.45 }}
        >
          <div>Уровни доказательности (низкий/эвристика — не автоправка веса)</div>
          <div data-evidence-level="taper">{evidenceTagText(EVIDENCE_TAPER)}</div>
          <div data-evidence-level="opener">{evidenceTagText(EVIDENCE_OPENER)}</div>
          <div data-evidence-level="weight_cut">{evidenceTagText(EVIDENCE_WEIGHT_CUT)}</div>
          <div data-evidence-level="bar_path">{evidenceTagText(EVIDENCE_BAR_PATH)}</div>
          <div data-evidence-level="pose">{evidenceTagText(EVIDENCE_POSE)}</div>
        </div>
      </SectionCard>
      {readiness?.assessed && (
        <SectionCard
          icon="🎓"
          title="Готовность новичка"
          subtitle="IWF L1: полные движения после power-элементов"
          collapsible
          lazyBody
          defaultOpen={false}
          summary={readiness.stage === 'full' ? 'классика разблокирована' : 'power/hang-блок'}
        >
          <div style={{ fontSize: 12, color: '#fff' }}>{readiness.note}</div>
          {readiness.missing.length > 0 && (
            <div style={{ fontSize: 11, color: '#ff9f0a', marginTop: 6 }}>
              Не отмечено: {readiness.missing.join(', ')}
            </div>
          )}
        </SectionCard>
      )}

      {masters && (
        <SectionCard
          icon="🧓"
          title={`Masters ${masters.ageGroup}`}
          subtitle={`Частота ≤${masters.frequencyCap}/нед`}
          collapsible
          lazyBody
          defaultOpen={false}
          summary="IWF 5-летние группы"
        >
          <div style={{ fontSize: 12, color: '#fff' }}>{masters.note}</div>
          {masters.periodizationNote && (
            <div style={{ fontSize: 11, color: TEXT_3, marginTop: 6 }}>{masters.periodizationNote}</div>
          )}
          <div style={{ fontSize: 10, color: TEXT_3, marginTop: 4 }}>{masters.source}</div>
        </SectionCard>
      )}

      {female && (
        <SectionCard
          icon="♀"
          title="Женский скрининг"
          subtitle="Подсказки, не диагноз"
          collapsible
          lazyBody
          defaultOpen={false}
          summary={female.flags.length ? `${female.flags.length} флаг(ов)` : 'без флагов'}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
            {female.prompts.slice(0, 6).map((p, i) => (
              <div key={i}>♀ {p}</div>
            ))}
          </div>
          {female.phasePolicy && <div style={{ fontSize: 11, color: TEXT_3, marginTop: 6 }}>{female.phasePolicy}</div>}
          {female.contraceptionNote && (
            <div style={{ fontSize: 11, color: TEXT_3, marginTop: 4 }}>{female.contraceptionNote}</div>
          )}
          <div style={{ fontSize: 10, color: TEXT_3, marginTop: 4 }}>{female.note}</div>
        </SectionCard>
      )}

      <SectionCard
        icon="🎯"
        title="Дневник попыток"
        subtitle="Личная статистика + группа → вероятность зачёта"
        collapsible
        lazyBody
        defaultOpen={false}
        summary={
          attemptStats.meets
            ? `${attemptStats.meets} старт(ов) · рывок ${snProb.label}`
            : attemptLog.length
              ? `${attemptLog.length} симуляц. (не в статистике)`
              : 'нет записей — только групповая оценка'
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
          <div style={{ color: TEXT_3 }}>
            Групповая таблица (элита, Erdağı 2024): рывок {groupRows ? 'есть' : 'нет (нужен пол/вес)'} · это ориентир, а
            не прогноз.
          </div>
          <div>
            <b>Рывок:</b>{' '}
            {snHasData ? (
              <>
                {pct(snProb.p)} <span style={{ color: TEXT_3 }}>({ci80Text(snProb.ci80)})</span>
              </>
            ) : (
              snProb.label
            )}
          </div>
          {snHasData && <div style={{ fontSize: 10, color: TEXT_3 }}>{snProb.label}</div>}
          <div>
            <b>Толчок:</b>{' '}
            {cjHasData ? (
              <>
                {pct(cjProb.p)} <span style={{ color: TEXT_3 }}>({ci80Text(cjProb.ci80)})</span>
              </>
            ) : (
              cjProb.label
            )}
          </div>
          {cjHasData && <div style={{ fontSize: 10, color: TEXT_3 }}>{cjProb.label}</div>}
          {attemptStats.byAttempt.snatch.some((c) => c.attempts > 0) && (
            <div style={{ fontSize: 10, color: TEXT_3 }}>
              По попыткам (модель): рывок{' '}
              {([1, 2, 3] as const)
                .map((a) => attemptNumberProbability(groupRows, attemptStats, 'snatch', a))
                .map((x) => `${x.label.split(':')[0]} ${Math.round(x.p * 100)}%`)
                .join(' · ')}
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', color: TEXT_3 }}>
              {(
                [
                  ['snatch', 'Рывок', snatchWins, setSnatchWins],
                  ['cleanJerk', 'Толчок', cjWins, setCjWins],
                ] as const
              ).map(([lift, label, wins, setWins]) => (
                <div key={lift} style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                  <span>{label}:</span>
                  {[0, 1, 2].map((i) => (
                    <ChipToggle
                      key={i}
                      active={wins[i] === 1}
                      ariaLabel={`${label} ${i + 1}-я`}
                      onClick={() => {
                        const next = [...wins];
                        next[i] = next[i] === 1 ? 0 : 1;
                        setWins(next);
                      }}
                    >
                      {i + 1}
                    </ChipToggle>
                  ))}
                  <span style={{ fontSize: 10 }}>({wins.reduce((a, b) => a + b, 0)}/3)</span>
                </div>
              ))}
            </div>
            <button type="button" onClick={addAttemptMeet} style={actionBtnStyle}>
              + старт
            </button>
            {mock && (
              <button type="button" onClick={takeMockAttempts} style={actionBtnStyle}>
                взять из mock
              </button>
            )}
            <button type="button" onClick={copyExportLog} style={actionBtnStyle}>
              экспорт
            </button>
            <button
              type="button"
              data-ss="attempts-import-toggle"
              aria-expanded={importOpen}
              onClick={toggleImportLog}
              style={actionBtnStyle}
            >
              импорт
            </button>
            {attemptLog.length > 0 && !clearConfirm && (
              <button
                type="button"
                data-ss="attempts-clear"
                onClick={() => setClearConfirm(true)}
                style={{ ...actionBtnStyle, opacity: 0.7 }}
              >
                очистить
              </button>
            )}
          </div>
          {clearConfirm && attemptLog.length > 0 && (
            <div
              data-ss="attempts-clear-confirm"
              role="group"
              aria-label="Подтверждение очистки дневника попыток"
              style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', fontSize: 11 }}
            >
              <span role="status" aria-live="polite" style={{ color: '#ff9f0a', lineHeight: 1.45 }}>
                Точно очистить?
              </span>
              <button
                type="button"
                data-ss="attempts-clear-confirm-yes"
                onClick={clearAttemptLog}
                style={{ ...actionBtnStyle, border: '0.5px solid rgba(255,159,10,0.5)', color: '#ff9f0a' }}
              >
                Очистить
              </button>
              <button
                type="button"
                data-ss="attempts-clear-confirm-no"
                onClick={() => setClearConfirm(false)}
                style={actionBtnStyle}
              >
                Отмена
              </button>
            </div>
          )}
          {importOpen && (
            <div data-ss="attempts-import-panel" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 10, color: TEXT_3 }}>
                Вставьте JSON дневника попыток (экспорт, version 1)
                <textarea
                  data-ss="attempts-import-text"
                  aria-label="JSON дневника попыток"
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  rows={3}
                  placeholder='{"version":1,"entries":[]}'
                  style={{
                    width: '100%',
                    minHeight: 44,
                    boxSizing: 'border-box',
                    fontSize: 11,
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                    borderRadius: 8,
                    padding: 8,
                    background: 'rgba(58,58,60,0.72)',
                    color: '#fff',
                    border: '0.5px solid rgba(255,255,255,0.18)',
                  }}
                />
              </label>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <button type="button" data-ss="attempts-import-apply" onClick={applyImportLog} style={actionBtnStyle}>
                  Импортировать JSON
                </button>
                <button
                  type="button"
                  data-ss="attempts-import-cancel"
                  onClick={() => {
                    setImportOpen(false);
                    setImportError(null);
                  }}
                  style={actionBtnStyle}
                >
                  Отмена
                </button>
              </div>
            </div>
          )}
          {saveError && (
            <div
              data-attempts-save-error
              role="status"
              aria-live="polite"
              style={{ fontSize: 11, color: '#ff9f0a', lineHeight: 1.45 }}
            >
              ⚠ Дневник попыток не сохранён (квота/приватный режим) — изменения пропадут после перезагрузки.
            </div>
          )}
          {mockHint && (
            <div data-attempts-mock-hint role="status" aria-live="polite" style={{ fontSize: 10, color: '#ff9f0a' }}>
              mock — план, а не результат: 3/3 не подставляются, отметьте зачётные попытки вручную
            </div>
          )}
          {copyStatus && (
            <div
              data-attempts-copy-status={copyStatus}
              role="status"
              aria-live="polite"
              style={{
                fontSize: 10.5,
                color: copyStatus === 'ok' ? '#30d158' : '#ff9f0a',
                lineHeight: 1.45,
              }}
            >
              {copyStatus === 'ok' ? 'Скопировано' : 'Не удалось скопировать'}
            </div>
          )}
          {exportFallback && (
            <textarea
              readOnly
              aria-label="Экспорт дневника"
              value={exportFallback}
              rows={3}
              style={{
                width: '100%',
                minHeight: 44,
                fontSize: 10,
                borderRadius: 8,
                padding: 6,
                background: 'rgba(58,58,60,0.72)',
                color: '#fff',
                border: '0.5px solid rgba(255,255,255,0.18)',
              }}
            />
          )}
          {importError && (
            <div
              data-attempts-import-error
              role="status"
              aria-live="polite"
              style={{ fontSize: 10, color: '#ff9f0a', lineHeight: 1.45 }}
            >
              {importError}
            </div>
          )}
          {shownEntries.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ fontSize: 10, color: TEXT_3 }}>Последние старты (нажмите счёт, чтобы поправить):</div>
              {shownEntries.map(({ entry, index }) => (
                <div
                  key={`${entry.date}-${index}`}
                  style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', fontSize: 11 }}
                >
                  <span style={{ fontVariantNumeric: 'tabular-nums' }}>{entry.date}</span>
                  <button
                    type="button"
                    aria-label={`Рывок ${entry.date}`}
                    title="Клик: зачётные попытки 0→1→2→3"
                    onClick={() => cycleEntry(index, 'snatchMade')}
                    style={entryBtnStyle}
                  >
                    рывок {entry.snatchMade}/3
                  </button>
                  <button
                    type="button"
                    aria-label={`Толчок ${entry.date}`}
                    title="Клик: зачётные попытки 0→1→2→3"
                    onClick={() => cycleEntry(index, 'cleanJerkMade')}
                    style={entryBtnStyle}
                  >
                    толчок {entry.cleanJerkMade}/3
                  </button>
                  {entry.simulated && <span style={{ color: '#ff9f0a' }}>симуляция</span>}
                  <button
                    type="button"
                    aria-label={`Удалить старт ${entry.date}`}
                    onClick={() => deleteEntry(index)}
                    style={entryBtnStyle}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
          <div style={{ fontSize: 10, color: TEXT_3 }}>
            Модель приложения: априорка Beta(группа, 12 «виртуальных» попыток) + ваши попытки; при 0 записей
            показывается только групповая доля. Дневник хранится на устройстве.
          </div>
        </div>
      </SectionCard>

      {mock && (
        <SectionCard
          icon="🏁"
          title="Mock-старт"
          subtitle="Симуляция 3+3, не реальный старт"
          collapsible
          lazyBody
          defaultOpen={false}
          summary={`тотал ${mock.total} кг`}
        >
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 12 }}>
            <Badge>
              Рывок <Highlight color="#30d158">{mock.snatch.join(' / ')}</Highlight>
            </Badge>
            <Badge>
              Толчок <Highlight color="#30d158">{mock.cleanJerk.join(' / ')}</Highlight>
            </Badge>
            <Badge>
              Тотал <Highlight color="#f59e0b">{mock.total}</Highlight>
            </Badge>
          </div>
          {mock.warnings.length > 0 && (
            <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
              {mock.warnings.slice(0, 3).map((w, i) => (
                <div key={i} style={{ fontSize: 11, color: '#ff9f0a' }}>
                  ⚠ {w}
                </div>
              ))}
            </div>
          )}
          {mock.snatchWarmup?.length || mock.cleanJerkWarmup?.length ? (
            <div style={{ fontSize: 10, color: TEXT_3, marginTop: 4 }}>
              Разминка: рывок{' '}
              {mock.snatchWarmup?.map((w) => `${Math.round(w.pct * 100)}%×${w.reps}`).join(' → ') || '—'}
              {' · '}толчок{' '}
              {mock.cleanJerkWarmup?.map((w) => `${Math.round(w.pct * 100)}%×${w.reps}`).join(' → ') || '—'}
            </div>
          ) : null}
          <div style={{ fontSize: 10, color: TEXT_3, marginTop: 4 }}>{mock.note}</div>
          <div style={{ fontSize: 10, color: TEXT_3, marginTop: 2 }}>
            GAMX в отчёте и карточке вариантов считается от ПМ, а не от mock-тотала.
          </div>
        </SectionCard>
      )}
      <TaStrongmanMockCard plan={plan} />
      {meet && meetDay && (
        <SectionCard
          icon="⏱️"
          title="Соревновательный день"
          subtitle="Разминка до opener, окно попытки"
          collapsible
          lazyBody
          defaultOpen={false}
          summary={`рывок ${meet.snatch.opener} · толчок ${meet.cleanJerk.opener}`}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 11 }}>
            {[
              { label: 'Рывок', opener: meet.snatch.opener, steps: meetDay.snatch },
              { label: 'Толчок', opener: meet.cleanJerk.opener, steps: meetDay.cleanJerk },
            ].map((b) => (
              <div key={b.label}>
                <b>{b.label}</b> opener {b.opener} кг
                <div style={{ color: TEXT_3, marginTop: 2 }}>
                  {b.steps
                    .map(
                      (s) => `-${s.minutesBefore}м ${s.weight != null ? `${s.weight}кг×${s.reps ?? 1}` : s.activity}`,
                    )
                    .join(' · ')}
                </div>
              </div>
            ))}
            <div style={{ color: TEXT_3 }}>
              Окно попытки: {meetDay.attemptWindowMin ?? '—'} мин (оценка) · два подряд — 2 мин.
            </div>
            <div style={{ color: TEXT_3 }}>
              Диски на сторону (гриф {platesFor(meet.snatch.opener, { sex: (plan.inputSnapshot as any)?.sex }).barKg}{' '}
              кг, замки 2×2.5):{' '}
              {(
                [
                  ['рывок', meet.snatch.opener],
                  ['рывок-2', meet.snatch.second],
                  ['рывок-3', meet.snatch.third],
                  ['толчок', meet.cleanJerk.opener],
                  ['толчок-2', meet.cleanJerk.second],
                  ['толчок-3', meet.cleanJerk.third],
                ] as Array<[string, number]>
              )
                .map(([label, kg]) => {
                  const r = platesFor(kg, { sex: (plan.inputSnapshot as any)?.sex });
                  return `${label} ${kg}кг: ${platesLabel(r)}${r.remainderKg ? ' ⚠' : ''}`;
                })
                .join(' · ')}
            </div>
            <div style={{ color: TEXT_3 }}>
              {wlAttemptSuccessNote({
                sex: (plan.inputSnapshot as any)?.sex,
                bodyweight: (plan.inputSnapshot as any)?.bodyweight,
                categoryKg: (plan.inputSnapshot as any)?.wlCategoryKg,
                age,
              })}
            </div>
            <div style={{ fontSize: 10, color: TEXT_3 }}>{meetDay.notes.join(' ')}</div>
          </div>
        </SectionCard>
      )}

      <TaGamxCard plan={plan} />
    </div>
  );
};

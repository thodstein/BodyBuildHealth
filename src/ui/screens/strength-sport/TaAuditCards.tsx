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
import { useSsT } from './strength-sport-i18n';

type Props = { plan: StrengthSportPlan | null };

const PHASE_EN: Record<string, string> = {
  accumulation: 'Accumulation',
  intensification: 'Intensification',
  peaking: 'Peak',
  deload: 'Deload',
  transition: 'Transition',
  taper: 'Taper',
  integration: 'Integration',
};

const fmt = (v: number | undefined): string => (typeof v === 'number' && Number.isFinite(v) ? `${v}` : '—');

const pct = (v: number): string => `${Math.round(v * 100)}%`;
const ci80Text = (ci: [number, number], L: (ru: string, en: string) => string): string =>
  L(`80% ДИ ${pct(ci[0])}–${pct(ci[1])}`, `80% CI ${pct(ci[0])}–${pct(ci[1])}`);

const entryBtnStyle: React.CSSProperties = {
  padding: '10px 12px',
  borderRadius: 9,
  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
  background: 'var(--surface-2, #181d26)',
  color: 'var(--text, #f8fafc)',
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
  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
  background: 'var(--surface-2, #181d26)',
  color: 'var(--text, #f8fafc)',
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
  const { L } = useSsT();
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
      setImportError(
        L(
          'не удалось импортировать: нужен JSON дневника (version 1)',
          'import failed: diary JSON (version 1) required',
        ),
      );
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
  // F-15: локализованные подписи для mock-разминки и расчёта дисков.
  const snatchWarmupText = mock?.snatchWarmup?.map((w) => `${Math.round(w.pct * 100)}%×${w.reps}`).join(' → ') || '—';
  const cleanJerkWarmupText =
    mock?.cleanJerkWarmup?.map((w) => `${Math.round(w.pct * 100)}%×${w.reps}`).join(' → ') || '—';
  const meetSex = (plan.inputSnapshot as any)?.sex;
  const meetBarKg = meet ? platesFor(meet.snatch.opener, { sex: meetSex }).barKg : 0;
  const meetPlatesText = meet
    ? (
        [
          [L('рывок', 'snatch'), meet.snatch.opener],
          [L('рывок-2', 'snatch-2'), meet.snatch.second],
          [L('рывок-3', 'snatch-3'), meet.snatch.third],
          [L('толчок', 'clean & jerk'), meet.cleanJerk.opener],
          [L('толчок-2', 'clean & jerk-2'), meet.cleanJerk.second],
          [L('толчок-3', 'clean & jerk-3'), meet.cleanJerk.third],
        ] as Array<[string, number]>
      )
        .map(([label, kg]) => {
          const r = platesFor(kg, { sex: meetSex });
          return L(
            `${label} ${kg}кг: ${platesLabel(r)}${r.remainderKg ? ' ⚠' : ''}`,
            `${label} ${kg}kg: ${platesLabel(r)}${r.remainderKg ? ' ⚠' : ''}`,
          );
        })
        .join(' · ')
    : '';

  return (
    <div data-ss="ta-audit" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {ratios.length > 0 && (
        <SectionCard
          icon="⚖️"
          title={L('Соотношения лифтов', 'Lift ratios')}
          subtitle={L('Мягкая проверка, ПМ не корректируются', 'Soft check, 1RMs are not adjusted')}
          collapsible
          lazyBody
          defaultOpen={false}
          summary={L(`${ratios.length} вне коридора`, `${ratios.length} out of corridor`)}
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
          title={L('Объём и интенсивность', 'Volume and intensity')}
          subtitle={L('Повторы классики, сеты, %-зоны', 'Classic reps, sets, % zones')}
          collapsible
          lazyBody
          defaultOpen={false}
          summary={L(
            `${volume.weeks.length} нед · high ${volume.highWeeks.join(',') || '—'} / low ${volume.lowWeeks.join(',') || '—'}`,
            `${volume.weeks.length} wk · high ${volume.highWeeks.join(',') || '—'} / low ${volume.lowWeeks.join(',') || '—'}`,
          )}
        >
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 6 }}>
            {volume.highWeeks.map((w) => (
              <Badge key={`h${w}`} color="#f59e0b" bg="rgba(245,158,11,0.12)" border="rgba(245,158,11,0.22)">
                {L(`high нед ${w}`, `high wk ${w}`)}
              </Badge>
            ))}
            {volume.lowWeeks.map((w) => (
              <Badge key={`l${w}`} color="#7dd3fc" bg="rgba(56,189,248,0.10)" border="rgba(56,189,248,0.18)">
                {L(`low нед ${w}`, `low wk ${w}`)}
              </Badge>
            ))}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11 }}>
            {volume.weeks.map((w) => (
              <div
                key={w.week}
                style={{ display: 'flex', gap: 8, flexWrap: 'wrap', color: w.deload ? TEXT_3 : 'var(--text, #f8fafc)' }}
              >
                <b style={{ minWidth: 36 }}>{L(`Н${w.week}`, `W${w.week}`)}</b>
                <span>{L(`рывок ${w.snatchReps}`, `snatch ${w.snatchReps}`)}</span>
                <span>{L(`толчок ${w.cleanReps}`, `clean & jerk ${w.cleanReps}`)}</span>
                <span>{L(`присед ${w.squatSets}с`, `squat ${w.squatSets} sets`)}</span>
                <span>{L(`тяги ${w.pullSets}с`, `pulls ${w.pullSets} sets`)}</span>
                <span>
                  {L(
                    `ср. ${w.avgPct == null ? '—' : `${w.avgPct}%`}`,
                    `avg. ${w.avgPct == null ? '—' : `${w.avgPct}%`}`,
                  )}
                </span>
                <span>≥90%: {w.exposures90}</span>
                {w.deload && <span>{L('делод', 'deload')}</span>}
              </div>
            ))}
          </div>
          <div style={{ fontSize: 10, color: TEXT_3, marginTop: 6 }}>{volume.note}</div>
        </SectionCard>
      )}

      {inol && inol.weeks.length > 0 && (
        <SectionCard
          icon="🧮"
          title={L('INOL: нагрузка классики', 'INOL: classic lift load')}
          subtitle={L('Comp = рывок + толчок, STR отдельно', 'Comp = snatch + clean & jerk, STR separately')}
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
                style={{ display: 'flex', gap: 8, flexWrap: 'wrap', color: w.status === 'high' ? '#ff9f0a' : 'var(--text, #f8fafc)' }}
              >
                <b style={{ minWidth: 36 }}>{L(`Н${w.week}`, `W${w.week}`)}</b>
                <span>{L(ruLabel(PHASE_RU, w.phase), PHASE_EN[w.phase] ?? w.phase)}</span>
                <span>Comp {w.compInol}</span>
                <span>
                  {w.target
                    ? L(`цель ${w.target[0]}–${w.target[1]}`, `target ${w.target[0]}–${w.target[1]}`)
                    : L('цель —', 'target —')}
                </span>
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
          title={L('Прогноз пика', 'Peak forecast')}
          subtitle={L(`Шумовая полоса ±${forecast.noisePct}%`, `Noise band ±${forecast.noisePct}%`)}
          collapsible
          lazyBody
          defaultOpen={false}
          summary={L(
            `тотал ${forecast.totalRange[0]}–${forecast.totalRange[1]} кг`,
            `total ${forecast.totalRange[0]}–${forecast.totalRange[1]} kg`,
          )}
        >
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 12, marginBottom: 6 }}>
            <Badge>
              {L('Рывок', 'Snatch')} <Highlight color="#30d158">{fmt(forecast.projectedMax.snatch)}</Highlight>
            </Badge>
            <Badge>
              {L('Толчок', 'Clean & Jerk')}{' '}
              <Highlight color="#30d158">{fmt(forecast.projectedMax.cleanJerk)}</Highlight>
            </Badge>
            <Badge>
              {L('Присед', 'Squat')} <Highlight color="#7dd3fc">{fmt(forecast.projectedMax.backSquat)}</Highlight>
            </Badge>
            <Badge>
              {L('Тотал', 'Total')}{' '}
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
          title={L('Авторегуляция', 'Autoregulation')}
          subtitle={L(`Уровень: ${auto.level}`, `Level: ${auto.level}`)}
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
        title={L('Уровни доказательности', 'Evidence levels')}
        subtitle={L('низкий/эвристика — не автоправка веса', 'low/heuristic — no automatic weight adjustment')}
        collapsible
        lazyBody
        defaultOpen={false}
        summary={L(
          'пороги и практики: источник · дизайн · уровень',
          'thresholds and practices: source · design · level',
        )}
      >
        <div
          data-ss="evidence-levels"
          style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 10, color: TEXT_3, lineHeight: 1.45 }}
        >
          <div>
            {L(
              'Уровни доказательности (низкий/эвристика — не автоправка веса)',
              'Evidence levels (low/heuristic — no automatic weight adjustment)',
            )}
          </div>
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
          title={L('Готовность новичка', 'Beginner readiness')}
          subtitle={L('IWF L1: полные движения после power-элементов', 'IWF L1: full movements after power elements')}
          collapsible
          lazyBody
          defaultOpen={false}
          summary={
            readiness.stage === 'full'
              ? L('классика разблокирована', 'classic lifts unlocked')
              : L('power/hang-блок', 'power/hang block')
          }
        >
          <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>{readiness.note}</div>
          {readiness.missing.length > 0 && (
            <div style={{ fontSize: 11, color: '#ff9f0a', marginTop: 6 }}>
              {L('Не отмечено:', 'Not marked:')} {readiness.missing.join(', ')}
            </div>
          )}
        </SectionCard>
      )}

      {masters && (
        <SectionCard
          icon="🧓"
          title={`Masters ${masters.ageGroup}`}
          subtitle={L(`Частота ≤${masters.frequencyCap}/нед`, `Frequency ≤${masters.frequencyCap}/wk`)}
          collapsible
          lazyBody
          defaultOpen={false}
          summary={L('IWF 5-летние группы', 'IWF 5-year groups')}
        >
          <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>{masters.note}</div>
          {masters.periodizationNote && (
            <div style={{ fontSize: 11, color: TEXT_3, marginTop: 6 }}>{masters.periodizationNote}</div>
          )}
          <div style={{ fontSize: 10, color: TEXT_3, marginTop: 4 }}>{masters.source}</div>
        </SectionCard>
      )}

      {female && (
        <SectionCard
          icon="♀"
          title={L('Женский скрининг', 'Female screening')}
          subtitle={L('Подсказки, не диагноз', 'Prompts, not a diagnosis')}
          collapsible
          lazyBody
          defaultOpen={false}
          summary={
            female.flags.length
              ? L(`${female.flags.length} флаг(ов)`, `${female.flags.length} flag(s)`)
              : L('без флагов', 'no flags')
          }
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
        title={L('Дневник попыток', 'Attempt diary')}
        subtitle={L('Личная статистика + группа → вероятность зачёта', 'Personal stats + group → make probability')}
        collapsible
        lazyBody
        defaultOpen={false}
        summary={
          attemptStats.meets
            ? L(
                `${attemptStats.meets} старт(ов) · рывок ${snProb.label}`,
                `${attemptStats.meets} meet(s) · snatch ${snProb.label}`,
              )
            : attemptLog.length
              ? L(`${attemptLog.length} симуляц. (не в статистике)`, `${attemptLog.length} simulated (not in stats)`)
              : L('нет записей — только групповая оценка', 'no entries — group estimate only')
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
          <div style={{ color: TEXT_3 }}>
            {L(
              `Групповая таблица (элита, Erdağı 2024): рывок ${groupRows ? 'есть' : 'нет (нужен пол/вес)'} · это ориентир, а не прогноз.`,
              `Group table (elite, Erdağı 2024): snatch ${groupRows ? 'available' : 'none (sex/weight required)'} · this is guidance, not a forecast.`,
            )}
          </div>
          <div>
            <b>{L('Рывок:', 'Snatch:')}</b>{' '}
            {snHasData ? (
              <>
                {pct(snProb.p)} <span style={{ color: TEXT_3 }}>({ci80Text(snProb.ci80, L)})</span>
              </>
            ) : (
              snProb.label
            )}
          </div>
          {snHasData && <div style={{ fontSize: 10, color: TEXT_3 }}>{snProb.label}</div>}
          <div>
            <b>{L('Толчок:', 'Clean & Jerk:')}</b>{' '}
            {cjHasData ? (
              <>
                {pct(cjProb.p)} <span style={{ color: TEXT_3 }}>({ci80Text(cjProb.ci80, L)})</span>
              </>
            ) : (
              cjProb.label
            )}
          </div>
          {cjHasData && <div style={{ fontSize: 10, color: TEXT_3 }}>{cjProb.label}</div>}
          {attemptStats.byAttempt.snatch.some((c) => c.attempts > 0) && (
            <div style={{ fontSize: 10, color: TEXT_3 }}>
              {L(
                `По попыткам (модель): рывок ${([1, 2, 3] as const)
                  .map((a) => attemptNumberProbability(groupRows, attemptStats, 'snatch', a))
                  .map((x) => `${x.label.split(':')[0]} ${Math.round(x.p * 100)}%`)
                  .join(' · ')}`,
                `By attempt (model): snatch ${([1, 2, 3] as const)
                  .map((a) => attemptNumberProbability(groupRows, attemptStats, 'snatch', a))
                  .map((x) => `${x.label.split(':')[0]} ${Math.round(x.p * 100)}%`)
                  .join(' · ')}`,
              )}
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
                  <span>{L(label, lift === 'snatch' ? 'Snatch' : 'Clean & Jerk')}:</span>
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
              {L('+ старт', '+ meet')}
            </button>
            {mock && (
              <button type="button" onClick={takeMockAttempts} style={actionBtnStyle}>
                {L('взять из mock', 'take from mock')}
              </button>
            )}
            <button type="button" onClick={copyExportLog} style={actionBtnStyle}>
              {L('экспорт', 'export')}
            </button>
            <button
              type="button"
              data-ss="attempts-import-toggle"
              aria-expanded={importOpen}
              onClick={toggleImportLog}
              style={actionBtnStyle}
            >
              {L('импорт', 'import')}
            </button>
            {attemptLog.length > 0 && !clearConfirm && (
              <button
                type="button"
                data-ss="attempts-clear"
                onClick={() => setClearConfirm(true)}
                style={{ ...actionBtnStyle, opacity: 0.7 }}
              >
                {L('очистить', 'clear')}
              </button>
            )}
          </div>
          {clearConfirm && attemptLog.length > 0 && (
            <div
              data-ss="attempts-clear-confirm"
              role="group"
              aria-label={L('Подтверждение очистки дневника попыток', 'Confirm clearing the attempt diary')}
              style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', fontSize: 11 }}
            >
              <span role="status" aria-live="polite" style={{ color: '#ff9f0a', lineHeight: 1.45 }}>
                {L('Точно очистить?', 'Clear for sure?')}
              </span>
              <button
                type="button"
                data-ss="attempts-clear-confirm-yes"
                onClick={clearAttemptLog}
                style={{ ...actionBtnStyle, border: '1px solid rgba(255,159,10,0.5)', color: '#ff9f0a' }}
              >
                {L('Очистить', 'Clear')}
              </button>
              <button
                type="button"
                data-ss="attempts-clear-confirm-no"
                onClick={() => setClearConfirm(false)}
                style={actionBtnStyle}
              >
                {L('Отмена', 'Cancel')}
              </button>
            </div>
          )}
          {importOpen && (
            <div data-ss="attempts-import-panel" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 10, color: TEXT_3 }}>
                {L(
                  'Вставьте JSON дневника попыток (экспорт, version 1)',
                  'Paste attempt diary JSON (export, version 1)',
                )}
                <textarea
                  data-ss="attempts-import-text"
                  aria-label={L('JSON дневника попыток', 'Attempt diary JSON')}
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
                    background: 'var(--surface-2, #181d26)',
                    color: 'var(--text, #f8fafc)',
                    border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                  }}
                />
              </label>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <button type="button" data-ss="attempts-import-apply" onClick={applyImportLog} style={actionBtnStyle}>
                  {L('Импортировать JSON', 'Import JSON')}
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
                  {L('Отмена', 'Cancel')}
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
              {L(
                '⚠ Дневник попыток не сохранён (квота/приватный режим) — изменения пропадут после перезагрузки.',
                '⚠ Attempt diary not saved (quota/private mode) — changes will be lost after reload.',
              )}
            </div>
          )}
          {mockHint && (
            <div data-attempts-mock-hint role="status" aria-live="polite" style={{ fontSize: 10, color: '#ff9f0a' }}>
              {L(
                'mock — план, а не результат: 3/3 не подставляются, отметьте зачётные попытки вручную',
                'mock is a plan, not a result: 3/3 are not filled in, mark good attempts manually',
              )}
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
              {copyStatus === 'ok' ? L('Скопировано', 'Copied') : L('Не удалось скопировать', 'Copy failed')}
            </div>
          )}
          {exportFallback && (
            <textarea
              readOnly
              aria-label={L('Экспорт дневника', 'Diary export')}
              value={exportFallback}
              rows={3}
              style={{
                width: '100%',
                minHeight: 44,
                fontSize: 10,
                borderRadius: 8,
                padding: 6,
                background: 'var(--surface-2, #181d26)',
                color: 'var(--text, #f8fafc)',
                border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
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
              <div style={{ fontSize: 10, color: TEXT_3 }}>
                {L('Последние старты (нажмите счёт, чтобы поправить):', 'Recent meets (click the score to edit):')}
              </div>
              {shownEntries.map(({ entry, index }) => (
                <div
                  key={`${entry.date}-${index}`}
                  style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', fontSize: 11 }}
                >
                  <span style={{ fontVariantNumeric: 'tabular-nums' }}>{entry.date}</span>
                  <button
                    type="button"
                    aria-label={L(`Рывок ${entry.date}`, `Snatch ${entry.date}`)}
                    title={L('Клик: зачётные попытки 0→1→2→3', 'Click: good attempts 0→1→2→3')}
                    onClick={() => cycleEntry(index, 'snatchMade')}
                    style={entryBtnStyle}
                  >
                    {L(`рывок ${entry.snatchMade}/3`, `snatch ${entry.snatchMade}/3`)}
                  </button>
                  <button
                    type="button"
                    aria-label={L(`Толчок ${entry.date}`, `Clean & Jerk ${entry.date}`)}
                    title={L('Клик: зачётные попытки 0→1→2→3', 'Click: good attempts 0→1→2→3')}
                    onClick={() => cycleEntry(index, 'cleanJerkMade')}
                    style={entryBtnStyle}
                  >
                    {L(`толчок ${entry.cleanJerkMade}/3`, `clean & jerk ${entry.cleanJerkMade}/3`)}
                  </button>
                  {entry.simulated && <span style={{ color: '#ff9f0a' }}>{L('симуляция', 'simulated')}</span>}
                  <button
                    type="button"
                    aria-label={L(`Удалить старт ${entry.date}`, `Delete meet ${entry.date}`)}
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
            {L(
              'Модель приложения: априорка Beta(группа, 12 «виртуальных» попыток) + ваши попытки; при 0 записей показывается только групповая доля. Дневник хранится на устройстве.',
              'App model: Beta prior (group, 12 “virtual” attempts) + your attempts; with 0 entries only the group share is shown. The diary is stored on the device.',
            )}
          </div>
        </div>
      </SectionCard>

      {mock && (
        <SectionCard
          icon="🏁"
          title={L('Mock-старт', 'Mock meet')}
          subtitle={L('Симуляция 3+3, не реальный старт', 'Simulation 3+3, not a real meet')}
          collapsible
          lazyBody
          defaultOpen={false}
          summary={L(`тотал ${mock.total} кг`, `total ${mock.total} kg`)}
        >
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 12 }}>
            <Badge>
              {L('Рывок', 'Snatch')} <Highlight color="#30d158">{mock.snatch.join(' / ')}</Highlight>
            </Badge>
            <Badge>
              {L('Толчок', 'Clean & Jerk')} <Highlight color="#30d158">{mock.cleanJerk.join(' / ')}</Highlight>
            </Badge>
            <Badge>
              {L('Тотал', 'Total')} <Highlight color="#f59e0b">{mock.total}</Highlight>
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
              {L(
                `Разминка: рывок ${snatchWarmupText} · толчок ${cleanJerkWarmupText}`,
                `Warm-up: snatch ${snatchWarmupText} · clean & jerk ${cleanJerkWarmupText}`,
              )}
            </div>
          ) : null}
          <div style={{ fontSize: 10, color: TEXT_3, marginTop: 4 }}>{mock.note}</div>
          <div style={{ fontSize: 10, color: TEXT_3, marginTop: 2 }}>
            {L(
              'GAMX в отчёте и карточке вариантов считается от ПМ, а не от mock-тотала.',
              'GAMX in the report and variants card is calculated from 1RM, not from the mock total.',
            )}
          </div>
        </SectionCard>
      )}
      <TaStrongmanMockCard plan={plan} />
      {meet && meetDay && (
        <SectionCard
          icon="⏱️"
          title={L('Соревновательный день', 'Meet day')}
          subtitle={L('Разминка до opener, окно попытки', 'Warm-up to opener, attempt window')}
          collapsible
          lazyBody
          defaultOpen={false}
          summary={L(
            `рывок ${meet.snatch.opener} · толчок ${meet.cleanJerk.opener}`,
            `snatch ${meet.snatch.opener} · clean & jerk ${meet.cleanJerk.opener}`,
          )}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 11 }}>
            {[
              { label: L('Рывок', 'Snatch'), opener: meet.snatch.opener, steps: meetDay.snatch },
              {
                label: L('Толчок', 'Clean & Jerk'),
                opener: meet.cleanJerk.opener,
                steps: meetDay.cleanJerk,
              },
            ].map((b) => (
              <div key={b.label}>
                <b>{b.label}</b> {L(`opener ${b.opener} кг`, `opener ${b.opener} kg`)}
                <div style={{ color: TEXT_3, marginTop: 2 }}>
                  {b.steps
                    .map((s) =>
                      L(
                        `-${s.minutesBefore}м ${s.weight != null ? `${s.weight}кг×${s.reps ?? 1}` : s.activity}`,
                        `-${s.minutesBefore}m ${s.weight != null ? `${s.weight}kg×${s.reps ?? 1}` : s.activity}`,
                      ),
                    )
                    .join(' · ')}
                </div>
              </div>
            ))}
            <div style={{ color: TEXT_3 }}>
              {L(
                `Окно попытки: ${meetDay.attemptWindowMin ?? '—'} мин (оценка) · два подряд — 2 мин.`,
                `Attempt window: ${meetDay.attemptWindowMin ?? '—'} min (estimate) · two consecutive — 2 min.`,
              )}
            </div>
            <div style={{ color: TEXT_3 }}>
              {L(
                `Диски на сторону (гриф ${meetBarKg} кг, замки 2×2.5): ${meetPlatesText}`,
                `Plates per side (bar ${meetBarKg} kg, collars 2×2.5): ${meetPlatesText}`,
              )}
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

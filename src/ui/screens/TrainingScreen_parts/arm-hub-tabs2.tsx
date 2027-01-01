/**
 * arm-hub-tabs2.tsx — табы хаба «Давление», «Сила», «Сухожилие/Восстановление».
 * Чистая презентация (props H: any), логика живёт в ArmDiagnosticsHub.
 * Строки, плейсхолдеры, inputMode и aria 1-в-1.
 */
import React from 'react';
import { profileOpponent } from '../../../engines/arm/arm-matchup.engine';
import { getSideRef, getBackRef } from '../../../engines/arm/arm-force-capture.engine';
import { analyzeTableIq, tableIqTrend } from '../../../engines/arm/arm-table-iq.engine';
import { ARM_BIOMECH } from '../../../engines/arm/arm-biomechanics.engine';
import { HUMERUS_CHECKS, checkHumerusChecklist } from '../../../engines/arm/arm-humerus-checklist.engine';
import { armConsentGranted } from '../../../engines/arm/arm-consent';
import { erIrVerdict } from '../../../engines/arm/arm-shoulder-erir.engine';
import { AdSec, AdGrid, AdField, AdChip, AdSwitch, AdSheetSelect, AdBtn, AdBanner } from './arm-design-system';
import { Icon } from '../../kit/Icon';
import {
  armL,
  WP_LABEL_SHORT,
  benchLevelRu,
  HUB_TECHNIQUE_RU,
  HUB_DIRECTION_RU,
  LEVEL_OPTS,
  wpLabelShort,
  muscleRu,
  specKindRu,
  sideRu,
  rehabPhaseRu,
  rehabInjuryRu,
  mobilityFailRu,
  fTestRu,
  benchMetricRu,
} from './arm-hub-shared';
import { ArmPickBlock } from './arm-hub-pick';
import { VideoHubLinkCard } from './VideoHubLinkCard';
import { ruCount, RU_SETS } from '../../../engines/ru-plural';
import { armLDeep, useArmLang } from '../../../data/arm-i18n';

/** Маркер степени асимметрии (не эмодзи): держит шаблонный ключ словаря «По хвату {0}% {1}». */
const SEVERITY_DOT = '●';

/** PRO-3 P8: позиционный чек-лист — локальный стейт ритуала (персистится в he_arm_humerus_checks).
 * PRO-5 №5: явные проходы/провалы уезжают в he_arm_humerus_checks — мост в конструктор (ось/warmup).
 * Три состояния чека: unknown (?) → pass → fail → unknown; пустой чек-лист не «зелёный». */
/** «N сет(а/ов)» с локализованным словом (RU — прежний ruCount байт-в-байт). */
function armSetsCount(n: number): string {
  return ruCount(n, RU_SETS).replace(/(сетов|сета|сет)/, (w) => armL(w));
}

/** Заметка авторегуляции из движка: сегменты « · » через словарь, «Объём ×N» — префиксом. */
function armAutoregNote(note: string): string {
  return note
    .split(' · ')
    .map((part) => (part.startsWith('Объём ×') ? `${armL('Объём ×')}${part.slice('Объём ×'.length)}` : armL(part)))
    .join(' · ');
}

const HUMERUS_CHECKS_KEY = 'he_arm_humerus_checks';
type HumerusCheckState = { passed: string[]; failed: string[] };
const EMPTY_HUMERUS_CHECKS: HumerusCheckState = { passed: [], failed: [] };
function loadHumerusChecks(consent: boolean): HumerusCheckState {
  if (!consent || !armConsentGranted()) return EMPTY_HUMERUS_CHECKS;
  try {
    if (typeof localStorage === 'undefined') return EMPTY_HUMERUS_CHECKS;
    const j = JSON.parse(localStorage.getItem(HUMERUS_CHECKS_KEY) || 'null');
    const ids = new Set(HUMERUS_CHECKS.map((c) => c.id));
    const pick = (v: unknown): string[] =>
      Array.isArray(v)
        ? Array.from(new Set(v.filter((x: unknown): x is string => typeof x === 'string' && ids.has(x))))
        : [];
    const failed = pick(j?.failed);
    const passed = pick(j?.passed).filter((id) => !failed.includes(id));
    return { passed, failed };
  } catch {
    return EMPTY_HUMERUS_CHECKS;
  }
}
function HumerusChecklist({
  consent,
  onChanged,
}: {
  consent: boolean;
  onChanged?: (checks?: HumerusCheckState) => void;
}) {
  useArmLang();
  // Аудит 2026-11: провалы писались в localStorage, но при ремаунте таба снова были «pass» —
  // инициализируем из сохранённого; пишем только на действие (mount не должен врать мосту).
  // Consent 2026-12: без согласия чек-лист живёт только в памяти и не читает старые данные.
  const [checks, setChecks] = React.useState<HumerusCheckState>(() => loadHumerusChecks(consent));
  const checksRef = React.useRef(checks);
  checksRef.current = checks;
  const onChangedRef = React.useRef(onChanged);
  onChangedRef.current = onChanged;
  React.useEffect(() => {
    const loaded = loadHumerusChecks(consent);
    checksRef.current = loaded;
    setChecks(loaded);
    try {
      // Синхронизируем in-memory ось с перечитанным состоянием (смена согласия:
      // без согласия storage не читается → axisOk снова null).
      onChangedRef.current?.(loaded);
    } catch {
      /* noop */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consent]);
  const toggle = (id: string) => {
    const prev = checksRef.current;
    const isFailed = prev.failed.includes(id);
    const isPassed = prev.passed.includes(id);
    let next: HumerusCheckState;
    if (!isPassed && !isFailed) next = { passed: [...prev.passed, id], failed: prev.failed };
    else if (isPassed) next = { passed: prev.passed.filter((x) => x !== id), failed: [...prev.failed, id] };
    else next = { passed: prev.passed, failed: prev.failed.filter((x) => x !== id) };
    checksRef.current = next;
    try {
      // `touchedAt` — МОМЕНТ ВО ВРЕМЕНИ, а не календарный день, поэтому здесь
      // UTC-таймстемп без среза: контракт канона различает «календарную дату»
      // (только из core/local-date) и «событие» (updatedAt/touchedAt — UTC).
      if (consent && armConsentGranted() && typeof localStorage !== 'undefined')
        localStorage.setItem(
          HUMERUS_CHECKS_KEY,
          JSON.stringify({ passed: next.passed, failed: next.failed, touchedAt: new Date().toISOString() }),
        );
    } catch {
      /* noop */
    }
    setChecks(next);
    // Wave 14 (review): родитель пересчитывает mvDanger (ось/стоп-панель) по
    // изменению чек-листа; состояние передаём и в памяти (без согласия storage
    // не читается, иначе in-memory fail не отражался в Danger).
    try {
      onChanged?.(next);
    } catch {
      /* noop */
    }
  };
  const res = checkHumerusChecklist(checks.failed, checks.passed);
  return (
    <div>
      <div className="ad-chips" data-arm="humerus-checks">
        {HUMERUS_CHECKS.map((c) => {
          const state = checks.failed.includes(c.id) ? 'fail' : checks.passed.includes(c.id) ? 'pass' : 'unknown';
          const label = armL(c.label);
          return (
            <AdChip
              key={c.id}
              active={state === 'pass'}
              tone={state === 'fail' ? 'red' : state === 'pass' ? 'green' : undefined}
              dim={state === 'unknown'}
              data-check-state={state}
              onClick={() => toggle(c.id)}
              title={armL(c.hint)}
            >
              {state === 'fail' ? (
                <>
                  <Icon name="x" size={14} />
                  {label}
                </>
              ) : state === 'pass' ? (
                <>
                  <Icon name="check" size={14} />
                  {label}
                </>
              ) : (
                `? ${label}`
              )}
            </AdChip>
          );
        })}
      </div>
      {res.stopLine && (
        <div className="ad-tip" data-arm="humerus-stop">
          {armL(
            `broken arm position — стоп: тяжёлый стол сегодня запрещён (сбоит: ${res.failedIds
              .map((id) => armL(HUMERUS_CHECKS.find((c) => c.id === id)?.label || id))
              .join(', ')})`,
          )}
        </div>
      )}
      {res.ok ? (
        <div className="ad-muted" data-arm="humerus-summary">
          {armL('Все 5 пройдены — можно к тяжёлому столу (позиция + разминка)')}
        </div>
      ) : (
        <div className="ad-muted" data-arm="humerus-summary">
          {res.assessed === 0
            ? armL(`Проверено 0 из ${res.total} — не оценено: отметь каждый чек (пройден / сбой)`)
            : armL(
                `Проверено ${res.assessed} из ${res.total}${
                  res.failedIds.length
                    ? armL(' · есть сбой')
                    : armL(' — отметь оставшиеся чеки, чтобы пустить к тяжёлому столу')
                }`,
              )}
        </div>
      )}
    </div>
  );
}

export function HubPressureTab({ H }: { H: any }) {
  useArmLang();
  const {
    state,
    setState,
    toggleWeakPoint,
    toggleLegacy,
    mockGuard,
    bwNum,
    weightClassAuto,
    tablePreview,
    muState,
    setMuState,
    saveMu,
    tiq,
    tiqFouls,
    setTiqFouls,
    tiqWin,
    setTiqWin,
    tiqSlip,
    setTiqSlip,
    tiqStrap,
    setTiqStrap,
    tiqCenter,
    setTiqCenter,
    tiqFinish,
    setTiqFinish,
    addTiqBout,
    undoTiqBout,
    clearTiqBouts,
    mvPhase,
    setMvPhase,
    mvDetail,
    setMvDetail,
    mvPhaseDiag,
    stReaction,
    setStReaction,
    stFalse,
    setStFalse,
    stCenter,
    setStCenter,
    mvStart,
    vecSR,
    setVecSR,
    vecSP,
    setVecSP,
    vecSB,
    setVecSB,
    vecSS,
    setVecSS,
    vecMR,
    setVecMR,
    vecMP,
    setVecMP,
    vecMB,
    setVecMB,
    vecMS,
    setVecMS,
    vecPR,
    setVecPR,
    vecPP,
    setVecPP,
    vecPB,
    setVecPB,
    vecPS,
    setVecPS,
    mvVector,
    tsWrist,
    setTsWrist,
    tsPron,
    setTsPron,
    tsRising,
    setTsRising,
    tsPin,
    setTsPin,
    tsR1,
    setTsR1,
    tsR3,
    setTsR3,
    mvStrength,
    flElbow,
    setFlElbow,
    flShoulder,
    setFlShoulder,
    flPeg,
    setFlPeg,
    flClean,
    setFlClean,
    flLosing,
    setFlLosing,
    mvFoul,
    dgLosing,
    setDgLosing,
    dgSideMax,
    setDgSideMax,
    dgFatigue,
    setDgFatigue,
    dgPress,
    setDgPress,
    dgElbow,
    setDgElbow,
    mvDanger,
  } = H;
  // Баланс кисти — только по реальному сохранённому плану; макет помечается явно,
  // чтобы «ok» не читался как проверенный план, которого нет.
  const wristBalance = mockGuard.mock
    ? armL('макет (реального плана нет)')
    : mockGuard.balance.length
      ? armLDeep(mockGuard.balance).join(' · ')
      : 'ok';
  return (
    <div>
      <AdGrid cols="2">
        <AdField label={armL('Side кг (блок)')}>
          <input
            value={state.sideKg}
            onChange={(e) => setState((s: any) => ({ ...s, sideKg: e.target.value }))}
            placeholder="30"
            inputMode="decimal"
          />
        </AdField>
        <AdField label={armL('Back кг (тяга)')}>
          <input
            value={state.backKg}
            onChange={(e) => setState((s: any) => ({ ...s, backKg: e.target.value }))}
            placeholder="50"
            inputMode="decimal"
          />
        </AdField>
      </AdGrid>
      <div className="ad-row">
        {[
          ['side', 'Не дожимает боком (side)'],
          ['back', 'Тяга слабая (back)'],
        ].map(([k, label]) => (
          <AdChip key={k} active={!!(state as any)[k]} tone="red" onClick={() => toggleLegacy(k as any)}>
            {armL(label)}
          </AdChip>
        ))}
      </div>
      <AdSec title={armL('Мёртвые точки давления (быстрый выбор)')} hint={armL('боковое/тяга — контроль плеча')}>
        <div className="ad-chips">
          {(['side_mid', 'side_pin', 'back_start', 'back_drag'] as string[]).map((wp) => {
            const sel = state.weakPoints.includes(wp);
            const bio = ARM_BIOMECH[wp as keyof typeof ARM_BIOMECH];
            return (
              <AdChip
                key={wp}
                active={sel}
                tone="red"
                onClick={() => toggleWeakPoint(wp)}
                title={`${armL(bio.label)} ${bio.angleRangeDeg[0]}-${bio.angleRangeDeg[1]}° → ${bio.corrections[0]}`}
              >
                {armL(WP_LABEL_SHORT[wp as keyof typeof WP_LABEL_SHORT])}{' '}
                {bio.intensityPct * 100 === 60 ? '60%' : '70%'}
              </AdChip>
            );
          })}
        </div>
        {state.weakPoints.filter((wp: string) => ['side_mid', 'side_pin', 'back_start', 'back_drag'].includes(wp))
          .length > 0 && (
          <div className="ad-muted">
            {armL('Выбрано давления:')}{' '}
            {state.weakPoints
              .filter((wp: string) => ['side_mid', 'side_pin', 'back_start', 'back_drag'].includes(wp))
              .map((wp: string) => armL(wpLabelShort(wp)))
              .join(', ')}
            <span>{armL('Боковое — прогрессия ≤10%/нед, RIR≥2, ≤3 сета/упр первые 4 нед')}</span>
            {state.weakPoints
              .filter((wp: string) => ['side_mid', 'side_pin', 'back_start', 'back_drag'].includes(wp))
              .map((wp: string) => {
                const bio = ARM_BIOMECH[wp as keyof typeof ARM_BIOMECH];
                return (
                  <div key={wp}>
                    {armL(bio.label)}: {bio.angleRangeDeg[0]}-{bio.angleRangeDeg[1]}° {armL(bio.keyJoint)}{' '}
                    {armL(' · угол н/п — контроль по технике')}
                    {wp === 'side_pin'
                      ? armL(' · дожимание оценивается вручную (по ощущению силы и времени удержания)')
                      : ''}
                    <ArmPickBlock
                      wp={wp as any}
                      top={(H.armTop3P0?.[wp] || []) as any}
                      pref={(H.armPrefCorr || {})[wp]}
                      onPick={H.setArmPrefCorr}
                    />
                  </div>
                );
              })}
          </div>
        )}
      </AdSec>
      <AdGrid cols="2">
        <AdSec title="Humerus (side)">
          <div className="ad-muted">
            {mockGuard.mock ? armL('макет (реального плана нет): ') : ''}
            {mockGuard.humerus.length
              ? armLDeep(mockGuard.humerus).join(' · ')
              : armL('Нет риска: side ≤3 сета/упр, RIR≥2, прогрессия ≤10%/нед')}
          </div>
          <div className="ad-muted" data-arm="wrist-balance">
            {armL('Баланс кисти: ')}
            {wristBalance}
          </div>
          <div className="ad-muted">
            {armL('Защита плана: боковое >6 первые 4 нед / >9 / +10%/нед — детали во вкладке P0')}
          </div>
        </AdSec>
        {/* 26.10.2026: весь видео-разбор за столом вынесен в единый хаб «Видео-лаборатория PRO» */}
        <VideoHubLinkCard
          sport="arm"
          title={armL('Видео за столом → Видео-хаб PRO')}
          returnTab="arm_diagnostics_hub"
          returnLabel={armL('Арм-диагностику')}
          onSyncResult={(r) => {
            if (r.armCycles?.length) H.onTrackCycles?.(r.armCycles);
          }}
        />
        <AdSec
          title={armL('Чек-лист плеча перед тяжёлым столом')}
          collapsible
          defaultOpen={false}
          summary={armL('5 чеков')}
        >
          <HumerusChecklist consent={!!H.consent} onChanged={H.onHumerusChanged} />
          <div className="ad-muted">
            {armL(
              'Маркеры: ось «кисть–локоть–плечо», запястье не позади плеча (81% переломов — сломанная ось). Side-прогрессия ≤10%/нед, RIR≥2.',
            )}
          </div>
        </AdSec>
        <AdSec title={armL('Side/Back vs норма WAF')}>
          <div className="ad-muted">
            Side {getSideRef(bwNum, weightClassAuto).toFixed(0)}
            {armL('кг · Back ')}
            {getBackRef(bwNum).toFixed(0)}
            {armL('кг · WAF')} {weightClassAuto}
            {armL(' (вектор и асимметрия — во вкладке «Хват»)')}
          </div>
        </AdSec>
      </AdGrid>
      <AdSec title={armL('Стол — периодизация 3/2/1 (Кузнецов VIII) — ≥50% стол')}>
        <div className="ad-strip" data-arm="hub-strip">
          {tablePreview.map(({ wk, kind }: any) => (
            <div key={wk} className="ad-stat" data-kind={kind}>
              <div className="ad-stat-v">{wk}</div>
              <div className="ad-stat-l">{armL(specKindRu(kind))}</div>
            </div>
          ))}
        </div>
      </AdSec>
      <AdSec
        title={armL('TOP: матчап + Table-IQ журнал')}
        collapsible
        defaultOpen={false}
        summary={armL(`Схваток: ${tiq.length}`)}
      >
        <AdGrid cols="3">
          <AdSheetSelect
            label={armL('Оппонент')}
            value={muState.opp}
            onChange={(v) => {
              const nv = { ...muState, opp: v };
              setMuState(nv);
              saveMu(nv);
            }}
            options={[
              { id: 'unknown', label: armL('Неизвестен') },
              { id: 'hook', label: armL('Хук'), desc: armL('давление через кулак') },
              { id: 'toproll', label: armL('Топролл'), desc: armL('раскрытие кисти') },
              { id: 'press', label: armL('Пресс'), desc: armL('жим плечом') },
              { id: 'balanced', label: armL('Универсал') },
            ]}
          />
          <AdSheetSelect
            label={armL('Рука')}
            value={muState.hand}
            onChange={(v) => {
              const nv = { ...muState, hand: v };
              setMuState(nv);
              saveMu(nv);
            }}
            options={[
              { id: 'unknown', label: '—' },
              { id: 'high', label: armL('Верхний'), desc: armL('верхний хват') },
              { id: 'low', label: armL('Нижний'), desc: armL('нижний хват') },
              { id: 'neutral', label: armL('Нейтраль') },
            ]}
          />
          <AdField label={armL('Δ веса, кг')}>
            <input
              inputMode="decimal"
              value={muState.wd}
              onChange={(e) => {
                const v = { ...muState, wd: e.target.value };
                setMuState(v);
                saveMu(v);
              }}
              placeholder="0"
            />
          </AdField>
        </AdGrid>
        {(() => {
          try {
            if (muState.opp === 'unknown' && !muState.wd) return null;
            const mp = profileOpponent({
              myTechnique: state.technique,
              oppStyle: muState.opp,
              oppHand: muState.hand,
              weightDeltaKg: parseFloat(muState.wd) || 0,
            });
            return (
              <div className="ad-muted">
                {armL('Матчап: ')}
                {armL(mp.note)}
                {armL(' Приоритет:')}{' '}
                {mp.priorityMuscles
                  .slice(0, 3)
                  .map((m) => armL(muscleRu(m)))
                  .join(', ')}
                . {armL(mp.gameplan[0])}
              </div>
            );
          } catch {
            return null;
          }
        })()}
        {(() => {
          try {
            const pts: string[] = state.weakPoints || [];
            if (!pts.length) return null;
            if (muState.opp === 'unknown' && !muState.wd)
              return (
                <div className="ad-muted">
                  {armL('Связка: точки ')}
                  {pts.map((wp) => armL(wpLabelShort(wp))).join(', ')}{' '}
                  {armL(' — выбери оппонента выше, и стол скажет, куда бить.')}
                </div>
              );
            const mp = profileOpponent({
              myTechnique: state.technique,
              oppStyle: muState.opp,
              oppHand: muState.hand,
              weightDeltaKg: parseFloat(muState.wd) || 0,
            });
            const mus = Array.from(new Set(pts.flatMap((wp: string) => (ARM_BIOMECH as any)[wp]?.weakMuscles || [])));
            const hit = mp.priorityMuscles.filter((m: string) => mus.includes(m));
            return (
              <div className="ad-tip">
                {armL('Связка: точки ')}
                {pts.map((wp) => armL(wpLabelShort(wp))).join(', ')} (
                {mus
                  .slice(0, 4)
                  .map((m: string) => armL(muscleRu(m)))
                  .join('/')}
                {armL(') × соперник ')}
                {armL(HUB_TECHNIQUE_RU[muState.opp] || muState.opp)} →{' '}
                {hit.length
                  ? `${armL('бей в')} ${hit.map((m: string) => armL(muscleRu(m))).join(', ')}`
                  : armL('прямых пересечений нет — качай приоритет соперника')}{' '}
                · {armL(mp.gameplan[0])}
              </div>
            );
          } catch {
            return null;
          }
        })()}
        <div className="ad-sec-t">
          {armL('Table-IQ: схватки (')}
          {tiq.length})
        </div>
        <AdGrid cols="auto-sm">
          <AdField label={armL('Фолы')}>
            <input
              inputMode="numeric"
              aria-label={armL('Фолы за схватку')}
              value={tiqFouls}
              onChange={(e) => setTiqFouls(e.target.value)}
              placeholder="0"
            />
          </AdField>
          <AdField label={armL('Центр, с')}>
            <input
              inputMode="decimal"
              value={tiqCenter}
              onChange={(e) => setTiqCenter(e.target.value)}
              placeholder="—"
            />
          </AdField>
          <AdField label={armL('Финиш, с')}>
            <input
              inputMode="decimal"
              value={tiqFinish}
              onChange={(e) => setTiqFinish(e.target.value)}
              placeholder="—"
            />
          </AdField>
        </AdGrid>
        <div className="ad-row">
          <AdSwitch checked={tiqWin} onChange={setTiqWin} label={armL('Победа')} />
          <AdSwitch checked={tiqSlip} onChange={setTiqSlip} label={armL('Срыв')} />
          <AdSwitch checked={tiqStrap} onChange={setTiqStrap} label={armL('Ремень')} />
          <AdBtn variant="dark" onClick={addTiqBout}>
            {armL('＋ Схватка')}
          </AdBtn>
          {tiq.length > 0 && (
            <AdBtn variant="dark" onClick={undoTiqBout}>
              {armL('↩ Отменить')}
            </AdBtn>
          )}
          {tiq.length > 0 && (
            <AdBtn variant="dark" onClick={clearTiqBouts}>
              <Icon name="trash" size={16} />
              {armL('Очистить')}
            </AdBtn>
          )}
        </div>
        {(() => {
          try {
            if (!tiq.length)
              return (
                <div className="ad-muted">
                  {armL('Веди журнал схваток: фолы/срывы/ремень/центр/финиш — стол скажет, что чинить.')}
                </div>
              );
            const iq = analyzeTableIq({ bouts: tiq });
            const trend = tableIqTrend(tiq);
            return (
              <div className="ad-sec ad-bio" data-valid="na" data-arm="tiq-out">
                <div>{armL(iq.note)}</div>
                {iq.levers.map((l: string, i: number) => (
                  <div key={i} className="ad-finding" data-level="warn">
                    • {armL(l)}
                  </div>
                ))}
                <div className="ad-muted">{armL(trend.note)}</div>
              </div>
            );
          } catch {
            return null;
          }
        })()}
        <div className="ad-sec-t">{armL('Фаза срыва (в журнал выше)')}</div>
        <AdGrid cols="auto-sm">
          <AdSheetSelect
            label={armL('Где сыпешься')}
            value={mvPhase || ''}
            onChange={(v) => setMvPhase(v)}
            options={[
              { id: '', label: '—' },
              { id: 'setup', label: armL('Установка'), desc: armL('постановка хвата') },
              { id: 'readygo', label: 'Ready…Go', desc: armL('ожидание команды') },
              { id: 'start', label: armL('Старт'), desc: armL('0–1 с после Go') },
              { id: 'mid', label: armL('Середина'), desc: armL('борьба за центр') },
              { id: 'pin', label: armL('Пин'), desc: armL('дожимание') },
            ]}
          />
          <AdField label={armL('Деталь срыва')}>
            <input
              value={mvDetail || ''}
              onChange={(e) => setMvDetail(e.target.value)}
              placeholder={armL('напр. открывают пальцы')}
              aria-label={armL('Деталь срыва')}
            />
          </AdField>
        </AdGrid>
        {mvPhaseDiag && (mvPhaseDiag as any).phase ? (
          <div className="ad-tip" data-arm="mv-phase-out">
            {armL((mvPhaseDiag as any).note)}
          </div>
        ) : (
          <div className="ad-muted">
            {armL('Отметь фазу — новая запись журнала понесёт её с собой, а топ-3 получит бонус точки своей фазы.')}
          </div>
        )}
      </AdSec>
      <AdSec
        title={armL('Движение схватки P1–P6')}
        collapsible
        defaultOpen={false}
        summary={armL('старт · векторы · сила стола · danger · фолы')}
      >
        <div className="ad-sec-t">{armL('Старт: реакция на Go')}</div>
        <AdGrid cols="auto-sm">
          <AdField label={armL('Реакция, мс')}>
            <input
              inputMode="numeric"
              value={stReaction || ''}
              onChange={(e) => setStReaction(e.target.value)}
              placeholder={armL('напр. 280')}
              aria-label={armL('Реакция на Go, мс')}
            />
          </AdField>
          <AdField label={armL('Фальстарты')}>
            <input
              inputMode="numeric"
              value={stFalse || ''}
              onChange={(e) => setStFalse(e.target.value)}
              placeholder="0"
              aria-label={armL('Фальстарты')}
            />
          </AdField>
          <AdField label={armL('Центр, мс')}>
            <input
              inputMode="numeric"
              value={stCenter || ''}
              onChange={(e) => setStCenter(e.target.value)}
              placeholder={armL('напр. 1200')}
              aria-label={armL('Захват центра, мс')}
            />
          </AdField>
        </AdGrid>
        {mvStart && (mvStart as any).level !== 'nodata' ? (
          <div className="ad-tip" data-arm="mv-start-out">
            {armL((mvStart as any).note)}
            {(mvStart as any).centerNote ? ' ' + armL((mvStart as any).centerNote) : ''}
          </div>
        ) : (
          <div className="ad-muted">
            {armL('Канон хаба: реакция ≤350мс, 0 фальстартов. Центр: ≤1с захват / ≤2.5с середняк / >2.5с старта нет.')}
          </div>
        )}
        <div className="ad-sec-t">{armL('Векторы 0–10: старт / середина / пин')}</div>
        <AdGrid cols="auto-sm">
          <AdField label={armL('Старт: R (райзинг)')}>
            <input
              inputMode="decimal"
              value={vecSR || ''}
              onChange={(e) => setVecSR(e.target.value)}
              placeholder="R"
              aria-label={armL('Старт райзинг')}
            />
          </AdField>
          <AdField label={armL('Старт: P (пронация)')}>
            <input
              inputMode="decimal"
              value={vecSP || ''}
              onChange={(e) => setVecSP(e.target.value)}
              placeholder="P"
              aria-label={armL('Старт пронация')}
            />
          </AdField>
          <AdField label={armL('Старт: B (тяга)')}>
            <input
              inputMode="decimal"
              value={vecSB || ''}
              onChange={(e) => setVecSB(e.target.value)}
              placeholder="B"
              aria-label={armL('Старт тяга')}
            />
          </AdField>
          <AdField label={armL('Старт: S (бок)')}>
            <input
              inputMode="decimal"
              value={vecSS || ''}
              onChange={(e) => setVecSS(e.target.value)}
              placeholder="S"
              aria-label={armL('Старт бок')}
            />
          </AdField>
        </AdGrid>
        <AdGrid cols="auto-sm">
          <AdField label={armL('Середина: R (райзинг)')}>
            <input
              inputMode="decimal"
              value={vecMR || ''}
              onChange={(e) => setVecMR(e.target.value)}
              placeholder="R"
              aria-label={armL('Середина райзинг')}
            />
          </AdField>
          <AdField label={armL('Середина: P (пронация)')}>
            <input
              inputMode="decimal"
              value={vecMP || ''}
              onChange={(e) => setVecMP(e.target.value)}
              placeholder="P"
              aria-label={armL('Середина пронация')}
            />
          </AdField>
          <AdField label={armL('Середина: B (тяга)')}>
            <input
              inputMode="decimal"
              value={vecMB || ''}
              onChange={(e) => setVecMB(e.target.value)}
              placeholder="B"
              aria-label={armL('Середина тяга')}
            />
          </AdField>
          <AdField label={armL('Середина: S (бок)')}>
            <input
              inputMode="decimal"
              value={vecMS || ''}
              onChange={(e) => setVecMS(e.target.value)}
              placeholder="S"
              aria-label={armL('Середина бок')}
            />
          </AdField>
        </AdGrid>
        <AdGrid cols="auto-sm">
          <AdField label={armL('Пин: R (райзинг)')}>
            <input
              inputMode="decimal"
              value={vecPR || ''}
              onChange={(e) => setVecPR(e.target.value)}
              placeholder="R"
              aria-label={armL('Пин райзинг')}
            />
          </AdField>
          <AdField label={armL('Пин: P (пронация)')}>
            <input
              inputMode="decimal"
              value={vecPP || ''}
              onChange={(e) => setVecPP(e.target.value)}
              placeholder="P"
              aria-label={armL('Пин пронация')}
            />
          </AdField>
          <AdField label={armL('Пин: B (тяга)')}>
            <input
              inputMode="decimal"
              value={vecPB || ''}
              onChange={(e) => setVecPB(e.target.value)}
              placeholder="B"
              aria-label={armL('Пин тяга')}
            />
          </AdField>
          <AdField label={armL('Пин: S (бок)')}>
            <input
              inputMode="decimal"
              value={vecPS || ''}
              onChange={(e) => setVecPS(e.target.value)}
              placeholder="S"
              aria-label={armL('Пин бок')}
            />
          </AdField>
        </AdGrid>
        {mvVector && (mvVector as any).hasData ? (
          <div className="ad-tip" data-arm="mv-vector-out">
            {(mvVector as any).note}
          </div>
        ) : (
          <div className="ad-muted">
            {armL(
              'Просадка старт→пин ≥2 — сигнал; rising вместе с пронацией — потеря контроля пальцев (сначала пальцы/cup).',
            )}
          </div>
        )}
        <div className="ad-sec-t">{armL('Сила стола: 3с изометрия в ремне')}</div>
        <AdGrid cols="auto-sm">
          <AdField label={armL('Кисть, кг')}>
            <input
              inputMode="decimal"
              value={tsWrist || ''}
              onChange={(e) => setTsWrist(e.target.value)}
              placeholder={armL('кг')}
              aria-label={armL('Сила сгибания кисти, кг')}
            />
          </AdField>
          <AdField label={armL('Прон., кг')}>
            <input
              inputMode="decimal"
              value={tsPron || ''}
              onChange={(e) => setTsPron(e.target.value)}
              placeholder={armL('кг')}
              aria-label={armL('Сила пронации, кг')}
            />
          </AdField>
          <AdField label={armL('Райз., кг')}>
            <input
              inputMode="decimal"
              value={tsRising || ''}
              onChange={(e) => setTsRising(e.target.value)}
              placeholder={armL('кг')}
              aria-label={armL('Сила райзинга, кг')}
            />
          </AdField>
        </AdGrid>
        <AdGrid cols="auto-sm">
          <AdField label={armL('Пин-холд, с')}>
            <input
              inputMode="decimal"
              value={tsPin || ''}
              onChange={(e) => setTsPin(e.target.value)}
              placeholder={armL('с')}
              aria-label={armL('Удержание в слабом углу, с')}
            />
          </AdField>
          <AdField label={armL('Раунд1, с')}>
            <input
              inputMode="decimal"
              value={tsR1 || ''}
              onChange={(e) => setTsR1(e.target.value)}
              placeholder={armL('с')}
              aria-label={armL('Удержание раунд 1, с')}
            />
          </AdField>
          <AdField label={armL('Раунд3, с')}>
            <input
              inputMode="decimal"
              value={tsR3 || ''}
              onChange={(e) => setTsR3(e.target.value)}
              placeholder={armL('с')}
              aria-label={armL('Удержание раунд 3, с')}
            />
          </AdField>
        </AdGrid>
        {mvStrength && (mvStrength as any).filledCount > 0 ? (
          <div className="ad-tip" data-arm="mv-strength-out">
            {(mvStrength as any).note}
          </div>
        ) : (
          <div className="ad-muted">
            {armL(
              'Норм не выдумываем: слабое звено — минимум из твоих кг; усталость — раунд1→раунд3. Референс: 60°/s сила, 180°/s мощность.',
            )}
          </div>
        )}
        <div className="ad-sec-t">{armL('Danger: динамика схватки (humerus)')}</div>
        <div className="ad-row">
          <AdSwitch checked={!!dgLosing} onChange={setDgLosing} label={armL('Проигрыш')} />
          <AdSwitch checked={!!dgSideMax} onChange={setDgSideMax} label={armL('Дожим max')} />
          <AdSwitch checked={!!dgFatigue} onChange={setDgFatigue} label={armL('Усталость')} />
          <AdSwitch checked={!!dgPress} onChange={setDgPress} label={armL('Пресс')} />
        </div>
        <AdGrid cols="auto-sm">
          <AdField label={armL('Локоть, °')}>
            <input
              inputMode="numeric"
              value={dgElbow || ''}
              onChange={(e) => setDgElbow(e.target.value)}
              placeholder={armL('напр. 100')}
              aria-label={armL('Угол локтя, градусы')}
            />
          </AdField>
        </AdGrid>
        {mvDanger && (mvDanger as any).stop ? (
          <div className="ad-tip" data-arm="mv-danger-out">
            {armL((mvDanger as any).note)}
          </div>
        ) : (
          <div className="ad-muted">
            {armL(
              'Дожим max в проигрыше / локоть <90° / усталость+борьба / разбитая ось — стоп (сдайся/уйди в ремень).',
            )}
          </div>
        )}
        <div className="ad-sec-t">{armL('Фол-профиль 0–3 (самооценка)')}</div>
        <AdGrid cols="auto-sm">
          <AdField label={armL('Локоть 0–3')}>
            <input
              inputMode="numeric"
              value={flElbow || ''}
              onChange={(e) => setFlElbow(e.target.value)}
              placeholder="0–3"
              aria-label={armL('Риск отрыва локтя 0-3')}
            />
          </AdField>
          <AdField label={armL('Плечо 0–3')}>
            <input
              inputMode="numeric"
              value={flShoulder || ''}
              onChange={(e) => setFlShoulder(e.target.value)}
              placeholder="0–3"
              aria-label={armL('Риск плеча за центр 0-3')}
            />
          </AdField>
          <AdField label="Peg 0–3">
            <input
              inputMode="numeric"
              value={flPeg || ''}
              onChange={(e) => setFlPeg(e.target.value)}
              placeholder="0–3"
              aria-label={armL('Риск потери peg 0-3')}
            />
          </AdField>
        </AdGrid>
        <AdGrid cols="auto-sm">
          <AdField label={armL('Чистых слипов')}>
            <input
              inputMode="numeric"
              value={flClean || ''}
              onChange={(e) => setFlClean(e.target.value)}
              placeholder="0"
              aria-label={armL('Чистых срывов')}
            />
          </AdField>
          <AdField label={armL('Сливов в проигр.')}>
            <input
              inputMode="numeric"
              value={flLosing || ''}
              onChange={(e) => setFlLosing(e.target.value)}
              placeholder="0"
              aria-label={armL('Срывов в проигрыше')}
            />
          </AdField>
        </AdGrid>
        {mvFoul && ((mvFoul as any).topCause || (mvFoul as any).foulRate != null) ? (
          <div className="ad-tip" data-arm="mv-foul-out">
            {armL((mvFoul as any).note)}
          </div>
        ) : (
          <div className="ad-muted">
            {armL('Слипы в проигрыше опаснее чистых (>2/3 = фол+поражение) — не срывайся уходя, вяжись по процедуре.')}
          </div>
        )}
      </AdSec>
      <AdSec title={armL('Фолы WAF → что чинить')} collapsible defaultOpen={false} summary={armL('5 фолов + 2 дрилла')}>
        <div className="ad-kv">
          <span>{armL('Отрыв локтя')}</span>
          <span>
            {armL('пад + ')}
            {armL(wpLabelShort('back_drag'))}
            {armL(' · posting-стойка')}
          </span>
        </div>
        <div className="ad-kv">
          <span>{armL('Сгиб кисти (cup открылась)')}</span>
          <span>
            {armL(wpLabelShort('cup_start'))}/{armL(wpLabelShort('cup_hold'))} · {armL(wpLabelShort('contain_fingers'))}
          </span>
        </div>
        <div className="ad-kv">
          <span>{armL('Касание плечом / ранний дожимать')}</span>
          <span>
            {armL(wpLabelShort('side_mid'))}
            {armL(' · не форсируй, RIR≥2')}
          </span>
        </div>
        <div className="ad-kv">
          <span>{armL('Фальстарт')}</span>
          <span>{armL('старт по команде · дриллы реакции на Go')}</span>
        </div>
        <div className="ad-kv">
          <span>{armL('Срыв в ремень')}</span>
          <span>{armL('журнал Table-IQ выше · старт в ремне')}</span>
        </div>
        <div className="ad-sec-t">{armL('Дриллы старта/лямок (WAF §5.3/§7.1/§8.5)')}</div>
        <div className="ad-kv">
          <span>{armL('Старт без фальстарта')}</span>
          <span>{armL('судейский хват: плечо/кисть/пальцы неподвижны до команды · 30 с на Grip Up')}</span>
        </div>
        <div className="ad-kv">
          <span>{armL('Лямки')}</span>
          <span>
            {armL('нейтральный слип → лямка ≥2,5 см от запястья · не срываться в проигрыше (>2/3 = фол+поражение)')}
          </span>
        </div>
        <div className="ad-muted">
          {armL(
            'Формат суперматча (EVW 2025): best-of-5 (до 3), титул best-of-7 (до 4) · раунды 10–15 с, отдых ~60–90 с — тренируй повторные пики, не один максимум',
          )}
        </div>
      </AdSec>
    </div>
  );
}

export function HubStrengthTab({ H }: { H: any }) {
  useArmLang();
  const {
    state,
    setState,
    dynamicReport,
    forceVecPro,
    bilatP0,
    bilatTrendP0,
    bilatHistP0,
    onSaveBilat,
    benchRes,
    handleAddTrialsToHistory,
    onResetDynamic,
    forceHistory,
    toggleWeakPoint,
  } = H;
  // 26.10.2026: вердикт баланса ротаторов плеча — чистый движок, без своих расчётов в UI.
  const erIr = (() => {
    try {
      const er = parseFloat(state.erKg),
        ir = parseFloat(state.irKg);
      return erIrVerdict(Number.isFinite(er) && er > 0 && Number.isFinite(ir) && ir > 0 ? { erKg: er, irKg: ir } : {});
    } catch {
      return null;
    }
  })();
  const erIrLine = erIr ? armL(erIr.line) : armL('ER:IR — нет замера (внешняя/внутренняя ротация)');
  const erIrFix = erIr && erIr.warn ? erIr.fix : null;
  return (
    <div>
      <AdBanner tone="warn">
        <b>{armL('4 теста Bezkorovainyi — ARM1 Device FB5k (патент #43082)')}</b>
        <div>
          {armL(
            'Сгибание пальцев (finger flex) · Молот (hammer) · Крюк (hook) · Кисть (cup). Введи силу кг + время достижения макс мс → получи F/t, F100, F500, градиент, F/m.',
          )}
        </div>
        <div className="ad-muted">
          {armL(
            'Скорость важнее пика: у элиты временные характеристики объясняют ~71% различий (Bezkorovainyi 2023) — смотри F/t и t0.5F первым, кг вторым.',
          )}
        </div>
      </AdBanner>
      <AdGrid cols="auto">
        {[
          ['fingerKg', 'fingerMs', 'Сгибание пальцев, кг/мс'],
          ['hammerKg', 'hammerMs', 'Молот, кг/мс'],
          ['hookKg', 'hookMs', 'Крюк, кг/мс'],
          ['cupKg', 'cupMs', 'Кисть, кг/мс'],
        ].map(([kKg, kMs, label]) => {
          const kT = `${kKg.replace('Kg', 'T05Ms')}`;
          const labelText = armL(label);
          return (
            <AdSec key={kKg} title={labelText} hook="ftest">
              <AdField label={armL('Сила, кг')}>
                <input
                  inputMode="decimal"
                  value={(state as any)[kKg]}
                  onChange={(e) => setState((s: any) => ({ ...s, [kKg]: e.target.value }))}
                  placeholder={armL('кг')}
                  aria-label={`${labelText} ${armL('сила кг')}`}
                />
              </AdField>
              <AdField label={armL('Время, мс')}>
                <input
                  inputMode="numeric"
                  value={(state as any)[kMs]}
                  onChange={(e) => setState((s: any) => ({ ...s, [kMs]: e.target.value }))}
                  placeholder={armL('мс')}
                  aria-label={`${labelText} ${armL('время мс')}`}
                />
              </AdField>
              {/* Аудит 2026-10 раунд-2: измеримый t0.5F (время до половины силы) — он задаёт
                ГРАДИЕНТ (главный предиктор взрывной силы по PoinT GO RFD-2026), а раньше
                всегда оценивался как ~42% времени и показывался как измерение. */}
              <AdField label={armL('t0.5F, мс (опц.)')}>
                <input
                  inputMode="numeric"
                  value={(state as any)[kT] ?? ''}
                  onChange={(e) => setState((s: any) => ({ ...s, [kT]: e.target.value }))}
                  placeholder={armL('мс')}
                  aria-label={`${labelText} ${armL('t0.5F мс')}`}
                />
              </AdField>
            </AdSec>
          );
        })}
      </AdGrid>
      <AdGrid cols="2">
        <AdSec title={armL('Динамика — F/t градиент')} hook="dyn">
          <div className="ad-muted">
            {(dynamicReport as any)?.avgFt
              ? armL(
                  `Средняя F/t ${(dynamicReport as any).avgFt} кг/с · Сумма ${(dynamicReport as any).totalF} кг · Средняя сила ${(dynamicReport as any).avgF} кг`,
                )
              : armL('Введи 4 теста → F/t')}
            {(dynamicReport as any)?.tactic ? (
              <div>
                <b>{armL('Тактика:')}</b> {armL((dynamicReport as any).tactic)}
              </div>
            ) : null}
          </div>
          {dynamicReport && (dynamicReport as any).metrics && (
            <div className="ad-muted">
              {Object.entries((dynamicReport as any).metrics).map(([k, v]: any) =>
                v ? (
                  <div key={k}>
                    {armL(fTestRu(k))}: F{v.fMax} F/t{v.ftIndex}{' '}
                    {v.ftIndex < 30 ? armL('низкая — чинить') : armL('в допуске')} · F100
                    {v.f100}({v.explosivePct}%){v.f100Estimated ? armL('~оц') : ''} F500{v.f500}({v.fastPct}%)
                    {v.f500Estimated ? armL('~оц') : ''} t0.5F {v.t05F}
                    {armL('мс')}
                    {v.t05FEstimated ? armL('~оц') : ''}
                    {armL(' · градиент')} {v.gradient}
                    {armL('мс/кг')}
                  </div>
                ) : null,
              )}
            </div>
          )}
        </AdSec>
        {/* 26.10.2026: баланс ротаторов плеча (Pascoa 2026) — вход ER/IR + вердикт */}
        <AdSec title={armL('Баланс ротаторов плеча — ER:IR')} hook="erir">
          <AdGrid cols="2">
            <AdField label={armL('Внешняя ротация (ER)')}>
              <input
                inputMode="decimal"
                value={state.erKg ?? ''}
                onChange={(e) => setState((s: any) => ({ ...s, erKg: e.target.value }))}
                placeholder={armL('Нм/кг')}
                aria-label={armL('Внешняя ротация плеча')}
              />
            </AdField>
            <AdField label={armL('Внутренняя ротация (IR)')}>
              <input
                inputMode="decimal"
                value={state.irKg ?? ''}
                onChange={(e) => setState((s: any) => ({ ...s, irKg: e.target.value }))}
                placeholder={armL('Нм/кг')}
                aria-label={armL('Внутренняя ротация плеча')}
              />
            </AdField>
          </AdGrid>
          <div className="ad-muted" data-arm="erir-line">
            {erIrLine}
          </div>
          {erIrFix && (
            <div className="ad-tip" data-arm="erir-fix">
              {armL(erIrFix)}
            </div>
          )}
        </AdSec>
        <AdSec title={armL('Асимметрия L/R — единый вердикт')}>
          {(() => {
            const ds = (dynamicReport as any)?.asymmetry?.asymmetryPct ?? null;
            const gs = forceVecPro.asymmetryPct ?? null;
            const bs = bilatP0?.asymmetryPct ?? null;
            const vals = [ds, gs, bs].filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
            if (!vals.length)
              return (
                <div className="ad-muted">
                  {armL('Введи хват левой/правой или тесты пальцев/крюка обеими руками — вердикта пока нет')}
                </div>
              );
            const mx = Math.max(...vals);
            const dyn = (dynamicReport as any)?.asymmetry;
            const weak = bilatP0?.weakArm || (dyn ? (dyn.leftMax < dyn.rightMax ? 'left' : 'right') : null);
            const verdict =
              mx >= 12
                ? armL('своди: слабой +объём, сильной поддержание')
                : mx >= 7
                  ? armL('своди: слабой +15%')
                  : armL('в допуске');
            return (
              <div data-arm="asym-verdict">
                <div className="ad-muted">
                  {armL('Источники:')}{' '}
                  {[
                    ds != null ? armL(`динамика ${ds}%`) : null,
                    gs != null ? `${armL('хват')} ${gs}%` : null,
                    bs != null ? armL(`двусторонний тест ${bs}%`) : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
                <div>
                  <b>
                    {armL('Вердикт: max ')}
                    {mx}%{weak ? ` · ${armL('слабая')} ${armL(sideRu(weak))}` : ''} — {verdict}
                  </b>
                </div>
                <div className="ad-muted">
                  {armL(
                    'Пороги 7/12% — рабочие эвристики хаба (фон популяции: хват +6–9%, норм для стола не опубликовано)',
                  )}
                </div>
              </div>
            );
          })()}
          <div className="ad-muted">
            {(dynamicReport as any)?.asymmetry
              ? `${(dynamicReport as any).asymmetry.leftMax} / ${(dynamicReport as any).asymmetry.rightMax} ${armL('кг')} → ${(dynamicReport as any).asymmetry.asymmetryPct}% — ${armL((dynamicReport as any).asymmetry.advice)}`
              : forceVecPro.asymmetryPct != null
                ? armL(`По хвату ${forceVecPro.asymmetryPct}% ${SEVERITY_DOT}`)
                : armL('Введи хват левой/правой или тесты пальцев/крюка обеими руками')}
          </div>
          {bilatP0 && (
            <div className="ad-muted">
              <b>{armL('Двусторонний тест:')}</b> {armL(bilatP0.note)}
              {armL(' · слабая ')}
              {armL(sideRu(bilatP0.weakArm))} {bilatP0.weakSets}
              {armL(' / сильная')} {armL(sideRu(bilatP0.strongArm))} {bilatP0.strongSets}{' '}
              {bilatP0.withinMrv ? armL('· в MRV') : armL('· вне MRV')}
              {bilatTrendP0 && <div>{armL(bilatTrendP0.text)}</div>}
              {bilatHistP0.length > 0 && (
                <div>
                  {armL('История:')}{' '}
                  {bilatHistP0
                    .slice(-6)
                    .map((h: any) => `${h.asymmetryPct}%`)
                    .join(' → ')}
                </div>
              )}
              <AdBtn variant="dark" onClick={onSaveBilat}>
                {armL('Сохранить L/R замер')}
              </AdBtn>
            </div>
          )}
        </AdSec>
      </AdGrid>
      <AdGrid cols="auto">
        <AdField label={armL('Сгибание кисти, фунт')}>
          <input
            inputMode="decimal"
            value={state.wristCurlLb}
            onChange={(e) => setState((s: any) => ({ ...s, wristCurlLb: e.target.value }))}
            placeholder="30"
          />
        </AdField>
        <AdField label={armL('Пронация, с')}>
          <input
            inputMode="numeric"
            value={state.pronHoldSec}
            onChange={(e) => setState((s: any) => ({ ...s, pronHoldSec: e.target.value }))}
            placeholder="20"
          />
        </AdField>
        <AdField label={armL('Чаша, с')}>
          <input
            inputMode="numeric"
            value={state.cupHoldSec}
            onChange={(e) => setState((s: any) => ({ ...s, cupHoldSec: e.target.value }))}
            placeholder="25"
          />
        </AdField>
        <AdField label={armL('CoC, ур.')}>
          <input
            inputMode="decimal"
            value={state.cocLevel}
            onChange={(e) => setState((s: any) => ({ ...s, cocLevel: e.target.value }))}
            placeholder="1"
          />
        </AdField>
      </AdGrid>
      <AdSec title={armL(`Авто-уровень: ${armL(benchLevelRu(benchRes.level))} · балл ${benchRes.avgScore}`)}>
        <div className="ad-muted">
          {benchRes.details
            .map((d: any) => `${armL(benchMetricRu(d.id))}: ${d.value} → ${armL(benchLevelRu(d.level))}`)
            .join(' · ') || '—'}
        </div>
        <div className="ad-muted">
          {armL(
            'Пороги: wrist curl 0/25/45/70/95 lb · pron 0/10/25/45/65с · cup 0/15/30/50/70с · CoC 0/1/1.5/2/2.5 · RT 0/45/75/100/120кг',
          )}
        </div>
      </AdSec>
      <div className="ad-row">
        <AdBtn variant="primary" onClick={handleAddTrialsToHistory}>
          {armL('Сохранить 4 теста в историю (12-нед avg/max/min)')}
        </AdBtn>
        <AdBtn variant="dark" onClick={onResetDynamic}>
          <Icon name="trash" size={16} />
          {armL('Сброс динамик')}
        </AdBtn>
      </div>
      {dynamicReport && (dynamicReport as any).metrics && (
        <AdSec
          title={armL('F/t → мёртвые точки (авто-подсказка)')}
          collapsible
          defaultOpen={false}
          summary={armL('Кандидаты')}
        >
          <div className="ad-muted">
            {(dynamicReport as any).metrics.finger_flex && (dynamicReport as any).metrics.finger_flex.ftIndex < 30
              ? armL(`${armL(fTestRu('finger_flex'))} низкое → ${armL(wpLabelShort('contain_fingers'))} (pinch) · `)
              : ''}
            {(dynamicReport as any).metrics.hammer && (dynamicReport as any).metrics.hammer.ftIndex < 30
              ? armL(
                  `${armL(fTestRu('hammer'))} низкий → ${armL(wpLabelShort('sup_drag'))}/${armL(wpLabelShort('back_drag'))} · `,
                )
              : ''}
            {(dynamicReport as any).metrics.hook && (dynamicReport as any).metrics.hook.fMax < 30
              ? armL(
                  `${armL(fTestRu('hook'))} низкий → ${armL(wpLabelShort('sup_cup'))}/${armL(wpLabelShort('sup_drag'))} · `,
                )
              : ''}
            {(dynamicReport as any).metrics.cup && (dynamicReport as any).metrics.cup.f500 < 25
              ? armL(
                  `${armL(fTestRu('cup'))} низкая → ${armL(wpLabelShort('cup_start'))}/${armL(wpLabelShort('cup_hold'))} · `,
                )
              : ''}
            {!(
              (dynamicReport as any).metrics.finger_flex?.ftIndex < 30 ||
              (dynamicReport as any).metrics.hammer?.ftIndex < 30 ||
              (dynamicReport as any).metrics.hook?.fMax < 30 ||
              (dynamicReport as any).metrics.cup?.f500 < 25
            )
              ? armL('Все F/t в допуске — баланс')
              : ''}
          </div>
          <div className="ad-muted">
            {armL(
              'Пороги ftIndex<30 / f500<25 — внутренние эвристики хаба (популяционных норм F/t для стола не опубликовано)',
            )}
          </div>
          <div className="ad-chips">
            {[
              { id: 'contain_fingers', need: (dynamicReport as any).metrics.finger_flex?.ftIndex < 30 },
              { id: 'sup_drag', need: (dynamicReport as any).metrics.hammer?.ftIndex < 30 },
              { id: 'sup_cup', need: (dynamicReport as any).metrics.hook?.fMax < 30 },
              { id: 'cup_start', need: (dynamicReport as any).metrics.cup?.f500 < 25 },
            ]
              .filter((x) => x.need)
              .map((x) => (
                <AdChip key={x.id} active={state.weakPoints.includes(x.id)} onClick={() => toggleWeakPoint(x.id)}>
                  {armL(wpLabelShort(x.id))} {state.weakPoints.includes(x.id) ? <Icon name="check" size={12} /> : '+'}
                </AdChip>
              ))}
          </div>
        </AdSec>
      )}
      {forceHistory.stats.length > 0 && (
        <AdSec
          title={armL('История 12 нед — avg/max/min + fatigue')}
          collapsible
          defaultOpen={false}
          summary={armL('Графики и усталость')}
        >
          <div className="ad-row" data-arm="hist-strip">
            {forceHistory.stats.map((w: any) => (
              <div key={w.week} className="ad-stat">
                <div className="ad-stat-v">{w.avg}</div>
                <div className="ad-stat-l">
                  {armL('Н')}
                  {w.week} · {w.fatiguePct}%
                </div>
                <div className="ad-stat-s">
                  {armL('макс ')}
                  {w.max}
                  {armL(' · мин ')}
                  {w.min}
                </div>
              </div>
            ))}
          </div>
          {forceHistory.fatigue && <div className="ad-muted">{armL(forceHistory.fatigue.text)}</div>}
          {forceHistory.trend && <div className="ad-muted">{armL(forceHistory.trend.text)}</div>}
        </AdSec>
      )}
    </div>
  );
}

export function HubRecoveryTab({ H }: { H: any }) {
  useArmLang();
  const {
    acwr,
    tendonAcwr,
    state,
    report,
    tendonWeeklyLimit,
    angles,
    anglesVerified,
    perMuscleAcwrSumP0,
    armMobility,
    mob,
    setMob,
    mobRetest,
    setMobRetest,
    onMobToProfile,
    mobMsg,
    autoregP0,
    cnsHeavyP0,
    guardsP0,
    armPlan,
    rh,
    setRh,
    buildRehabPlanFn,
    forceHistory,
  } = H;
  return (
    <div>
      <AdSec
        title={armL('Нагрузка — ACWR и тендоны')}
        collapsible
        defaultOpen={true}
        summary={acwr ? `ACWR ${acwr.ratio}` : armL('нужен дневник')}
      >
        <AdGrid cols="2">
          <AdSec title={`ACWR ${acwr ? acwr.ratio.toFixed(2) : '—'}`} hook="acwr">
            <div className="ad-muted">
              {acwr ? armL('Острая/хроническая — факт') : armL('нет данных (нужен дневник sRPE)')}
            </div>
          </AdSec>
          <AdSec title={`Tendon ACWR ${tendonAcwr ? tendonAcwr.ratio.toFixed(2) : '—'}`}>
            <div className="ad-muted">{tendonAcwr ? armL('Tendon — факт') : armL('нет tendon-данных')}</div>
          </AdSec>
          <AdSec title={armL(`Нагрузка сухожилий · лимит ${tendonWeeklyLimit(state.level)}`)}>
            <div className="ad-muted">
              {report.tendonLoad != null
                ? `${armSetsCount(report.tendonLoad)}${armL('/нед')}`
                : armL('план не подключён — недельная нагрузка не оценена')}{' '}
              {armL('· Боковое MRV ')}
              {H.landmarks.side.mrv}
              {armL(' · лимит сухожилий 1.2× против мышц 1.7×')}
            </div>
            <div className="ad-muted">
              {armL(
                'Новичок 12 / Средний 16 / Продвинутый 18 / На курсе 22 — эвристика, не валидированная норма (GripStrength F1 3с эксцентрик)',
              )}
            </div>
          </AdSec>
          <AdSec title={armL('Дополнительно')}>
            <div className="ad-muted">
              {armL('Техника: ')}
              {armL(HUB_TECHNIQUE_RU[state.technique] || state.technique)}
              {armL(' · Уровень:')}{' '}
              {armL(LEVEL_OPTS.find((o) => o.id === state.level)?.label || benchLevelRu(state.level))}{' '}
              {armL(' · Направление:')} {armL(HUB_DIRECTION_RU[state.direction] || state.direction)}
              {armL(' · Углы: ')}
              {angles.elbowDeg}°/{angles.forearmDeg}°/
              {angles.wristDeg}°
            </div>
            <div className="ad-muted">
              {armL('Ввод углов: ручной · ')}
              {anglesVerified ? armL('в допуске') : armL('вне допуска (исправь значения)')}
            </div>
          </AdSec>
        </AdGrid>
        <AdBanner tone="info">
          <b>{armL('ACWR — факт:')}</b> ACWR {acwr ? acwr.ratio : '—'}
          {armL(' — факт ')}
          {acwr ? '' : armL('(нужен дневник sRPE ≥2 сесс.)')}{' '}
          {tendonAcwr ? armL(`· Tendon ACWR ${tendonAcwr.ratio} — факт`) : ''}
          {(perMuscleAcwrSumP0.danger.length > 0 || perMuscleAcwrSumP0.caution.length > 0) && (
            <span>
              {' '}
              {armL('· По мышцам:')}{' '}
              {perMuscleAcwrSumP0.danger.length > 0 && (
                <b>
                  <Icon name="alertTriangle" size={14} />
                  {perMuscleAcwrSumP0.danger.map((m: string) => armL(muscleRu(m))).join(', ')}
                </b>
              )}{' '}
              {perMuscleAcwrSumP0.caution.length > 0 && (
                <span>
                  <Icon name="alertCircle" size={14} />
                  {perMuscleAcwrSumP0.caution.map((m: string) => armL(muscleRu(m))).join(', ')}
                </span>
              )}
            </span>
          )}
        </AdBanner>
      </AdSec>
      <AdSec
        title={armL('Тело — мобильность, авторег, возврат')}
        collapsible
        defaultOpen={true}
        summary={armL('3 блока')}
      >
        <AdSec
          title={armL(
            `Мобильность · балл ${armMobility.score} ${
              armMobility.failedCount
                ? `${armL('· провалы:')} ${armMobility.fails.map((f: string) => armL(mobilityFailRu(f))).join(', ')}`
                : armL('· норма')
            }`,
          )}
          collapsible
          hook="mob"
        >
          <div className="ad-muted">
            {armL('Нормы ROM: сгиб кисти ≥80° · разгиб ≥70° · пронация/супинация ≥80° · локоть полный')}
          </div>
          <div className="ad-muted">
            {armL(
              'Эталоны локтя (Zwerus 2017, n=352): сгибание 146° · разгибание −2° · пронация 80° · супинация 87° · D/ND разница <1° — норма. Гейты выше — рабочие, не диагноз.',
            )}
          </div>
          <div className="ad-chips" data-arm="mob-chips">
            {[
              ['mobWristFlex', 'Сгиб кисти ≥80°'],
              ['mobWristExt', 'Разгиб ≥70°'],
              ['mobPron', 'Пронация ≥80°'],
              ['mobSup', 'Супинация ≥80°'],
              ['mobElbow', 'Локоть полный'],
            ].map(([key, label]: any) => (
              <AdChip
                key={key}
                active={!!mob[key]}
                tone={mob[key] ? 'green' : 'red'}
                onClick={() => setMob(key, !mob[key])}
              >
                {armL(label)}
              </AdChip>
            ))}
          </div>
          <div className="ad-row">
            <div>
              <div className="ad-fl">{armL('Повторный тест')}</div>
              <div className="ad-chips">
                {[
                  { id: '', label: '—' },
                  { id: 'better', label: 'Лучше' },
                  { id: 'same', label: 'Так же' },
                ].map((o) => (
                  <AdChip key={o.id || 'none'} active={mobRetest === o.id} onClick={() => setMobRetest(o.id)}>
                    {armL(o.label)}
                  </AdChip>
                ))}
              </div>
            </div>
            <AdBtn variant="dark" onClick={onMobToProfile}>
              {armL('→ В профиль')}
            </AdBtn>
            {armMobility.retestHint && <span className="ad-muted">{armL(armMobility.retestHint)}</span>}
            {mobMsg && <span className="ad-tip">{armL(mobMsg)}</span>}
          </div>
        </AdSec>
        <AdSec title={armL('Авторегуляция (sRPE 7д + VBT + боли)')} collapsible>
          <div className="ad-row">
            <AdField label={armL('Локоть 0-10')}>
              <input
                aria-label={armL('Боль локоть 0-10')}
                inputMode="decimal"
                value={H.painElbow}
                onChange={(e) => H.setPainElbow(e.target.value)}
                placeholder="0"
              />
            </AdField>
            <AdField label={armL('Запястье 0-10')}>
              <input
                aria-label={armL('Боль запястье 0-10')}
                inputMode="decimal"
                value={H.painWrist}
                onChange={(e) => H.setPainWrist(e.target.value)}
                placeholder="0"
              />
            </AdField>
            <AdField label={armL('Сон, ч')}>
              <input
                aria-label={armL('Сон часов')}
                inputMode="decimal"
                value={H.sleepHours}
                onChange={(e) => H.setSleepHours(e.target.value)}
                placeholder="8"
              />
            </AdField>
          </div>
          <div className="ad-muted">
            {autoregP0
              ? armL(
                  `${armAutoregNote(autoregP0.note)} · объём ×${autoregP0.volumeMult} · RIR+${autoregP0.rirShift}${
                    autoregP0.extraRestDays
                      ? armL(` · рекомендация (не применена): +${autoregP0.extraRestDays} дн отдыха`)
                      : ''
                  }`,
                )
              : armL('Нет sRPE за 7д — план без изменений')}
          </div>
          {cnsHeavyP0 && (
            <div className="ad-muted">
              CNS: {cnsHeavyP0.heavy}
              {armL(' тяжёлых (RPE≥8) из ')}
              {cnsHeavyP0.total}
              {armL(' за 7д')}
              {cnsHeavyP0.heavy >= 2 ? armL(' — план облегчается ×0.8') : armL(' — допуск')}
            </div>
          )}
          <div className="ad-muted">
            <b>{armL('Гварды плана:')}</b>{' '}
            {guardsP0.ucl.length + guardsP0.shoulder.length + guardsP0.tendon.length + guardsP0.humerus.length === 0
              ? armPlan
                ? armL('связки/плечо/сухожилия/плечевая — чисто')
                : armL('нет плана — нечего проверять')
              : armLDeep([...guardsP0.ucl, ...guardsP0.shoulder, ...guardsP0.tendon, ...guardsP0.humerus])
                  .slice(0, 5)
                  .join(' · ')}
          </div>
        </AdSec>
        <AdSec
          title={armL('Return-to-pull (после травмы)')}
          collapsible
          defaultOpen={false}
          summary={armL(rehabInjuryRu(rh.injury))}
        >
          <div className="ad-row">
            <AdSheetSelect
              label={armL('Травма для return-to-pull')}
              value={rh.injury}
              onChange={(v) => setRh({ ...rh, injury: v })}
              options={[
                { id: 'none', label: '—', desc: armL('скрининг') },
                { id: 'humerus', label: armL('Перелом плеча') },
                { id: 'ucl', label: armL('UCL/связка локтя') },
                { id: 'biceps', label: armL('Бицепс') },
                { id: 'elbow_tendon', label: armL('Тендинопатия локтя') },
                { id: 'wrist', label: armL('Кисть/запястье') },
              ]}
            />
            <AdField label={armL('Недель с травмы')}>
              <input
                aria-label={armL('Недель с травмы')}
                inputMode="numeric"
                value={rh.weeks}
                onChange={(e) => setRh({ ...rh, weeks: e.target.value })}
                placeholder="0"
              />
            </AdField>
            <AdField label={armL('Боль 0-10')}>
              <input
                aria-label={armL('Боль при травме 0-10')}
                inputMode="decimal"
                value={rh.pain}
                onChange={(e) => setRh({ ...rh, pain: e.target.value })}
                placeholder="0"
              />
            </AdField>
            <AdSwitch checked={rh.surg} onChange={(v) => setRh({ ...rh, surg: v })} label={armL('Операция была')} />
          </div>
          {(() => {
            try {
              if (rh.injury === 'none')
                return (
                  <div className="ad-muted">
                    {armL('Скрининг, не диагноз: выбери травму — покажем фазу, допуски и критерии перехода.')}
                  </div>
                );
              const rhm = buildRehabPlanFn({
                injury: rh.injury,
                weeksSince: parseFloat(rh.weeks) || 0,
                pain: parseFloat(rh.pain) || 0,
                surgery: rh.surg,
              });
              return (
                <div className="ad-sec ad-bio" data-valid="na" data-arm="rehab-out">
                  <div>
                    <b>
                      {armL('Фаза ')}
                      {rhm.phase}: {armL(rehabPhaseRu(rhm.current.title))}
                    </b>{' '}
                    ({armL(rhm.current.weeks)})
                  </div>
                  <div className="ad-muted">
                    <Icon name="checkCircle" size={14} />
                    {armLDeep(rhm.current.allowed).slice(0, 3).join(' · ')}
                  </div>
                  <div>
                    <Icon name="x" size={14} />
                    {armLDeep(rhm.current.forbidden).slice(0, 3).join(' · ')}
                  </div>
                  <div className="ad-muted">
                    {armL('Дальше: ')}
                    {armL(rhm.current.criteriaToNext)}
                  </div>
                  <div className="ad-tip">{armL(rhm.redFlags[0])}</div>
                </div>
              );
            } catch {
              return null;
            }
          })()}
        </AdSec>
      </AdSec>
      {forceHistory.stats.length > 0 && (
        <AdSec title={armL('Итог — усталость')} collapsible defaultOpen={false} summary={armL('усталость 12 нед')}>
          <AdSec title={armL('Усталость 12 нед (патент WO2026106582A1)')}>
            <div className="ad-muted">
              {armL('Средняя ')}
              {forceHistory.stats[0]?.avg}→{forceHistory.stats[forceHistory.stats.length - 1]?.avg}
              {armL(' · Макс')} {forceHistory.stats[0]?.max}→{forceHistory.stats[forceHistory.stats.length - 1]?.max}{' '}
              {armL(' · Усталость')} {forceHistory.fatigue?.first}%→{forceHistory.fatigue?.last}% (
              {forceHistory.fatigue?.improving ? armL('↓ адаптация') : armL('↑ усталость')})
            </div>
          </AdSec>
        </AdSec>
      )}
    </div>
  );
}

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
import {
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

/** PRO-3 P8: позиционный чек-лист — локальный стейт ритуала (персистится в he_arm_humerus_checks).
 * PRO-5 №5: явные проходы/провалы уезжают в he_arm_humerus_checks — мост в конструктор (ось/warmup).
 * Три состояния чека: unknown (?) → pass (✓) → fail (✗) → unknown; пустой чек-лист не «зелёный». */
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
  // Аудит 2026-11: провалы писались в localStorage, но при ремаунте таба снова были «✓» —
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
          return (
            <AdChip
              key={c.id}
              active={state === 'pass'}
              tone={state === 'fail' ? 'red' : state === 'pass' ? 'green' : undefined}
              dim={state === 'unknown'}
              data-check-state={state}
              onClick={() => toggle(c.id)}
              title={c.hint}
            >
              {state === 'fail' ? `✗ ${c.label}` : state === 'pass' ? `✓ ${c.label}` : `? ${c.label}`}
            </AdChip>
          );
        })}
      </div>
      {res.stopLine && (
        <div className="ad-tip" data-arm="humerus-stop">
          {res.stopLine}
        </div>
      )}
      {res.ok ? (
        <div className="ad-muted" data-arm="humerus-summary">
          ✓ Все 5 пройдены — можно к тяжёлому столу (позиция + разминка)
        </div>
      ) : (
        <div className="ad-muted" data-arm="humerus-summary">
          {res.assessed === 0
            ? `Проверено 0 из ${res.total} — не оценено: отметь каждый чек (✓ пройден / ✗ сбой)`
            : `Проверено ${res.assessed} из ${res.total}${res.failedIds.length ? ' · есть сбой' : ' — отметь оставшиеся чеки, чтобы пустить к тяжёлому столу'}`}
        </div>
      )}
    </div>
  );
}

export function HubPressureTab({ H }: { H: any }) {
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
    ? 'макет (реального плана нет)'
    : mockGuard.balance.length
      ? mockGuard.balance.join(' · ')
      : 'ok';
  return (
    <div>
      <AdGrid cols="2">
        <AdField label="Side кг (блок)">
          <input
            value={state.sideKg}
            onChange={(e) => setState((s: any) => ({ ...s, sideKg: e.target.value }))}
            placeholder="30"
            inputMode="decimal"
          />
        </AdField>
        <AdField label="Back кг (тяга)">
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
            {label}
          </AdChip>
        ))}
      </div>
      <AdSec title="Мёртвые точки давления (быстрый выбор)" hint="боковое/тяга — контроль плеча">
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
                title={`${bio.label} ${bio.angleRangeDeg[0]}-${bio.angleRangeDeg[1]}° → ${bio.corrections[0]}`}
              >
                {WP_LABEL_SHORT[wp as keyof typeof WP_LABEL_SHORT]} {bio.intensityPct * 100 === 60 ? '60%' : '70%'}
              </AdChip>
            );
          })}
        </div>
        {state.weakPoints.filter((wp: string) => ['side_mid', 'side_pin', 'back_start', 'back_drag'].includes(wp))
          .length > 0 && (
          <div className="ad-muted">
            Выбрано давления:{' '}
            {state.weakPoints
              .filter((wp: string) => ['side_mid', 'side_pin', 'back_start', 'back_drag'].includes(wp))
              .map((wp: string) => wpLabelShort(wp))
              .join(', ')}
            <span> ⚠ Боковое — прогрессия ≤10%/нед, RIR≥2, ≤3 сета/упр первые 4 нед</span>
            {state.weakPoints
              .filter((wp: string) => ['side_mid', 'side_pin', 'back_start', 'back_drag'].includes(wp))
              .map((wp: string) => {
                const bio = ARM_BIOMECH[wp as keyof typeof ARM_BIOMECH];
                return (
                  <div key={wp}>
                    {bio.label}: {bio.angleRangeDeg[0]}-{bio.angleRangeDeg[1]}° {bio.keyJoint} · угол н/п — контроль по
                    технике
                    {wp === 'side_pin' ? ' · дожимание оценивается вручную (по ощущению силы и времени удержания)' : ''}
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
            {mockGuard.mock ? 'макет (реального плана нет): ' : ''}
            {mockGuard.humerus.length
              ? mockGuard.humerus.join(' · ')
              : '✓ Нет риска: side ≤3 сета/упр, RIR≥2, прогрессия ≤10%/нед'}
          </div>
          <div className="ad-muted" data-arm="wrist-balance">
            Баланс кисти: {wristBalance}
          </div>
          <div className="ad-muted">
            Защита плана: боковое &gt;6 первые 4 нед / &gt;9 / +10%/нед — детали во вкладке P0
          </div>
        </AdSec>
        {/* 26.10.2026: весь видео-разбор за столом вынесен в единый хаб «Видео-лаборатория PRO» */}
        <VideoHubLinkCard
          sport="arm"
          title="📹 Видео за столом → Видео-хаб PRO"
          returnTab="arm_diagnostics_hub"
          returnLabel="Арм-диагностику"
          onSyncResult={(r) => {
            if (r.armCycles?.length) H.onTrackCycles?.(r.armCycles);
          }}
        />
        <AdSec title="🦴 Чек-лист плеча перед тяжёлым столом" collapsible defaultOpen={false} summary="5 чеков">
          <HumerusChecklist consent={!!H.consent} onChanged={H.onHumerusChanged} />
          <div className="ad-muted">
            Маркеры: ось «кисть–локоть–плечо», запястье не позади плеча (81% переломов — сломанная ось). Side-прогрессия
            ≤10%/нед, RIR≥2.
          </div>
        </AdSec>
        <AdSec title="Side/Back vs норма WAF">
          <div className="ad-muted">
            Side {getSideRef(bwNum, weightClassAuto).toFixed(0)}кг · Back {getBackRef(bwNum).toFixed(0)}кг · WAF{' '}
            {weightClassAuto} (вектор и асимметрия — во вкладке «✊ Хват»)
          </div>
        </AdSec>
      </AdGrid>
      <AdSec title="🗓 Стол — периодизация 3/2/1 (Кузнецов VIII) — ≥50% стол">
        <div className="ad-strip" data-arm="hub-strip">
          {tablePreview.map(({ wk, kind }: any) => {
            const col =
              kind === 'moderate' ? 'var(--ad-green)' : kind === 'heavy' ? 'var(--ad-amber)' : 'var(--ad-red)';
            return (
              <div key={wk} className="ad-stat" style={{ borderTopColor: col }}>
                <div className="ad-stat-v">{wk}</div>
                <div className="ad-stat-l">{specKindRu(kind)}</div>
              </div>
            );
          })}
        </div>
      </AdSec>
      <AdSec
        title="🥇 TOP: матчап + Table-IQ журнал"
        collapsible
        defaultOpen={false}
        summary={`Схваток: ${tiq.length}`}
      >
        <AdGrid cols="3">
          <AdSheetSelect
            label="Оппонент"
            value={muState.opp}
            onChange={(v) => {
              const nv = { ...muState, opp: v };
              setMuState(nv);
              saveMu(nv);
            }}
            options={[
              { id: 'unknown', label: 'Неизвестен' },
              { id: 'hook', label: 'Хук', desc: 'давление через кулак' },
              { id: 'toproll', label: 'Топролл', desc: 'раскрытие кисти' },
              { id: 'press', label: 'Пресс', desc: 'жим плечом' },
              { id: 'balanced', label: 'Универсал' },
            ]}
          />
          <AdSheetSelect
            label="Рука"
            value={muState.hand}
            onChange={(v) => {
              const nv = { ...muState, hand: v };
              setMuState(nv);
              saveMu(nv);
            }}
            options={[
              { id: 'unknown', label: '—' },
              { id: 'high', label: 'Верхний', desc: 'верхний хват' },
              { id: 'low', label: 'Нижний', desc: 'нижний хват' },
              { id: 'neutral', label: 'Нейтраль' },
            ]}
          />
          <AdField label="Δ веса, кг">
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
                Матчап: {mp.note} Приоритет:{' '}
                {mp.priorityMuscles
                  .slice(0, 3)
                  .map((m) => muscleRu(m))
                  .join(', ')}
                . {mp.gameplan[0]}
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
                  Связка: точки {pts.map((wp) => wpLabelShort(wp)).join(', ')} — выбери оппонента выше, и стол скажет,
                  куда бить.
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
                Связка: точки {pts.map((wp) => wpLabelShort(wp)).join(', ')} (
                {mus
                  .slice(0, 4)
                  .map((m: string) => muscleRu(m))
                  .join('/')}
                ) × соперник {HUB_TECHNIQUE_RU[muState.opp] || muState.opp} →{' '}
                {hit.length
                  ? `бей в ${hit.map((m: string) => muscleRu(m)).join(', ')}`
                  : 'прямых пересечений нет — качай приоритет соперника'}{' '}
                · {mp.gameplan[0]}
              </div>
            );
          } catch {
            return null;
          }
        })()}
        <div className="ad-sec-t">Table-IQ: схватки ({tiq.length})</div>
        <AdGrid cols="auto-sm">
          <AdField label="Фолы">
            <input
              inputMode="numeric"
              aria-label="Фолы за схватку"
              value={tiqFouls}
              onChange={(e) => setTiqFouls(e.target.value)}
              placeholder="0"
            />
          </AdField>
          <AdField label="Центр, с">
            <input
              inputMode="decimal"
              value={tiqCenter}
              onChange={(e) => setTiqCenter(e.target.value)}
              placeholder="—"
            />
          </AdField>
          <AdField label="Финиш, с">
            <input
              inputMode="decimal"
              value={tiqFinish}
              onChange={(e) => setTiqFinish(e.target.value)}
              placeholder="—"
            />
          </AdField>
        </AdGrid>
        <div className="ad-row">
          <AdSwitch checked={tiqWin} onChange={setTiqWin} label="Победа" />
          <AdSwitch checked={tiqSlip} onChange={setTiqSlip} label="Срыв" />
          <AdSwitch checked={tiqStrap} onChange={setTiqStrap} label="Ремень" />
          <AdBtn variant="dark" onClick={addTiqBout}>
            ＋ Схватка
          </AdBtn>
          {tiq.length > 0 && (
            <AdBtn variant="dark" onClick={undoTiqBout}>
              ↩ Отменить
            </AdBtn>
          )}
          {tiq.length > 0 && (
            <AdBtn variant="dark" onClick={clearTiqBouts}>
              🗑 Очистить
            </AdBtn>
          )}
        </div>
        {(() => {
          try {
            if (!tiq.length)
              return (
                <div className="ad-muted">
                  Веди журнал схваток: фолы/срывы/ремень/центр/финиш — стол скажет, что чинить.
                </div>
              );
            const iq = analyzeTableIq({ bouts: tiq });
            const trend = tableIqTrend(tiq);
            return (
              <div className="ad-sec ad-bio" data-valid="na" data-arm="tiq-out">
                <div>{iq.note}</div>
                {iq.levers.map((l: string, i: number) => (
                  <div key={i} className="ad-finding" data-level="warn">
                    • {l}
                  </div>
                ))}
                <div className="ad-muted">{trend.note}</div>
              </div>
            );
          } catch {
            return null;
          }
        })()}
        <div className="ad-sec-t">Фаза срыва (в журнал выше)</div>
        <AdGrid cols="auto-sm">
          <AdSheetSelect
            label="Где сыпешься"
            value={mvPhase || ''}
            onChange={(v) => setMvPhase(v)}
            options={[
              { id: '', label: '—' },
              { id: 'setup', label: 'Установка', desc: 'постановка хвата' },
              { id: 'readygo', label: 'Ready…Go', desc: 'ожидание команды' },
              { id: 'start', label: 'Старт', desc: '0–1 с после Go' },
              { id: 'mid', label: 'Середина', desc: 'борьба за центр' },
              { id: 'pin', label: 'Пин', desc: 'дожимание' },
            ]}
          />
          <AdField label="Деталь срыва">
            <input
              value={mvDetail || ''}
              onChange={(e) => setMvDetail(e.target.value)}
              placeholder="напр. открывают пальцы"
              aria-label="Деталь срыва"
            />
          </AdField>
        </AdGrid>
        {mvPhaseDiag && (mvPhaseDiag as any).phase ? (
          <div className="ad-tip" data-arm="mv-phase-out">
            {(mvPhaseDiag as any).note}
          </div>
        ) : (
          <div className="ad-muted">
            Отметь фазу — новая запись журнала понесёт её с собой, а топ-3 получит бонус точки своей фазы.
          </div>
        )}
      </AdSec>
      <AdSec
        title="🥋 Движение схватки P1–P6"
        collapsible
        defaultOpen={false}
        summary="старт · векторы · сила стола · danger · фолы"
      >
        <div className="ad-sec-t">Старт: реакция на Go</div>
        <AdGrid cols="auto-sm">
          <AdField label="Реакция, мс">
            <input
              inputMode="numeric"
              value={stReaction || ''}
              onChange={(e) => setStReaction(e.target.value)}
              placeholder="напр. 280"
              aria-label="Реакция на Go, мс"
            />
          </AdField>
          <AdField label="Фальстарты">
            <input
              inputMode="numeric"
              value={stFalse || ''}
              onChange={(e) => setStFalse(e.target.value)}
              placeholder="0"
              aria-label="Фальстарты"
            />
          </AdField>
          <AdField label="Центр, мс">
            <input
              inputMode="numeric"
              value={stCenter || ''}
              onChange={(e) => setStCenter(e.target.value)}
              placeholder="напр. 1200"
              aria-label="Захват центра, мс"
            />
          </AdField>
        </AdGrid>
        {mvStart && (mvStart as any).level !== 'nodata' ? (
          <div className="ad-tip" data-arm="mv-start-out">
            {(mvStart as any).note}
            {(mvStart as any).centerNote ? ' ' + (mvStart as any).centerNote : ''}
          </div>
        ) : (
          <div className="ad-muted">
            Канон хаба: реакция ≤350мс, 0 фальстартов. Центр: ≤1с захват / ≤2.5с середняк / &gt;2.5с старта нет.
          </div>
        )}
        <div className="ad-sec-t">Векторы 0–10: старт / середина / пин</div>
        <AdGrid cols="auto-sm">
          <AdField label="Старт: R (райзинг)">
            <input
              inputMode="decimal"
              value={vecSR || ''}
              onChange={(e) => setVecSR(e.target.value)}
              placeholder="R"
              aria-label="Старт райзинг"
            />
          </AdField>
          <AdField label="Старт: P (пронация)">
            <input
              inputMode="decimal"
              value={vecSP || ''}
              onChange={(e) => setVecSP(e.target.value)}
              placeholder="P"
              aria-label="Старт пронация"
            />
          </AdField>
          <AdField label="Старт: B (тяга)">
            <input
              inputMode="decimal"
              value={vecSB || ''}
              onChange={(e) => setVecSB(e.target.value)}
              placeholder="B"
              aria-label="Старт тяга"
            />
          </AdField>
          <AdField label="Старт: S (бок)">
            <input
              inputMode="decimal"
              value={vecSS || ''}
              onChange={(e) => setVecSS(e.target.value)}
              placeholder="S"
              aria-label="Старт бок"
            />
          </AdField>
        </AdGrid>
        <AdGrid cols="auto-sm">
          <AdField label="Середина: R (райзинг)">
            <input
              inputMode="decimal"
              value={vecMR || ''}
              onChange={(e) => setVecMR(e.target.value)}
              placeholder="R"
              aria-label="Середина райзинг"
            />
          </AdField>
          <AdField label="Середина: P (пронация)">
            <input
              inputMode="decimal"
              value={vecMP || ''}
              onChange={(e) => setVecMP(e.target.value)}
              placeholder="P"
              aria-label="Середина пронация"
            />
          </AdField>
          <AdField label="Середина: B (тяга)">
            <input
              inputMode="decimal"
              value={vecMB || ''}
              onChange={(e) => setVecMB(e.target.value)}
              placeholder="B"
              aria-label="Середина тяга"
            />
          </AdField>
          <AdField label="Середина: S (бок)">
            <input
              inputMode="decimal"
              value={vecMS || ''}
              onChange={(e) => setVecMS(e.target.value)}
              placeholder="S"
              aria-label="Середина бок"
            />
          </AdField>
        </AdGrid>
        <AdGrid cols="auto-sm">
          <AdField label="Пин: R (райзинг)">
            <input
              inputMode="decimal"
              value={vecPR || ''}
              onChange={(e) => setVecPR(e.target.value)}
              placeholder="R"
              aria-label="Пин райзинг"
            />
          </AdField>
          <AdField label="Пин: P (пронация)">
            <input
              inputMode="decimal"
              value={vecPP || ''}
              onChange={(e) => setVecPP(e.target.value)}
              placeholder="P"
              aria-label="Пин пронация"
            />
          </AdField>
          <AdField label="Пин: B (тяга)">
            <input
              inputMode="decimal"
              value={vecPB || ''}
              onChange={(e) => setVecPB(e.target.value)}
              placeholder="B"
              aria-label="Пин тяга"
            />
          </AdField>
          <AdField label="Пин: S (бок)">
            <input
              inputMode="decimal"
              value={vecPS || ''}
              onChange={(e) => setVecPS(e.target.value)}
              placeholder="S"
              aria-label="Пин бок"
            />
          </AdField>
        </AdGrid>
        {mvVector && (mvVector as any).hasData ? (
          <div className="ad-tip" data-arm="mv-vector-out">
            {(mvVector as any).note}
          </div>
        ) : (
          <div className="ad-muted">
            Просадка старт→пин ≥2 — сигнал; rising вместе с пронацией — потеря контроля пальцев (сначала пальцы/cup).
          </div>
        )}
        <div className="ad-sec-t">Сила стола: 3с изометрия в ремне</div>
        <AdGrid cols="auto-sm">
          <AdField label="Кисть, кг">
            <input
              inputMode="decimal"
              value={tsWrist || ''}
              onChange={(e) => setTsWrist(e.target.value)}
              placeholder="кг"
              aria-label="Сила сгибания кисти, кг"
            />
          </AdField>
          <AdField label="Прон., кг">
            <input
              inputMode="decimal"
              value={tsPron || ''}
              onChange={(e) => setTsPron(e.target.value)}
              placeholder="кг"
              aria-label="Сила пронации, кг"
            />
          </AdField>
          <AdField label="Райз., кг">
            <input
              inputMode="decimal"
              value={tsRising || ''}
              onChange={(e) => setTsRising(e.target.value)}
              placeholder="кг"
              aria-label="Сила райзинга, кг"
            />
          </AdField>
        </AdGrid>
        <AdGrid cols="auto-sm">
          <AdField label="Пин-холд, с">
            <input
              inputMode="decimal"
              value={tsPin || ''}
              onChange={(e) => setTsPin(e.target.value)}
              placeholder="с"
              aria-label="Удержание в слабом углу, с"
            />
          </AdField>
          <AdField label="Раунд1, с">
            <input
              inputMode="decimal"
              value={tsR1 || ''}
              onChange={(e) => setTsR1(e.target.value)}
              placeholder="с"
              aria-label="Удержание раунд 1, с"
            />
          </AdField>
          <AdField label="Раунд3, с">
            <input
              inputMode="decimal"
              value={tsR3 || ''}
              onChange={(e) => setTsR3(e.target.value)}
              placeholder="с"
              aria-label="Удержание раунд 3, с"
            />
          </AdField>
        </AdGrid>
        {mvStrength && (mvStrength as any).filledCount > 0 ? (
          <div className="ad-tip" data-arm="mv-strength-out">
            {(mvStrength as any).note}
          </div>
        ) : (
          <div className="ad-muted">
            Норм не выдумываем: слабое звено — минимум из твоих кг; усталость — раунд1→раунд3. Референс: 60°/s сила,
            180°/s мощность.
          </div>
        )}
        <div className="ad-sec-t">Danger: динамика схватки (humerus)</div>
        <div className="ad-row">
          <AdSwitch checked={!!dgLosing} onChange={setDgLosing} label="Проигрыш" />
          <AdSwitch checked={!!dgSideMax} onChange={setDgSideMax} label="Дожим max" />
          <AdSwitch checked={!!dgFatigue} onChange={setDgFatigue} label="Усталость" />
          <AdSwitch checked={!!dgPress} onChange={setDgPress} label="Пресс" />
        </div>
        <AdGrid cols="auto-sm">
          <AdField label="Локоть, °">
            <input
              inputMode="numeric"
              value={dgElbow || ''}
              onChange={(e) => setDgElbow(e.target.value)}
              placeholder="напр. 100"
              aria-label="Угол локтя, градусы"
            />
          </AdField>
        </AdGrid>
        {mvDanger && (mvDanger as any).stop ? (
          <div className="ad-tip" data-arm="mv-danger-out">
            {(mvDanger as any).note}
          </div>
        ) : (
          <div className="ad-muted">
            Дожим max в проигрыше / локоть &lt;90° / усталость+борьба / разбитая ось — стоп (сдайся/уйди в ремень).
          </div>
        )}
        <div className="ad-sec-t">Фол-профиль 0–3 (самооценка)</div>
        <AdGrid cols="auto-sm">
          <AdField label="Локоть 0–3">
            <input
              inputMode="numeric"
              value={flElbow || ''}
              onChange={(e) => setFlElbow(e.target.value)}
              placeholder="0–3"
              aria-label="Риск отрыва локтя 0-3"
            />
          </AdField>
          <AdField label="Плечо 0–3">
            <input
              inputMode="numeric"
              value={flShoulder || ''}
              onChange={(e) => setFlShoulder(e.target.value)}
              placeholder="0–3"
              aria-label="Риск плеча за центр 0-3"
            />
          </AdField>
          <AdField label="Peg 0–3">
            <input
              inputMode="numeric"
              value={flPeg || ''}
              onChange={(e) => setFlPeg(e.target.value)}
              placeholder="0–3"
              aria-label="Риск потери peg 0-3"
            />
          </AdField>
        </AdGrid>
        <AdGrid cols="auto-sm">
          <AdField label="Чистых слипов">
            <input
              inputMode="numeric"
              value={flClean || ''}
              onChange={(e) => setFlClean(e.target.value)}
              placeholder="0"
              aria-label="Чистых срывов"
            />
          </AdField>
          <AdField label="Сливов в проигр.">
            <input
              inputMode="numeric"
              value={flLosing || ''}
              onChange={(e) => setFlLosing(e.target.value)}
              placeholder="0"
              aria-label="Срывов в проигрыше"
            />
          </AdField>
        </AdGrid>
        {mvFoul && ((mvFoul as any).topCause || (mvFoul as any).foulRate != null) ? (
          <div className="ad-tip" data-arm="mv-foul-out">
            {(mvFoul as any).note}
          </div>
        ) : (
          <div className="ad-muted">
            Слипы в проигрыше опаснее чистых (&gt;2/3 = фол+поражение) — не срывайся уходя, вяжись по процедуре.
          </div>
        )}
      </AdSec>
      <AdSec title="📖 Фолы WAF → что чинить" collapsible defaultOpen={false} summary="5 фолов + 2 дрилла">
        <div className="ad-kv">
          <span>Отрыв локтя</span>
          <span>пад + {wpLabelShort('back_drag')} · posting-стойка</span>
        </div>
        <div className="ad-kv">
          <span>Сгиб кисти (cup открылась)</span>
          <span>
            {wpLabelShort('cup_start')}/{wpLabelShort('cup_hold')} · {wpLabelShort('contain_fingers')}
          </span>
        </div>
        <div className="ad-kv">
          <span>Касание плечом / ранний дожимать</span>
          <span>{wpLabelShort('side_mid')} · не форсируй, RIR≥2</span>
        </div>
        <div className="ad-kv">
          <span>Фальстарт</span>
          <span>старт по команде · дриллы реакции на Go</span>
        </div>
        <div className="ad-kv">
          <span>Срыв в ремень</span>
          <span>журнал Table-IQ выше · старт в ремне</span>
        </div>
        <div className="ad-sec-t">Дриллы старта/лямок (WAF §5.3/§7.1/§8.5)</div>
        <div className="ad-kv">
          <span>🎯 Старт без фальстарта</span>
          <span>судейский хват: плечо/кисть/пальцы неподвижны до команды · 30 с на Grip Up</span>
        </div>
        <div className="ad-kv">
          <span>🎗 Лямки</span>
          <span>нейтральный слип → лямка ≥2,5 см от запястья · не срываться в проигрыше (&gt;2/3 = фол+поражение)</span>
        </div>
        <div className="ad-muted">
          Формат суперматча (EVW 2025): best-of-5 (до 3), титул best-of-7 (до 4) · раунды 10–15 с, отдых ~60–90 с —
          тренируй повторные пики, не один максимум
        </div>
      </AdSec>
    </div>
  );
}

export function HubStrengthTab({ H }: { H: any }) {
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
  const erIrLine = erIr ? erIr.line : 'ER:IR — нет замера (внешняя/внутренняя ротация)';
  const erIrFix = erIr && erIr.warn ? erIr.fix : null;
  return (
    <div>
      <AdBanner tone="warn">
        <b>4 теста Bezkorovainyi — ARM1 Device FB5k (патент #43082)</b>
        <div>
          Сгибание пальцев (finger flex) · Молот (hammer) · Крюк (hook) · Кисть (cup). Введи силу кг + время достижения
          макс мс → получи F/t, F100, F500, градиент, F/m.
        </div>
        <div className="ad-muted">
          Скорость важнее пика: у элиты временные характеристики объясняют ~71% различий (Bezkorovainyi 2023) — смотри
          F/t и t0.5F первым, кг вторым.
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
          return (
            <AdSec key={kKg} title={label} hook="ftest">
              <AdField label="Сила, кг">
                <input
                  inputMode="decimal"
                  value={(state as any)[kKg]}
                  onChange={(e) => setState((s: any) => ({ ...s, [kKg]: e.target.value }))}
                  placeholder="кг"
                  aria-label={`${label} сила кг`}
                />
              </AdField>
              <AdField label="Время, мс">
                <input
                  inputMode="numeric"
                  value={(state as any)[kMs]}
                  onChange={(e) => setState((s: any) => ({ ...s, [kMs]: e.target.value }))}
                  placeholder="мс"
                  aria-label={`${label} время мс`}
                />
              </AdField>
              {/* Аудит 2026-10 раунд-2: измеримый t0.5F (время до половины силы) — он задаёт
                ГРАДИЕНТ (главный предиктор взрывной силы по PoinT GO RFD-2026), а раньше
                всегда оценивался как ~42% времени и показывался как измерение. */}
              <AdField label="t0.5F, мс (опц.)">
                <input
                  inputMode="numeric"
                  value={(state as any)[kT] ?? ''}
                  onChange={(e) => setState((s: any) => ({ ...s, [kT]: e.target.value }))}
                  placeholder="мс"
                  aria-label={`${label} t0.5F мс`}
                />
              </AdField>
            </AdSec>
          );
        })}
      </AdGrid>
      <AdGrid cols="2">
        <AdSec title="Динамика — F/t градиент" hook="dyn">
          <div className="ad-muted">
            {(dynamicReport as any)?.avgFt
              ? `Средняя F/t ${(dynamicReport as any).avgFt} кг/с · Сумма ${(dynamicReport as any).totalF} кг · Средняя сила ${(dynamicReport as any).avgF} кг`
              : 'Введи 4 теста → F/t'}
            {(dynamicReport as any)?.tactic ? (
              <div>
                <b>Тактика:</b> {(dynamicReport as any).tactic}
              </div>
            ) : null}
          </div>
          {dynamicReport && (dynamicReport as any).metrics && (
            <div className="ad-muted">
              {Object.entries((dynamicReport as any).metrics).map(([k, v]: any) =>
                v ? (
                  <div key={k}>
                    {fTestRu(k)}: F{v.fMax} F/t{v.ftIndex} {v.ftIndex < 30 ? '⚠ низкая — чинить' : '✓ в допуске'} · F100
                    {v.f100}({v.explosivePct}%){v.f100Estimated ? '~оц' : '✓'} F500{v.f500}({v.fastPct}%)
                    {v.f500Estimated ? '~оц' : '✓'} t0.5F {v.t05F}мс{v.t05FEstimated ? '~оц' : '✓'} · градиент{' '}
                    {v.gradient}мс/кг
                  </div>
                ) : null,
              )}
            </div>
          )}
        </AdSec>
        {/* 26.10.2026: баланс ротаторов плеча (Pascoa 2026) — вход ER/IR + вердикт */}
        <AdSec title="Баланс ротаторов плеча — ER:IR" hook="erir">
          <AdGrid cols="2">
            <AdField label="Внешняя ротация (ER)">
              <input
                inputMode="decimal"
                value={state.erKg ?? ''}
                onChange={(e) => setState((s: any) => ({ ...s, erKg: e.target.value }))}
                placeholder="Нм/кг"
                aria-label="Внешняя ротация плеча"
              />
            </AdField>
            <AdField label="Внутренняя ротация (IR)">
              <input
                inputMode="decimal"
                value={state.irKg ?? ''}
                onChange={(e) => setState((s: any) => ({ ...s, irKg: e.target.value }))}
                placeholder="Нм/кг"
                aria-label="Внутренняя ротация плеча"
              />
            </AdField>
          </AdGrid>
          <div className="ad-muted" data-arm="erir-line">
            {erIrLine}
          </div>
          {erIrFix && (
            <div className="ad-tip" data-arm="erir-fix">
              {erIrFix}
            </div>
          )}
        </AdSec>
        <AdSec title="Асимметрия L/R — единый вердикт">
          {(() => {
            const ds = (dynamicReport as any)?.asymmetry?.asymmetryPct ?? null;
            const gs = forceVecPro.asymmetryPct ?? null;
            const bs = bilatP0?.asymmetryPct ?? null;
            const vals = [ds, gs, bs].filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
            if (!vals.length)
              return (
                <div className="ad-muted">
                  Введи хват левой/правой или тесты пальцев/крюка обеими руками — вердикта пока нет
                </div>
              );
            const mx = Math.max(...vals);
            const dyn = (dynamicReport as any)?.asymmetry;
            const weak = bilatP0?.weakArm || (dyn ? (dyn.leftMax < dyn.rightMax ? 'left' : 'right') : null);
            const verdict =
              mx >= 12
                ? '🔴 своди: слабой +объём, сильной поддержание'
                : mx >= 7
                  ? '🟠 своди: слабой +15%'
                  : '🟢 в допуске';
            return (
              <div data-arm="asym-verdict">
                <div className="ad-muted">
                  Источники:{' '}
                  {[
                    ds != null ? `динамика ${ds}%` : null,
                    gs != null ? `хват ${gs}%` : null,
                    bs != null ? `двусторонний тест ${bs}%` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
                <div>
                  <b>
                    Вердикт: max {mx}%{weak ? ` · слабая ${sideRu(weak)}` : ''} — {verdict}
                  </b>
                </div>
                <div className="ad-muted">
                  Пороги 7/12% — рабочие эвристики хаба (фон популяции: хват +6–9%, норм для стола не опубликовано)
                </div>
              </div>
            );
          })()}
          <div className="ad-muted">
            {(dynamicReport as any)?.asymmetry
              ? `${(dynamicReport as any).asymmetry.leftMax} / ${(dynamicReport as any).asymmetry.rightMax} кг → ${(dynamicReport as any).asymmetry.asymmetryPct}% — ${(dynamicReport as any).asymmetry.advice}`
              : forceVecPro.asymmetryPct != null
                ? `По хвату ${forceVecPro.asymmetryPct}% ${forceVecPro.asymmetryPct >= 12 ? '🔴' : forceVecPro.asymmetryPct >= 7 ? '🟠' : '🟢'}`
                : 'Введи хват левой/правой или тесты пальцев/крюка обеими руками'}
          </div>
          {bilatP0 && (
            <div className="ad-muted">
              <b>Двусторонний тест:</b> {bilatP0.note} · слабая {sideRu(bilatP0.weakArm)} {bilatP0.weakSets} / сильная{' '}
              {sideRu(bilatP0.strongArm)} {bilatP0.strongSets} {bilatP0.withinMrv ? '· в MRV ✓' : '· вне MRV ⚠'}
              {bilatTrendP0 && <div>{bilatTrendP0.text}</div>}
              {bilatHistP0.length > 0 && (
                <div>
                  История:{' '}
                  {bilatHistP0
                    .slice(-6)
                    .map((h: any) => `${h.asymmetryPct}%`)
                    .join(' → ')}
                </div>
              )}
              <AdBtn variant="dark" onClick={onSaveBilat}>
                💾 Сохранить L/R замер
              </AdBtn>
            </div>
          )}
        </AdSec>
      </AdGrid>
      <AdGrid cols="auto">
        <AdField label="Сгибание кисти, фунт">
          <input
            inputMode="decimal"
            value={state.wristCurlLb}
            onChange={(e) => setState((s: any) => ({ ...s, wristCurlLb: e.target.value }))}
            placeholder="30"
          />
        </AdField>
        <AdField label="Пронация, с">
          <input
            inputMode="numeric"
            value={state.pronHoldSec}
            onChange={(e) => setState((s: any) => ({ ...s, pronHoldSec: e.target.value }))}
            placeholder="20"
          />
        </AdField>
        <AdField label="Чаша, с">
          <input
            inputMode="numeric"
            value={state.cupHoldSec}
            onChange={(e) => setState((s: any) => ({ ...s, cupHoldSec: e.target.value }))}
            placeholder="25"
          />
        </AdField>
        <AdField label="CoC, ур.">
          <input
            inputMode="decimal"
            value={state.cocLevel}
            onChange={(e) => setState((s: any) => ({ ...s, cocLevel: e.target.value }))}
            placeholder="1"
          />
        </AdField>
      </AdGrid>
      <AdSec title={`Авто-уровень: ${benchLevelRu(benchRes.level)} · балл ${benchRes.avgScore}`}>
        <div className="ad-muted">
          {benchRes.details
            .map((d: any) => `${benchMetricRu(d.id)}: ${d.value} → ${benchLevelRu(d.level)}`)
            .join(' · ') || '—'}
        </div>
        <div className="ad-muted">
          Пороги: wrist curl 0/25/45/70/95 lb · pron 0/10/25/45/65с · cup 0/15/30/50/70с · CoC 0/1/1.5/2/2.5 · RT
          0/45/75/100/120кг
        </div>
      </AdSec>
      <div className="ad-row">
        <AdBtn variant="primary" onClick={handleAddTrialsToHistory}>
          💾 Сохранить 4 теста в историю (12-нед avg/max/min)
        </AdBtn>
        <AdBtn variant="dark" onClick={onResetDynamic}>
          🗑 Сброс динамик
        </AdBtn>
      </div>
      {dynamicReport && (dynamicReport as any).metrics && (
        <AdSec title="F/t → мёртвые точки (авто-подсказка)" collapsible defaultOpen={false} summary="Кандидаты">
          <div className="ad-muted">
            {(dynamicReport as any).metrics.finger_flex && (dynamicReport as any).metrics.finger_flex.ftIndex < 30
              ? `${fTestRu('finger_flex')} низкое → ${wpLabelShort('contain_fingers')} (pinch) · `
              : ''}
            {(dynamicReport as any).metrics.hammer && (dynamicReport as any).metrics.hammer.ftIndex < 30
              ? `${fTestRu('hammer')} низкий → ${wpLabelShort('sup_drag')}/${wpLabelShort('back_drag')} · `
              : ''}
            {(dynamicReport as any).metrics.hook && (dynamicReport as any).metrics.hook.fMax < 30
              ? `${fTestRu('hook')} низкий → ${wpLabelShort('sup_cup')}/${wpLabelShort('sup_drag')} · `
              : ''}
            {(dynamicReport as any).metrics.cup && (dynamicReport as any).metrics.cup.f500 < 25
              ? `${fTestRu('cup')} низкая → ${wpLabelShort('cup_start')}/${wpLabelShort('cup_hold')} · `
              : ''}
            {!(
              (dynamicReport as any).metrics.finger_flex?.ftIndex < 30 ||
              (dynamicReport as any).metrics.hammer?.ftIndex < 30 ||
              (dynamicReport as any).metrics.hook?.fMax < 30 ||
              (dynamicReport as any).metrics.cup?.f500 < 25
            )
              ? 'Все F/t в допуске — баланс'
              : ''}
          </div>
          <div className="ad-muted">
            Пороги ftIndex&lt;30 / f500&lt;25 — внутренние эвристики хаба (популяционных норм F/t для стола не
            опубликовано)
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
                  {wpLabelShort(x.id)} {state.weakPoints.includes(x.id) ? '✓' : '+'}
                </AdChip>
              ))}
          </div>
        </AdSec>
      )}
      {forceHistory.stats.length > 0 && (
        <AdSec
          title="История 12 нед — avg/max/min + fatigue"
          collapsible
          defaultOpen={false}
          summary="Графики и усталость"
        >
          <div className="ad-row" data-arm="hist-strip">
            {forceHistory.stats.map((w: any) => (
              <div key={w.week} className="ad-stat">
                <div className="ad-stat-v">{w.avg}</div>
                <div className="ad-stat-l">
                  Н{w.week} · {w.fatiguePct}%
                </div>
                <div className="ad-stat-s">
                  макс {w.max} · мин {w.min}
                </div>
              </div>
            ))}
          </div>
          {forceHistory.fatigue && <div className="ad-muted">{forceHistory.fatigue.text}</div>}
          {forceHistory.trend && <div className="ad-muted">{forceHistory.trend.text}</div>}
        </AdSec>
      )}
    </div>
  );
}

export function HubRecoveryTab({ H }: { H: any }) {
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
        title="📊 Нагрузка — ACWR и тендоны"
        collapsible
        defaultOpen={true}
        summary={acwr ? `ACWR ${acwr.ratio}` : 'нужен дневник'}
      >
        <AdGrid cols="2">
          <AdSec title={`ACWR ${acwr ? acwr.ratio.toFixed(2) : '—'}`} hook="acwr">
            <div className="ad-muted">{acwr ? `Острая/хроническая — факт` : 'нет данных (нужен дневник sRPE)'}</div>
          </AdSec>
          <AdSec title={`Tendon ACWR ${tendonAcwr ? tendonAcwr.ratio.toFixed(2) : '—'}`}>
            <div className="ad-muted">{tendonAcwr ? `Tendon — факт` : 'нет tendon-данных'}</div>
          </AdSec>
          <AdSec title={`Нагрузка сухожилий · лимит ${tendonWeeklyLimit(state.level)}`}>
            <div className="ad-muted">
              {report.tendonLoad != null
                ? `${ruCount(report.tendonLoad, RU_SETS)}/нед`
                : 'план не подключён — недельная нагрузка не оценена'}{' '}
              · Боковое MRV {H.landmarks.side.mrv} · лимит сухожилий 1.2× против мышц 1.7×
            </div>
            <div className="ad-muted">
              Новичок 12 / Средний 16 / Продвинутый 18 / На курсе 22 — эвристика, не валидированная норма (GripStrength
              F1 3с эксцентрик)
            </div>
          </AdSec>
          <AdSec title="Дополнительно">
            <div className="ad-muted">
              Техника: {HUB_TECHNIQUE_RU[state.technique] || state.technique} · Уровень:{' '}
              {LEVEL_OPTS.find((o) => o.id === state.level)?.label || benchLevelRu(state.level)} · Направление:{' '}
              {HUB_DIRECTION_RU[state.direction] || state.direction} · Углы: {angles.elbowDeg}°/{angles.forearmDeg}°/
              {angles.wristDeg}°
            </div>
            <div className="ad-muted">
              Ввод углов: ручной · {anglesVerified ? 'в допуске' : 'вне допуска (исправь значения)'}
            </div>
          </AdSec>
        </AdGrid>
        <AdBanner tone="info">
          <b>ACWR — факт:</b> ACWR {acwr ? acwr.ratio : '—'} — факт {acwr ? '' : '(нужен дневник sRPE ≥2 сесс.)'}{' '}
          {tendonAcwr ? `· Tendon ACWR ${tendonAcwr.ratio} — факт` : ''}
          {(perMuscleAcwrSumP0.danger.length > 0 || perMuscleAcwrSumP0.caution.length > 0) && (
            <span>
              {' '}
              · По мышцам:{' '}
              {perMuscleAcwrSumP0.danger.length > 0 && (
                <b>🔴 {perMuscleAcwrSumP0.danger.map((m: string) => muscleRu(m)).join(', ')}</b>
              )}{' '}
              {perMuscleAcwrSumP0.caution.length > 0 && (
                <span>🟠 {perMuscleAcwrSumP0.caution.map((m: string) => muscleRu(m)).join(', ')}</span>
              )}
            </span>
          )}
        </AdBanner>
      </AdSec>
      <AdSec title="🦿 Тело — мобильность, авторег, возврат" collapsible defaultOpen={true} summary="3 блока">
        <AdSec
          title={`🦿 Мобильность · балл ${armMobility.score} ${
            armMobility.failedCount
              ? `· провалы: ${armMobility.fails.map((f: string) => mobilityFailRu(f)).join(', ')}`
              : '· ✓ норма'
          }`}
          collapsible
          hook="mob"
        >
          <div className="ad-muted">
            Нормы ROM: сгиб кисти ≥80° · разгиб ≥70° · пронация/супинация ≥80° · локоть полный
          </div>
          <div className="ad-muted">
            Эталоны локтя (Zwerus 2017, n=352): сгибание 146° · разгибание −2° · пронация 80° · супинация 87° · D/ND
            разница &lt;1° — норма. Гейты выше — рабочие, не диагноз.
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
                {label}
              </AdChip>
            ))}
          </div>
          <div className="ad-row">
            <div>
              <div className="ad-fl">Повторный тест</div>
              <div className="ad-chips">
                {[
                  { id: '', label: '—' },
                  { id: 'better', label: 'Лучше' },
                  { id: 'same', label: 'Так же' },
                ].map((o) => (
                  <AdChip key={o.id || 'none'} active={mobRetest === o.id} onClick={() => setMobRetest(o.id)}>
                    {o.label}
                  </AdChip>
                ))}
              </div>
            </div>
            <AdBtn variant="dark" onClick={onMobToProfile}>
              → В профиль
            </AdBtn>
            {armMobility.retestHint && <span className="ad-muted">{armMobility.retestHint}</span>}
            {mobMsg && <span className="ad-tip">{mobMsg}</span>}
          </div>
        </AdSec>
        <AdSec title="🔄 Авторегуляция (sRPE 7д + VBT + боли)" collapsible>
          <div className="ad-row">
            <AdField label="Локоть 0-10">
              <input
                aria-label="Боль локоть 0-10"
                inputMode="decimal"
                value={H.painElbow}
                onChange={(e) => H.setPainElbow(e.target.value)}
                placeholder="0"
              />
            </AdField>
            <AdField label="Запястье 0-10">
              <input
                aria-label="Боль запястье 0-10"
                inputMode="decimal"
                value={H.painWrist}
                onChange={(e) => H.setPainWrist(e.target.value)}
                placeholder="0"
              />
            </AdField>
            <AdField label="Сон, ч">
              <input
                aria-label="Сон часов"
                inputMode="decimal"
                value={H.sleepHours}
                onChange={(e) => H.setSleepHours(e.target.value)}
                placeholder="8"
              />
            </AdField>
          </div>
          <div className="ad-muted">
            {autoregP0
              ? `${autoregP0.note} · объём ×${autoregP0.volumeMult} · RIR+${autoregP0.rirShift}${autoregP0.extraRestDays ? ` · рекомендация (не применена): +${autoregP0.extraRestDays} дн отдыха` : ''}`
              : 'Нет sRPE за 7д — план без изменений'}
          </div>
          {cnsHeavyP0 && (
            <div className="ad-muted">
              CNS: {cnsHeavyP0.heavy} тяжёлых (RPE≥8) из {cnsHeavyP0.total} за 7д
              {cnsHeavyP0.heavy >= 2 ? ' — план облегчается ×0.8' : ' — допуск'}
            </div>
          )}
          <div className="ad-muted">
            <b>Гварды плана:</b>{' '}
            {guardsP0.ucl.length + guardsP0.shoulder.length + guardsP0.tendon.length + guardsP0.humerus.length === 0
              ? armPlan
                ? '✓ связки/плечо/сухожилия/плечевая — чисто'
                : 'нет плана — нечего проверять'
              : [...guardsP0.ucl, ...guardsP0.shoulder, ...guardsP0.tendon, ...guardsP0.humerus]
                  .slice(0, 5)
                  .join(' · ')}
          </div>
        </AdSec>
        <AdSec
          title="🩹 Return-to-pull (после травмы)"
          collapsible
          defaultOpen={false}
          summary={rehabInjuryRu(rh.injury)}
        >
          <div className="ad-row">
            <AdSheetSelect
              label="Травма для return-to-pull"
              value={rh.injury}
              onChange={(v) => setRh({ ...rh, injury: v })}
              options={[
                { id: 'none', label: '—', desc: 'скрининг' },
                { id: 'humerus', label: 'Перелом плеча' },
                { id: 'ucl', label: 'UCL/связка локтя' },
                { id: 'biceps', label: 'Бицепс' },
                { id: 'elbow_tendon', label: 'Тендинопатия локтя' },
                { id: 'wrist', label: 'Кисть/запястье' },
              ]}
            />
            <AdField label="Недель с травмы">
              <input
                aria-label="Недель с травмы"
                inputMode="numeric"
                value={rh.weeks}
                onChange={(e) => setRh({ ...rh, weeks: e.target.value })}
                placeholder="0"
              />
            </AdField>
            <AdField label="Боль 0-10">
              <input
                aria-label="Боль при травме 0-10"
                inputMode="decimal"
                value={rh.pain}
                onChange={(e) => setRh({ ...rh, pain: e.target.value })}
                placeholder="0"
              />
            </AdField>
            <AdSwitch checked={rh.surg} onChange={(v) => setRh({ ...rh, surg: v })} label="Операция была" />
          </div>
          {(() => {
            try {
              if (rh.injury === 'none')
                return (
                  <div className="ad-muted">
                    Скрининг, не диагноз: выбери травму — покажем фазу, допуски и критерии перехода.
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
                      Фаза {rhm.phase}: {rehabPhaseRu(rhm.current.title)}
                    </b>{' '}
                    ({rhm.current.weeks})
                  </div>
                  <div className="ad-muted">✅ {rhm.current.allowed.slice(0, 3).join(' · ')}</div>
                  <div>⛔ {rhm.current.forbidden.slice(0, 3).join(' · ')}</div>
                  <div className="ad-muted">Дальше: {rhm.current.criteriaToNext}</div>
                  <div className="ad-tip">{rhm.redFlags[0]}</div>
                </div>
              );
            } catch {
              return null;
            }
          })()}
        </AdSec>
      </AdSec>
      {forceHistory.stats.length > 0 && (
        <AdSec title="📈 Итог — усталость" collapsible defaultOpen={false} summary="усталость 12 нед">
          <AdSec title="Усталость 12 нед (патент WO2026106582A1)">
            <div className="ad-muted">
              Средняя {forceHistory.stats[0]?.avg}→{forceHistory.stats[forceHistory.stats.length - 1]?.avg} · Макс{' '}
              {forceHistory.stats[0]?.max}→{forceHistory.stats[forceHistory.stats.length - 1]?.max} · Усталость{' '}
              {forceHistory.fatigue?.first}%→{forceHistory.fatigue?.last}% (
              {forceHistory.fatigue?.improving ? '↓ адаптация' : '↑ усталость'})
            </div>
          </AdSec>
        </AdSec>
      )}
    </div>
  );
}

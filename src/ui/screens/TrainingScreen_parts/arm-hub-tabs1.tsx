/**
 * arm-hub-tabs1.tsx — табы хаба «Хват» и «Кисть/Ротация».
 * Чистая презентация (props H: any), логика живёт в ArmDiagnosticsHub.
 * Исключение — ArmPoseVideoCard: самодостаточный видео-разбор (динамический импорт модели позы).
 * Строки, плейсхолдеры, inputMode и aria 1-в-1.
 */
import React, { useEffect, useRef, useState } from 'react';
import { getSideRef, getBackRef } from '../../../engines/arm/arm-force-capture.engine';
import { armliftNormsFor, normPct } from '../../../engines/arm/arm-norms-table.engine';
import { wafSeniorClassFor } from '../../../engines/arm/arm-norms-table.engine';
import { benchAdviceForLevel } from '../../../engines/arm/arm-benchmarks.engine';
import {
  ARM_BIOMECH,
  angleJointForWeakPoint,
  isValidAngleForArmWeakPoint,
  vbtThresholdForWeakPoint,
} from '../../../engines/arm/arm-biomechanics.engine';
import type { ArmWeakPoint } from '../../../engines/arm/arm-biomechanics.engine';
import { ARM_CORRECTIONS } from '../../../engines/arm/arm-weakpoint-corrections';
import { saveArmMeasureSnapshot } from '../../../engines/arm/arm-force-history.store';
import {
  savePlatformLogEntry,
  platformRotationForWeek,
  platformPctUnit,
  platformRefLabel,
} from '../../../engines/arm/arm-platform.engine';
import { AdSec, AdGrid, AdField, AdChip, AdBtn, AdBanner } from './arm-design-system';
import { VideoHubLinkCard } from './VideoHubLinkCard';
import {
  WEAK_GROUPS,
  WP_LABEL_SHORT,
  benchLevelRu,
  HUB_TECHNIQUE_RU,
  HUB_DIRECTION_RU,
  wpLabelShort,
  muscleRu,
  vbtZoneRu,
  benchMetricRu,
  armExerciseRu,
  subGroupRu,
} from './arm-hub-shared';
import { ArmPickBlock } from './arm-hub-pick';
import {
  summarizeArmPoseFrames,
  type ArmPoseJointStats,
  type ArmPoseSummary,
  type PosePoint,
} from '../../../engines/cv/pose-angles.engine';

export function HubGripTab({ H }: { H: any }) {
  const {
    state,
    setState,
    forceVecPro,
    weightClassAuto,
    bwNum,
    platformP0,
    measureHistP0,
    setMeasureTick,
    attKg,
    setAttKg,
    attOk,
    setAttOk,
    attHistP0,
    setAttTick,
    vbt,
    vbtThP0,
    benchRes,
    toggleWeakPoint,
  } = H;
  return (
    <div>
      <AdSec title="✊ Замеры хвата" collapsible defaultOpen={true} summary="RT · Axle · Pinch · L/R">
        <AdGrid cols="auto-sm">
          <AdField label="RT кг">
            <input
              inputMode="decimal"
              value={state.rtKg}
              onChange={(e) => setState((s: any) => ({ ...s, rtKg: e.target.value }))}
              placeholder="60"
            />
          </AdField>
          <AdField label="Axle кг">
            <input
              inputMode="decimal"
              value={state.axleKg}
              onChange={(e) => setState((s: any) => ({ ...s, axleKg: e.target.value }))}
              placeholder="100"
            />
          </AdField>
          <AdField label="Pinch сек">
            <input
              inputMode="decimal"
              value={state.pinchSec}
              onChange={(e) => setState((s: any) => ({ ...s, pinchSec: e.target.value }))}
              placeholder="15"
            />
          </AdField>
          <AdField label="Левая кг">
            <input
              inputMode="decimal"
              value={state.leftKg}
              onChange={(e) => setState((s: any) => ({ ...s, leftKg: e.target.value }))}
              placeholder="50"
            />
          </AdField>
          <AdField label="Правая кг">
            <input
              inputMode="decimal"
              value={state.rightKg}
              onChange={(e) => setState((s: any) => ({ ...s, rightKg: e.target.value }))}
              placeholder="55"
            />
          </AdField>
          <AdField label="Excalibur кг">
            <input
              inputMode="decimal"
              value={state.excalKg}
              onChange={(e) => setState((s: any) => ({ ...s, excalKg: e.target.value }))}
              placeholder="40"
              aria-label="Excalibur кг"
            />
          </AdField>
        </AdGrid>
        <div>
          <div className="ad-fl">Снаряд Axle</div>
          <div className="ad-chips">
            <AdChip
              active={state.axleImpl !== 'apollon'}
              onClick={() => setState((s: any) => ({ ...s, axleImpl: 'saxon' }))}
            >
              Saxon (ориентир 133)
            </AdChip>
            <AdChip
              active={state.axleImpl === 'apollon'}
              onClick={() => setState((s: any) => ({ ...s, axleImpl: 'apollon' }))}
            >
              Apollon (М 237.5 / Ж 137.9)
            </AdChip>
          </div>
        </div>
      </AdSec>
      <AdGrid cols="2">
        <AdSec title={`Force Vector · WAF ${weightClassAuto}`}>
          <div className="ad-hero-side" data-arm="force-score">
            <div className="ad-hero-score" aria-hidden>
              <b style={{ fontVariantNumeric: 'tabular-nums' }}>
                {forceVecPro.scoreReliable ? forceVecPro.totalScore : '—'}
              </b>
              <span>сила</span>
            </div>
            {!forceVecPro.scoreReliable && (
              <div className="ad-muted">недостаточно данных — введи минимум 2 замера (RT/Axle/Pinch/Side/Back)</div>
            )}
            <div className="ad-hero-name">
              Support {forceVecPro.gripSupport} · Pinch {forceVecPro.gripPinch}
              <span>
                Side {forceVecPro.sidePressure} · Back {forceVecPro.backPressure}
              </span>
            </div>
            {forceVecPro.asymmetryPct != null && (
              <span
                className="ad-tag"
                data-sev={forceVecPro.asymmetryPct >= 12 ? 'bad' : forceVecPro.asymmetryPct >= 7 ? 'warn' : 'ok'}
              >
                Асим {forceVecPro.asymmetryPct}%
              </span>
            )}
          </div>
          <div className="ad-muted" data-arm="force-wr-note">
            IronMind WR: RT M 130.5 / Ж 77.2 (у AUSA W80+ Hafsa Mason 80.0 — классовый лидерборд) · Apollon Axle WR
            237.5/137.9 · Saxon 133 кг — внутренний ориентир (не WR) · Side ориентир{' '}
            {getSideRef(bwNum, weightClassAuto).toFixed(0)}кг
          </div>
          {(() => {
            const ci = wafSeniorClassFor(bwNum, state.sex);
            return (
              <div className="ad-muted" data-arm="waf-class">
                Класс WAF: {ci.label} (ты {bwNum}кг)
                {ci.toNext != null ? ` · до −${ci.cls}: −${ci.toNext}кг` : ' · открытая — без сгонки'}
              </div>
            );
          })()}
          <div className="ad-muted" data-arm="waf-class-senior-note">
            Класс выше посчитан по сетке Senior. Masters, Junior и Youth имеют другие границы, а возраст в хабе не
            спрашивается — точный класс по возрасту и Para считает конструктор (чип «Para-класс WAF»).
          </div>
          {(() => {
            // Аудит 2026-10 раунд-3 было→стало: нормы считались инлайном (включая хардкод
            // `state.sex === 'female' ? 137.9 : 237.5` для Apollon — вторая копия PLATFORM_WR,
            // которая разъехалась бы при смене рекорда). Теперь единый источник —
            // `armliftNormsFor` + `normPct` (движок `arm-norms-table`).
            const norms = armliftNormsFor(state.sex);
            const normRow = (impl: string) => norms.find((x) => x.implement === impl);
            const rows: Array<{ n: string; v: string }> = [];
            const rt = parseFloat(state.rtKg);
            const rtRow = normRow('rolling_thunder');
            if (Number.isFinite(rt) && rt > 0 && rtRow) {
              const pct = normPct(rt, rtRow.wrKg);
              const unit = platformPctUnit('rolling_thunder');
              rows.push({ n: `RT vs WR (${rtRow.source})`, v: `${rt}кг = ${pct}${unit} (${rtRow.wrKg}кг)` });
            }
            const ax = parseFloat(state.axleKg);
            if (Number.isFinite(ax) && ax > 0) {
              const ap = state.axleImpl === 'apollon';
              const axRow = normRow(ap ? 'apollon_axle' : 'saxon_bar');
              if (axRow) {
                const pct = normPct(ax, axRow.wrKg);
                const unit = platformPctUnit(ap ? 'apollon_axle' : 'saxon_bar');
                const mark = axRow.internal ? ' (внутренний ориентир, не WR)' : '';
                rows.push({
                  n: ap ? 'Axle vs Apollon WR' : 'Axle vs Saxon-ориентир',
                  v: `${ax}кг = ${pct}${unit} (${axRow.wrKg}кг)${mark}`,
                });
              }
            }
            const ex = parseFloat(state.excalKg);
            const exRow = normRow('excalibur');
            if (Number.isFinite(ex) && ex > 0)
              rows.push({ n: 'Excalibur 50мм', v: `${ex}кг · ${exRow?.source || 'норматив SAR по весовой'}` });
            const pin = parseFloat(state.pinchSec);
            const pinRow = normRow('pinch_block');
            if (Number.isFinite(pin) && pin > 0)
              rows.push({
                n: `Pinch vs норма (${pinRow?.source || 'внутренний ориентир'})`,
                v: `${pin}с ${pin >= 10 ? '✓ ≥10с' : '⚠ <10с — чинить'}`,
              });
            const sd = parseFloat(state.sideKg);
            const sideRefV = getSideRef(bwNum, weightClassAuto);
            if (Number.isFinite(sd) && sd > 0)
              rows.push({
                n: 'Side vs ориентир',
                v: `${sd}кг vs ${sideRefV.toFixed(0)}кг (${Math.round((sd / Math.max(1, sideRefV)) * 100)}%)`,
              });
            const bk = parseFloat(state.backKg);
            const backRefV = getBackRef(bwNum);
            if (Number.isFinite(bk) && bk > 0)
              rows.push({
                n: 'Back vs ориентир',
                v: `${bk}кг vs ${backRefV.toFixed(0)}кг (${Math.round((bk / Math.max(1, backRefV)) * 100)}%)`,
              });
            if (!rows.length) return null;
            return (
              <div data-arm="norms-table">
                {rows.map((r) => (
                  <div key={r.n} className="ad-kv">
                    <span>{r.n}</span>
                    <span>{r.v}</span>
                  </div>
                ))}
              </div>
            );
          })()}
          {platformP0 && (
            <>
              <div className="ad-muted">
                🏟 Помост RT: {platformP0.bestKg}кг ={' '}
                <b>{`${platformP0.wrPct}${platformPctUnit(platformP0.implement || 'rolling_thunder')}`}</b> (
                {platformP0.worldRecordKg}кг) · попытки {platformP0.plan.join('/')}
                {platformP0.fromLog
                  ? ` · журнал: ${platformP0.attemptsUsed}`
                  : ' · нет журнала — по текущему RT'} · {platformP0.note}
              </div>
              {/* Аудит 2026-10 раунд-3: ротация снарядов помоста по неделям (support → pinch → crush)
                    была без UI-потребителя — хаб пишет реальные попытки, но волну снарядов не показывал. */}
              <div className="ad-muted" data-arm="platform-rotation">
                Ротация снарядов по неделям (цикл 3):{' '}
                {Array.from({ length: 6 }, (_, i) => {
                  const r = platformRotationForWeek(i + 1);
                  const ru = r === 'support' ? 'хват (RT/Axle)' : r === 'pinch' ? 'щипок' : 'сдавливание (CoC)';
                  return `Н${i + 1} ${ru}`;
                }).join(' · ')}
              </div>
            </>
          )}
          <div className="ad-muted">Весогонка WAF: М −0.5%/нед · Ж −0.4%/нед · L/R — отдельные зачёты</div>
          <div className="ad-row">
            <AdBtn
              variant="dark"
              onClick={() => {
                if (!H.consent) return;
                saveArmMeasureSnapshot({
                  rtKg: parseFloat(state.rtKg),
                  sideKg: parseFloat(state.sideKg),
                  backKg: parseFloat(state.backKg),
                  leftKg: parseFloat(state.leftKg),
                  rightKg: parseFloat(state.rightKg),
                });
                setMeasureTick((x: number) => x + 1);
              }}
            >
              📸 Снапшот замеров
            </AdBtn>
            {measureHistP0.length > 0 && (
              <span className="ad-muted">
                RT:{' '}
                {measureHistP0
                  .slice(-5)
                  .map((h: any) => h.rtKg ?? '—')
                  .join(' → ')}
              </span>
            )}
          </div>
          {measureHistP0.filter((h: any) => h.rtKg != null).length >= 2 && (
            <div className="ad-bars" data-arm="rt-bars">
              {(() => {
                const vals = measureHistP0
                  .filter((h: any) => h.rtKg != null)
                  .slice(-12)
                  .map((h: any) => h.rtKg as number);
                const mx = Math.max(...vals);
                const mn = Math.min(...vals);
                const span = Math.max(1, mx - mn);
                return vals.map((v: number, i: number) => (
                  <div
                    key={i}
                    data-bar="rt"
                    title={`${v}кг`}
                    style={{
                      height: Math.round(6 + ((v - mn) / span) * 22),
                      background: i === vals.length - 1 ? 'var(--ad-c-blue-strong)' : 'rgba(59,130,246,0.35)',
                    }}
                  />
                ));
              })()}
            </div>
          )}
          <div className="ad-row">
            <AdField label="Попытка RT кг">
              <input
                aria-label="Попытка помост кг"
                inputMode="decimal"
                value={attKg}
                onChange={(e) => setAttKg(e.target.value)}
                placeholder="вес"
              />
            </AdField>
            <AdChip active={attOk} tone={attOk ? 'green' : 'red'} onClick={() => setAttOk((v: boolean) => !v)}>
              {attOk ? '✓ взята' : '✗ сорвана'}
            </AdChip>
            <AdBtn
              variant="dark"
              onClick={() => {
                if (!H.consent) return;
                const w = parseFloat(attKg);
                if (Number.isFinite(w) && w > 0) {
                  savePlatformLogEntry({ implement: 'rolling_thunder', sex: state.sex, weightKg: w, success: attOk });
                  setAttKg('');
                  setAttTick((x: number) => x + 1);
                }
              }}
            >
              💾 Попытку
            </AdBtn>
            {attHistP0.length > 0 && (
              <span className="ad-muted">
                Попытки:{' '}
                {attHistP0
                  .slice(-5)
                  .map(
                    (h: any) =>
                      `${h.weightKg}${h.success ? '✓' : '✗'} ${h.wrPct}% ${platformRefLabel(h.implement || 'rolling_thunder')}`,
                  )
                  .join(' · ')}
              </span>
            )}
          </div>
        </AdSec>
        <AdSec title="📟 Приборы — VBT" collapsible defaultOpen={false} summary="скорость · пороги">
          <AdSec title="VBT">
            <div className="ad-muted">
              {vbt.advice} {vbt.e1RM ? `· e1RM ${vbt.e1RM}кг` : ''} · зона <b>{vbtZoneRu(vbt.zone)}</b>
              {vbt.velocityLossPct != null && !state.vbtVel && (H.trackCycles || []).length >= 2
                ? ' · источник: видео-трек (best→last)'
                : ''}
            </div>
            <div className="ad-muted">
              Пороги loss по точке — внутренние эвристики хаба (LVP-профилей для рук не опубликовано)
            </div>
            {vbtThP0 && (
              <div className="ad-muted">
                Пороги точки {wpLabelShort(state.weakPoints[0])}: внимание {vbtThP0.warnPct}% / стоп {vbtThP0.stopPct}%
              </div>
            )}
            {vbtThP0 && vbt.velocityLossPct != null && (
              <div data-arm="vbt-scale">
                <div className="ad-muted">
                  Шкала потери: 0% · внимание {vbtThP0.warnPct}% · стоп {vbtThP0.stopPct}% · факт {vbt.velocityLossPct}%
                </div>
                <div className="ad-volbar" aria-hidden>
                  <span
                    style={{
                      width: `${Math.max(0, Math.min(100, Math.round((vbt.velocityLossPct / Math.max(1, vbtThP0.stopPct)) * 100)))}%`,
                    }}
                  />
                </div>
              </div>
            )}
            <div className="ad-row" data-arm="vbt-inputs">
              <AdField label="Вес, кг">
                <input
                  inputMode="decimal"
                  value={state.vbtWeight}
                  onChange={(e) => setState((s: any) => ({ ...s, vbtWeight: e.target.value }))}
                  placeholder="кг"
                  aria-label="VBT вес кг"
                />
              </AdField>
              <AdField label="Повторы">
                <input
                  inputMode="numeric"
                  value={state.vbtReps}
                  onChange={(e) => setState((s: any) => ({ ...s, vbtReps: e.target.value }))}
                  placeholder="повт"
                  aria-label="VBT повторы"
                />
              </AdField>
              <AdField label="Скорость 1, м/с">
                <input
                  inputMode="decimal"
                  value={state.vbtVel}
                  onChange={(e) => setState((s: any) => ({ ...s, vbtVel: e.target.value }))}
                  placeholder="м/с"
                  aria-label="VBT скорость м/с"
                />
              </AdField>
              <AdField label="Скорость 2, м/с">
                <input
                  inputMode="decimal"
                  value={state.vbtVel2 || ''}
                  onChange={(e) => setState((s: any) => ({ ...s, vbtVel2: e.target.value }))}
                  placeholder="м/с"
                  aria-label="VBT скорость второго подхода м/с"
                />
              </AdField>
            </div>
            {state.vbtVel && !(state as any).vbtVel2 && (
              <div className="ad-muted">
                Замер один: loss считается между 1-м и 2-м подходом — введи скорость 2-го подхода (без второго замера
                loss не оценивается)
              </div>
            )}
          </AdSec>
        </AdSec>
      </AdGrid>
      <AdSec
        title={`Бенчмарки · ${benchLevelRu(benchRes.level)}`}
        collapsible
        defaultOpen={false}
        summary={benchLevelRu(benchRes.level)}
      >
        <div className="ad-muted" data-arm="bench">
          {benchRes.details
            .map((d: any) => `${benchMetricRu(d.id)}: ${d.value} → ${benchLevelRu(d.level)}`)
            .join(' · ') || 'нет замеров — введи CoC, холды, RT, Side'}
        </div>
        <div className="ad-muted">{benchAdviceForLevel(benchRes.level)}</div>
        <div className="ad-muted">
          CoC-ориентир (фунты, рейтинг IronMind — не калибровка): №1≈140 · №1.5≈168 · №2≈195 · №2.5≈238 · №3≈280
          (мировой benchmark)
        </div>
      </AdSec>
      {(state.pinchSec && parseFloat(state.pinchSec) < 10) || (state.rtKg && parseFloat(state.rtKg) < 60) ? (
        <AdBanner tone="warn">
          <b>Слабое звено хвата → коррекция ({wpLabelShort('contain_fingers')})</b>
          <div>
            {state.pinchSec && parseFloat(state.pinchSec) < 10
              ? `Pinch ${state.pinchSec}с <10с → ${armExerciseRu('hub_pinch')} / ${armExerciseRu('plate_pinch_hold')} 3×15с @60% · `
              : ''}
            {state.rtKg && parseFloat(state.rtKg) < 60
              ? `RT ${state.rtKg}кг <60 → ${armExerciseRu('rolling_thunder')} / ${armExerciseRu('apollon_axle')} DOH 3×5 @60%`
              : ''}
          </div>
          <AdChip
            active={state.weakPoints.includes('contain_fingers')}
            onClick={() => toggleWeakPoint('contain_fingers')}
          >
            {state.weakPoints.includes('contain_fingers')
              ? `✓ ${wpLabelShort('contain_fingers')} выбрана`
              : `+ Добавить ${wpLabelShort('contain_fingers')}`}
          </AdChip>
        </AdBanner>
      ) : null}
      <div className="ad-muted" data-arm="hub-wr-footnote">
        IronMind WR: RT M 130.5 / Ж 77.2 (у AUSA W80+ Hafsa Mason 80.0 — классовый лидерборд) · Apollon Axle WR
        237.5/137.9 · Saxon 133 кг — внутренний ориентир (не WR) · Side/Back нормированы на класс WAF.
      </div>
    </div>
  );
}

/** Сколько кадров сэмплируем из видео: 8–12 хватает на диапазон углов, WebView не греется. */
const POSE_SAMPLE_FRAMES = 10;

/** Визуально скрытый file-input: открывается кнопкой, остаётся в DOM для тестов/WebView.
 *  Без inline overflow:hidden/nowrap (APK-guard) — обрезаем через clip/clip-path. */
const VISUALLY_HIDDEN: React.CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  margin: -1,
  padding: 0,
  border: 0,
  opacity: 0,
  clip: 'rect(0 0 0 0)',
  clipPath: 'inset(50%)',
};

/** «min–max°» для одного сустава; нет валидных кадров → «—», без выдуманных градусов. */
function fmtPoseRange(s: ArmPoseJointStats): string {
  if (s.min == null || s.max == null) return '—';
  return s.min === s.max ? `${s.min}°` : `${s.min}–${s.max}°`;
}

/**
 * arm-pose-video: видео → BlazePose → диапазоны углов плеча/локтя/кисти.
 *
 * Модель позы грузится динамически (`getPoseLandmarker`); если её нет (WebView без
 * WASM / офлайн) — честное «не удалось распознать», а не «примерные» градусы.
 * Итог разбора живёт в хабе (`summary`/`onSummary`): переключение таба его не
 * стирает, а сам видеофайл не сохраняется — objectURL освобождается.
 */
export function ArmPoseVideoCard({
  summary,
  onSummary,
}: {
  summary: ArmPoseSummary | null;
  onSummary: (s: ArmPoseSummary | null) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const urlRef = useRef<string | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const releaseUrl = () => {
    if (!urlRef.current) return;
    try {
      URL.revokeObjectURL(urlRef.current);
    } catch {
      /* noop: вне браузера/АПК API может не быть */
    }
    urlRef.current = null;
  };

  useEffect(() => releaseUrl, []);

  const pickFile = (f: File | null | undefined) => {
    if (!f) return;
    releaseUrl();
    setMsg('');
    onSummary(null);
    let url = '';
    try {
      url = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(f) : '';
    } catch {
      url = '';
    }
    if (!url) {
      setSrc(null);
      setMsg('Видеофайл не открылся на этом устройстве — не удалось распознать углы.');
      return;
    }
    urlRef.current = url;
    setSrc(url);
  };

  const analyze = async () => {
    const v = videoRef.current;
    if (!v) {
      setMsg('Сначала выберите видео — без файла не удалось распознать углы.');
      return;
    }
    setMsg('');
    setBusy(true);
    try {
      const { getPoseLandmarker, nextPoseTimestampMs } = await import('../../../engines/cv/pose-engine');
      const { waitForVideoMetadata } = await import('../../../engines/cv/video-frame-sampler');
      const lm = await getPoseLandmarker();
      if (!lm) {
        onSummary(null);
        setMsg('Модель позы не загрузилась — не удалось распознать углы.');
        return;
      }
      const ready = await waitForVideoMetadata(v);
      const duration = Number(v.duration);
      if (!ready || !Number.isFinite(duration) || duration <= 0) {
        onSummary(null);
        setMsg('Видео ещё не готово к разбору (нет длительности) — не удалось распознать углы.');
        return;
      }
      const frames: PosePoint[][] = [];
      for (let i = 0; i < POSE_SAMPLE_FRAMES; i++) {
        const t = (duration * (i + 0.5)) / POSE_SAMPLE_FRAMES;
        try {
          v.currentTime = t;
          // eslint-disable-next-line no-await-in-loop
          const seeked = await new Promise<boolean>((res) => {
            let done = false;
            const finish = (ok: boolean) => {
              if (done) return;
              done = true;
              v.removeEventListener('seeked', onSeek);
              clearTimeout(timer);
              res(ok);
            };
            const onSeek = () => finish(true);
            v.addEventListener('seeked', onSeek);
            // WebView может не прислать seeked (4K/HEVC/битый файл) — не ждём
            // вечно и НЕ анализируем предыдущий кадр как новый (review 2026-12).
            const timer = setTimeout(() => finish(false), 700);
          });
          if (!seeked) continue;
          // Страховка от «seeked пришёл, а кадр ещё старый»: сравниваем время.
          if (Math.abs(Number(v.currentTime) - t) > 0.35) continue;
          const out = lm.detectForVideo(v, nextPoseTimestampMs());
          const landmarks = out?.landmarks?.[0];
          if (Array.isArray(landmarks) && landmarks.length) frames.push(landmarks as PosePoint[]);
        } catch {
          /* кадр пропускаем: позы на нём могло не быть */
        }
      }
      const s = summarizeArmPoseFrames(frames);
      onSummary(s);
      if (!s.n) setMsg('Поза на видео не распознана — не удалось распознать углы: снимите руки в кадре целиком.');
    } catch {
      onSummary(null);
      setMsg('Разбор видео не удался — не удалось распознать углы.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdSec
      title="🎥 Видео → углы плеча/локтя/кисти"
      hint={`${POSE_SAMPLE_FRAMES} кадров → модель позы → диапазон и медиана; 180° = рука прямая (угол разгибания), не путать с полем «Локоть°» (сгибание 90–120); 2D-проекция — ориентир, а не диагноз`}
      hook="pose-video"
    >
      <input
        ref={fileRef}
        type="file"
        accept="video/*"
        capture="environment"
        data-arm="pose-pick"
        tabIndex={-1}
        aria-hidden="true"
        style={VISUALLY_HIDDEN}
        onChange={(e) => {
          pickFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <AdBtn
        variant="dark"
        block
        data-arm="pose-pick-btn"
        aria-label="Выбрать видео для разбора углов"
        onClick={() => fileRef.current?.click()}
      >
        🎬 Выбрать видео
      </AdBtn>
      {src ? (
        <video
          ref={videoRef}
          src={src}
          data-arm="pose-el"
          playsInline
          muted
          controls
          style={{
            width: '100%',
            maxHeight: 220,
            marginTop: 8,
            borderRadius: 12,
            background: 'var(--ad-video-bg)',
            objectFit: 'contain',
          }}
        />
      ) : null}
      <div style={{ marginTop: 8 }}>
        <AdBtn data-arm="pose-analyze" disabled={busy || !src} onClick={analyze}>
          {busy ? '⏳ Анализ кадров…' : 'Анализировать углы'}
        </AdBtn>
      </div>
      {msg ? (
        <div role="status" data-arm="pose-status" className="ad-muted" style={{ marginTop: 8 }}>
          {msg}
        </div>
      ) : null}
      {summary && summary.n > 0 ? (
        <div data-arm="pose-result" className="ad-list" style={{ marginTop: 8 }}>
          <div className="ad-kv">
            <span>Локоть L</span>
            <span>{fmtPoseRange(summary.left.elbow)}</span>
          </div>
          <div className="ad-kv">
            <span>Локоть R</span>
            <span>{fmtPoseRange(summary.right.elbow)}</span>
          </div>
          <div className="ad-kv">
            <span>Плечо L</span>
            <span>{fmtPoseRange(summary.left.shoulder)}</span>
          </div>
          <div className="ad-kv">
            <span>Плечо R</span>
            <span>{fmtPoseRange(summary.right.shoulder)}</span>
          </div>
          <div className="ad-kv">
            <span>Кисть L</span>
            <span>{fmtPoseRange(summary.left.wrist)}</span>
          </div>
          <div className="ad-kv">
            <span>Кисть R</span>
            <span>{fmtPoseRange(summary.right.wrist)}</span>
          </div>
          <div className="ad-muted">
            кадров: {summary.n} из {summary.frames} · медиана локтя L{' '}
            {summary.left.elbow.median == null ? '—' : `${summary.left.elbow.median}°`} / R{' '}
            {summary.right.elbow.median == null ? '—' : `${summary.right.elbow.median}°`}
          </div>
          {!src ? <div className="ad-muted">Видео не сохранено — показан итог последнего разбора.</div> : null}
        </div>
      ) : null}
    </AdSec>
  );
}

export function HubWristTab({ H }: { H: any }) {
  const {
    state,
    setState,
    angles,
    angleValid,
    anglesVerified,
    recAngles,
    autoPoint,
    toggleWeakPoint,
    diag,
    clearWeakPoints,
    toggleLegacy,
  } = H;
  return (
    <div>
      <div className="ad-sec-t" data-arm="wrist-params-head">
        📥 Замеры — углы РУ/РА/кисти
      </div>
      <AdGrid cols="auto">
        <AdField label="Локоть°">
          <input
            inputMode="decimal"
            value={state.elbowDeg}
            onChange={(e) => setState((s: any) => ({ ...s, elbowDeg: e.target.value }))}
            placeholder="110"
          />
        </AdField>
        <AdField label="Предплечье°">
          <input
            inputMode="decimal"
            value={state.forearmDeg}
            onChange={(e) => setState((s: any) => ({ ...s, forearmDeg: e.target.value }))}
            placeholder="90"
          />
        </AdField>
        <AdField label="Кисть°">
          <input
            inputMode="decimal"
            value={state.wristDeg}
            onChange={(e) => setState((s: any) => ({ ...s, wristDeg: e.target.value }))}
            placeholder="10"
          />
        </AdField>
        <div>
          <div className="ad-fl">Направление</div>
          <div className="ad-chips">
            {[
              { id: 'to_little', label: 'К мизинцу' },
              { id: 'to_middle', label: 'К среднему' },
              { id: 'to_thumb', label: 'К большому' },
            ].map((o) => (
              <AdChip
                key={o.id}
                active={state.direction === o.id}
                onClick={() => setState((s: any) => ({ ...s, direction: o.id }))}
              >
                {o.label}
              </AdChip>
            ))}
          </div>
        </div>
      </AdGrid>
      <AdBanner tone={angleValid.valid ? 'ok' : 'bad'}>
        <b>
          РУ: {angles.elbowDeg}° · {HUB_DIRECTION_RU[angles.direction] || angles.direction} · пронация {angles.pronDeg}°
          супинация {angles.supDeg}° · {anglesVerified ? '✓ верифицировано' : '○ ручной ввод'}
        </b>
        <div>{angleValid.valid ? '✓ В допуске' : angleValid.warnings.join(' · ')}</div>
        <div>
          Рекомендация для {HUB_TECHNIQUE_RU[state.technique] || state.technique}: {recAngles.elbowDeg}°{' '}
          {HUB_DIRECTION_RU[recAngles.direction] || recAngles.direction}
        </div>
      </AdBanner>
      {autoPoint && !state.weakPoints.includes(autoPoint) && (
        <AdBanner tone="warn">
          <div>
            Авто по углам ({angles.elbowDeg}°/{angles.forearmDeg}°/{angles.wristDeg}°): похожа на{' '}
            <b>{ARM_BIOMECH[autoPoint as ArmWeakPoint].label}</b>
          </div>
          <AdChip active={false} onClick={() => toggleWeakPoint(autoPoint)}>
            + Добавить {wpLabelShort(autoPoint)}
          </AdChip>
        </AdBanner>
      )}
      <VideoHubLinkCard
        sport="arm"
        title="📹 Видео-разбор углов → Видео-хаб PRO"
        subtitle="Все углы (плечо/локоть/кисть), скорость и траектория — в едином видео-инструменте"
        returnTab="arm_diagnostics_hub"
        returnLabel="Арм-диагностику"
        onSyncResult={(r) => {
          if (r.armPoseSummary) H.setPoseSummary?.(r.armPoseSummary);
        }}
      />
      <AdSec
        title="🎯 12 мёртвых точек (1–3)"
        hint={`Группы Кисть/Ротация/Давление · техника ${HUB_TECHNIQUE_RU[state.technique] || state.technique} · до 3`}
        status={state.weakPoints.length ? 'ok' : undefined}
      >
        <div className="ad-row" data-arm="wp-groups">
          {WEAK_GROUPS.map((g) => (
            <div key={g.title}>
              <div className="ad-muted">
                {g.title} {g.title === 'Кисть' ? '🤚' : g.title === 'Ротация' ? '🔄' : '💥'}
              </div>
              <div className="ad-chips">
                {g.points.map((wp) => {
                  const sel = state.weakPoints.includes(wp);
                  const bio = ARM_BIOMECH[wp];
                  const isForTech =
                    bio.technique.includes(state.technique) ||
                    bio.technique.includes('all') ||
                    state.technique === 'balanced';
                  return (
                    <AdChip
                      key={wp}
                      active={sel}
                      dim={!isForTech}
                      onClick={() => toggleWeakPoint(wp)}
                      title={`${bio.label} ${bio.angleRangeDeg[0]}-${bio.angleRangeDeg[1]}° ${bio.keyJoint} → ${bio.corrections[0]}`}
                    >
                      {WP_LABEL_SHORT[wp]} {isForTech ? '●' : ''}
                    </AdChip>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <div className="ad-row">
          <span className="ad-muted">
            Выбрано: {state.weakPoints.length ? state.weakPoints.map((wp: string) => wpLabelShort(wp)).join(', ') : '—'}{' '}
            {state.weakPoints.length >= 3 ? '(макс 3)' : ''}
          </span>
          {state.weakPoints.length > 0 && (
            <AdChip active={false} onClick={clearWeakPoints}>
              ✕ Сбросить
            </AdChip>
          )}
          <span className="ad-muted">
            Фильтр ● = для техники {HUB_TECHNIQUE_RU[state.technique] || state.technique}
          </span>
        </div>
        {state.weakPoints.length > 0 && (
          <div className="ad-list">
            {(diag as any).biomechCards?.map((c: any) => {
              const aj = angleJointForWeakPoint(c.weakPoint as ArmWeakPoint);
              const curDeg =
                aj === 'wrist'
                  ? parseFloat(state.wristDeg) || 10
                  : aj === 'elbow'
                    ? parseFloat(state.elbowDeg) || 110
                    : parseFloat(state.forearmDeg) || 90;
              const valid = aj === 'none' ? null : isValidAngleForArmWeakPoint(c.weakPoint as ArmWeakPoint, curDeg);
              const corr = ARM_CORRECTIONS[c.weakPoint as ArmWeakPoint];
              return (
                <div
                  key={c.weakPoint}
                  className="ad-sec ad-bio"
                  data-valid={valid === null ? 'na' : valid ? 'ok' : 'bad'}
                >
                  <div className="ad-row">
                    <span>
                      <b>{c.label}</b>
                    </span>
                    <span className="ad-tag ad-angle">
                      {c.angleRangeDeg[0]}-{c.angleRangeDeg[1]}° {c.keyJoint}{' '}
                      {valid === null ? '• угол н/п — контроль по технике' : valid ? '✅' : '⚠ вне'}
                    </span>
                    <span className="ad-muted">
                      {c.technique.map((t: string) => HUB_TECHNIQUE_RU[t] || t).join('/')} ·{' '}
                      {c.weakMuscles.map((m: string) => muscleRu(m)).join('/')}
                    </span>
                  </div>
                  <div className="ad-muted">{c.reason}</div>
                  <div className="ad-tip">
                    <b>Коррекции:</b> {c.corrections.map((id: string) => armExerciseRu(id)).join(' · ')} @{' '}
                    {Math.round(c.intensityPct * 100)}% · <i>{c.loadCues}</i> · VBT{' '}
                    {vbtThresholdForWeakPoint(c.weakPoint).warnPct}/{vbtThresholdForWeakPoint(c.weakPoint).stopPct}%
                  </div>
                  {corr && (
                    <div className="ad-muted">
                      Сеты {corr.sets}×{corr.repsRange[0]}-{corr.repsRange[1]} RIR{corr.rir}
                      {corr.holdSeconds ? ` холд ${corr.holdSeconds}с` : ''} → день {corr.dayTags[0]} · группа{' '}
                      {subGroupRu(corr.substitutionGroup)}
                    </div>
                  )}
                  <ArmPickBlock
                    wp={c.weakPoint as ArmWeakPoint}
                    top={(H.armTop3P0?.[c.weakPoint] || []) as any}
                    pref={(H.armPrefCorr || {})[c.weakPoint]}
                    onPick={H.setArmPrefCorr}
                  />
                </div>
              );
            })}
          </div>
        )}
      </AdSec>
      <div className="ad-chips">
        <span className="ad-muted">Старые провалы (совместимость):</span>
        {[
          ['cup', 'Кисть открывается (cup)'],
          ['rising', 'Пальцы уходят (rising)'],
          ['pron', 'Топролл не держит (pron)'],
          ['sup', 'Хук проваливается (sup)'],
        ].map(([k, label]) => (
          <AdChip key={k} active={!!(state as any)[k]} onClick={() => toggleLegacy(k as any)}>
            {label}
          </AdChip>
        ))}
        <AdChip active={!!state.thumb} onClick={() => setState((s: any) => ({ ...s, thumb: !s.thumb }))}>
          Большой палец (pinch)
        </AdChip>
        <AdChip active={!!state.ulnar} onClick={() => setState((s: any) => ({ ...s, ulnar: !s.ulnar }))}>
          Ульнарная девиация
        </AdChip>
      </div>
    </div>
  );
}

/**
 * bb-hub-screening-tab.tsx — W6: таб «Скрининг» вынесен из BBDiagnosticsHub (бог-файл).
 *
 * Перенос БЕЗ изменений поведения: блок скрин-таба (260 строк) физически перемещён
 * сюда, все имена резолвятся из пропсов-деструктуризации, поэтому тела не тронуты.
 * Документ-разрез: docs/BB-DIAGNOSTICS-HUB-PRO-2-2026-10.md §6 п.6.
 */
import React from 'react';
import { localIsoDate } from '../../../core/local-date';
import { OHS_NORMS } from '../../../engines/strength-sport/strength-sport-ohs.engine';
import { PAIN_LOCATIONS, provocationFor, PAIN_MONITOR_DISCLAIMER } from '../../../engines/bb/bb-pain-monitor.engine';
import { ERIR_DISCLAIMER, THORACIC_ROT_NORM } from '../../../engines/bb/bb-shoulder-screen.engine';
import { YBT_DISCLAIMER } from '../../../engines/bb/bb-ybt-lq.engine';
import { benchCorrections, BENCH_DISCLAIMER } from '../../../engines/bb/bb-bench-screen.engine';
import { NHE_DISCLAIMER, ADDUCTOR_HONESTY } from '../../../engines/bb/bb-posterior-readiness.engine';
import { HINGE_LOAD_NOTE } from '../../../engines/bb/bb-hinge-screen.engine';
import { SCREENING_DISCLAIMER, VIDEO_GUIDE, MOTION_CAPTURE_NOTE } from '../../../engines/bb/bb-movement-to-plan.engine';
import { bbPoseScreeningPatch } from '../../../engines/bb/bb-pose-metrics.engine';
import { BB_ORTHO_PREHAB_NOTE, type BbOrthoPrehabRow } from '../../../engines/bb/bb-ortho-prehab.engine';
import { BbCheckCard, BbNum, BbSheetSelect } from './bb-hub-controls';
import { VideoHubLinkCard } from './VideoHubLinkCard';
import {
  BB_POSE_VIEW_NOTE,
  bbPoseHasPatch,
  bbPoseLines,
  type BbPoseSummary,
} from '../../../engines/bb/bb-pose-metrics.engine';
import type { BBState } from './BBDiagnosticsHub';

export interface BbScreeningTabProps {
  state: BBState;
  setState: React.Dispatch<React.SetStateAction<BBState>>;
  setToast: (v: string) => void;
  touchScreen: () => void;
  ohs: any;
  moveDriver: any;
  singleLeg: any;
  shoulderV: any;
  rotV: any;
  hingeV: any;
  loadedV: any;
  loadedHingeV: any;
  ybtV: any;
  asymText: string;
  driverSubs: any;
  benchV: any;
  painMon: any;
  painJointTendon: any;
  nheV: any;
  adductorV: any;
  erIrV: any;
  screenPriority: string[];
  screenHist: any[];
  setScreenHist: React.Dispatch<React.SetStateAction<any[]>>;
  screenCodes: string[];
  screenDelta: any;
  teenGate: { blocked: boolean; note: string };
  applyMobilityToProfile: () => void;
  trackedRu: (codes: string[]) => string;
  /** BB-D-19 (хвост): сводка орто-флагов из общего хаба «Суставы и ортопедия». */
  orthoSummary: { total: number; urgent: number; doctor: number; watch: number; text: string };
  /** Прехаб по орто-флагам (щадящие строки; это НЕ слабые мышцы и не спец-блок). */
  orthoPrehab: BbOrthoPrehabRow[];
  onGoOrtho: () => void;
}

export const BbScreeningTab: React.FC<BbScreeningTabProps> = (props) => {
  const {
    state, setState, setToast, touchScreen, ohs, moveDriver, singleLeg, shoulderV, rotV,
    hingeV, loadedV, loadedHingeV, ybtV, asymText, driverSubs, benchV, painMon,
  painJointTendon, nheV, adductorV, erIrV, screenPriority, screenHist, setScreenHist,
    screenCodes, screenDelta, teenGate, applyMobilityToProfile, trackedRu,
    orthoSummary, orthoPrehab, onGoOrtho,
  } = props;

  /**
   * «Скрининг пройден» ставим только по реальному взаимодействию с контролом.
   * Раньше onClick висел на всём контейнере таба: тап по пустому месту/скролл
   * помечал скрининг пройденным, и вердикты «чисто» появлялись без замеров.
   */
  const markTouched = (e: React.SyntheticEvent) => {
    const el = e.target as HTMLElement | null;
    if (!el || typeof el.closest !== 'function') return;
    if (el.closest('button,input,select,textarea,[role="button"],[role="switch"],[role="checkbox"]')) {
      if (!state.screenTouched) touchScreen();
    }
  };
  /** Таймер тоста — чистим при размонтировании, иначе setState после unmount. */
  const toastTimer = React.useRef<number | null>(null);
  React.useEffect(() => () => { if (toastTimer.current) window.clearTimeout(toastTimer.current); }, []);
  return (
            <div data-bb="mobility-tab" onClickCapture={markTouched} onChangeCapture={markTouched}>
              <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #fff)', marginBottom: 6 }}>Скрининг — присед с руками вверх (6 критериев + подворот таза как драйвер) + одна нога + драйвер
                {!state.screenTouched && <span style={{ color: 'var(--warning, #f59e0b)' }}> · не пройден: отметь признаки или введи замеры</span>}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 6 }} data-bb="ohs-grid">
                <BbCheckCard active={state.ohsHeelsFlat} title="Пятки плоско" desc="стопы не отрываются" onToggle={() => setState(s => ({ ...s, ohsHeelsFlat: !s.ohsHeelsFlat }))} />
                <BbCheckCard active={!state.ohsKneeValgus} title="Без вальгуса" desc="колени не сводятся" onToggle={() => setState(s => ({ ...s, ohsKneeValgus: !s.ohsKneeValgus }))} />
                <BbCheckCard active={state.ohsHipBelowParallel} title="Таз ниже параллели" desc="глубина приседа" onToggle={() => setState(s => ({ ...s, ohsHipBelowParallel: !s.ohsHipBelowParallel }))} />
                <BbCheckCard active={state.ohsTrunkUpright} title="Корпус вертикально" desc="грудь вверх" onToggle={() => setState(s => ({ ...s, ohsTrunkUpright: !s.ohsTrunkUpright }))} />
                <BbCheckCard active={state.ohsArmsOverMidfoot} title="Руки над стопой" desc="руки над серединой стопы" onToggle={() => setState(s => ({ ...s, ohsArmsOverMidfoot: !s.ohsArmsOverMidfoot }))} />
                <BbCheckCard active={state.ohsLumbarNeutral} title="Нейтраль поясницы" desc="без округления" onToggle={() => setState(s => ({ ...s, ohsLumbarNeutral: !s.ohsLumbarNeutral }))} />
                <BbCheckCard active={!state.ppTilt} title="Таз без «подворота»" desc="глубина до нейтрали таза (не ФАИ-паттерн)" onToggle={() => setState(s => ({ ...s, ppTilt: !s.ppTilt }))} />
              </div>
              <div style={{ padding: '8px 10px', borderRadius: 10, background: !state.screenTouched ? 'var(--surface-2, #181d26)' : ohs.level === 'ok' ? 'var(--accent-soft, rgba(0,230,138,0.14))' : ohs.level === 'warn' ? 'var(--warn-soft, rgba(255,165,2,0.14))' : 'var(--danger-soft, rgba(255,71,87,0.14))', border: `1px solid ${ohs.level === 'ok' ? 'var(--accent-soft, rgba(0,230,138,0.14))' : ohs.level === 'warn' ? 'var(--warn-soft, rgba(255,165,2,0.14))' : 'var(--danger-soft, rgba(255,71,87,0.14))'}`, marginBottom: 6 }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #fff)' }} data-bb="ohs-verdict">
                  {state.screenTouched
                    ? `Присед-тест ${ohs.totalScore}/6 · ${ohs.level === 'ok' ? 'хорошо' : ohs.level === 'warn' ? 'есть замечания' : 'нужна работа'} · несдано ${ohs.failed}${ohs.primaryDriver ? ` · ${ohs.primaryDriver}` : ''}`
                    : 'Присед-тест: не пройден — отметь 6 критериев (7-я карточка «таз без подворота» — драйвер, в счёт не входит), иначе результат не считается'}
                </div>
                {state.screenTouched && <div style={{ fontSize: 11, color: 'var(--text, #fff)', marginTop: 4 }}>{ohs.recommendation}</div>}
              </div>
              <div style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--accent-soft, rgba(0,230,138,0.14))', border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))', marginBottom: 6 }} data-bb="driver-card">
                <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--accent, #00e68a)' }}>🎯 Драйвер: {moveDriver.label} ({Math.round(moveDriver.confidence * 100)}%)</div>
                <div style={{ fontSize: 11, color: 'var(--text, #fff)', marginTop: 4 }}>{moveDriver.fix}</div>
                <div style={{ marginTop: 6 }}>
                  <BbCheckCard active={state.handsOnHipsBetter} title="Руки на бёдрах чистят поясницу" desc="присед с руками на бёдрах лучше — виноваты широчайшие" onToggle={() => setState((s) => ({ ...s, handsOnHipsBetter: !s.handsOnHipsBetter }))} accent="var(--info, #60a5fa)" />
                </div>
              </div>
              <div style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--surface-2, #181d26)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', marginBottom: 6 }} data-bb="single-leg">
                <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #fff)', marginBottom: 6 }}>Одна нога — сплит-присед + RDL (5 повторов на сторону, качество)</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 6 }}>
                  <BbSheetSelect label="Сплит-присед Л" value={state.splitL} onChange={(v) => setState((s) => ({ ...s, splitL: v as any }))} options={[{ id: '', label: 'Не проверял' }, { id: 'pass', label: 'Чисто' }, { id: 'fail', label: 'Гуляет' }]} testId="bb-split-l" />
                  <BbSheetSelect label="Сплит-присед П" value={state.splitR} onChange={(v) => setState((s) => ({ ...s, splitR: v as any }))} options={[{ id: '', label: 'Не проверял' }, { id: 'pass', label: 'Чисто' }, { id: 'fail', label: 'Гуляет' }]} testId="bb-split-r" />
                  <BbSheetSelect label="RDL на ноге Л" value={state.rdlL} onChange={(v) => setState((s) => ({ ...s, rdlL: v as any }))} options={[{ id: '', label: 'Не проверял' }, { id: 'pass', label: 'Чисто' }, { id: 'fail', label: 'Гуляет' }]} testId="bb-rdl-l" />
                  <BbSheetSelect label="RDL на ноге П" value={state.rdlR} onChange={(v) => setState((s) => ({ ...s, rdlR: v as any }))} options={[{ id: '', label: 'Не проверял' }, { id: 'pass', label: 'Чисто' }, { id: 'fail', label: 'Гуляет' }]} testId="bb-rdl-r" />
                </div>
                <div style={{ fontSize: 11, color: singleLeg.tested === false ? 'var(--text-soft, #94a3b8)' : singleLeg.weakSide ? 'var(--warning, #f59e0b)' : 'var(--success, #22c55e)' }} data-bb="single-leg-verdict">{singleLeg.text}</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 6 }}>
                  <BbNum label="Угломер FPPA Л, ° (необязательно)" value={state.fppaL} onChange={(v) => setState(s => ({ ...s, fppaL: v }))} placeholder="—" step={1} testId="bb-fppa-l" />
                  <BbNum label="Угломер FPPA П, ° (необязательно)" value={state.fppaR} onChange={(v) => setState(s => ({ ...s, fppaR: v }))} placeholder="—" step={1} testId="bb-fppa-r" />
                </div>
                <div style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.85, marginTop: 4 }}>Угломер — только tiebreak при чистой качественной оценке (разрыв ≥10°). Без угломера вердикт не меняется.</div>
              </div>
              <div style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--surface-2, #181d26)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', marginBottom: 6 }} data-bb="shoulder-screen">
                <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #fff)', marginBottom: 6 }}>Плечо у стены + ротация грудного (жим/ОHP-зона)</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 6 }}>
                  <BbCheckCard active={state.shBackOnWall} title="Спина на стене" desc="пятки/ягодицы/лопатки плотно" onToggle={() => setState((s) => ({ ...s, shBackOnWall: !s.shBackOnWall }))} />
                  <BbCheckCard active={state.shHeadOnWall} title="Голова на стене" desc="затылок касается, поясница плоская" onToggle={() => setState((s) => ({ ...s, shHeadOnWall: !s.shHeadOnWall }))} />
                  <BbCheckCard active={state.shBicepsAtEars} title="Бицепс у ушей" desc="руки вверх без ухода вперёд" onToggle={() => setState((s) => ({ ...s, shBicepsAtEars: !s.shBicepsAtEars }))} />
                  <BbCheckCard active={state.shRibsDown} title="Рёбра вниз" desc="поясница не прогибается" onToggle={() => setState((s) => ({ ...s, shRibsDown: !s.shRibsDown }))} />
                  <BbCheckCard active={state.shNoShrug} title="Без шрагов" desc="плечи не к ушам" onToggle={() => setState((s) => ({ ...s, shNoShrug: !s.shNoShrug }))} />
                </div>
                <div style={{ fontSize: 11, color: shoulderV.tested === false ? 'var(--text-soft, #94a3b8)' : shoulderV.pass ? 'var(--success, #22c55e)' : 'var(--warning, #f59e0b)' }} data-bb="shoulder-verdict">{shoulderV.text}</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 6 }}>
                  <BbNum label="Ротация грудного Л, °" value={state.rotL} onChange={(v) => setState(s => ({ ...s, rotL: v }))} placeholder={String(THORACIC_ROT_NORM)} step={1} testId="bb-rot-l" />
                  <BbNum label="Ротация грудного П, °" value={state.rotR} onChange={(v) => setState(s => ({ ...s, rotR: v }))} placeholder={String(THORACIC_ROT_NORM)} step={1} testId="bb-rot-r" />
                </div>
                <div style={{ fontSize: 11, color: 'var(--text, #fff)', marginTop: 4 }} data-bb="rot-verdict">{rotV.text}</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 6 }}>
                  <BbNum label="ER кг (ручной динам.)" value={state.erKg} onChange={(v) => setState(s => ({ ...s, erKg: v }))} placeholder="—" step={0.5} testId="bb-er-kg" />
                  <BbNum label="IR кг (ручной динам.)" value={state.irKg} onChange={(v) => setState(s => ({ ...s, irKg: v }))} placeholder="—" step={0.5} testId="bb-ir-kg" />
                </div>
                <div style={{ fontSize: 11, color: erIrV.warn ? 'var(--warning, #f59e0b)' : 'var(--text, #fff)', marginTop: 4 }} data-bb="erir-verdict">{erIrV.text}</div>
                {!teenGate.blocked && <div style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.85, marginTop: 4 }} data-bb="erir-disclaimer">{ERIR_DISCLAIMER}</div>}
                <div style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.85, marginTop: 4 }}>Норма ротации ≥{THORACIC_ROT_NORM}°/сторона, разрыв ≥10° — чинить слабую. Тест стоя у стены, руки вверх, 3 повтора.</div>
              </div>
              <div style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--surface-2, #181d26)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', marginBottom: 6 }} data-bb="hinge-screen">
                <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #fff)', marginBottom: 6 }}>Шарнир (палка) + присед под нагрузкой</div>
                <BbSheetSelect label="Палка: затылок/лопатки/крестец" value={state.hingeDowel} onChange={(v) => setState((s) => ({ ...s, hingeDowel: v as any }))} options={[{ id: '', label: 'Не проверял' }, { id: 'full', label: 'Держится (3 точки)' }, { id: 'lumbar_loss', label: 'Поясница отрывается' }, { id: 'neck_loss', label: 'Затылок отрывается' }, { id: 'both', label: 'Теряются обе' }]} testId="bb-hinge" />
                <div style={{ fontSize: 11, color: hingeV.pass ? 'var(--success, #22c55e)' : 'var(--warning, #f59e0b)', marginTop: 4 }} data-bb="hinge-verdict">{hingeV.text}</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 6, marginTop: 6 }}>
                  <BbSheetSelect label="Присед без веса" value={state.sqBody} onChange={(v) => setState((s) => ({ ...s, sqBody: v as any }))} options={[{ id: '', label: '—' }, { id: 'pass', label: 'Чисто' }, { id: 'fail', label: 'Плывёт' }]} testId="bb-sq-body" />
                  <BbSheetSelect label="Гриф 20 кг" value={state.sqBar} onChange={(v) => setState((s) => ({ ...s, sqBar: v as any }))} options={[{ id: '', label: '—' }, { id: 'pass', label: 'Чисто' }, { id: 'fail', label: 'Плывёт' }]} testId="bb-sq-bar" />
                  <BbSheetSelect label="Рабочий вес" value={state.sqWork} onChange={(v) => setState((s) => ({ ...s, sqWork: v as any }))} options={[{ id: '', label: '—' }, { id: 'pass', label: 'Чисто' }, { id: 'fail', label: 'Плывёт' }]} testId="bb-sq-work" />
                </div>
                <div style={{ fontSize: 11, color: loadedV.degraded ? 'var(--warning, #f59e0b)' : 'var(--text, #fff)', marginTop: 4 }} data-bb="loaded-verdict">{loadedV.text}</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 6, marginTop: 6 }}>
                  <BbSheetSelect label="RDL под весом" value={state.rdlLoaded} onChange={(v) => setState((s) => ({ ...s, rdlLoaded: v as any }))} options={[{ id: '', label: '—' }, { id: 'pass', label: 'Нейтраль держится' }, { id: 'fail', label: 'Поясница уходит' }]} testId="bb-rdl-loaded" />
                  <BbSheetSelect label="Тяга с пола" value={state.floorLoaded} onChange={(v) => setState((s) => ({ ...s, floorLoaded: v as any }))} options={[{ id: '', label: '—' }, { id: 'pass', label: 'Нейтраль держится' }, { id: 'fail', label: 'Поясница уходит' }]} testId="bb-floor-loaded" />
                </div>
                <div style={{ fontSize: 11, color: loadedHingeV.degraded ? 'var(--warning, #f59e0b)' : 'var(--text, #fff)', marginTop: 4 }} data-bb="loaded-hinge-verdict">{loadedHingeV.text}</div>
                {!teenGate.blocked && <div style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.85, marginTop: 4 }} data-bb="hinge-load-note">{HINGE_LOAD_NOTE}</div>}
              </div>
              <div style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--surface-2, #181d26)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', marginBottom: 6 }} data-bb="ybt-screen">
                <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #fff)', marginBottom: 6 }}>YBT-баланс (3 направления, босиком)</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 6 }}>
                  <BbNum label="Anterior Л, см" value={state.ybtL} onChange={(v) => setState(s => ({ ...s, ybtL: v }))} placeholder="—" step={0.5} testId="bb-ybt-l" />
                  <BbNum label="Anterior П, см" value={state.ybtR} onChange={(v) => setState(s => ({ ...s, ybtR: v }))} placeholder="—" step={0.5} testId="bb-ybt-r" />
                  <BbNum label="Длина конечности, см (ASIS→лодыжка)" value={state.limbCm} onChange={(v) => setState(s => ({ ...s, limbCm: v }))} placeholder="—" step={0.5} testId="bb-limb" />
                  <BbNum label="Posteromedial Л, см" value={state.ybtPmL} onChange={(v) => setState(s => ({ ...s, ybtPmL: v }))} placeholder="—" step={0.5} testId="bb-ybt-pm-l" />
                  <BbNum label="Posteromedial П, см" value={state.ybtPmR} onChange={(v) => setState(s => ({ ...s, ybtPmR: v }))} placeholder="—" step={0.5} testId="bb-ybt-pm-r" />
                  <BbNum label="Posterolateral Л, см" value={state.ybtPlL} onChange={(v) => setState(s => ({ ...s, ybtPlL: v }))} placeholder="—" step={0.5} testId="bb-ybt-pl-l" />
                  <BbNum label="Posterolateral П, см" value={state.ybtPlR} onChange={(v) => setState(s => ({ ...s, ybtPlR: v }))} placeholder="—" step={0.5} testId="bb-ybt-pl-r" />
                  <BbNum label="Голень, см (справочно)" value={state.shinCm} onChange={(v) => setState(s => ({ ...s, shinCm: v }))} placeholder="—" step={0.5} testId="bb-shin" />
                </div>
                <div style={{ fontSize: 11, color: ybtV.warn ? 'var(--warning, #f59e0b)' : 'var(--text, #fff)', marginTop: 4 }} data-bb="ybt-verdict">{ybtV.text}</div>
                <div style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.85, marginTop: 4 }} data-bb="ybt-disclaimer">{YBT_DISCLAIMER} · пороги: асимметрия anterior &gt;4 см, композит &lt;94% (по 3 направлениям).</div>
                <div style={{ fontSize: 11, color: 'var(--text, #fff)', marginTop: 4 }} data-bb="asym-priority">{asymText}</div>
              </div>
              <div style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--surface-2, #181d26)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', marginBottom: 6 }} data-bb="bench-screen">
                <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #fff)', marginBottom: 6 }}>Жим лёжа — хват и техника (главный плечевой риск)</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 6 }}>
                  <BbNum label="Хват, см (между указательными)" value={state.benchGripCm} onChange={(v) => setState(s => ({ ...s, benchGripCm: v }))} placeholder="—" step={1} testId="bb-bench-grip" />
                  <BbNum label="Отведение плеча, °" value={state.benchAbduction} onChange={(v) => setState(s => ({ ...s, benchAbduction: v }))} placeholder="—" step={1} testId="bb-bench-abd" />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 6 }}>
                  <BbSheetSelect label="Точка касания" value={state.benchTouch} onChange={(v) => setState((s) => ({ ...s, benchTouch: v as any }))} options={[{ id: '', label: 'Не проверял' }, { id: 'nipple', label: 'Линия сосков' }, { id: 'upper_abs', label: 'Живот (арка)' }, { id: 'neck', label: 'У шеи' }]} testId="bb-bench-touch" />
                  <BbSheetSelect label="Лопатки" value={state.benchScapula} onChange={(v) => setState((s) => ({ ...s, benchScapula: v as any }))} options={[{ id: '', label: '—' }, { id: 'retracted', label: 'Сведены' }, { id: 'neutral', label: 'Нейтрально' }, { id: 'released', label: 'Распущены' }]} testId="bb-bench-scapula" />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 6 }}>
                  <BbCheckCard active={!state.benchElbowsBelow} title="Локти не ниже скамьи" desc="плечо в безопасном коридоре" onToggle={() => setState(s => ({ ...s, benchElbowsBelow: !s.benchElbowsBelow }))} />
                  <BbCheckCard active={!state.benchPain} title="Без боли в жиме" desc="боль → техника + правило боли" accent="var(--danger, #ef4444)" onToggle={() => setState(s => ({ ...s, benchPain: !s.benchPain }))} />
                </div>
                <div style={{ fontSize: 11, color: benchV.level === 'fix' ? 'var(--warning, #f59e0b)' : 'var(--text, #fff)' }} data-bb="bench-verdict">{benchV.text}</div>
                {benchCorrections(benchV).length > 1 && (
                  <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 10, color: 'var(--text, #fff)', lineHeight: 1.5 }} data-bb="bench-fixes">
                    {benchCorrections(benchV).map((f, i) => <li key={i}>{f}</li>)}
                  </ul>
                )}
                <div style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.85, marginTop: 4 }} data-bb="bench-disclaimer">{BENCH_DISCLAIMER}{benchV.gripBaw != null ? ` · хват ${benchV.gripBaw} BAW` : ' · BAW — из ширины плеч в «Пропорциях»'}</div>
              </div>
              <div style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--surface-2, #181d26)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', marginBottom: 6 }} data-bb="pain-monitor">
                <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #fff)', marginBottom: 6 }}>Боль-мониторинг (правило ≤5 днём / &lt;5 утром)</div>
                <BbSheetSelect label="Локация боли" value={state.pmLoc} onChange={(v) => setState((s) => ({ ...s, pmLoc: v as any }))} options={[{ id: '', label: 'Не заполнено' }, ...PAIN_LOCATIONS.map((p) => ({ id: p.id, label: p.label }))]} testId="bb-pm-loc" />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 6, marginBottom: 6 }}>
                  <BbNum label="Боль во время, 0–10" value={state.pmDuring} onChange={(v) => setState(s => ({ ...s, pmDuring: v }))} placeholder="—" step={1} testId="bb-pm-during" />
                  <BbNum label="Боль на утро, 0–10" value={state.pmMorning} onChange={(v) => setState(s => ({ ...s, pmMorning: v }))} placeholder="—" step={1} testId="bb-pm-morning" />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, marginBottom: 6 }}>
                  <BbCheckCard active={!state.pmRising} title="Не растёт по неделям" desc="тренд стабилен/падает" onToggle={() => setState(s => ({ ...s, pmRising: !s.pmRising }))} accent="var(--warning, #f59e0b)" />
                  <BbCheckCard active={!state.pmNight} title="Без ночной боли" desc="ночью не беспокоит" accent="var(--danger, #ef4444)" onToggle={() => setState(s => ({ ...s, pmNight: !s.pmNight }))} />
                  <BbCheckCard active={!state.pmSharp} title="Без резкой боли" desc="боль тупая, не «прострел»" accent="var(--danger, #ef4444)" onToggle={() => setState(s => ({ ...s, pmSharp: !s.pmSharp }))} />
                </div>
                <div style={{ fontSize: 11, color: painMon.verdict.level === 'red' ? 'var(--danger, #ef4444)' : painMon.verdict.level === 'yellow' ? 'var(--warning, #f59e0b)' : 'var(--text, #fff)' }} data-bb="pm-verdict">{painMon.verdict.text}</div>
                {painMon.verdict.tested && <div style={{ fontSize: 11, color: 'var(--text, #fff)', marginTop: 4 }} data-bb="pm-advice">{painMon.verdict.advice}</div>}
                {state.pmLoc && <div style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.85, marginTop: 4 }} data-bb="pm-provocation">Провокация: {provocationFor(state.pmLoc)}</div>}
                {painJointTendon && <div style={{ fontSize: 11, color: 'var(--text, #fff)', marginTop: 4 }} data-bb="pm-tendon">{painJointTendon.text}</div>}
                <div style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.85, marginTop: 4 }} data-bb="pm-disclaimer">{PAIN_MONITOR_DISCLAIMER}</div>
              </div>
              <div style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--surface-2, #181d26)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', marginBottom: 6 }} data-bb="posterior-readiness">
                <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #fff)', marginBottom: 6 }}>Задняя цепь — NHE (эксцентрик) + аддукторы</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, marginBottom: 6 }}>
                  <BbNum label="NHE повторов Л" value={state.nheL} onChange={(v) => setState(s => ({ ...s, nheL: v }))} placeholder="—" step={1} testId="bb-nhe-l" />
                  <BbNum label="NHE повторов П" value={state.nheR} onChange={(v) => setState(s => ({ ...s, nheR: v }))} placeholder="—" step={1} testId="bb-nhe-r" />
                  <BbNum label="Контроль до угла, °" value={state.nheAngle} onChange={(v) => setState(s => ({ ...s, nheAngle: v }))} placeholder="—" step={5} testId="bb-nhe-angle" />
                </div>
                <div style={{ fontSize: 11, color: nheV.level === 'ok' || nheV.level === 'not_tested' ? 'var(--text, #fff)' : 'var(--warning, #f59e0b)' }} data-bb="nhe-verdict">{nheV.text}</div>
                <div style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.85, marginTop: 4 }} data-bb="nhe-disclaimer">{NHE_DISCLAIMER}</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 6, marginBottom: 6 }}>
                  <BbNum label="Сжатие аддукторов Л, кг" value={state.addL} onChange={(v) => setState(s => ({ ...s, addL: v }))} placeholder="—" step={1} testId="bb-add-l" />
                  <BbNum label="Сжатие аддукторов П, кг" value={state.addR} onChange={(v) => setState(s => ({ ...s, addR: v }))} placeholder="—" step={1} testId="bb-add-r" />
                </div>
                <BbSheetSelect label="Copenhagen, уровень" value={state.cphLevel} onChange={(v) => setState((s) => ({ ...s, cphLevel: v as any }))} options={[{ id: '', label: '—' }, { id: 'L0', label: 'L0 — изометрия' }, { id: 'L1', label: 'L1 — короткий рычаг' }, { id: 'L2', label: 'L2 — полный' }, { id: 'L3', label: 'L3 — динамика' }]} testId="bb-cph-level" />
                <div style={{ fontSize: 11, color: adductorV.level === 'weak' ? 'var(--warning, #f59e0b)' : 'var(--text, #fff)', marginTop: 4 }} data-bb="adductor-verdict">{adductorV.text}</div>
                <div style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.85, marginTop: 4 }} data-bb="adductor-honesty">{ADDUCTOR_HONESTY}</div>
              </div>
              <div style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--surface-2, #181d26)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', marginBottom: 6 }} data-bb="scap-video">
                <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #fff)', marginBottom: 6 }}>Лопатка/боль + видео + замены</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 6 }}>
                  <BbCheckCard active={!state.painArc} title="Без боли 60–120°" desc="дуга подъёма чистая" onToggle={() => setState((s) => ({ ...s, painArc: !s.painArc }))} accent="var(--danger, #ef4444)" />
                  <BbCheckCard active={!state.scapWinging} title="Лопатка стабильна" desc="без крыловидности" onToggle={() => setState((s) => ({ ...s, scapWinging: !s.scapWinging }))} accent="var(--info, #60a5fa)" />
                </div>
                {(state.painArc || state.scapWinging) && (
                  <div style={{ fontSize: 11, color: 'var(--warning, #f59e0b)', marginBottom: 6 }} data-bb="scap-note">
                    {state.painArc ? 'Боль в дуге 60–120°: жимы над головой и тяги за голову — стоп до врача; нейтральный хват + лицо-тяги. ' : ''}
                    {state.scapWinging ? 'Крыловидность: стена-слайды + серратус (кулак вверх у стены) 2×12, жим — с паузой и сведением.' : ''}
                    Скрининг, не диагноз.
                  </div>
                )}
                <BbCheckCard active={state.videoTwoAngles} title="Видео с 2 ракурсов" desc="5 повторов, босиком, спереди + сбоку" onToggle={() => setState((s) => ({ ...s, videoTwoAngles: !s.videoTwoAngles }))} accent="var(--accent-purple, #a855f7)" />
                {/* BB-G-05: весь видео-разбор перенесён в единый хаб «Видео-лаборатория PRO».
                    Здесь остаются выбор ракурса, показ сохранённых метрик и перенос в скрининг. */}
                <div data-bb="pose-summary-panel" style={{ marginTop: 8, padding: 10, borderRadius: 10, background: 'var(--accent-soft, rgba(56,189,248,0.06))', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--accent-line, rgba(56,189,248,0.22))', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>🎥 Разбор позы (OHS)</div>
                    <div style={{ display: 'flex', gap: 6, marginLeft: 'auto' }}>
                      {(['front', 'side'] as const).map((v) => (
                        <button
                          key={v}
                          type="button"
                          data-bb={`pose-view-${v}`}
                          aria-pressed={state.poseView === v}
                          onClick={() => setState((s) => ({ ...s, poseView: v }))}
                          style={{
                            minHeight: 40,
                            padding: '6px 12px',
                            borderRadius: 10,
                            borderWidth: 1,
                            borderStyle: 'solid',
                            borderColor: state.poseView === v ? 'var(--accent-line, rgba(56,189,248,0.55))' : 'var(--border-subtle, rgba(255,255,255,0.14))',
                            background: state.poseView === v ? 'var(--accent-soft, rgba(56,189,248,0.18))' : 'var(--surface-2, rgba(255,255,255,0.05))',
                            color: state.poseView === v ? 'var(--accent, #38bdf8)' : 'var(--text, #f8fafc)',
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {v === 'front' ? 'Спереди' : 'Сбоку'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div data-bb="pose-view-note" style={{ fontSize: 10.5, color: 'var(--text-soft, #94a3b8)', lineHeight: 1.4 }}>
                    {BB_POSE_VIEW_NOTE[state.poseView]}
                  </div>
                  <VideoHubLinkCard
                    sport="bb"
                    view={state.poseView}
                    title="📹 Видео-разбор позы → Видео-хаб PRO"
                    subtitle="Снимите или выберите видео в единой Видео-лаборатории PRO — результат вернётся сюда"
                    returnTab="bb_diagnostics_hub"
                    returnLabel="ББ-диагностику"
                    onSyncResult={(res) => {
                      if (res.bbSummary && res.bbView) {
                        setState((s) => ({
                          ...s,
                          poseView: res.bbView!,
                          poseResults: { ...s.poseResults, [res.bbView!]: res.bbSummary as BbPoseSummary },
                          poseApplied: { ...s.poseApplied, [res.bbView!]: false },
                          screenTouched: true,
                          screenDoneAt: s.screenDoneAt || localIsoDate(),
                        }));
                      }
                    }}
                  />
                  {(() => {
                    const curRes = state.poseResults[state.poseView];
                    const curApplied = state.poseApplied[state.poseView];
                    const ov = state.poseView === 'front' ? 'side' : 'front';
                    const otherRes = state.poseResults[ov];
                    const lines = bbPoseLines(curRes);
                    const canApply = bbPoseHasPatch(curRes);
                    return (
                      <>
                        {curRes && (
                          <div data-bb="pose-result" style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: 'var(--text, #f8fafc)' }}>
                            {lines.map((ln) => (
                              <div key={ln}>{ln}</div>
                            ))}
                            <button
                              type="button"
                              data-bb="pose-apply"
                              disabled={!canApply}
                              onClick={() => {
                                const patch = bbPoseScreeningPatch(curRes);
                                if (!Object.keys(patch).length) return;
                                setState((s) => ({
                                  ...s, ...patch,
                                  poseApplied: { ...s.poseApplied, [state.poseView]: true },
                                  screenTouched: true, screenDoneAt: s.screenDoneAt || localIsoDate(),
                                }));
                                setToast('✓ Перенесено в скрининг: только измеренные признаки');
                              }}
                              style={{
                                alignSelf: 'flex-start',
                                minHeight: 44,
                                padding: '8px 14px',
                                borderRadius: 10,
                                borderWidth: 1,
                                borderStyle: 'solid',
                                borderColor: curApplied ? 'var(--ok, #22c55e)' : 'var(--accent-line, rgba(0,230,138,0.45))',
                                background: curApplied ? 'var(--ok-soft, rgba(34,197,94,0.16))' : 'var(--accent-soft, rgba(0,230,138,0.14))',
                                color: 'var(--text, #f8fafc)',
                                fontSize: 11.5,
                                fontWeight: 700,
                                cursor: canApply ? 'pointer' : 'not-allowed',
                              }}
                            >
                              {curApplied ? '✓ Перенесено в скрининг' : '→ В скрининг'}
                            </button>
                          </div>
                        )}
                        {otherRes && (
                          <div data-bb="pose-other-view" style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 10.5, color: 'var(--text-soft, #94a3b8)' }}>
                            <span>{ov === 'front' ? 'Спереди: разобрано' : 'Сбоку: разобрано'}</span>
                            <button
                              type="button"
                              data-bb="pose-other-open"
                              onClick={() => setState((s) => ({ ...s, poseView: ov }))}
                              style={{
                                minHeight: 32,
                                padding: '4px 8px',
                                borderRadius: 8,
                                borderWidth: 1,
                                borderStyle: 'solid',
                                borderColor: 'var(--border-subtle, rgba(255,255,255,0.14))',
                                background: 'var(--surface-2, rgba(255,255,255,0.05))',
                                color: 'var(--text, #f8fafc)',
                                fontSize: 10.5,
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              Открыть
                            </button>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
                <div style={{ fontSize: 10, color: 'var(--text-soft, #94a3b8)', marginTop: 4, lineHeight: 1.45 }} data-bb="motion-capture">{MOTION_CAPTURE_NOTE}</div>
                <div style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.85, marginTop: 4 }} data-bb="video-guide">{VIDEO_GUIDE}</div>
                <div style={{ fontSize: 11, color: 'var(--text, #fff)', marginTop: 6 }} data-bb="driver-subs">
                  Замены под драйвер: {driverSubs.prefer.length ? driverSubs.prefer.join(' · ') : '—'}
                  {driverSubs.avoid.length ? ` (убрать: ${driverSubs.avoid.join(' · ')})` : ''} — {driverSubs.note}
                </div>
                <div style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.85, marginTop: 4 }} data-bb="screening-disclaimer">{SCREENING_DISCLAIMER}</div>
              </div>
              {/* BB-D-19 (хвост): орто-скрининг живёт в хабе «Суставы и ортопедия».
                  Здесь он только читается — без дубля ввода. Слабые зоны НЕ создаём:
                  специализация на проблемном суставе увеличила бы нагрузку на него. */}
              <div style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--danger-soft, rgba(255,71,87,0.14))', border: '1px solid var(--danger-soft, rgba(255,71,87,0.14))', marginBottom: 6 }} data-bb="ortho-screen">
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <b style={{ fontSize: 11, color: 'var(--text, #fff)' }}>🦴 Орто-скрининг (хаб Ортопедия)</b>
                  <span style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.85 }} data-bb="ortho-summary">{orthoSummary.text}</span>
                  <button
                    type="button"
                    onClick={onGoOrtho}
                    data-bb="ortho-open"
                    style={{ minHeight: 44, padding: '8px 12px', borderRadius: 8, background: 'var(--danger-soft, rgba(255,71,87,0.14))', border: '1px solid var(--danger-soft, rgba(255,71,87,0.14))', color: 'var(--text, #fff)', fontSize: 10, fontWeight: 800, cursor: 'pointer' }}
                  >Открыть ортопедию</button>
                </div>
                {orthoSummary.urgent > 0 && (
                  <div data-bb="ortho-urgent" style={{ fontSize: 10, color: 'var(--bb-tint-fca5a5, #fca5a5)', marginTop: 4, lineHeight: 1.45 }}>
                    ⛔ Есть флаг «стоп»: тренировка на паузе до врача — прехаб не предлагаем.
                  </div>
                )}
                {orthoPrehab.length > 0 && (
                  <ul data-bb="ortho-prehab" style={{ margin: '4px 0 0', paddingLeft: 16, fontSize: 10, color: 'var(--text, #fff)', lineHeight: 1.5 }}>
                    {orthoPrehab.map((r) => (
                      <li key={r.id}>
                        {r.zone} → {r.title}: {r.protocol}{r.doctorFirst ? ' · после допуска врача' : ''}
                      </li>
                    ))}
                  </ul>
                )}
                <div style={{ fontSize: 10, color: 'var(--text-soft, #94a3b8)', marginTop: 4, lineHeight: 1.45 }} data-bb="ortho-note">
                  {orthoSummary.total === 0 ? 'Скрининг суставов не заполнен — орто-ограничения в план не попадут.' : BB_ORTHO_PREHAB_NOTE}
                </div>
              </div>
              <div style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--accent-soft, rgba(0,230,138,0.14))', border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))', marginBottom: 6 }} data-bb="screen-priority">
                <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--accent, #00e68a)', marginBottom: 4 }}>🧭 Что чинить первым (горизонт 4–6 нед)</div>
                <ol style={{ margin: 0, paddingLeft: 18, fontSize: 11, color: 'var(--text, #fff)', lineHeight: 1.5 }}>
                  {screenPriority.map((p, i) => <li key={i}>{p}</li>)}
                </ol>
                {teenGate.blocked && <div style={{ fontSize: 10, color: 'var(--warning, #f59e0b)', marginTop: 4 }} data-bb="teen-gate">{teenGate.note}</div>}
              </div>
              <div style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--surface-2, #181d26)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', marginBottom: 6 }} data-bb="screen-history">
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginBottom: 4 }}>
                  <b style={{ fontSize: 11, color: 'var(--text, #fff)' }}>📸 Снимки скрининга ({screenHist.length})</b>
                  <button type="button" onClick={() => {
                    // П1/R7: снимок v:3 — OHS + D1–D5 + R1–R6 коды (legacy без v / v:2 мигрируют в дельте, не регрессом)
                    const today = localIsoDate();
                    const entry = { date: today, fails: screenCodes, v: 3 };
                    setScreenHist((prev) => {
                      // Один снимок в день: повторное нажатие ОБНОВЛЯЕТ сегодняшний, а не
                      // плодит дубли (дельта между двумя «сегодня» всегда была нулевой).
                      const others = prev.filter((e: any) => e?.date !== today);
                      const next = [...others, entry]
                        .sort((a: any, b: any) => String(a?.date).localeCompare(String(b?.date)))
                        .slice(-10);
                      try { localStorage.setItem('he_bb_screen_history', JSON.stringify(next)); } catch { /* noop */ }
                      return next;
                    });
                    // Снимок сделан по текущему скринингу → он пройден сегодня
                    // (напоминание о re-screen считается от screenDoneAt).
                    setState((s) => ({ ...s, screenTouched: true, screenDoneAt: today }));
                    setToast(`✓ Снимок скрининга ${today} сохранён`);
                    if (toastTimer.current) window.clearTimeout(toastTimer.current);
                    toastTimer.current = window.setTimeout(() => setToast(''), 2000);
                  }} data-bb="screen-snapshot" style={{ minHeight: 44, padding: '8px 12px', borderRadius: 10, background: 'var(--accent-soft, rgba(0,230,138,0.14))', border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))', color: 'var(--accent, #00e68a)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>Снимок сегодня</button>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text, #fff)' }} data-bb="screen-delta">{screenDelta.text}</div>
                {(screenDelta.tracked?.length ?? 0) > 0 && (
                  <div style={{ fontSize: 10, color: 'var(--text, #fff)', marginTop: 2, opacity: 0.9 }} data-bb="screen-tracked" title={screenDelta.tracked.join(', ')}>
                    Новый трекинг: {trackedRu(screenDelta.tracked)}
                  </div>
                )}
                {(() => {
                  try {
                    const last = screenHist.length ? screenHist[screenHist.length - 1] : null;
                    if (!last) return null;
                    const days = Math.floor((Date.now() - new Date(last.date + 'T12:00:00').getTime()) / 86400000);
                    if (days > 42) {
                      return <div style={{ marginTop: 4, color: 'var(--warning, #f59e0b)' }} data-bb="screen-stale">⏰ Снимку {days} дн — пора перепроверить (норма re-screen 4–6 нед).</div>;
                    }
                    return null;
                  } catch { return null; }
                })()}
                {/* W4: авто-напоминание о re-screen, даже если снимков ещё не делали —
                    опирается на дату прохождения скрининга (screenDoneAt). */}
                {state.screenTouched && state.screenDoneAt && (() => {
                  try {
                    const days = Math.floor((Date.now() - new Date(state.screenDoneAt + 'T12:00:00').getTime()) / 86400000);
                    if (days >= 28) {
                      return <div style={{ marginTop: 4, color: 'var(--warning, #f59e0b)' }} data-bb="screen-rescreen">⏰ Скрининг пройден {days} дн назад — перепроверь (норма 4–6 нед) и нажми «Снимок сегодня», иначе дельта не построится.</div>;
                    }
                    return null;
                  } catch { return null; }
                })()}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, marginBottom: 6 }} data-bb="ankle-grid">
                <BbNum label="КТС левая, см" value={state.ktwL} onChange={(v) => setState(s => ({ ...s, ktwL: v }))} placeholder="12" step={0.5} testId="bb-ktw-l" />
                <BbNum label="КТС правая, см" value={state.ktwR} onChange={(v) => setState(s => ({ ...s, ktwR: v }))} placeholder="12" step={0.5} testId="bb-ktw-r" />
                <BbNum label="Дорсифлексия, °" value={state.ankleDeg} onChange={(v) => setState(s => ({ ...s, ankleDeg: v }))} placeholder="35" step={1} testId="bb-ankle-deg" />
              </div>
              {/* W1: гониометр плеча — заявленная норма 180° теперь реально проверяется
                  (без поля сегмент «руки» не видел ограничения плеча за компенсацией). */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, marginBottom: 6 }} data-bb="shoulder-flex">
                <BbNum label="Сгибание плеча, ° (норма 180)" value={state.shoulderFlexDeg} onChange={(v) => setState(s => ({ ...s, shoulderFlexDeg: v }))} placeholder="180" step={1} testId="bb-shoulder-flex" />
                <span style={{ gridColumn: 'span 2', fontSize: 10, color: 'var(--text, #fff)', opacity: 0.85, alignSelf: 'center' }}>
                  {ohs.shoulderNote || 'Гониометр: рука вверх у стены, замер по дуге. Без него сегмент «руки» считается как раньше.'}
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, marginBottom: 6 }} data-bb="ankle-straight">
                <BbNum label="КТС прям. колено Л, см" value={state.ktwStraightL} onChange={(v) => setState(s => ({ ...s, ktwStraightL: v }))} placeholder="12" step={0.5} testId="bb-ktw-straight-l" />
                <BbNum label="КТС прям. колено П, см" value={state.ktwStraightR} onChange={(v) => setState(s => ({ ...s, ktwStraightR: v }))} placeholder="12" step={0.5} testId="bb-ktw-straight-r" />
                <BbNum label="Сгибание бедра, °" value={state.hipFlexDeg} onChange={(v) => setState(s => ({ ...s, hipFlexDeg: v }))} placeholder="120" step={1} testId="bb-hip-flex" />
              </div>
              <div style={{ display: 'flex', gap: 6, marginBottom: 6, alignItems: 'center', flexWrap: 'wrap' }} data-bb="heel-row">
                <span style={{ fontSize: 12, color: 'var(--text, #fff)', fontWeight: 700 }}>Подпятка 2,5 см</span>
                <button onClick={() => setState(s => ({ ...s, heelRetest: 'better' }))} aria-pressed={state.heelRetest === 'better'} data-bb="heel-better" style={{ minHeight: 44, padding: '8px 14px', borderRadius: 999, border: '1px solid', borderColor: state.heelRetest === 'better' ? 'var(--success, #22c55e)' : 'var(--border-subtle, rgba(255,255,255,0.08))', background: state.heelRetest === 'better' ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)', color: state.heelRetest === 'better' ? 'var(--success, #22c55e)' : 'var(--text, #fff)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>Стало лучше</button>
                <button onClick={() => setState(s => ({ ...s, heelRetest: 'same' }))} aria-pressed={state.heelRetest === 'same'} data-bb="heel-same" style={{ minHeight: 44, padding: '8px 14px', borderRadius: 999, border: '1px solid', borderColor: state.heelRetest === 'same' ? 'var(--warning, #f59e0b)' : 'var(--border-subtle, rgba(255,255,255,0.08))', background: state.heelRetest === 'same' ? 'var(--warn-soft, rgba(255,165,2,0.14))' : 'var(--surface-2, #181d26)', color: state.heelRetest === 'same' ? 'var(--warning, #f59e0b)' : 'var(--text, #fff)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>Без изменений</button>
                <button onClick={() => setState(s => ({ ...s, heelRetest: '' }))} data-bb="heel-reset" style={{ minHeight: 44, padding: '8px 14px', borderRadius: 999, border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', background: 'var(--surface-2, #181d26)', color: 'var(--text, #fff)', fontSize: 12, cursor: 'pointer' }}>Сброс</button>
                <span style={{ fontSize: 11, color: 'var(--text, #fff)' }}>Норма ≥{OHS_NORMS.kneeToWallCm.optimal} см · разница Л/П ≥2 см — чинить отстающую</span>
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                <button onClick={applyMobilityToProfile} data-bb="mobility-to-profile" style={{ minHeight: 48, flex: '1 1 200px', padding: '10px 14px', borderRadius: 10, background: ohs.failed > 0 ? 'var(--info-soft, rgba(56,189,248,0.14))' : 'var(--accent-soft, rgba(0,230,138,0.14))', border: `1px solid ${ohs.failed > 0 ? 'var(--info-soft, rgba(56,189,248,0.14))' : 'var(--accent-soft, rgba(0,230,138,0.14))'}`, color: 'var(--text, #fff)', fontSize: 13, fontWeight: 800, cursor: 'pointer' }}>→ В профиль {ohs.failed ? `(${ohs.failed}/6)` : '(порядок)'}</button>
              </div>
              <div style={{ fontSize: 11, color: 'var(--text, #fff)', marginTop: 6 }}>Скорость/VBT — <b>⚡ Анализ силы</b> · Траектория/углы из видео — <b>ТА/СМ видеоразбор</b> · Суставы — <b>🦴 Суставы и ортопедия</b> · Нагрузка — <b>⚡ Интеллект</b> (здесь только скрининг, без дублей).</div>
          </div>
  );
};

/**
 * bb-hub-screening-tab.tsx — W6: таб «Скрининг» вынесен из BBDiagnosticsHub (бог-файл).
 *
 * Перенос БЕЗ изменений поведения: блок скрин-таба (260 строк) физически перемещён
 * сюда, все имена резолвятся из пропсов-деструктуризации, поэтому тела не тронуты.
 * Документ-разрез: docs/BB-DIAGNOSTICS-HUB-PRO-2-2026-10.md §6 п.6.
 */
import React from 'react';
import { Icon } from '../../kit/Icon';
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
    <div data-bb="mobility-tab" className="bb-lab-tabbody bb-lab-tab-screening" onClickCapture={markTouched} onChangeCapture={markTouched}>
      <div className="bb-lab-section-title" role="heading" aria-level={3}>Скрининг — присед с руками вверх (6 критериев + подворот таза как драйвер) + одна нога + драйвер
        {!state.screenTouched && <span className="bb-lab-inline-warn" data-tone="warn"> · не пройден: отметь признаки или введи замеры</span>}
      </div>
      <div className="bb-lab-grid bb-lab-grid--2 bb-lab-mb6" data-bb="ohs-grid">
        <BbCheckCard active={state.ohsHeelsFlat} title="Пятки плоско" desc="стопы не отрываются" onToggle={() => setState(s => ({ ...s, ohsHeelsFlat: !s.ohsHeelsFlat }))} />
        <BbCheckCard active={!state.ohsKneeValgus} title="Без вальгуса" desc="колени не сводятся" onToggle={() => setState(s => ({ ...s, ohsKneeValgus: !s.ohsKneeValgus }))} />
        <BbCheckCard active={state.ohsHipBelowParallel} title="Таз ниже параллели" desc="глубина приседа" onToggle={() => setState(s => ({ ...s, ohsHipBelowParallel: !s.ohsHipBelowParallel }))} />
        <BbCheckCard active={state.ohsTrunkUpright} title="Корпус вертикально" desc="грудь вверх" onToggle={() => setState(s => ({ ...s, ohsTrunkUpright: !s.ohsTrunkUpright }))} />
        <BbCheckCard active={state.ohsArmsOverMidfoot} title="Руки над стопой" desc="руки над серединой стопы" onToggle={() => setState(s => ({ ...s, ohsArmsOverMidfoot: !s.ohsArmsOverMidfoot }))} />
        <BbCheckCard active={state.ohsLumbarNeutral} title="Нейтраль поясницы" desc="без округления" onToggle={() => setState(s => ({ ...s, ohsLumbarNeutral: !s.ohsLumbarNeutral }))} />
        <BbCheckCard active={!state.ppTilt} title="Таз без «подворота»" desc="глубина до нейтрали таза (не ФАИ-паттерн)" onToggle={() => setState(s => ({ ...s, ppTilt: !s.ppTilt }))} />
      </div>
      <div className="bb-lab-block bb-lab-verdict-block bb-lab-mb6" data-level={!state.screenTouched ? 'muted' : ohs.level}>
        <div className="bb-lab-block-title bb-lab-mb0" data-bb="ohs-verdict">
          {state.screenTouched
            ? `Присед-тест ${ohs.totalScore}/6 · ${ohs.level === 'ok' ? 'хорошо' : ohs.level === 'warn' ? 'есть замечания' : 'нужна работа'} · несдано ${ohs.failed}${ohs.primaryDriver ? ` · ${ohs.primaryDriver}` : ''}`
            : 'Присед-тест: не пройден — отметь 6 критериев (7-я карточка «таз без подворота» — драйвер, в счёт не входит), иначе результат не считается'}
        </div>
        {state.screenTouched && <div className="bb-lab-line bb-lab-mt4">{ohs.recommendation}</div>}
      </div>
      <div className="bb-lab-block bb-lab-block--accent bb-lab-mb6" data-bb="driver-card">
        <div className="bb-lab-block-title" data-tone="accent"><Icon name="target" size={16} /> Драйвер: {moveDriver.label} ({Math.round(moveDriver.confidence * 100)}%)</div>
        <div className="bb-lab-line bb-lab-mt4">{moveDriver.fix}</div>
        <div className="bb-lab-mt6">
          <BbCheckCard active={state.handsOnHipsBetter} title="Руки на бёдрах чистят поясницу" desc="присед с руками на бёдрах лучше — виноваты широчайшие" onToggle={() => setState((s) => ({ ...s, handsOnHipsBetter: !s.handsOnHipsBetter }))} />
        </div>
      </div>
      <div className="bb-lab-block bb-lab-mb6" data-bb="single-leg">
        <div className="bb-lab-block-title">Одна нога — сплит-присед + RDL (5 повторов на сторону, качество)</div>
        <div className="bb-lab-grid bb-lab-grid--2 bb-lab-mb6">
          <BbSheetSelect label="Сплит-присед Л" value={state.splitL} onChange={(v) => setState((s) => ({ ...s, splitL: v as any }))} options={[{ id: '', label: 'Не проверял' }, { id: 'pass', label: 'Чисто' }, { id: 'fail', label: 'Гуляет' }]} testId="bb-split-l" />
          <BbSheetSelect label="Сплит-присед П" value={state.splitR} onChange={(v) => setState((s) => ({ ...s, splitR: v as any }))} options={[{ id: '', label: 'Не проверял' }, { id: 'pass', label: 'Чисто' }, { id: 'fail', label: 'Гуляет' }]} testId="bb-split-r" />
          <BbSheetSelect label="RDL на ноге Л" value={state.rdlL} onChange={(v) => setState((s) => ({ ...s, rdlL: v as any }))} options={[{ id: '', label: 'Не проверял' }, { id: 'pass', label: 'Чисто' }, { id: 'fail', label: 'Гуляет' }]} testId="bb-rdl-l" />
          <BbSheetSelect label="RDL на ноге П" value={state.rdlR} onChange={(v) => setState((s) => ({ ...s, rdlR: v as any }))} options={[{ id: '', label: 'Не проверял' }, { id: 'pass', label: 'Чисто' }, { id: 'fail', label: 'Гуляет' }]} testId="bb-rdl-r" />
        </div>
        <div className="bb-lab-verdict" data-tone={singleLeg.tested === false ? 'faint' : singleLeg.weakSide ? 'warn' : 'ok'} data-bb="single-leg-verdict">{singleLeg.text}</div>
        <div className="bb-lab-grid bb-lab-grid--2 bb-lab-mt6">
          <BbNum label="Угломер FPPA Л, ° (необязательно)" value={state.fppaL} onChange={(v) => setState(s => ({ ...s, fppaL: v }))} placeholder="—" step={1} testId="bb-fppa-l" />
          <BbNum label="Угломер FPPA П, ° (необязательно)" value={state.fppaR} onChange={(v) => setState(s => ({ ...s, fppaR: v }))} placeholder="—" step={1} testId="bb-fppa-r" />
        </div>
        <div className="bb-lab-micro bb-lab-mt4">Угломер — только tiebreak при чистой качественной оценке (разрыв ≥10°). Без угломера вердикт не меняется.</div>
      </div>
      <div className="bb-lab-block bb-lab-mb6" data-bb="shoulder-screen">
        <div className="bb-lab-block-title">Плечо у стены + ротация грудного (жим/ОHP-зона)</div>
        <div className="bb-lab-grid bb-lab-grid--2 bb-lab-mb6">
          <BbCheckCard active={state.shBackOnWall} title="Спина на стене" desc="пятки/ягодицы/лопатки плотно" onToggle={() => setState((s) => ({ ...s, shBackOnWall: !s.shBackOnWall }))} />
          <BbCheckCard active={state.shHeadOnWall} title="Голова на стене" desc="затылок касается, поясница плоская" onToggle={() => setState((s) => ({ ...s, shHeadOnWall: !s.shHeadOnWall }))} />
          <BbCheckCard active={state.shBicepsAtEars} title="Бицепс у ушей" desc="руки вверх без ухода вперёд" onToggle={() => setState((s) => ({ ...s, shBicepsAtEars: !s.shBicepsAtEars }))} />
          <BbCheckCard active={state.shRibsDown} title="Рёбра вниз" desc="поясница не прогибается" onToggle={() => setState((s) => ({ ...s, shRibsDown: !s.shRibsDown }))} />
          <BbCheckCard active={state.shNoShrug} title="Без шрагов" desc="плечи не к ушам" onToggle={() => setState((s) => ({ ...s, shNoShrug: !s.shNoShrug }))} />
        </div>
        <div className="bb-lab-verdict" data-tone={shoulderV.tested === false ? 'faint' : shoulderV.pass ? 'ok' : 'warn'} data-bb="shoulder-verdict">{shoulderV.text}</div>
        <div className="bb-lab-grid bb-lab-grid--2 bb-lab-mt6">
          <BbNum label="Ротация грудного Л, °" value={state.rotL} onChange={(v) => setState(s => ({ ...s, rotL: v }))} placeholder={String(THORACIC_ROT_NORM)} step={1} testId="bb-rot-l" />
          <BbNum label="Ротация грудного П, °" value={state.rotR} onChange={(v) => setState(s => ({ ...s, rotR: v }))} placeholder={String(THORACIC_ROT_NORM)} step={1} testId="bb-rot-r" />
        </div>
        <div className="bb-lab-verdict bb-lab-mt4" data-bb="rot-verdict">{rotV.text}</div>
        <div className="bb-lab-grid bb-lab-grid--2 bb-lab-mt6">
          <BbNum label="ER кг (ручной динам.)" value={state.erKg} onChange={(v) => setState(s => ({ ...s, erKg: v }))} placeholder="—" step={0.5} testId="bb-er-kg" />
          <BbNum label="IR кг (ручной динам.)" value={state.irKg} onChange={(v) => setState(s => ({ ...s, irKg: v }))} placeholder="—" step={0.5} testId="bb-ir-kg" />
        </div>
        <div className="bb-lab-verdict bb-lab-mt4" data-tone={erIrV.warn ? 'warn' : undefined} data-bb="erir-verdict">{erIrV.text}</div>
        {!teenGate.blocked && <div className="bb-lab-micro bb-lab-mt4" data-bb="erir-disclaimer">{ERIR_DISCLAIMER}</div>}
        <div className="bb-lab-micro bb-lab-mt4">Норма ротации ≥{THORACIC_ROT_NORM}°/сторона, разрыв ≥10° — чинить слабую. Тест стоя у стены, руки вверх, 3 повтора.</div>
      </div>
      <div className="bb-lab-block bb-lab-mb6" data-bb="hinge-screen">
        <div className="bb-lab-block-title">Шарнир (палка) + присед под нагрузкой</div>
        <BbSheetSelect label="Палка: затылок/лопатки/крестец" value={state.hingeDowel} onChange={(v) => setState((s) => ({ ...s, hingeDowel: v as any }))} options={[{ id: '', label: 'Не проверял' }, { id: 'full', label: 'Держится (3 точки)' }, { id: 'lumbar_loss', label: 'Поясница отрывается' }, { id: 'neck_loss', label: 'Затылок отрывается' }, { id: 'both', label: 'Теряются обе' }]} testId="bb-hinge" />
        <div className="bb-lab-verdict bb-lab-mt4" data-tone={hingeV.pass ? 'ok' : 'warn'} data-bb="hinge-verdict">{hingeV.text}</div>
        <div className="bb-lab-grid bb-lab-grid--auto-sm bb-lab-mt6">
          <BbSheetSelect label="Присед без веса" value={state.sqBody} onChange={(v) => setState((s) => ({ ...s, sqBody: v as any }))} options={[{ id: '', label: '—' }, { id: 'pass', label: 'Чисто' }, { id: 'fail', label: 'Плывёт' }]} testId="bb-sq-body" />
          <BbSheetSelect label="Гриф 20 кг" value={state.sqBar} onChange={(v) => setState((s) => ({ ...s, sqBar: v as any }))} options={[{ id: '', label: '—' }, { id: 'pass', label: 'Чисто' }, { id: 'fail', label: 'Плывёт' }]} testId="bb-sq-bar" />
          <BbSheetSelect label="Рабочий вес" value={state.sqWork} onChange={(v) => setState((s) => ({ ...s, sqWork: v as any }))} options={[{ id: '', label: '—' }, { id: 'pass', label: 'Чисто' }, { id: 'fail', label: 'Плывёт' }]} testId="bb-sq-work" />
        </div>
        <div className="bb-lab-verdict bb-lab-mt4" data-tone={loadedV.degraded ? 'warn' : undefined} data-bb="loaded-verdict">{loadedV.text}</div>
        <div className="bb-lab-grid bb-lab-grid--auto-md bb-lab-mt6">
          <BbSheetSelect label="RDL под весом" value={state.rdlLoaded} onChange={(v) => setState((s) => ({ ...s, rdlLoaded: v as any }))} options={[{ id: '', label: '—' }, { id: 'pass', label: 'Нейтраль держится' }, { id: 'fail', label: 'Поясница уходит' }]} testId="bb-rdl-loaded" />
          <BbSheetSelect label="Тяга с пола" value={state.floorLoaded} onChange={(v) => setState((s) => ({ ...s, floorLoaded: v as any }))} options={[{ id: '', label: '—' }, { id: 'pass', label: 'Нейтраль держится' }, { id: 'fail', label: 'Поясница уходит' }]} testId="bb-floor-loaded" />
        </div>
        <div className="bb-lab-verdict bb-lab-mt4" data-tone={loadedHingeV.degraded ? 'warn' : undefined} data-bb="loaded-hinge-verdict">{loadedHingeV.text}</div>
        {!teenGate.blocked && <div className="bb-lab-micro bb-lab-mt4" data-bb="hinge-load-note">{HINGE_LOAD_NOTE}</div>}
      </div>
      <div className="bb-lab-block bb-lab-mb6" data-bb="ybt-screen">
        <div className="bb-lab-block-title">YBT-баланс (3 направления, босиком)</div>
        <div className="bb-lab-grid bb-lab-grid--auto-sm">
          <BbNum label="Anterior Л, см" value={state.ybtL} onChange={(v) => setState(s => ({ ...s, ybtL: v }))} placeholder="—" step={0.5} testId="bb-ybt-l" />
          <BbNum label="Anterior П, см" value={state.ybtR} onChange={(v) => setState(s => ({ ...s, ybtR: v }))} placeholder="—" step={0.5} testId="bb-ybt-r" />
          <BbNum label="Длина конечности, см (ASIS→лодыжка)" value={state.limbCm} onChange={(v) => setState(s => ({ ...s, limbCm: v }))} placeholder="—" step={0.5} testId="bb-limb" />
          <BbNum label="Posteromedial Л, см" value={state.ybtPmL} onChange={(v) => setState(s => ({ ...s, ybtPmL: v }))} placeholder="—" step={0.5} testId="bb-ybt-pm-l" />
          <BbNum label="Posteromedial П, см" value={state.ybtPmR} onChange={(v) => setState(s => ({ ...s, ybtPmR: v }))} placeholder="—" step={0.5} testId="bb-ybt-pm-r" />
          <BbNum label="Posterolateral Л, см" value={state.ybtPlL} onChange={(v) => setState(s => ({ ...s, ybtPlL: v }))} placeholder="—" step={0.5} testId="bb-ybt-pl-l" />
          <BbNum label="Posterolateral П, см" value={state.ybtPlR} onChange={(v) => setState(s => ({ ...s, ybtPlR: v }))} placeholder="—" step={0.5} testId="bb-ybt-pl-r" />
          <BbNum label="Голень, см (справочно)" value={state.shinCm} onChange={(v) => setState(s => ({ ...s, shinCm: v }))} placeholder="—" step={0.5} testId="bb-shin" />
        </div>
        <div className="bb-lab-verdict bb-lab-mt4" data-tone={ybtV.warn ? 'warn' : undefined} data-bb="ybt-verdict">{ybtV.text}</div>
        <div className="bb-lab-micro bb-lab-mt4" data-bb="ybt-disclaimer">{YBT_DISCLAIMER} · пороги: асимметрия anterior &gt;4 см, композит &lt;94% (по 3 направлениям).</div>
        <div className="bb-lab-line bb-lab-mt4" data-bb="asym-priority">{asymText}</div>
      </div>
      <div className="bb-lab-block bb-lab-mb6" data-bb="bench-screen">
        <div className="bb-lab-block-title">Жим лёжа — хват и техника (главный плечевой риск)</div>
        <div className="bb-lab-grid bb-lab-grid--2 bb-lab-mb6">
          <BbNum label="Хват, см (между указательными)" value={state.benchGripCm} onChange={(v) => setState(s => ({ ...s, benchGripCm: v }))} placeholder="—" step={1} testId="bb-bench-grip" />
          <BbNum label="Отведение плеча, °" value={state.benchAbduction} onChange={(v) => setState(s => ({ ...s, benchAbduction: v }))} placeholder="—" step={1} testId="bb-bench-abd" />
        </div>
        <div className="bb-lab-grid bb-lab-grid--2 bb-lab-mb6">
          <BbSheetSelect label="Точка касания" value={state.benchTouch} onChange={(v) => setState((s) => ({ ...s, benchTouch: v as any }))} options={[{ id: '', label: 'Не проверял' }, { id: 'nipple', label: 'Линия сосков' }, { id: 'upper_abs', label: 'Живот (арка)' }, { id: 'neck', label: 'У шеи' }]} testId="bb-bench-touch" />
          <BbSheetSelect label="Лопатки" value={state.benchScapula} onChange={(v) => setState((s) => ({ ...s, benchScapula: v as any }))} options={[{ id: '', label: '—' }, { id: 'retracted', label: 'Сведены' }, { id: 'neutral', label: 'Нейтрально' }, { id: 'released', label: 'Распущены' }]} testId="bb-bench-scapula" />
        </div>
        <div className="bb-lab-grid bb-lab-grid--2 bb-lab-mb6">
          <BbCheckCard active={!state.benchElbowsBelow} title="Локти не ниже скамьи" desc="плечо в безопасном коридоре" onToggle={() => setState(s => ({ ...s, benchElbowsBelow: !s.benchElbowsBelow }))} />
          <BbCheckCard active={!state.benchPain} title="Без боли в жиме" desc="боль → техника + правило боли" accent="var(--danger)" onToggle={() => setState(s => ({ ...s, benchPain: !s.benchPain }))} />
        </div>
        <div className="bb-lab-verdict" data-tone={benchV.level === 'fix' ? 'warn' : undefined} data-bb="bench-verdict">{benchV.text}</div>
        {benchCorrections(benchV).length > 1 && (
          <ul className="bb-lab-list bb-lab-mt4" data-bb="bench-fixes">
            {benchCorrections(benchV).map((f, i) => <li key={i}>{f}</li>)}
          </ul>
        )}
        <div className="bb-lab-micro bb-lab-mt4" data-bb="bench-disclaimer">{BENCH_DISCLAIMER}{benchV.gripBaw != null ? ` · хват ${benchV.gripBaw} BAW` : ' · BAW — из ширины плеч в «Пропорциях»'}</div>
      </div>
      <div className="bb-lab-block bb-lab-mb6" data-bb="pain-monitor">
        <div className="bb-lab-block-title">Боль-мониторинг (правило ≤5 днём / &lt;5 утром)</div>
        <BbSheetSelect label="Локация боли" value={state.pmLoc} onChange={(v) => setState((s) => ({ ...s, pmLoc: v as any }))} options={[{ id: '', label: 'Не заполнено' }, ...PAIN_LOCATIONS.map((p) => ({ id: p.id, label: p.label }))]} testId="bb-pm-loc" />
        <div className="bb-lab-grid bb-lab-grid--2 bb-lab-mt6 bb-lab-mb6">
          <BbNum label="Боль во время, 0–10" value={state.pmDuring} onChange={(v) => setState(s => ({ ...s, pmDuring: v }))} placeholder="—" step={1} testId="bb-pm-during" />
          <BbNum label="Боль на утро, 0–10" value={state.pmMorning} onChange={(v) => setState(s => ({ ...s, pmMorning: v }))} placeholder="—" step={1} testId="bb-pm-morning" />
        </div>
        <div className="bb-lab-grid bb-lab-grid--3 bb-lab-mb6">
          <BbCheckCard active={!state.pmRising} title="Не растёт по неделям" desc="тренд стабилен/падает" onToggle={() => setState(s => ({ ...s, pmRising: !s.pmRising }))} accent="var(--warn)" />
          <BbCheckCard active={!state.pmNight} title="Без ночной боли" desc="ночью не беспокоит" accent="var(--danger)" onToggle={() => setState(s => ({ ...s, pmNight: !s.pmNight }))} />
          <BbCheckCard active={!state.pmSharp} title="Без резкой боли" desc="боль тупая, не «прострел»" accent="var(--danger)" onToggle={() => setState(s => ({ ...s, pmSharp: !s.pmSharp }))} />
        </div>
        <div className="bb-lab-verdict" data-tone={painMon.verdict.level === 'red' ? 'danger' : painMon.verdict.level === 'yellow' ? 'warn' : undefined} data-bb="pm-verdict">{painMon.verdict.text}</div>
        {painMon.verdict.tested && <div className="bb-lab-line bb-lab-mt4" data-bb="pm-advice">{painMon.verdict.advice}</div>}
        {state.pmLoc && <div className="bb-lab-micro bb-lab-mt4" data-bb="pm-provocation">Провокация: {provocationFor(state.pmLoc)}</div>}
        {painJointTendon && <div className="bb-lab-line bb-lab-mt4" data-bb="pm-tendon">{painJointTendon.text}</div>}
        <div className="bb-lab-micro bb-lab-mt4" data-bb="pm-disclaimer">{PAIN_MONITOR_DISCLAIMER}</div>
      </div>
      <div className="bb-lab-block bb-lab-mb6" data-bb="posterior-readiness">
        <div className="bb-lab-block-title">Задняя цепь — NHE (эксцентрик) + аддукторы</div>
        <div className="bb-lab-grid bb-lab-grid--3 bb-lab-mb6">
          <BbNum label="NHE повторов Л" value={state.nheL} onChange={(v) => setState(s => ({ ...s, nheL: v }))} placeholder="—" step={1} testId="bb-nhe-l" />
          <BbNum label="NHE повторов П" value={state.nheR} onChange={(v) => setState(s => ({ ...s, nheR: v }))} placeholder="—" step={1} testId="bb-nhe-r" />
          <BbNum label="Контроль до угла, °" value={state.nheAngle} onChange={(v) => setState(s => ({ ...s, nheAngle: v }))} placeholder="—" step={5} testId="bb-nhe-angle" />
        </div>
        <div className="bb-lab-verdict" data-tone={nheV.level === 'ok' || nheV.level === 'not_tested' ? undefined : 'warn'} data-bb="nhe-verdict">{nheV.text}</div>
        <div className="bb-lab-micro bb-lab-mt4" data-bb="nhe-disclaimer">{NHE_DISCLAIMER}</div>
        <div className="bb-lab-grid bb-lab-grid--2 bb-lab-mt6 bb-lab-mb6">
          <BbNum label="Сжатие аддукторов Л, кг" value={state.addL} onChange={(v) => setState(s => ({ ...s, addL: v }))} placeholder="—" step={1} testId="bb-add-l" />
          <BbNum label="Сжатие аддукторов П, кг" value={state.addR} onChange={(v) => setState(s => ({ ...s, addR: v }))} placeholder="—" step={1} testId="bb-add-r" />
        </div>
        <BbSheetSelect label="Copenhagen, уровень" value={state.cphLevel} onChange={(v) => setState((s) => ({ ...s, cphLevel: v as any }))} options={[{ id: '', label: '—' }, { id: 'L0', label: 'L0 — изометрия' }, { id: 'L1', label: 'L1 — короткий рычаг' }, { id: 'L2', label: 'L2 — полный' }, { id: 'L3', label: 'L3 — динамика' }]} testId="bb-cph-level" />
        <div className="bb-lab-verdict bb-lab-mt4" data-tone={adductorV.level === 'weak' ? 'warn' : undefined} data-bb="adductor-verdict">{adductorV.text}</div>
        <div className="bb-lab-micro bb-lab-mt4" data-bb="adductor-honesty">{ADDUCTOR_HONESTY}</div>
      </div>
      <div className="bb-lab-block bb-lab-mb6" data-bb="scap-video">
        <div className="bb-lab-block-title">Лопатка/боль + видео + замены</div>
        <div className="bb-lab-grid bb-lab-grid--2 bb-lab-mb6">
          <BbCheckCard active={!state.painArc} title="Без боли 60–120°" desc="дуга подъёма чистая" onToggle={() => setState((s) => ({ ...s, painArc: !s.painArc }))} />
          <BbCheckCard active={!state.scapWinging} title="Лопатка стабильна" desc="без крыловидности" onToggle={() => setState((s) => ({ ...s, scapWinging: !s.scapWinging }))} />
        </div>
        {(state.painArc || state.scapWinging) && (
          <div className="bb-lab-micro bb-lab-mb6" data-tone="warn" data-bb="scap-note">
            {state.painArc ? 'Боль в дуге 60–120°: жимы над головой и тяги за голову — стоп до врача; нейтральный хват + лицо-тяги. ' : ''}
            {state.scapWinging ? 'Крыловидность: стена-слайды + серратус (кулак вверх у стены) 2×12, жим — с паузой и сведением.' : ''}
            Скрининг, не диагноз.
          </div>
        )}
        <BbCheckCard active={state.videoTwoAngles} title="Видео с 2 ракурсов" desc="5 повторов, босиком, спереди + сбоку" onToggle={() => setState((s) => ({ ...s, videoTwoAngles: !s.videoTwoAngles }))} />
        {/* BB-G-05: весь видео-разбор перенесён в единый хаб «Видео-лаборатория PRO».
            Здесь остаются выбор ракурса, показ сохранённых метрик и перенос в скрининг. */}
        <div data-bb="pose-summary-panel" className="bb-lab-pose-panel bb-lab-mt8">
          <div className="bb-lab-pose-panel__head">
            <div className="bb-lab-block-title bb-lab-mb0"><Icon name="camera" size={16} /> Разбор позы (OHS)</div>
            <div className="bb-lab-pose-views">
              {(['front', 'side'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  data-bb={`pose-view-${v}`}
                  aria-pressed={state.poseView === v}
                  onClick={() => setState((s) => ({ ...s, poseView: v }))}
                  className="bb-lab-pose-view"
                >
                  {v === 'front' ? 'Спереди' : 'Сбоку'}
                </button>
              ))}
            </div>
          </div>
          <div data-bb="pose-view-note" className="bb-lab-micro">
            {BB_POSE_VIEW_NOTE[state.poseView]}
          </div>
          <VideoHubLinkCard
            sport="bb"
            view={state.poseView}
            title="Видео-разбор позы → Видео-хаб PRO"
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
                  <div data-bb="pose-result" className="bb-lab-pose-result">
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
                        setToast('Перенесено в скрининг: только измеренные признаки');
                      }}
                      className="bb-lab-btn bb-lab-btn--soft bb-lab-pose-apply"
                    >
                      {curApplied ? <><Icon name="check" size={16} /> Перенесено в скрининг</> : '→ В скрининг'}
                    </button>
                  </div>
                )}
                {otherRes && (
                  <div data-bb="pose-other-view" className="bb-lab-pose-other">
                    <span>{ov === 'front' ? 'Спереди: разобрано' : 'Сбоку: разобрано'}</span>
                    <button
                      type="button"
                      data-bb="pose-other-open"
                      onClick={() => setState((s) => ({ ...s, poseView: ov }))}
                      className="bb-lab-btn bb-lab-btn--sm"
                    >
                      Открыть
                    </button>
                  </div>
                )}
              </>
            );
          })()}
        </div>
        <div className="bb-lab-micro bb-lab-mt4" data-bb="motion-capture">{MOTION_CAPTURE_NOTE}</div>
        <div className="bb-lab-micro bb-lab-mt4" data-bb="video-guide">{VIDEO_GUIDE}</div>
        <div className="bb-lab-line bb-lab-mt6" data-bb="driver-subs">
          Замены под драйвер: {driverSubs.prefer.length ? driverSubs.prefer.join(' · ') : '—'}
          {driverSubs.avoid.length ? ` (убрать: ${driverSubs.avoid.join(' · ')})` : ''} — {driverSubs.note}
        </div>
        <div className="bb-lab-micro bb-lab-mt4" data-bb="screening-disclaimer">{SCREENING_DISCLAIMER}</div>
      </div>
      {/* BB-D-19 (хвост): орто-скрининг живёт в хабе «Суставы и ортопедия».
          Здесь он только читается — без дубля ввода. Слабые зоны НЕ создаём:
          специализация на проблемном суставе увеличила бы нагрузку на него. */}
      <div className="bb-lab-block bb-lab-block--danger bb-lab-mb6" data-bb="ortho-screen">
        <div className="bb-lab-row">
          <b className="bb-lab-block-title bb-lab-mb0"><Icon name="shield" size={16} /> Орто-скрининг (хаб Ортопедия)</b>
          <span className="bb-lab-micro" data-bb="ortho-summary">{orthoSummary.text}</span>
          <button
            type="button"
            onClick={onGoOrtho}
            data-bb="ortho-open"
            className="bb-lab-btn bb-lab-btn--sm"
          >Открыть ортопедию</button>
        </div>
        {orthoSummary.urgent > 0 && (
          <div data-bb="ortho-urgent" className="bb-lab-micro bb-lab-mt4" data-tone="danger">
            <Icon name="shield" size={14} /> Есть флаг «стоп»: тренировка на паузе до врача — прехаб не предлагаем.
          </div>
        )}
        {orthoPrehab.length > 0 && (
          <ul data-bb="ortho-prehab" className="bb-lab-list bb-lab-mt4">
            {orthoPrehab.map((r) => (
              <li key={r.id}>
                {r.zone} → {r.title}: {r.protocol}{r.doctorFirst ? ' · после допуска врача' : ''}
              </li>
            ))}
          </ul>
        )}
        <div className="bb-lab-micro bb-lab-mt4" data-bb="ortho-note">
          {orthoSummary.total === 0 ? 'Скрининг суставов не заполнен — орто-ограничения в план не попадут.' : BB_ORTHO_PREHAB_NOTE}
        </div>
      </div>
      <div className="bb-lab-block bb-lab-block--accent bb-lab-mb6" data-bb="screen-priority">
        <div className="bb-lab-block-title" data-tone="accent"><Icon name="move" size={16} /> Что чинить первым (горизонт 4–6 нед)</div>
        <ol className="bb-lab-list bb-lab-list--num">
          {screenPriority.map((p, i) => <li key={i}>{p}</li>)}
        </ol>
        {teenGate.blocked && <div className="bb-lab-micro bb-lab-mt4" data-tone="warn" data-bb="teen-gate">{teenGate.note}</div>}
      </div>
      <div className="bb-lab-block bb-lab-mb6" data-bb="screen-history">
        <div className="bb-lab-row bb-lab-mb4">
          <b className="bb-lab-block-title bb-lab-mb0"><Icon name="camera" size={16} /> Снимки скрининга ({screenHist.length})</b>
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
            setToast(`Снимок скрининга ${today} сохранён`);
            if (toastTimer.current) window.clearTimeout(toastTimer.current);
            toastTimer.current = window.setTimeout(() => setToast(''), 2000);
          }} data-bb="screen-snapshot" className="bb-lab-btn bb-lab-btn--soft">Снимок сегодня</button>
        </div>
        <div className="bb-lab-line" data-bb="screen-delta">{screenDelta.text}</div>
        {(screenDelta.tracked?.length ?? 0) > 0 && (
          <div className="bb-lab-micro bb-lab-mt2" data-bb="screen-tracked" title={screenDelta.tracked.join(', ')}>
            Новый трекинг: {trackedRu(screenDelta.tracked)}
          </div>
        )}
        {(() => {
          try {
            const last = screenHist.length ? screenHist[screenHist.length - 1] : null;
            if (!last) return null;
            const days = Math.floor((Date.now() - new Date(last.date + 'T12:00:00').getTime()) / 86400000);
            if (days > 42) {
              return <div className="bb-lab-micro bb-lab-mt4" data-tone="warn" data-bb="screen-stale"><Icon name="clock" size={14} /> Снимку {days} дн — пора перепроверить (норма re-screen 4–6 нед).</div>;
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
              return <div className="bb-lab-micro bb-lab-mt4" data-tone="warn" data-bb="screen-rescreen"><Icon name="clock" size={14} /> Скрининг пройден {days} дн назад — перепроверь (норма 4–6 нед) и нажми «Снимок сегодня», иначе дельта не построится.</div>;
            }
            return null;
          } catch { return null; }
        })()}
      </div>
      <div className="bb-lab-grid bb-lab-grid--3 bb-lab-mb6" data-bb="ankle-grid">
        <BbNum label="КТС левая, см" value={state.ktwL} onChange={(v) => setState(s => ({ ...s, ktwL: v }))} placeholder="12" step={0.5} testId="bb-ktw-l" />
        <BbNum label="КТС правая, см" value={state.ktwR} onChange={(v) => setState(s => ({ ...s, ktwR: v }))} placeholder="12" step={0.5} testId="bb-ktw-r" />
        <BbNum label="Дорсифлексия, °" value={state.ankleDeg} onChange={(v) => setState(s => ({ ...s, ankleDeg: v }))} placeholder="35" step={1} testId="bb-ankle-deg" />
      </div>
      {/* W1: гониометр плеча — заявленная норма 180° теперь реально проверяется
          (без поля сегмент «руки» не видел ограничения плеча за компенсацией). */}
      <div className="bb-lab-grid bb-lab-grid--3 bb-lab-mb6" data-bb="shoulder-flex">
        <BbNum label="Сгибание плеча, ° (норма 180)" value={state.shoulderFlexDeg} onChange={(v) => setState(s => ({ ...s, shoulderFlexDeg: v }))} placeholder="180" step={1} testId="bb-shoulder-flex" />
        <span className="bb-lab-micro bb-lab-span2">
          {ohs.shoulderNote || 'Гониометр: рука вверх у стены, замер по дуге. Без него сегмент «руки» считается как раньше.'}
        </span>
      </div>
      <div className="bb-lab-grid bb-lab-grid--3 bb-lab-mb6" data-bb="ankle-straight">
        <BbNum label="КТС прям. колено Л, см" value={state.ktwStraightL} onChange={(v) => setState(s => ({ ...s, ktwStraightL: v }))} placeholder="12" step={0.5} testId="bb-ktw-straight-l" />
        <BbNum label="КТС прям. колено П, см" value={state.ktwStraightR} onChange={(v) => setState(s => ({ ...s, ktwStraightR: v }))} placeholder="12" step={0.5} testId="bb-ktw-straight-r" />
        <BbNum label="Сгибание бедра, °" value={state.hipFlexDeg} onChange={(v) => setState(s => ({ ...s, hipFlexDeg: v }))} placeholder="120" step={1} testId="bb-hip-flex" />
      </div>
      <div className="bb-lab-row bb-lab-mb6" data-bb="heel-row">
        <span className="bb-lab-line bb-lab-strong">Подпятка 2,5 см</span>
        <button onClick={() => setState(s => ({ ...s, heelRetest: 'better' }))} aria-pressed={state.heelRetest === 'better'} data-bb="heel-better" className="bb-lab-pill bb-lab-pill--ok">Стало лучше</button>
        <button onClick={() => setState(s => ({ ...s, heelRetest: 'same' }))} aria-pressed={state.heelRetest === 'same'} data-bb="heel-same" className="bb-lab-pill bb-lab-pill--warn">Без изменений</button>
        <button onClick={() => setState(s => ({ ...s, heelRetest: '' }))} data-bb="heel-reset" className="bb-lab-pill">Сброс</button>
        <span className="bb-lab-micro">Норма ≥{OHS_NORMS.kneeToWallCm.optimal} см · разница Л/П ≥2 см — чинить отстающую</span>
      </div>
      <div className="bb-lab-row bb-lab-mt6">
        <button onClick={applyMobilityToProfile} data-bb="mobility-to-profile" className="bb-lab-btn bb-lab-btn--primary bb-lab-grow">→ В профиль {ohs.failed ? `(${ohs.failed}/6)` : '(порядок)'}</button>
      </div>
      <div className="bb-lab-micro bb-lab-mt6">Скорость/VBT — <b>Анализ силы</b> · Траектория/углы из видео — <b>ТА/СМ видеоразбор</b> · Суставы — <b>Суставы и ортопедия</b> · Нагрузка — <b>Интеллект</b> (здесь только скрининг, без дублей).</div>
    </div>
  );
};

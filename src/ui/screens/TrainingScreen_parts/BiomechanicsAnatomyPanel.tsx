/**
 * BiomechanicsAnatomyPanel.tsx — вкладка «Анатомия · 3D» лаборатории биомеханики.
 *
 * Два режима (по умолчанию — прежний HQ, разметка/тексты HQ не меняются):
 *  1) HQ Open Anatomy 3D (open-anatomy-3d, CC BY 4.0): полная модель (147 структур каталога,
 *     41 группа мышц, скелет/кожа/органы/сосуды/нервы) в тёмном blueprint-корпусе; один WebGL-контекст
 *     (монтируется только на активной секции); переключатель «Мужская / Женская», слои, ракурсы, зум,
 *     сброс; список 41 мышцы по-русски и карточка выбранной мышцы; клик по мышце в 3D — выбор;
 *     при недоступности WebGL/GLB — честное сообщение без примитивов; атрибуция и покрытие 92/107.
 *  2) Live rig · LBS (human-muscle-rig v1.2.0, CC BY 4.0): живой риггованный вьюер
 *     `BiomechanicsLiveAnatomy3D` (118 суставов, 4 слоя-примитива, 8 клипов, палитра 512 ячеек);
 *     слои (мышцы/кости/связки/покров), выбор анимации (rest + 8 клипов), play/pause, таймлайн 0..100%;
 *     список 28 групп движка (включая ранее безмешевые mastication, deep_hip_rotators, hip, shoulder) с
 *     amber-подсветкой через палитровые ячейки; карточка выбранной группы/структуры (клик по 3D);
 *     честное покрытие 28/28 групп и 102/107 пучков + 5 пучков без меша в HMR; атрибуция HMR.
 *
 * RU/EN: собственные строки панели обёрнуты в `L(ru, en)` (`useBiomechT`), RU-ветка — прежние тексты;
 * в HQ-режиме EN берёт английские `label`/`category` каталога open-anatomy и локальные EN-подписи систем/
 * дисклеймера/покрытия; live-режим — `L(ru, en)` и live-словари. RU-подписи `open-anatomy-map` (`anatomyLabelRu`
 * и т.п.) сохранены байт-в-байт; `HMR_ATTRIBUTION` не переводится (честный остаток).
 * Анатомическая справка; не диагноз.
 */
import React, { useMemo, useState } from 'react';
import rawMuscles from '../../../data/biomechanics/full-body-muscles.json';
import rawStraightPunchSpec from '../../../data/biomechanics/motion-sim/straight-punch.spec.json';
import rawStepUpSpec from '../../../data/biomechanics/motion-sim/step-up.spec.json';
import rawBarbellBackSquatSpec from '../../../data/biomechanics/motion-sim/barbell-back-squat.spec.json';
import rawBarbellBenchPressSpec from '../../../data/biomechanics/motion-sim/barbell-bench-press.spec.json';
import rawBarbellDeadliftSpec from '../../../data/biomechanics/motion-sim/barbell-deadlift.spec.json';
import { normalizeAnthropometry } from '../../../engines/biomechanics/anthropometry';
import {
  HMR_RETARGET_NOTE_EN,
  HMR_RETARGET_NOTE_RU,
  retargetHmrForMotionSpec,
} from '../../../engines/biomechanics/hmr-retarget';
import type { FullBodyMotionSpec } from '../../../engines/biomechanics/full-body';
import type { Anthropometry } from '../../../engines/biomechanics/types';
import {
  ANATOMY_MUSCLE_KEYS,
  OPEN_ANATOMY_ATTRIBUTION_RU,
  OPEN_ANATOMY_BUNDLE_COVERAGE,
  OPEN_ANATOMY_DISCLAIMER_RU,
  OPEN_ANATOMY_STATS,
  anatomyCategoryRu,
  anatomyLabelRu,
  anatomyStructure,
  anatomySystemRu,
  bundleIdsForAnatomyKey,
  groupIdsForAnatomyKey,
  representativeBundleIdForAnatomyKey,
  type AnatomySex,
} from '../../../data/biomechanics/open-anatomy-map';
import {
  HMR_ATTRIBUTION,
  HMR_BUNDLE_CELLS,
  HMR_CLIPS,
  HMR_COVERAGE,
  HMR_ENGINE_GROUP_IDS,
  HMR_GROUP_TO_ENGINE_GROUPS,
  HMR_JOINT_COUNT,
  HMR_PALETTE,
  HMR_VERSION,
  hmrCellsForEngineGroup,
  hmrStructuresForEngineGroup,
  hmrStructureById,
} from '../../../data/biomechanics/human-muscle-rig-map';
import {
  BiomechanicsOpenAnatomy3D,
  OPEN_ANATOMY_CHROME_TEXT,
  type OpenAnatomyReadyInfo,
  type OpenAnatomyView,
} from './BiomechanicsOpenAnatomy3D';
import {
  BiomechanicsLiveAnatomy3D,
  LIVE_ANATOMY_CHROME_TEXT,
  type LiveAnatomyPickInfo,
  type LiveAnatomyReadyInfo,
} from './BiomechanicsLiveAnatomy3D';
import { useBiomechT } from './BiomechanicsI18n';
import './BiomechanicsAnatomyPanel.css';

export interface BiomechanicsAnatomyPanelProps {
  active?: boolean;
  initialSex?: AnatomySex;
  className?: string;
  /** Антропометрия профиля для ретаргета «Поза по движению» (по умолчанию — normalizeAnthropometry(null)). */
  anthropometry?: Partial<Anthropometry> | null;
}

type AnatomyMode = 'hq' | 'live';
type LayerId = 'skin' | 'skeleton' | 'muscles' | 'organs' | 'vessels' | 'nerves';
type LiveLayerId = 'muscles' | 'bones' | 'connective' | 'shell';

const LAYER_DEFS: ReadonlyArray<{ id: LayerId; label: string; labelEn: string; hint: string; hintEn: string }> = [
  {
    id: 'skin',
    label: 'Кожа',
    labelEn: 'Skin',
    hint: 'Тёплый полупрозрачный покров (10%)',
    hintEn: 'Warm translucent shell (10%)',
  },
  {
    id: 'skeleton',
    label: 'Скелет',
    labelEn: 'Skeleton',
    hint: 'Кости: 28 структур каталога',
    hintEn: 'Bones: 28 catalog structures',
  },
  {
    id: 'muscles',
    label: 'Мышцы',
    labelEn: 'Muscles',
    hint: '41 группа мышц (анатомические меши)',
    hintEn: '41 muscle groups (anatomical meshes)',
  },
  {
    id: 'organs',
    label: 'Органы',
    labelEn: 'Organs',
    hint: 'Внутренние органы (по умолчанию скрыты)',
    hintEn: 'Internal organs (hidden by default)',
  },
  {
    id: 'vessels',
    label: 'Сосуды',
    labelEn: 'Vessels',
    hint: 'Артерии/вены (по умолчанию скрыты)',
    hintEn: 'Arteries/veins (hidden by default)',
  },
  {
    id: 'nerves',
    label: 'Нервы',
    labelEn: 'Nerves',
    hint: 'ЦНС/черепные нервы (по умолчанию скрыты)',
    hintEn: 'CNS/cranial nerves (hidden by default)',
  },
];

const LIVE_LAYER_DEFS: ReadonlyArray<{
  id: LiveLayerId;
  label: string;
  labelEn: string;
  hint: string;
  hintEn: string;
}> = [
  {
    id: 'muscles',
    label: 'Мышцы',
    labelEn: 'Muscles',
    hint: 'Слой muscles (палитровые ячейки, Heatmap/amber)',
    hintEn: 'muscles layer (palette cells, heatmap/amber)',
  },
  { id: 'bones', label: 'Кости', labelEn: 'Bones', hint: 'Слой bones (скелет)', hintEn: 'bones layer (skeleton)' },
  {
    id: 'connective',
    label: 'Связки',
    labelEn: 'Connective',
    hint: 'Слой connective (фасции, сухожилия; скрыт по умолчанию)',
    hintEn: 'connective layer (fascia, tendons; hidden by default)',
  },
  {
    id: 'shell',
    label: 'Покров',
    labelEn: 'Shell',
    hint: 'Слой shell (голова, кисти, стопы, глаза; скрыт по умолчанию)',
    hintEn: 'shell layer (head, hands, feet, eyes; hidden by default)',
  },
];

const VIEW_BUTTONS: ReadonlyArray<{ id: OpenAnatomyView; label: string; labelEn: string }> = [
  { id: 'oblique', label: '3/4', labelEn: '3/4' },
  { id: 'side', label: 'Сбоку', labelEn: 'Side' },
  { id: 'front', label: 'Спереди', labelEn: 'Front' },
];

/** RU/EN названия 28 групп движка (порядок — HMR_ENGINE_GROUP_IDS / full-body-muscles.json). */
const LIVE_ENGINE_GROUP_LABELS: Readonly<Record<string, { ru: string; en: string }>> = {
  quadriceps: { ru: 'Квадрицепс', en: 'Quadriceps' },
  glutes: { ru: 'Ягодичные', en: 'Glutes' },
  adductors: { ru: 'Приводящие', en: 'Adductors' },
  hamstrings: { ru: 'Бицепс бедра', en: 'Hamstrings' },
  spinal_erectors: { ru: 'Разгибатели спины', en: 'Spinal erectors' },
  lats: { ru: 'Широчайшие', en: 'Lats' },
  traps: { ru: 'Трапеция', en: 'Traps' },
  chest: { ru: 'Грудь', en: 'Chest' },
  deltoids: { ru: 'Дельтовидные', en: 'Deltoids' },
  biceps: { ru: 'Бицепс', en: 'Biceps' },
  triceps: { ru: 'Трицепс', en: 'Triceps' },
  calves: { ru: 'Икры', en: 'Calves' },
  neck: { ru: 'Шея', en: 'Neck' },
  mastication: { ru: 'Жевательные', en: 'Mastication' },
  abdominals: { ru: 'Пресс', en: 'Abdominals' },
  deep_spine: { ru: 'Глубокие мышцы позвоночника', en: 'Deep spine' },
  thorax: { ru: 'Грудная клетка', en: 'Thorax' },
  shoulder_girdle: { ru: 'Пояс верхней конечности', en: 'Shoulder girdle' },
  rotator_cuff: { ru: 'Ротаторная манжета', en: 'Rotator cuff' },
  shoulder: { ru: 'Плечо', en: 'Shoulder' },
  forearm: { ru: 'Предплечье', en: 'Forearm' },
  hand_intrinsic: { ru: 'Собственные мышцы кисти', en: 'Hand intrinsics' },
  hip_flexors: { ru: 'Сгибатели бедра', en: 'Hip flexors' },
  pelvic_floor: { ru: 'Тазовое дно', en: 'Pelvic floor' },
  deep_hip_rotators: { ru: 'Глубокие ротаторы бедра', en: 'Deep hip rotators' },
  hip: { ru: 'Тазобедренный сустав', en: 'Hip' },
  lower_leg: { ru: 'Голень', en: 'Lower leg' },
  foot_intrinsic: { ru: 'Собственные мышцы стопы', en: 'Foot intrinsics' },
};

/** RU/EN подписи 8 клипов GLB (имена клипов — HMR_CLIPS, не переводятся). */
const LIVE_CLIP_LABELS: Readonly<Record<string, { ru: string; en: string }>> = {
  crunch: { ru: 'Скручивания', en: 'Crunch' },
  side_bend: { ru: 'Наклоны в сторону', en: 'Side bend' },
  chin_up: { ru: 'Подтягивания', en: 'Chin-up' },
  push_up: { ru: 'Отжимания', en: 'Push-up' },
  handstand_push_up: { ru: 'Отжимания в стойке', en: 'Handstand push-up' },
  jumping_jack: { ru: 'Джампинг-джек', en: 'Jumping jack' },
  pike_push_up: { ru: 'Отжимания уголком', en: 'Pike push-up' },
  squat: { ru: 'Приседания', en: 'Squat' },
};

interface LivePoseSpecEntry {
  slug: string;
  titleRu: string;
  titleEn: string;
  spec: FullBodyMotionSpec;
}

/** Запись библиотеки FULL_BODY-спек для «Позы по движению» (slug/title из JSON, fallback — стабильный slug). */
function buildLivePoseSpecEntry(raw: unknown, fallbackSlug: string): LivePoseSpecEntry {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const slug = typeof obj.slug === 'string' && obj.slug.trim() ? obj.slug.trim() : fallbackSlug;
  const titleRu = typeof obj.titleRu === 'string' && obj.titleRu.trim() ? obj.titleRu : slug;
  const titleEn = typeof obj.titleEn === 'string' && obj.titleEn.trim() ? obj.titleEn : titleRu;
  return { slug, titleRu, titleEn, spec: obj as unknown as FullBodyMotionSpec };
}

/** 5 FULL_BODY-спек (как в Motion Studio): прямой удар, зашагивание, присед, жим лёжа, становая тяга. */
const LIVE_POSE_SPECS: readonly LivePoseSpecEntry[] = [
  buildLivePoseSpecEntry(rawStraightPunchSpec, 'straight_punch_right'),
  buildLivePoseSpecEntry(rawStepUpSpec, 'step_up_right'),
  buildLivePoseSpecEntry(rawBarbellBackSquatSpec, 'barbell_back_squat_high_bar'),
  buildLivePoseSpecEntry(rawBarbellBenchPressSpec, 'barbell_bench_press_flat'),
  buildLivePoseSpecEntry(rawBarbellDeadliftSpec, 'barbell_deadlift_conventional'),
];
const DEFAULT_LIVE_POSE_SPEC_SLUG = LIVE_POSE_SPECS[0]?.slug ?? 'straight_punch_right';

/** Пучки движка по groupId (порядок full-body-muscles.json) — для карточки live-режима. */
const BUNDLES_BY_GROUP: Readonly<Record<string, readonly string[]>> = (() => {
  const out: Record<string, string[]> = {};
  const list = (rawMuscles as { muscles?: Array<{ bundleId?: string; groupId?: string }> }).muscles ?? [];
  for (const m of list) {
    const bundleId = String(m.bundleId ?? '');
    const groupId = String(m.groupId ?? '');
    if (!bundleId || !groupId) continue;
    if (!out[groupId]) out[groupId] = [];
    out[groupId].push(bundleId);
  }
  return out;
})();

function bundleIdsForCell(cell: number): string[] {
  const out: string[] = [];
  for (const [bundleId, cells] of Object.entries(HMR_BUNDLE_CELLS)) {
    if (cells.includes(cell)) out.push(bundleId);
  }
  return out;
}

const BUNDLE_COVERAGE_TEXT_RU = (() => {
  const coverage = OPEN_ANATOMY_BUNDLE_COVERAGE;
  const unmappedGroupIds = coverage.unmappedGroups.map((g) => g.groupId).join(', ');
  return (
    `Покрытие пучков движка: ${coverage.mappedBundles} из ${coverage.totalBundles} на ${ANATOMY_MUSCLE_KEYS.length} группе мышц; ` +
    `${coverage.unmappedBundles} пучков в ${coverage.unmappedGroups.length} группах без отдельного меша (${unmappedGroupIds}): ` +
    'в 3D-модели для них нет меша — на 3D не подсвечиваются и в список пучков этой вкладки не входят.'
  );
})();

const BUNDLE_COVERAGE_TEXT_EN = (() => {
  const coverage = OPEN_ANATOMY_BUNDLE_COVERAGE;
  const unmappedGroupIds = coverage.unmappedGroups.map((g) => g.groupId).join(', ');
  return (
    `Engine bundle coverage: ${coverage.mappedBundles} of ${coverage.totalBundles} across ${ANATOMY_MUSCLE_KEYS.length} muscle groups; ` +
    `${coverage.unmappedBundles} bundles in ${coverage.unmappedGroups.length} groups have no dedicated mesh (${unmappedGroupIds}): ` +
    'the 3D model has no mesh for them — they are not highlighted in 3D and are not part of the bundle list in this tab.'
  );
})();

/** EN-подписи систем каталога (RU — `anatomySystemRu` из open-anatomy-map). */
const ANATOMY_SYSTEM_LABELS_EN: Readonly<Record<string, string>> = {
  skin: 'Skin',
  skeleton: 'Skeleton',
  muscles: 'Muscles',
  organs: 'Organs',
  vessels: 'Vessels',
  nerves: 'Nerves',
  joints: 'Joints (catalog anchors)',
};

const OPEN_ANATOMY_ATTRIBUTION_EN = '3D anatomical model (local assets, offline)';
const OPEN_ANATOMY_DISCLAIMER_EN =
  'Anatomical reference; not a diagnosis or medical recommendation. The model is for education and visualization.';

function anatomyLabelEn(key: string): string {
  return anatomyStructure(key)?.label ?? key;
}

function anatomySystemEn(system: string): string {
  if (Object.prototype.hasOwnProperty.call(ANATOMY_SYSTEM_LABELS_EN, system)) return ANATOMY_SYSTEM_LABELS_EN[system];
  return system;
}

const LIVE_COVERAGE_RU =
  `Live rig: ${HMR_COVERAGE.engineGroupsMapped}/${HMR_COVERAGE.engineGroupsTotal} групп движка, ` +
  `${HMR_COVERAGE.bundlesMapped}/${HMR_COVERAGE.bundlesTotal} пучков; без меша в HMR: ` +
  `${HMR_COVERAGE.unmappedBundleIds.join(', ')}.`;
const LIVE_COVERAGE_EN =
  `Live rig: ${HMR_COVERAGE.engineGroupsMapped}/${HMR_COVERAGE.engineGroupsTotal} engine groups, ` +
  `${HMR_COVERAGE.bundlesMapped}/${HMR_COVERAGE.bundlesTotal} bundles; no mesh in HMR: ` +
  `${HMR_COVERAGE.unmappedBundleIds.join(', ')}.`;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export const BiomechanicsAnatomyPanel: React.FC<BiomechanicsAnatomyPanelProps> = (props) => {
  const { active = true, initialSex = 'male' } = props;
  const { locale, L } = useBiomechT();

  const [mode, setMode] = useState<AnatomyMode>('hq');
  const [sex, setSex] = useState<AnatomySex>(initialSex === 'female' ? 'female' : 'male');

  // ── HQ-режим (прежнее состояние) ──
  const [layers, setLayers] = useState<Record<LayerId, boolean>>({
    skin: true,
    skeleton: true,
    muscles: true,
    organs: false,
    vessels: false,
    nerves: false,
  });
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [readyInfo, setReadyInfo] = useState<OpenAnatomyReadyInfo | null>(null);
  const [unavailableReason, setUnavailableReason] = useState<string | null>(null);

  // ── Live rig режим ──
  const [liveLayers, setLiveLayers] = useState<Record<LiveLayerId, boolean>>({
    muscles: true,
    bones: true,
    connective: false,
    shell: false,
  });
  const [liveGroupId, setLiveGroupId] = useState<string | null>(null);
  const [livePick, setLivePick] = useState<LiveAnatomyPickInfo | null>(null);
  const [liveClip, setLiveClip] = useState<string | null>(null);
  const [clipMenuOpen, setClipMenuOpen] = useState(false);
  const [livePlaying, setLivePlaying] = useState(false);
  const [liveTimePct, setLiveTimePct] = useState(0);
  const [liveReady, setLiveReady] = useState<LiveAnatomyReadyInfo | null>(null);
  const [liveUnavailable, setLiveUnavailable] = useState<string | null>(null);
  // «Поза по движению»: ретаргет FULL_BODY-спеки на живой риг HMR (приоритетнее клипа/rest).
  const [poseOn, setPoseOn] = useState(false);
  const [poseSpecSlug, setPoseSpecSlug] = useState<string>(DEFAULT_LIVE_POSE_SPEC_SLUG);
  const [posePhase, setPosePhase] = useState(0);
  const [specMenuOpen, setSpecMenuOpen] = useState(false);

  // ── Общие камера/ракурс ──
  const [view, setView] = useState<OpenAnatomyView>('oblique');
  const [zoom, setZoom] = useState(1);
  const [fitNonce, setFitNonce] = useState(0);

  const selectedStructure = useMemo(() => anatomyStructure(selectedKey), [selectedKey]);
  const selectedGroups = useMemo(() => (selectedKey ? groupIdsForAnatomyKey(selectedKey) : []), [selectedKey]);
  const selectedRepresentative = useMemo(
    () => (selectedKey ? representativeBundleIdForAnatomyKey(selectedKey) : null),
    [selectedKey],
  );
  const selectedBundles = useMemo(() => (selectedKey ? bundleIdsForAnatomyKey(selectedKey) : []), [selectedKey]);

  const liveSelectedGroupStructures = useMemo(
    () => (liveGroupId ? hmrStructuresForEngineGroup(liveGroupId) : []),
    [liveGroupId],
  );
  const liveSelectedGroupCells = useMemo(() => (liveGroupId ? hmrCellsForEngineGroup(liveGroupId) : []), [liveGroupId]);
  const liveSelectedGroupBundles = useMemo(
    () => (liveGroupId ? (BUNDLES_BY_GROUP[liveGroupId] ?? []) : []),
    [liveGroupId],
  );
  const livePickBundles = useMemo(() => (livePick ? bundleIdsForCell(livePick.cell) : []), [livePick]);

  const livePoseSpec = useMemo(
    () => LIVE_POSE_SPECS.find((entry) => entry.slug === poseSpecSlug) ?? LIVE_POSE_SPECS[0],
    [poseSpecSlug],
  );
  const livePoseAnthropometry = useMemo(
    () => normalizeAnthropometry(props.anthropometry ?? null),
    [props.anthropometry],
  );
  const externalPose = useMemo(
    () =>
      poseOn && livePoseSpec ? retargetHmrForMotionSpec(livePoseSpec.spec, posePhase, livePoseAnthropometry) : null,
    [poseOn, livePoseSpec, posePhase, livePoseAnthropometry],
  );

  const toggleLayer = (id: LayerId) => setLayers((prev) => ({ ...prev, [id]: !prev[id] }));
  const toggleLiveLayer = (id: LiveLayerId) => setLiveLayers((prev) => ({ ...prev, [id]: !prev[id] }));
  const chooseSex = (next: AnatomySex) => {
    if (next === sex) return;
    setSex(next);
    setReadyInfo(null);
    setUnavailableReason(null);
    setLiveReady(null);
    setLiveUnavailable(null);
  };
  const zoomIn = () => setZoom((z) => Math.min(2.2, round2(z + 0.2)));
  const zoomOut = () => setZoom((z) => Math.max(1, round2(z - 0.2)));
  const resetView = () => {
    setView('oblique');
    setZoom(1);
    setFitNonce((n) => n + 1);
  };
  const chooseLiveGroup = (groupId: string | null) => {
    setLiveGroupId(groupId);
    setLivePick(null);
  };
  const chooseClip = (clip: string | null) => {
    setClipMenuOpen(false);
    setLiveClip(clip);
    setLiveTimePct(0);
    if (clip === null) setLivePlaying(false);
    // Выбор клипа/«Покой» при активной «Позе по движению» выключает позу (клип снова главный).
    setPoseOn(false);
  };
  const choosePoseSpec = (slug: string) => {
    setSpecMenuOpen(false);
    setPoseSpecSlug(slug);
  };

  const clipLabel = (clip: string | null): string => {
    if (!clip) return L('Покой (rest)', 'Rest');
    const meta = LIVE_CLIP_LABELS[clip];
    return meta ? `${locale === 'en' ? meta.en : meta.ru} · ${clip}` : clip;
  };
  const groupLabel = (groupId: string): string => {
    const meta = LIVE_ENGINE_GROUP_LABELS[groupId];
    if (!meta) return groupId;
    return locale === 'en' ? meta.en : meta.ru;
  };
  const anatomyLabel = (key: string): string => (locale === 'en' ? anatomyLabelEn(key) : anatomyLabelRu(key));

  const rootClass = props.className ? `an-panel ${props.className}` : 'an-panel';
  const visibleLayerCount = LAYER_DEFS.filter((d) => layers[d.id]).length;
  const visibleLiveLayerCount = LIVE_LAYER_DEFS.filter((d) => liveLayers[d.id]).length;
  const liveReasonText = liveUnavailable
    ? LIVE_ANATOMY_CHROME_TEXT[locale === 'en' ? 'en' : 'ru'].reason(liveUnavailable)
    : '';
  // Причина недоступности 3D приходит из вьюера по-русски: в EN переводим известные причины
  // (OPEN_ANATOMY_CHROME_TEXT), в RU возвращаем строку как есть (байт-в-байт).
  const unavailableReasonText = unavailableReason
    ? OPEN_ANATOMY_CHROME_TEXT[locale === 'en' ? 'en' : 'ru'].reason(unavailableReason)
    : '';

  const viewTools = (
    <div className="an-scene-tools" role="group" aria-label={L('Ракурс и масштаб 3D-сцены', '3D scene view and zoom')}>
      {VIEW_BUTTONS.map((vb) => (
        <button
          key={vb.id}
          type="button"
          data-testid={`anatomy-view-${vb.id}`}
          aria-pressed={view === vb.id}
          className={view === vb.id ? 'an-tool-btn an-tool-btn--on' : 'an-tool-btn'}
          onClick={() => setView(vb.id)}
        >
          {locale === 'en' ? vb.labelEn : vb.label}
        </button>
      ))}
      <button
        type="button"
        className="an-tool-btn an-tool-btn--icon"
        data-testid="anatomy-zoom-in"
        aria-label={L('Приблизить 3D-сцену', 'Zoom in 3D scene')}
        onClick={zoomIn}
      >
        +
      </button>
      <button
        type="button"
        className="an-tool-btn an-tool-btn--icon"
        data-testid="anatomy-zoom-out"
        aria-label={L('Отдалить 3D-сцену', 'Zoom out 3D scene')}
        onClick={zoomOut}
      >
        −
      </button>
      <button
        type="button"
        className="an-tool-btn"
        data-testid="anatomy-view-reset"
        aria-label={L('Сбросить ракурс и масштаб 3D-сцены', 'Reset 3D scene view and zoom')}
        onClick={resetView}
      >
        {L('Сброс', 'Reset')}
      </button>
    </div>
  );

  return (
    <section
      className={rootClass}
      data-testid="biomech-anatomy-panel"
      data-anatomy-mode={mode}
      aria-label={L(
        'Анатомия · 3D (анатомическая справка, не диагноз)',
        'Anatomy · 3D (anatomical reference, not a diagnosis)',
      )}
    >
      <header className="an-head">
        <div className="an-head-main">
          <div className="an-crumbs">
            <span className="an-crumb-icon" aria-hidden="true">
              🫀
            </span>
            <span className="an-crumb">{L('АНАТОМИЯ · 3D', 'ANATOMY · 3D')}</span>
            <span className="an-sep" aria-hidden="true">
              /
            </span>
            <h2 className="an-title">{L('3D-анатомия', '3D anatomy')}</h2>
          </div>
          <p className="an-sub">
            {mode === 'hq'
              ? L(
                  `Качественная анатомическая 3D-модель: ${OPEN_ANATOMY_STATS.structures} структур · ${OPEN_ANATOMY_STATS.muscles} групп мышц · скелет/органы/сосуды/нервы · локальный GLB (офлайн, без CDN)`,
                  `Qualitative 3D anatomical model: ${OPEN_ANATOMY_STATS.structures} structures · ${OPEN_ANATOMY_STATS.muscles} muscle groups · skeleton/organs/vessels/nerves · local GLB (offline, no CDN)`,
                )
              : L(
                  `Живой риг human-muscle-rig v${HMR_VERSION}: LBS-скиннинг · ${HMR_JOINT_COUNT} суставов · 4 слоя · ${HMR_CLIPS.length} анимаций · палитра ${HMR_PALETTE.cells} ячеек · локальный GLB (офлайн, без CDN)`,
                  `Live human-muscle-rig v${HMR_VERSION} rig: LBS skinning · ${HMR_JOINT_COUNT} joints · 4 layers · ${HMR_CLIPS.length} animations · ${HMR_PALETTE.cells}-cell palette · local GLB (offline, no CDN)`,
                )}
          </p>
        </div>
        <div className="an-chips" aria-label={L('Параметры модели', 'Model parameters')}>
          {mode === 'hq' ? (
            <>
              <span className="an-chip">{L('статичная поза', 'static pose')}</span>
              <span className="an-chip an-chip--green">
                {L('слоёв', 'layers')}: {visibleLayerCount}/6
              </span>
            </>
          ) : (
            <>
              <span className="an-chip an-chip--cyan">
                {L(`LBS-риг · ${HMR_CLIPS.length} клипов`, `LBS rig · ${HMR_CLIPS.length} clips`)}
              </span>
              <span className="an-chip an-chip--green">
                {L('слоёв', 'layers')}: {visibleLiveLayerCount}/4
              </span>
            </>
          )}
        </div>
      </header>

      <div className="an-controls">
        <div
          className="an-toggle-group an-toggle-group--wide"
          role="group"
          aria-label={L('Режим 3D-анатомии', '3D anatomy mode')}
        >
          <span className="an-group-label">{L('Режим', 'Mode')}</span>
          <div className="an-toggle-row">
            <button
              type="button"
              data-testid="anatomy-mode-hq"
              aria-pressed={mode === 'hq'}
              className={mode === 'hq' ? 'an-seg-btn an-mode-btn an-seg-btn--on' : 'an-seg-btn an-mode-btn'}
              onClick={() => setMode('hq')}
            >
              {L('HQ-анатомия · 147 структур', 'HQ anatomy · 147 structures')}
            </button>
            <button
              type="button"
              data-testid="anatomy-mode-live"
              aria-pressed={mode === 'live'}
              className={mode === 'live' ? 'an-seg-btn an-mode-btn an-seg-btn--on' : 'an-seg-btn an-mode-btn'}
              onClick={() => setMode('live')}
            >
              {L('Live rig · LBS', 'Live rig · LBS')}
            </button>
          </div>
        </div>
        <div className="an-toggle-group" role="group" aria-label={L('Пол модели', 'Model sex')}>
          <span className="an-group-label">{L('Пол', 'Sex')}</span>
          <div className="an-toggle-row">
            <button
              type="button"
              data-testid="anatomy-sex-male"
              aria-pressed={sex === 'male'}
              className={sex === 'male' ? 'an-seg-btn an-seg-btn--on' : 'an-seg-btn'}
              onClick={() => chooseSex('male')}
            >
              {L('Мужская', 'Male')}
            </button>
            <button
              type="button"
              data-testid="anatomy-sex-female"
              aria-pressed={sex === 'female'}
              className={sex === 'female' ? 'an-seg-btn an-seg-btn--on' : 'an-seg-btn'}
              onClick={() => chooseSex('female')}
            >
              {L('Женская', 'Female')}
            </button>
          </div>
        </div>
        {mode === 'hq' ? (
          <div
            className="an-toggle-group an-toggle-group--wide"
            role="group"
            aria-label={L('Слои анатомии', 'Anatomy layers')}
          >
            <span className="an-group-label">{L('Слои', 'Layers')}</span>
            <div className="an-toggle-row">
              {LAYER_DEFS.map((layer) => {
                const on = layers[layer.id];
                return (
                  <button
                    key={layer.id}
                    type="button"
                    data-testid={`anatomy-layer-${layer.id}`}
                    aria-pressed={on}
                    title={locale === 'en' ? layer.hintEn : layer.hint}
                    className={on ? 'an-layer-btn an-layer-btn--on' : 'an-layer-btn'}
                    onClick={() => toggleLayer(layer.id)}
                  >
                    <span className={`an-swatch an-swatch--${layer.id}`} aria-hidden="true" />
                    {locale === 'en' ? layer.labelEn : layer.label}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div
            className="an-toggle-group an-toggle-group--wide"
            role="group"
            aria-label={L('Слои живого рига', 'Live rig layers')}
          >
            <span className="an-group-label">{L('Слои рига', 'Rig layers')}</span>
            <div className="an-toggle-row">
              {LIVE_LAYER_DEFS.map((layer) => {
                const on = liveLayers[layer.id];
                return (
                  <button
                    key={layer.id}
                    type="button"
                    data-testid={`live-anatomy-layer-${layer.id}`}
                    aria-pressed={on}
                    title={locale === 'en' ? layer.hintEn : layer.hint}
                    className={on ? 'an-layer-btn an-live-btn an-layer-btn--on' : 'an-layer-btn an-live-btn'}
                    onClick={() => toggleLiveLayer(layer.id)}
                  >
                    <span className={`an-swatch an-swatch--${layer.id}`} aria-hidden="true" />
                    {locale === 'en' ? layer.labelEn : layer.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {mode === 'hq' ? (
        <div className="an-grid">
          <div className="an-scene-card">
            <div className="an-scene-head">
              <div>
                <div className="an-kicker">
                  {L(
                    '3D-сцена · полный рост · анатомическая поза (статична)',
                    '3D scene · full body · static anatomical pose',
                  )}
                </div>
                <div className="an-scene-meta">
                  {sex === 'female' ? L('Женская модель', 'Female model') : L('Мужская модель', 'Male model')} ·{' '}
                  {L(
                    'клик по мышце — выбор · орбита/зум мышью или кнопками',
                    'click a muscle to select · orbit/zoom with mouse or buttons',
                  )}
                </div>
              </div>
              {viewTools}
            </div>

            <div className="an-scene-wrap" data-testid="anatomy-scene">
              {/* key={sex}: смена пола пересоздаёт сцену — сбрасывает stale-статус и грузит новый GLB. */}
              <BiomechanicsOpenAnatomy3D
                key={sex}
                className="an-oa"
                sex={sex}
                selectedAnatomyKey={selectedKey}
                showSkin={layers.skin}
                showSkeleton={layers.skeleton}
                showMuscles={layers.muscles}
                showOrgans={layers.organs}
                showVessels={layers.vessels}
                showNerves={layers.nerves}
                showHeatmap={false}
                showLabels
                showCom={false}
                showGrid
                view={view}
                zoom={zoom}
                fitNonce={fitNonce}
                active={active}
                locale={locale === 'en' ? 'en' : 'ru'}
                onPickAnatomyKey={(key) => setSelectedKey(key)}
                onUnavailable={(reason) => setUnavailableReason(reason)}
                onReady={(info) => {
                  setReadyInfo(info);
                  setUnavailableReason(null);
                }}
              />
            </div>

            <div className="an-scene-foot">
              <span data-testid="anatomy-model-info">
                {unavailableReason
                  ? L('3D-модель недоступна в этой среде', '3D model is unavailable in this environment')
                  : readyInfo
                    ? L(
                        `Модель: ${readyInfo.meshes} мешей · ${Math.round(readyInfo.tris / 1000)} тыс. треугольников`,
                        `Model: ${readyInfo.meshes} meshes · ${Math.round(readyInfo.tris / 1000)}k triangles`,
                      )
                    : L('Модель загружается…', 'Model is loading…')}
              </span>
              {unavailableReason && (
                <span className="an-warn" role="status">
                  {L(
                    `3D недоступна: ${unavailableReasonText}. Анатомическая справка остаётся в списке и карточке; модель не подменяется примитивами.`,
                    `3D is unavailable: ${unavailableReasonText}. The anatomical reference remains in the list and card; the model is not replaced by primitives.`,
                  )}
                </span>
              )}
            </div>
          </div>

          <aside
            className="an-side"
            aria-label={L('Мышцы и карточка выбранной мышцы', 'Muscles and selected muscle card')}
          >
            <div className="an-card" data-testid="anatomy-selected-card">
              <div className="an-card-kicker">{L('Выбранная мышца', 'Selected muscle')}</div>
              {selectedStructure ? (
                <>
                  <div className="an-selected-name" data-testid="anatomy-selected-name">
                    {anatomyLabel(selectedKey ?? '')}
                  </div>
                  <div className="an-selected-key">{selectedKey}</div>
                  <dl className="an-kv">
                    <div>
                      <dt>{L('Система', 'System')}</dt>
                      <dd>
                        {locale === 'en'
                          ? anatomySystemEn(selectedStructure.system)
                          : anatomySystemRu(selectedStructure.system)}
                      </dd>
                    </div>
                    <div>
                      <dt>{L('Категория', 'Category')}</dt>
                      <dd>
                        {locale === 'en' ? selectedStructure.category : anatomyCategoryRu(selectedStructure.category)}
                      </dd>
                    </div>
                    <div>
                      <dt>{L('Группы движка', 'Engine groups')}</dt>
                      <dd>
                        {selectedGroups.length > 0
                          ? selectedGroups.join(', ')
                          : L(
                              'нет отдельной группы в каталоге 107 пучков',
                              'no dedicated group in the 107-bundle catalog',
                            )}
                      </dd>
                    </div>
                    <div>
                      <dt>{L('Представитель-пучок', 'Representative bundle')}</dt>
                      <dd>{selectedRepresentative ?? '—'}</dd>
                    </div>
                  </dl>
                  <div className="an-bundles">
                    <div className="an-bundles-head">
                      {L('Пучки движка', 'Engine bundles')} ({selectedBundles.length})
                    </div>
                    <span className="an-bundles-list" data-testid="anatomy-selected-bundles">
                      {selectedBundles.length > 0 ? selectedBundles.join(', ') : L('нет', 'none')}
                    </span>
                  </div>
                  <p className="an-note">{L(OPEN_ANATOMY_DISCLAIMER_RU, OPEN_ANATOMY_DISCLAIMER_EN)}</p>
                </>
              ) : (
                <>
                  <div className="an-selected-empty">
                    {L(
                      'Выберите мышцу в списке или кликните по ней в 3D-сцене — подсветится amber, карточка покажет русское название, систему и key.',
                      'Choose a muscle in the list or click it in the 3D scene — it is highlighted amber and the card shows its label, system and key.',
                    )}
                  </div>
                  <p className="an-note">
                    {L(
                      'Анатомическая справка; не диагноз и не медицинская рекомендация.',
                      'Anatomical reference; not a diagnosis or medical recommendation.',
                    )}
                  </p>
                </>
              )}
            </div>

            <div className="an-card an-list-card">
              <div className="an-list-head">
                <div>
                  <div className="an-card-kicker">
                    {L('Мышцы', 'Muscles')} · {ANATOMY_MUSCLE_KEYS.length} {L('групп', 'groups')}
                  </div>
                  <div className="an-list-sub">
                    {L('русские подписи · key каталога', 'Catalog labels · catalog key')}
                  </div>
                </div>
                <button
                  type="button"
                  className="an-mini-btn"
                  data-testid="anatomy-clear-selection"
                  aria-pressed={selectedKey === null}
                  disabled={selectedKey === null}
                  onClick={() => setSelectedKey(null)}
                >
                  {L('Снять выбор', 'Clear')}
                </button>
              </div>
              <div
                className="an-list"
                role="group"
                aria-label={L('Мышцы 3D-анатомии (русские подписи)', '3D anatomy muscles (catalog labels)')}
              >
                {ANATOMY_MUSCLE_KEYS.map((key) => {
                  const on = selectedKey === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      data-testid={`anatomy-muscle-${key}`}
                      aria-pressed={on}
                      className={on ? 'an-muscle-btn an-muscle-btn--on' : 'an-muscle-btn'}
                      onClick={() => setSelectedKey(key)}
                    >
                      <span className="an-muscle-name">{anatomyLabel(key)}</span>
                      <span className="an-muscle-key">{key}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>
        </div>
      ) : (
        <div className="an-live" data-testid="biomech-anatomy-live">
          <div className="an-grid">
            <div className="an-scene-card">
              <div className="an-scene-head">
                <div>
                  <div className="an-kicker">
                    {L('3D-сцена · живой риг · анимации GLB', '3D scene · live rig · GLB animations')}
                  </div>
                  <div className="an-scene-meta">
                    {sex === 'female' ? L('Женская модель', 'Female model') : L('Мужская модель', 'Male model')} ·{' '}
                    {L(
                      'клик по мышце — выбор структуры · орбита/зум мышью или кнопками',
                      'click a muscle to pick a structure · orbit/zoom with mouse or buttons',
                    )}
                  </div>
                </div>
                {viewTools}
              </div>

              <div className="an-live-bar">
                <div className="an-live-field">
                  <span className="an-group-label" id="live-clip-label">
                    {L('Анимация', 'Animation')}
                  </span>
                  <div className="an-combo">
                    <button
                      type="button"
                      data-testid="live-anatomy-clip-select"
                      className="an-live-btn an-clip-trigger"
                      role="combobox"
                      aria-haspopup="listbox"
                      aria-expanded={clipMenuOpen}
                      aria-controls="live-anatomy-clip-listbox"
                      aria-labelledby="live-clip-label"
                      aria-label={L('Выбор анимации', 'Choose animation')}
                      onClick={() => setClipMenuOpen((v) => !v)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') setClipMenuOpen(false);
                      }}
                    >
                      <span className="an-clip-value">{clipLabel(liveClip)}</span>
                      <span className="an-clip-caret" aria-hidden="true">
                        ▾
                      </span>
                    </button>
                    {clipMenuOpen && (
                      <div
                        className="an-clip-pop"
                        id="live-anatomy-clip-listbox"
                        role="listbox"
                        aria-label={L('Анимация', 'Animation')}
                        data-testid="live-anatomy-clip-listbox"
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setClipMenuOpen(false);
                        }}
                      >
                        <button
                          type="button"
                          role="option"
                          aria-selected={liveClip === null}
                          data-testid="live-anatomy-clip-rest"
                          className={liveClip === null ? 'an-clip-option an-clip-option--on' : 'an-clip-option'}
                          onClick={() => chooseClip(null)}
                        >
                          {L('Покой (rest)', 'Rest')}
                        </button>
                        {HMR_CLIPS.map((name) => {
                          const on = liveClip === name;
                          const meta = LIVE_CLIP_LABELS[name];
                          return (
                            <button
                              key={name}
                              type="button"
                              role="option"
                              aria-selected={on}
                              data-testid={`live-anatomy-clip-${name}`}
                              className={on ? 'an-clip-option an-clip-option--on' : 'an-clip-option'}
                              onClick={() => chooseClip(name)}
                            >
                              {meta ? `${locale === 'en' ? meta.en : meta.ru} · ${name}` : name}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="an-live-btn an-play-btn"
                  data-testid="live-anatomy-play"
                  aria-pressed={livePlaying}
                  aria-label={
                    livePlaying ? L('Пауза анимации', 'Pause animation') : L('Воспроизвести анимацию', 'Play animation')
                  }
                  disabled={liveClip === null}
                  onClick={() => setLivePlaying((p) => !p)}
                >
                  {livePlaying ? L('⏸ Пауза', '⏸ Pause') : L('▶ Воспроизвести', '▶ Play')}
                </button>
                <label className="an-live-field an-timeline-field">
                  <span className="an-group-label">{L('Таймлайн', 'Timeline')}</span>
                  <input
                    type="range"
                    className="an-range"
                    data-testid="live-anatomy-timeline"
                    min={0}
                    max={100}
                    step={1}
                    value={liveTimePct}
                    disabled={liveClip === null}
                    aria-label={L('Таймлайн анимации, %', 'Animation timeline, %')}
                    onChange={(e) => setLiveTimePct(Number(e.target.value))}
                  />
                  <span className="an-timeline-val">{liveTimePct}%</span>
                </label>
              </div>

              <div
                className="an-pose-panel"
                data-testid="live-anatomy-pose-controls"
                data-pose-on={poseOn ? 'true' : 'false'}
                data-pose-spec={poseSpecSlug}
                data-pose-phase={posePhase}
                role="group"
                aria-label={L('Поза по движению (ретаргет на живой риг)', 'Motion pose (retarget to live rig)')}
              >
                <div className="an-pose-row">
                  <button
                    type="button"
                    className="an-live-btn an-pose-toggle"
                    data-testid="live-anatomy-pose-toggle"
                    aria-pressed={poseOn}
                    onClick={() => setPoseOn((v) => !v)}
                  >
                    {L('Поза по движению', 'Motion pose')}
                  </button>
                  <div className="an-live-field an-pose-field">
                    <span className="an-group-label" id="live-pose-spec-label">
                      {L('Движение', 'Motion')}
                    </span>
                    <div className="an-combo">
                      <button
                        type="button"
                        className="an-live-btn an-clip-trigger an-pose-spec-trigger"
                        data-testid="live-anatomy-spec-select"
                        role="combobox"
                        aria-haspopup="listbox"
                        aria-expanded={specMenuOpen}
                        aria-controls="live-anatomy-spec-listbox"
                        aria-labelledby="live-pose-spec-label"
                        aria-label={L('Выбор движения для позы', 'Choose motion for pose')}
                        onClick={() => setSpecMenuOpen((v) => !v)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setSpecMenuOpen(false);
                        }}
                      >
                        <span className="an-clip-value">
                          {locale === 'en' ? livePoseSpec.titleEn : livePoseSpec.titleRu}
                        </span>
                        <span className="an-clip-caret" aria-hidden="true">
                          ▾
                        </span>
                      </button>
                      {specMenuOpen && (
                        <div
                          className="an-clip-pop an-pose-pop"
                          id="live-anatomy-spec-listbox"
                          role="listbox"
                          aria-label={L('Движение для позы', 'Motion for pose')}
                          data-testid="live-anatomy-spec-listbox"
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') setSpecMenuOpen(false);
                          }}
                        >
                          {LIVE_POSE_SPECS.map((entry) => {
                            const on = entry.slug === poseSpecSlug;
                            return (
                              <button
                                key={entry.slug}
                                type="button"
                                role="option"
                                aria-selected={on}
                                data-testid={`live-anatomy-spec-option-${entry.slug}`}
                                className={on ? 'an-clip-option an-clip-option--on' : 'an-clip-option'}
                                onClick={() => choosePoseSpec(entry.slug)}
                              >
                                {locale === 'en' ? entry.titleEn : entry.titleRu}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                  <label className="an-live-field an-timeline-field an-pose-phase-field">
                    <span className="an-group-label">{L('Фаза', 'Phase')}</span>
                    <input
                      type="range"
                      className="an-range"
                      data-testid="live-anatomy-pose-phase"
                      min={0}
                      max={100}
                      step={1}
                      value={posePhase}
                      disabled={!poseOn}
                      aria-label={L('Фаза движения для позы, %', 'Motion phase for pose, %')}
                      onChange={(e) => setPosePhase(Number(e.target.value))}
                    />
                    <span className="an-timeline-val">{posePhase}%</span>
                  </label>
                  <button
                    type="button"
                    className="an-live-btn an-pose-reset"
                    data-testid="live-anatomy-pose-reset"
                    disabled={!poseOn}
                    onClick={() => setPoseOn(false)}
                  >
                    {L('Сбросить позу', 'Reset pose')}
                  </button>
                </div>
                <p className="an-pose-note" data-testid="live-anatomy-pose-note">
                  {L(HMR_RETARGET_NOTE_RU, HMR_RETARGET_NOTE_EN)}
                </p>
              </div>

              <div className="an-scene-wrap" data-testid="live-anatomy-scene">
                {/* key={sex}: смена пола пересоздаёт сцену — грузит соответствующий GLB (male/female). */}
                <BiomechanicsLiveAnatomy3D
                  key={sex}
                  className="an-hmr"
                  sex={sex}
                  active={active}
                  selectedGroupId={liveGroupId}
                  showMuscles={liveLayers.muscles}
                  showBones={liveLayers.bones}
                  showConnective={liveLayers.connective}
                  showShell={liveLayers.shell}
                  clip={liveClip}
                  playing={livePlaying}
                  clipTimePct={liveTimePct}
                  externalPose={externalPose}
                  view={view}
                  zoom={zoom}
                  fitNonce={fitNonce}
                  locale={locale === 'en' ? 'en' : 'ru'}
                  onPickStructure={(info) => {
                    setLivePick(info);
                    setLiveGroupId(info.engineGroupIds.length > 0 ? info.engineGroupIds[0] : null);
                  }}
                  onReady={(info) => {
                    setLiveReady(info);
                    setLiveUnavailable(null);
                  }}
                  onUnavailable={(reason) => setLiveUnavailable(reason)}
                />
              </div>

              <div className="an-scene-foot">
                <span data-testid="live-anatomy-status" role="status">
                  {liveUnavailable
                    ? `${L('Live rig недоступен: ', 'Live rig unavailable: ')}${liveReasonText}. ${L(
                        'Анатомическая справка остаётся в списке групп и карточке; модель не подменяется примитивами.',
                        'Anatomical reference remains in the group list and card; the model is not replaced by primitives.',
                      )}`
                    : liveReady
                      ? L(
                          `Live rig: ${liveReady.clips} клипов · ${liveReady.joints} суставов · ${liveReady.triangles} треуг. · слоёв: ${liveReady.layers}/4`,
                          `Live rig: ${liveReady.clips} clips · ${liveReady.joints} joints · ${liveReady.triangles} tris · layers: ${liveReady.layers}/4`,
                        )
                      : L('Загрузка живого рига…', 'Loading the live rig…')}
                </span>
              </div>
            </div>

            <aside
              className="an-side"
              aria-label={L(
                'Группы движка и карточка выбранной структуры',
                'Engine groups and selected structure card',
              )}
            >
              <div className="an-card" data-testid="live-anatomy-selected">
                {livePick ? (
                  <>
                    <div className="an-card-kicker">
                      {L('Выбранная структура · клик по 3D', 'Selected structure · 3D pick')}
                    </div>
                    <div className="an-selected-name" data-testid="live-anatomy-selected-name">
                      {livePick.nameEn}
                    </div>
                    <div className="an-selected-key">
                      {livePick.structureId} · cell {livePick.cell} · {livePick.groupId}
                    </div>
                    <dl className="an-kv">
                      <div>
                        <dt>{L('Группы движка', 'Engine groups')}</dt>
                        <dd>
                          {livePick.engineGroupIds.length > 0
                            ? livePick.engineGroupIds.join(', ')
                            : L('нет группы движка', 'no engine group')}
                        </dd>
                      </div>
                      <div>
                        <dt>{L('Пучки движка', 'Engine bundles')}</dt>
                        <dd data-testid="live-anatomy-selected-bundles">
                          {livePickBundles.length > 0 ? livePickBundles.join(', ') : L('нет', 'none')}
                        </dd>
                      </div>
                      <div>
                        <dt>{L('Подсветка', 'Highlight')}</dt>
                        <dd>
                          {liveGroupId && livePick.engineGroupIds.includes(liveGroupId)
                            ? L('amber — выбранная группа', 'amber — selected group')
                            : L('нет (структура вне выбранной группы)', 'none (structure outside the selected group)')}
                        </dd>
                      </div>
                    </dl>
                    <p className="an-note">
                      {L(
                        'Анатомическая справка; не диагноз и не медицинская рекомендация.',
                        'Anatomical reference; not a diagnosis or medical recommendation.',
                      )}
                    </p>
                  </>
                ) : liveGroupId ? (
                  <>
                    <div className="an-card-kicker">{L('Выбранная группа движка', 'Selected engine group')}</div>
                    <div className="an-selected-name" data-testid="live-anatomy-selected-name">
                      {groupLabel(liveGroupId)}
                    </div>
                    <div className="an-selected-key">{liveGroupId}</div>
                    <dl className="an-kv">
                      <div>
                        <dt>{L('Структуры HMR', 'HMR structures')}</dt>
                        <dd>{liveSelectedGroupStructures.length}</dd>
                      </div>
                      <div>
                        <dt>{L('Ячейки палитры', 'Palette cells')}</dt>
                        <dd>{liveSelectedGroupCells.length}</dd>
                      </div>
                      <div>
                        <dt>{L('Подсветка', 'Highlight')}</dt>
                        <dd>{L('amber (палитровые ячейки, слой мышц)', 'amber (palette cells, muscles layer)')}</dd>
                      </div>
                    </dl>
                    <div className="an-bundles">
                      <div className="an-bundles-head">
                        {L('Структуры HMR', 'HMR structures')} ({liveSelectedGroupStructures.length})
                      </div>
                      <span className="an-bundles-list" data-testid="live-anatomy-selected-structures">
                        {liveSelectedGroupStructures.length > 0
                          ? liveSelectedGroupStructures.map((s) => s.nameEn).join(', ')
                          : L('нет', 'none')}
                      </span>
                    </div>
                    <div className="an-bundles">
                      <div className="an-bundles-head">
                        {L('Пучки движка', 'Engine bundles')} ({liveSelectedGroupBundles.length})
                      </div>
                      <span className="an-bundles-list" data-testid="live-anatomy-selected-group-bundles">
                        {liveSelectedGroupBundles.length > 0
                          ? liveSelectedGroupBundles
                              .map((b) =>
                                Object.prototype.hasOwnProperty.call(HMR_BUNDLE_CELLS, b)
                                  ? b
                                  : `${b} (${L('нет меша', 'no mesh')})`,
                              )
                              .join(', ')
                          : L('нет', 'none')}
                      </span>
                    </div>
                    <p className="an-note">
                      {L(
                        'Анатомическая справка; не диагноз и не медицинская рекомендация.',
                        'Anatomical reference; not a diagnosis or medical recommendation.',
                      )}
                    </p>
                  </>
                ) : (
                  <>
                    <div className="an-card-kicker">{L('Выбранная структура', 'Selected structure')}</div>
                    <div className="an-selected-empty">
                      {L(
                        'Выберите группу движка в списке или кликните по мышце в 3D-сцене — группа подсветится amber, карточка покажет структуры HMR, группы движка и пучки.',
                        'Choose an engine group in the list or click a muscle in the 3D scene — the group is highlighted amber and the card shows HMR structures, engine groups and bundles.',
                      )}
                    </div>
                    <p className="an-note">
                      {L(
                        'Анатомическая справка; не диагноз и не медицинская рекомендация.',
                        'Anatomical reference; not a diagnosis or medical recommendation.',
                      )}
                    </p>
                  </>
                )}
              </div>

              <div className="an-card an-list-card">
                <div className="an-list-head">
                  <div>
                    <div className="an-card-kicker">
                      {L('Группы движка', 'Engine groups')} · {HMR_ENGINE_GROUP_IDS.length}
                    </div>
                    <div className="an-list-sub">
                      {HMR_COVERAGE.engineGroupsMapped}/{HMR_COVERAGE.engineGroupsTotal} {L('групп', 'groups')} ·{' '}
                      {HMR_COVERAGE.bundlesMapped}/{HMR_COVERAGE.bundlesTotal}{' '}
                      {L('пучков с мешем HMR', 'bundles with an HMR mesh')}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="an-mini-btn an-live-btn"
                    data-testid="live-anatomy-clear-selection"
                    aria-pressed={liveGroupId === null && livePick === null}
                    disabled={liveGroupId === null && livePick === null}
                    onClick={() => chooseLiveGroup(null)}
                  >
                    {L('Снять выбор', 'Clear')}
                  </button>
                </div>
                <div className="an-list" role="group" aria-label={L('Группы движка (28)', 'Engine groups (28)')}>
                  {HMR_ENGINE_GROUP_IDS.map((groupId) => {
                    const on = liveGroupId === groupId;
                    return (
                      <button
                        key={groupId}
                        type="button"
                        data-testid={`live-anatomy-group-${groupId}`}
                        aria-pressed={on}
                        className={on ? 'an-muscle-btn an-muscle-btn--on' : 'an-muscle-btn'}
                        onClick={() => chooseLiveGroup(groupId)}
                      >
                        <span className="an-muscle-name">{groupLabel(groupId)}</span>
                        <span className="an-muscle-key">{groupId}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </aside>
          </div>

          <footer className="an-foot">
            <p className="an-attr" data-testid="live-anatomy-coverage">
              {L(LIVE_COVERAGE_RU, LIVE_COVERAGE_EN)}
            </p>
            <p className="an-attr" data-testid="live-anatomy-attribution">
              {HMR_ATTRIBUTION}
            </p>
            <p className="an-attr" data-testid="live-anatomy-disclaimer">
              {L(
                'Анатомическая справка; не диагноз и не медицинская рекомендация.',
                'Anatomical reference; not a diagnosis or medical recommendation.',
              )}
            </p>
          </footer>
        </div>
      )}

      {mode === 'hq' && (
        <footer className="an-foot">
          <p className="an-attr" data-testid="anatomy-attribution">
            {L(
              `${OPEN_ANATOMY_ATTRIBUTION_RU}. ${OPEN_ANATOMY_DISCLAIMER_RU} Модель не для диагностики и клинических решений.`,
              `${OPEN_ANATOMY_ATTRIBUTION_EN}. ${OPEN_ANATOMY_DISCLAIMER_EN} The model is not for diagnostics or clinical decisions.`,
            )}
          </p>
          <p className="an-attr" data-testid="anatomy-bundle-coverage">
            {L(BUNDLE_COVERAGE_TEXT_RU, BUNDLE_COVERAGE_TEXT_EN)}
          </p>
        </footer>
      )}
    </section>
  );
};

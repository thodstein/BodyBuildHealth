/**
 * BiomechanicsAnatomyPanel.tsx — вкладка «Анатомия · 3D» лаборатории биомеханики.
 *
 * Качественная анатомическая 3D-модель open-anatomy-3d (BodyParts3D / HuBMAP / MakeHuman; CC BY 4.0):
 *  - полная модель (147 структур каталога, 41 группа мышц, скелет/кожа/органы/сосуды/нервы) в тёмном
 *    blueprint-корпусе; один WebGL-контекст (монтируется только на активной секции);
 *  - переключатель «Мужская / Женская», слои (Кожа/Скелет/Мышцы/Органы/Сосуды/Нервы), ракурсы, зум, сброс;
 *  - список 41 мышцы по-русски (кнопки ≥44px, aria-pressed, прокрутка) и карточка выбранной мышцы
 *    (русское название, система, key, группы движка, представитель-пучок, пучки движка);
 *  - клик по мышце в 3D-сцене выбирает её в списке/карточке; при недоступности WebGL/GLB — честное
 *    сообщение (без примитивов вместо анатомии и без выдуманных данных);
 *  - атрибуция, покрытие 107 пучков движка (92 mapped / 15 unmapped в 4 группах) и дисклеймер
 *    «анатомическая справка; не диагноз» без внешних URL.
 */
import React, { useMemo, useState } from 'react';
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
  BiomechanicsOpenAnatomy3D,
  type OpenAnatomyReadyInfo,
  type OpenAnatomyView,
} from './BiomechanicsOpenAnatomy3D';
import './BiomechanicsAnatomyPanel.css';

export interface BiomechanicsAnatomyPanelProps {
  active?: boolean;
  initialSex?: AnatomySex;
  className?: string;
}

type LayerId = 'skin' | 'skeleton' | 'muscles' | 'organs' | 'vessels' | 'nerves';

const LAYER_DEFS: ReadonlyArray<{ id: LayerId; label: string; hint: string }> = [
  { id: 'skin', label: 'Кожа', hint: 'Тёплый полупрозрачный покров (10%)' },
  { id: 'skeleton', label: 'Скелет', hint: 'Кости: 28 структур каталога' },
  { id: 'muscles', label: 'Мышцы', hint: '41 группа мышц (анатомические меши)' },
  { id: 'organs', label: 'Органы', hint: 'Внутренние органы (по умолчанию скрыты)' },
  { id: 'vessels', label: 'Сосуды', hint: 'Артерии/вены (по умолчанию скрыты)' },
  { id: 'nerves', label: 'Нервы', hint: 'ЦНС/черепные нервы (по умолчанию скрыты)' },
];

const VIEW_BUTTONS: ReadonlyArray<{ id: OpenAnatomyView; label: string }> = [
  { id: 'oblique', label: '3/4' },
  { id: 'side', label: 'Сбоку' },
  { id: 'front', label: 'Спереди' },
];

const BUNDLE_COVERAGE_TEXT = (() => {
  const coverage = OPEN_ANATOMY_BUNDLE_COVERAGE;
  const unmappedGroupIds = coverage.unmappedGroups.map((g) => g.groupId).join(', ');
  return (
    `Покрытие пучков движка: ${coverage.mappedBundles} из ${coverage.totalBundles} на ${ANATOMY_MUSCLE_KEYS.length} группе мышц; ` +
    `${coverage.unmappedBundles} пучков в ${coverage.unmappedGroups.length} группах без отдельного меша (${unmappedGroupIds}): ` +
    'в open-anatomy-3d для них нет меша — на 3D не подсвечиваются и в список пучков этой вкладки не входят.'
  );
})();

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export const BiomechanicsAnatomyPanel: React.FC<BiomechanicsAnatomyPanelProps> = (props) => {
  const { active = true, initialSex = 'male' } = props;

  const [sex, setSex] = useState<AnatomySex>(initialSex === 'female' ? 'female' : 'male');
  const [layers, setLayers] = useState<Record<LayerId, boolean>>({
    skin: true,
    skeleton: true,
    muscles: true,
    organs: false,
    vessels: false,
    nerves: false,
  });
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [view, setView] = useState<OpenAnatomyView>('oblique');
  const [zoom, setZoom] = useState(1);
  const [fitNonce, setFitNonce] = useState(0);
  const [readyInfo, setReadyInfo] = useState<OpenAnatomyReadyInfo | null>(null);
  const [unavailableReason, setUnavailableReason] = useState<string | null>(null);

  const selectedStructure = useMemo(() => anatomyStructure(selectedKey), [selectedKey]);
  const selectedGroups = useMemo(() => (selectedKey ? groupIdsForAnatomyKey(selectedKey) : []), [selectedKey]);
  const selectedRepresentative = useMemo(
    () => (selectedKey ? representativeBundleIdForAnatomyKey(selectedKey) : null),
    [selectedKey],
  );
  const selectedBundles = useMemo(() => (selectedKey ? bundleIdsForAnatomyKey(selectedKey) : []), [selectedKey]);

  const toggleLayer = (id: LayerId) => setLayers((prev) => ({ ...prev, [id]: !prev[id] }));
  const chooseSex = (next: AnatomySex) => {
    if (next === sex) return;
    setSex(next);
    setReadyInfo(null);
    setUnavailableReason(null);
  };
  const zoomIn = () => setZoom((z) => Math.min(2.2, round2(z + 0.2)));
  const zoomOut = () => setZoom((z) => Math.max(1, round2(z - 0.2)));
  const resetView = () => {
    setView('oblique');
    setZoom(1);
    setFitNonce((n) => n + 1);
  };

  const rootClass = props.className ? `an-panel ${props.className}` : 'an-panel';
  const visibleLayerCount = LAYER_DEFS.filter((d) => layers[d.id]).length;

  return (
    <section
      className={rootClass}
      data-testid="biomech-anatomy-panel"
      aria-label="Анатомия · 3D Open Anatomy (анатомическая справка, не диагноз)"
    >
      <header className="an-head">
        <div className="an-head-main">
          <div className="an-crumbs">
            <span className="an-crumb-icon" aria-hidden="true">
              🫀
            </span>
            <span className="an-crumb">АНАТОМИЯ · 3D</span>
            <span className="an-sep" aria-hidden="true">
              /
            </span>
            <h2 className="an-title">Open Anatomy 3D</h2>
          </div>
          <p className="an-sub">
            Качественная анатомическая 3D-модель: {OPEN_ANATOMY_STATS.structures} структур ·{' '}
            {OPEN_ANATOMY_STATS.muscles} групп мышц · скелет/органы/сосуды/нервы · локальный GLB (офлайн, без CDN)
          </p>
        </div>
        <div className="an-chips" aria-label="Параметры модели">
          <span className="an-chip an-chip--cyan">CC BY 4.0</span>
          <span className="an-chip">статичная поза</span>
          <span className="an-chip an-chip--green">слоёв: {visibleLayerCount}/6</span>
        </div>
      </header>

      <div className="an-controls">
        <div className="an-toggle-group" role="group" aria-label="Пол модели">
          <span className="an-group-label">Пол</span>
          <div className="an-toggle-row">
            <button
              type="button"
              data-testid="anatomy-sex-male"
              aria-pressed={sex === 'male'}
              className={sex === 'male' ? 'an-seg-btn an-seg-btn--on' : 'an-seg-btn'}
              onClick={() => chooseSex('male')}
            >
              Мужская
            </button>
            <button
              type="button"
              data-testid="anatomy-sex-female"
              aria-pressed={sex === 'female'}
              className={sex === 'female' ? 'an-seg-btn an-seg-btn--on' : 'an-seg-btn'}
              onClick={() => chooseSex('female')}
            >
              Женская
            </button>
          </div>
        </div>
        <div className="an-toggle-group an-toggle-group--wide" role="group" aria-label="Слои анатомии">
          <span className="an-group-label">Слои</span>
          <div className="an-toggle-row">
            {LAYER_DEFS.map((layer) => {
              const on = layers[layer.id];
              return (
                <button
                  key={layer.id}
                  type="button"
                  data-testid={`anatomy-layer-${layer.id}`}
                  aria-pressed={on}
                  title={layer.hint}
                  className={on ? 'an-layer-btn an-layer-btn--on' : 'an-layer-btn'}
                  onClick={() => toggleLayer(layer.id)}
                >
                  <span className={`an-swatch an-swatch--${layer.id}`} aria-hidden="true" />
                  {layer.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="an-grid">
        <div className="an-scene-card">
          <div className="an-scene-head">
            <div>
              <div className="an-kicker">3D-сцена · полный рост · анатомическая поза (статична)</div>
              <div className="an-scene-meta">
                {sex === 'female' ? 'Женская модель' : 'Мужская модель'} · клик по мышце — выбор · орбита/зум мышью или
                кнопками
              </div>
            </div>
            <div className="an-scene-tools" role="group" aria-label="Ракурс и масштаб 3D-сцены">
              {VIEW_BUTTONS.map((vb) => (
                <button
                  key={vb.id}
                  type="button"
                  data-testid={`anatomy-view-${vb.id}`}
                  aria-pressed={view === vb.id}
                  className={view === vb.id ? 'an-tool-btn an-tool-btn--on' : 'an-tool-btn'}
                  onClick={() => setView(vb.id)}
                >
                  {vb.label}
                </button>
              ))}
              <button
                type="button"
                className="an-tool-btn an-tool-btn--icon"
                data-testid="anatomy-zoom-in"
                aria-label="Приблизить 3D-сцену"
                onClick={zoomIn}
              >
                +
              </button>
              <button
                type="button"
                className="an-tool-btn an-tool-btn--icon"
                data-testid="anatomy-zoom-out"
                aria-label="Отдалить 3D-сцену"
                onClick={zoomOut}
              >
                −
              </button>
              <button
                type="button"
                className="an-tool-btn"
                data-testid="anatomy-view-reset"
                aria-label="Сбросить ракурс и масштаб 3D-сцены"
                onClick={resetView}
              >
                Сброс
              </button>
            </div>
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
                ? '3D-модель недоступна в этой среде'
                : readyInfo
                  ? `Модель: ${readyInfo.meshes} мешей · ${Math.round(readyInfo.tris / 1000)} тыс. треугольников`
                  : 'Модель загружается…'}
            </span>
            {unavailableReason && (
              <span className="an-warn" role="status">
                3D недоступна: {unavailableReason}. Анатомическая справка остаётся в списке и карточке; модель не
                подменяется примитивами.
              </span>
            )}
          </div>
        </div>

        <aside className="an-side" aria-label="Мышцы и карточка выбранной мышцы">
          <div className="an-card" data-testid="anatomy-selected-card">
            <div className="an-card-kicker">Выбранная мышца</div>
            {selectedStructure ? (
              <>
                <div className="an-selected-name" data-testid="anatomy-selected-name">
                  {anatomyLabelRu(selectedKey ?? '')}
                </div>
                <div className="an-selected-key">{selectedKey}</div>
                <dl className="an-kv">
                  <div>
                    <dt>Система</dt>
                    <dd>{anatomySystemRu(selectedStructure.system)}</dd>
                  </div>
                  <div>
                    <dt>Категория</dt>
                    <dd>{anatomyCategoryRu(selectedStructure.category)}</dd>
                  </div>
                  <div>
                    <dt>Группы движка</dt>
                    <dd>
                      {selectedGroups.length > 0
                        ? selectedGroups.join(', ')
                        : 'нет отдельной группы в каталоге 107 пучков'}
                    </dd>
                  </div>
                  <div>
                    <dt>Представитель-пучок</dt>
                    <dd>{selectedRepresentative ?? '—'}</dd>
                  </div>
                </dl>
                <div className="an-bundles">
                  <div className="an-bundles-head">Пучки движка ({selectedBundles.length})</div>
                  <span className="an-bundles-list" data-testid="anatomy-selected-bundles">
                    {selectedBundles.length > 0 ? selectedBundles.join(', ') : 'нет'}
                  </span>
                </div>
                <p className="an-note">{OPEN_ANATOMY_DISCLAIMER_RU}</p>
              </>
            ) : (
              <>
                <div className="an-selected-empty">
                  Выберите мышцу в списке или кликните по ней в 3D-сцене — подсветится amber, карточка покажет русское
                  название, систему и key.
                </div>
                <p className="an-note">Анатомическая справка; не диагноз и не медицинская рекомендация.</p>
              </>
            )}
          </div>

          <div className="an-card an-list-card">
            <div className="an-list-head">
              <div>
                <div className="an-card-kicker">Мышцы · {ANATOMY_MUSCLE_KEYS.length} групп</div>
                <div className="an-list-sub">русские подписи · key каталога</div>
              </div>
              <button
                type="button"
                className="an-mini-btn"
                data-testid="anatomy-clear-selection"
                aria-pressed={selectedKey === null}
                disabled={selectedKey === null}
                onClick={() => setSelectedKey(null)}
              >
                Снять выбор
              </button>
            </div>
            <div className="an-list" role="group" aria-label="Мышцы open-anatomy (русские подписи)">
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
                    <span className="an-muscle-name">{anatomyLabelRu(key)}</span>
                    <span className="an-muscle-key">{key}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>
      </div>

      <footer className="an-foot">
        <p className="an-attr" data-testid="anatomy-attribution">
          Анатомия: {OPEN_ANATOMY_ATTRIBUTION_RU}. {OPEN_ANATOMY_DISCLAIMER_RU} Изменения: объединение и децимация мешей
          (open-anatomy-3d). Модель не для диагностики и клинических решений.
        </p>
        <p className="an-attr" data-testid="anatomy-bundle-coverage">
          {BUNDLE_COVERAGE_TEXT}
        </p>
      </footer>
    </section>
  );
};

/**
 * StudioHealthPain3D.tsx — B2 «3D-боль» студии «Здоровье» (Training Ledger v2, HS-2).
 *
 * Ленивый wrapper над существующей `PainZone3D` (hulk.glb): модуль three.js и
 * GLB-загрузчик грузятся только при развороте блока пользователем (кнопка
 * «Показать 3D» в `HealthPain3DWorksheet`, `aria-expanded`). Пока загрузки —
 * `SkeletonLines`; ошибка загрузки модуля/рендера — собственный fallback с
 * переходом на 2D-карту.
 *
 * 3D-компонент читает 7 базовых ключей (`PAIN_ZONES`: shoulders, elbows, wrists,
 * lower_back, hips, knees, ankles) и рисует 13 якорей-сторон. 2D-карта хранит
 * 95 детальных зон, поэтому `aggregateZonesForPain3D` агрегирует их в 7 базовых
 * зон с максимумом по сторонам и группам (таблица `PAIN3D_ZONE_GROUPS`).
 *
 * Не входящие в 7 базовых зон области (голова, лицо, челюсть, шея, грудь, живот,
 * верх/середина спины, лопатки, трапеции, рёбра, паравертебральные) в 3D не
 * проецируются — у hulk.glb нет для них якорей; они остаются на 2D-карте.
 * `PainZone3D` и координаты его якорей не изменяются (отдельная задача).
 */
import React, { Suspense, useMemo } from 'react';
import { normalizeZonesToDetail } from '../../../engines/studios/health-body-map.engine';
import { SkeletonLines } from './StudioKit';
import './StudioHealthBodyExtras.css';

/** 7 базовых зон 3D-карты (порядок = `PAIN_ZONES` / `ZONE_ANCHORS`). */
export const PAIN3D_BASE_ZONES = ['shoulders', 'elbows', 'wrists', 'lower_back', 'hips', 'knees', 'ankles'] as const;

export type Pain3DBaseZone = (typeof PAIN3D_BASE_ZONES)[number];

/**
 * Маппинг 95 детальных зон (`health-body-map.engine.ts`) → 7 базовых зон 3D.
 * Группы: проксимальный сегмент конечности относится к ближайшему из 7 якорей
 * (плечо + верх руки; локоть + предплечье; запястье + кисть/пальцы; ТБС + бедро/
 * ягодицы/таз/пах; колено + бедро/заднее бедро/подколенная; голеностоп + голень/
 * икра/стопа/пятка/пальцы ног; поясница + крестец). Несколько зон одной группы
 * сворачиваются по максимуму (стороны l/r в `PainZone3D` пишут в один базовый ключ).
 */
export const PAIN3D_ZONE_GROUPS: Record<Pain3DBaseZone, readonly string[]> = {
  shoulders: ['shoulder_l', 'shoulder_r', 'biceps_l', 'biceps_r', 'triceps_l', 'triceps_r'],
  elbows: [
    'elbow_l',
    'elbow_r',
    'elbow_back_l',
    'elbow_back_r',
    'forearm_l',
    'forearm_r',
    'forearm_back_l',
    'forearm_back_r',
  ],
  wrists: [
    'wrist_l',
    'wrist_r',
    'wrist_back_l',
    'wrist_back_r',
    'hand_l',
    'hand_r',
    'hand_back_l',
    'hand_back_r',
    'fingers_l',
    'fingers_r',
  ],
  lower_back: ['lower_back', 'sacrum'],
  hips: ['hip_l', 'hip_r', 'hip_back_l', 'hip_back_r', 'glute_l', 'glute_r', 'pelvis', 'groin_l', 'groin_r'],
  knees: [
    'thigh_l',
    'thigh_r',
    'thigh_back_l',
    'thigh_back_r',
    'hamstring_l',
    'hamstring_r',
    'knee_l',
    'knee_r',
    'knee_back_l',
    'knee_back_r',
  ],
  ankles: [
    'shin_l',
    'shin_r',
    'calf_l',
    'calf_r',
    'ankle_l',
    'ankle_r',
    'ankle_back_l',
    'ankle_back_r',
    'achilles_l',
    'achilles_r',
    'heel_l',
    'heel_r',
    'foot_l',
    'foot_r',
    'sole_l',
    'sole_r',
    'toes_l',
    'toes_r',
  ],
};

export interface StudioHealthPain3DProps {
  /** Тепло 2D-карты: детальные id 95 зон или легаси-9 (0–10). */
  zones: Record<string, number>;
  height?: number;
  /** Переход к 2D-карте (95 зон). */
  onShow2D?: () => void;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/**
 * Чистая агрегация 95 детальных зон (или легаси-9, раскладываются без потерь
 * через `normalizeZonesToDetail`) в 7 базовых ключей `PainZone3D`.
 * Берётся максимум по группе/сторонам; значения клампятся 0..10 и округляются
 * до десятых. Пустой/невалидный вход → все 7 ключей с 0 (нет тепла, не ошибка).
 */
export function aggregateZonesForPain3D(zones: Record<string, number> | null | undefined): Record<string, number> {
  const normalized = normalizeZonesToDetail(zones || {});
  const out: Record<string, number> = {
    shoulders: 0,
    elbows: 0,
    wrists: 0,
    lower_back: 0,
    hips: 0,
    knees: 0,
    ankles: 0,
  };
  for (const base of PAIN3D_BASE_ZONES) {
    let max = 0;
    for (const zoneId of PAIN3D_ZONE_GROUPS[base]) {
      const raw = normalized[zoneId];
      if (raw == null) continue;
      const value = Number(raw);
      if (!Number.isFinite(value)) continue;
      const clamped = Math.max(0, Math.min(10, value));
      if (clamped > max) max = clamped;
    }
    out[base] = round1(max);
  }
  return out;
}

const PainZone3DLazy = React.lazy(() =>
  import('../ProfileScreen_v2/diaries/HealthDiary/PainZone3D').then((m) => ({ default: m.PainZone3D })),
);

interface Pain3DBoundaryProps {
  onShow2D?: () => void;
  children: React.ReactNode;
}

/** Локальный error boundary: сбой загрузки чанка three.js/GLB не роняет раздел. */
class Pain3DBoundary extends React.Component<Pain3DBoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(): void {
    /* 3D-модуль не загрузился — показываем fallback с переходом на 2D-карту */
  }

  render(): React.ReactNode {
    if (this.state.failed) {
      return (
        <div className="health-pain3d-fallback" role="status">
          <p className="health-pain3d-fallback-text">
            3D-карта недоступна в этом окружении — подробные 95 зон смотрите на 2D-карте.
          </p>
          {this.props.onShow2D ? (
            <button type="button" className="tstudio-btn" onClick={this.props.onShow2D}>
              Показать 2D-карту (95 зон)
            </button>
          ) : null}
        </div>
      );
    }
    return this.props.children;
  }
}

export const StudioHealthPain3D: React.FC<StudioHealthPain3DProps> = ({ zones, height = 420, onShow2D }) => {
  const baseZones = useMemo<Record<string, number>>(() => aggregateZonesForPain3D(zones), [zones]);
  return (
    <div className="health-pain3d" data-base-zones={PAIN3D_BASE_ZONES.length}>
      <p className="health-pain3d-hint">3D показывает 7 базовых зон (13 сторон) — подробные 95 зон на 2D-карте.</p>
      <Pain3DBoundary onShow2D={onShow2D}>
        <Suspense fallback={<SkeletonLines lines={4} label="Загрузка 3D-карты боли" />}>
          <PainZone3DLazy zones={baseZones} height={height} />
        </Suspense>
      </Pain3DBoundary>
      {onShow2D ? (
        <div className="health-pain3d-actions">
          <button type="button" className="tstudio-btn" onClick={onShow2D}>
            Показать 2D-карту (95 зон)
          </button>
        </div>
      ) : null}
    </div>
  );
};

export default StudioHealthPain3D;

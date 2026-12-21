/**
 * ss-cycle-index.ts — реестр интернет-циклов ТА / силового экстрима.
 * Аналог lms-cycle-index.ts для strength-sport. Обезличено.
 */
import type { SSCycleTemplate } from './ss-types';
import { SS_TA_GENERAL_8 } from './ss-ta-general-8';
import { SS_TA_SOVIET_8 } from './ss-ta-soviet-8';
import { SS_TA_BULGARIAN } from './ss-ta-bulgarian';
import { SS_TA_COMPLETE_12 } from './ss-ta-complete-12';
import { SS_SM_START_12 } from './ss-sm-start-12';
import { SS_SM_TRIO_12 } from './ss-sm-trio-12';
import { SS_SM_531_4 } from './ss-sm-531-4';
import { SS_SM_CUBE_12 } from './ss-sm-cube-12';
import { SS_SM_BASE_12 } from './ss-sm-base-12';
import { SS_HB_MIX_8 } from './ss-hb-mix-8';
import { SS_SM_PEAK_4 } from './ss-sm-peak-4';
import { SS_TA_PEAK_4 } from './ss-ta-peak-4';
import { SS_SM_PRESS_6 } from './ss-sm-press-6';
import { SS_TA_BASE_6 } from './ss-ta-base-6';
import { SS_HB_TRANSIT_2 } from './ss-hb-transit-2';
// PRO-волна (12 профессиональных циклов): соревновательные, техника, сила,
// русская школа, специализация, masters; статика, переноски, новичок, GPP,
// пик к соревнованию, загрузки.
import { SS_TA_TECHNIQUE_6 } from './ss-ta-technique-6';
import { SS_TA_STRENGTH_8 } from './ss-ta-strength-8';
import { SS_TA_RUSSIAN_12 } from './ss-ta-russian-12';
import { SS_TA_COMP_12 } from './ss-ta-comp-12';
import { SS_TA_SQUAT_SPEC_6 } from './ss-ta-squat-spec-6';
import { SS_TA_MASTERS_8 } from './ss-ta-masters-8';
import { SS_SM_STATIC_12 } from './ss-sm-static-12';
import { SS_SM_MOVING_8 } from './ss-sm-moving-8';
import { SS_SM_BEGINNER_8 } from './ss-sm-beginner-8';
import { SS_SM_GPP_10 } from './ss-sm-gpp-10';
import { SS_SM_PEAK_8 } from './ss-sm-peak-8';
import { SS_SM_LOADING_6 } from './ss-sm-loading-6';
import { SS_TA_TAPER_2 } from './ss-ta-taper-2';
import { SS_SM_TAPER_2 } from './ss-sm-taper-2';
import { SS_TA_GPP_8 } from './ss-ta-gpp-8';
import { SS_HB_BASE_10 } from './ss-hb-base-10';
import { SS_HB_PEAK_6 } from './ss-hb-peak-6';
// W2C / PAR-1: +15 готовых циклов (ТА 5, стронг 5, гибрид 5). Без выдуманных
// источников — все в CYCLES_GUIDE_SOURCE_MAP как not_stated.
import { SS_TA_TECH_START_4 } from './ss-ta-tech-start-4';
import { SS_TA_STRENGTH_4D_6 } from './ss-ta-strength-4d-6';
import { SS_TA_PEAK_5D_4 } from './ss-ta-peak-5d-4';
import { SS_TA_FEMALE_BASE_6 } from './ss-ta-female-base-6';
import { SS_TA_MASTERS_3D_8 } from './ss-ta-masters-3d-8';
import { SS_SM_START_3D_6 } from './ss-sm-start-3d-6';
import { SS_SM_STATIC_4D_8 } from './ss-sm-static-4d-8';
import { SS_SM_MOVING_5D_8 } from './ss-sm-moving-5d-8';
import { SS_SM_PEAK_5 } from './ss-sm-peak-5';
import { SS_SM_COND_4D_6 } from './ss-sm-cond-4d-6';
import { SS_HB_START_3D_4 } from './ss-hb-start-3d-4';
import { SS_HB_STRENGTH_4D_8 } from './ss-hb-strength-4d-8';
import { SS_HB_POWER_5D_8 } from './ss-hb-power-5d-8';
import { SS_HB_PEAK_3D_5 } from './ss-hb-peak-3d-5';
import { SS_HB_TECH_4D_6 } from './ss-hb-tech-4d-6';

export const SS_CYCLES: SSCycleTemplate[] = [
  // ——— ТА (14 базовых) · [0] оставлен general-8: на него завязаны UI-контракты каталога ———
  SS_TA_GENERAL_8,
  SS_TA_SOVIET_8,
  SS_TA_BULGARIAN,
  SS_TA_COMPLETE_12,
  SS_TA_GPP_8,
  SS_TA_TECHNIQUE_6,
  SS_TA_STRENGTH_8,
  SS_TA_SQUAT_SPEC_6,
  SS_TA_MASTERS_8,
  SS_TA_RUSSIAN_12,
  SS_TA_COMP_12,
  SS_TA_PEAK_4,
  SS_TA_BASE_6,
  SS_TA_TAPER_2,
  // ——— Стронг (14 базовых) ———
  SS_SM_START_12,
  SS_SM_TRIO_12,
  SS_SM_531_4,
  SS_SM_CUBE_12,
  SS_SM_BASE_12,
  SS_SM_BEGINNER_8,
  SS_SM_GPP_10,
  SS_SM_STATIC_12,
  SS_SM_MOVING_8,
  SS_SM_LOADING_6,
  SS_SM_PEAK_8,
  SS_SM_PRESS_6,
  SS_SM_PEAK_4,
  SS_SM_TAPER_2,
  // ——— Гибрид (4 базовых) ———
  SS_HB_BASE_10,
  SS_HB_PEAK_6,
  SS_HB_MIX_8,
  SS_HB_TRANSIT_2,
  // ——— W2C / PAR-1: расширение библиотеки (+15: 5 ТА, 5 стронг, 5 гибрид) ———
  SS_TA_TECH_START_4,
  SS_TA_STRENGTH_4D_6,
  SS_TA_PEAK_5D_4,
  SS_TA_FEMALE_BASE_6,
  SS_TA_MASTERS_3D_8,
  SS_SM_START_3D_6,
  SS_SM_STATIC_4D_8,
  SS_SM_MOVING_5D_8,
  SS_SM_PEAK_5,
  SS_SM_COND_4D_6,
  SS_HB_START_3D_4,
  SS_HB_STRENGTH_4D_8,
  SS_HB_POWER_5D_8,
  SS_HB_PEAK_3D_5,
  SS_HB_TECH_4D_6,
];

export function getSSCycleById(id: string): SSCycleTemplate | undefined {
  return SS_CYCLES.find((c) => c.meta.id === id);
}

export function getSSCyclesByMode(mode: string): SSCycleTemplate[] {
  // hybrid — такой же режим, как ТА/стронг: только свои циклы. Раньше здесь
  // возвращались все циклы, и гибридный подбор мог рекомендовать стронг-цикл.
  return SS_CYCLES.filter((c) => c.meta.mode === mode);
}

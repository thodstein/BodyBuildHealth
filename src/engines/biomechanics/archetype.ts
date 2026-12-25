/**
 * archetype.ts — 2-фото антропометрический скан и карточка «Архетип атлета» (ТЗ 7.9):
 * пропорции звеньев из MediaPipe Pose (фронтальная + сагиттальная проекции),
 * Femur/Torso, Tibia/Femur, Ape Index и персональные рекомендации.
 */
import { MP, dist3 } from './kinematics';
import { defaultAnthropometry, normalizeAnthropometry } from './anthropometry';
import type { Anthropometry, PoseLandmark, Sex } from './types';

export interface ScanMeasurements {
  heightCm: number;
  thighCm: number;
  shankCm: number;
  torsoCm: number;
  upperArmCm: number;
  forearmCm: number;
  shoulderWidthCm: number;
  armSpanCm: number;
  apeIndexRatio: number;
  apeIndexCm: number;
  femurToTorso: number;
  tibiaToFemur: number;
  humerusToTorso: number;
}

export interface ArchetypeCard {
  archetypeId: 'LONG_LEVER_BACK' | 'LONG_LEVER_QUAD' | 'SHORT_LEVER_BACK' | 'SHORT_LEVER_QUAD' | 'BALANCED';
  titleRu: string;
  titleEn: string;
  summary: string;
  ratios: {
    femurToTorso: number;
    tibiaToFemur: number;
    apeIndex: number;
    humerusToTorso: number;
  };
  recommendations: {
    stanceWidth: string;
    gripWidth: string;
    shoes: string;
    benchIncline: string;
    olympicVariations: string[];
  };
  dominantSegment: 'back' | 'quad' | 'balanced';
  source: 'CV_CALIBRATED' | 'MANUAL';
  confidence: number;
}

function p3(l: PoseLandmark | undefined): { x: number; y: number; z: number } | null {
  if (!l || !Number.isFinite(l.x) || !Number.isFinite(l.y)) return null;
  return { x: l.x, y: l.y, z: l.z };
}

/**
 * Измеряет пропорции по 33 точкам MediaPipe (использует world_landmarks в метрах,
 * если они заданы; иначе — нормированные координаты, масштабируемые по росту).
 */
export function measureFromPose(
  landmarks: PoseLandmark[],
  opts?: { heightCm?: number; worldLandmarks?: PoseLandmark[]; imageWidth?: number; imageHeight?: number },
): ScanMeasurements | null {
  const useWorld = Array.isArray(opts?.worldLandmarks) && opts!.worldLandmarks!.length >= 33;
  const W = Math.max(1, opts?.imageWidth ?? 1);
  const H = Math.max(1, opts?.imageHeight ?? 1);
  const src: PoseLandmark[] = useWorld ? opts!.worldLandmarks! : landmarks;
  const P = (i: number): { x: number; y: number; z: number } | null => {
    const l = src?.[i];
    if (!l || !Number.isFinite(l.x) || !Number.isFinite(l.y)) return null;
    if (useWorld) return { x: l.x, y: l.y, z: l.z ?? 0 };
    // Нормированные координаты MediaPipe → пиксельные пропорции кадра (aspect-corrected).
    return { x: l.x * W, y: l.y * H, z: (l.z ?? 0) * W };
  };
  const A = MP;
  const req = [
    A.LEFT_SHOULDER,
    A.RIGHT_SHOULDER,
    A.LEFT_HIP,
    A.RIGHT_HIP,
    A.LEFT_KNEE,
    A.RIGHT_KNEE,
    A.LEFT_ANKLE,
    A.RIGHT_ANKLE,
    A.LEFT_ELBOW,
    A.RIGHT_ELBOW,
    A.LEFT_WRIST,
    A.RIGHT_WRIST,
  ];
  for (const i of req) if (!P(i)) return null;
  const mid = (a: number, b: number): { x: number; y: number; z: number } => {
    const pa = P(a)!;
    const pb = P(b)!;
    return { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2, z: (pa.z + pb.z) / 2 };
  };
  const midShoulder = mid(A.LEFT_SHOULDER, A.RIGHT_SHOULDER);
  const midHip = mid(A.LEFT_HIP, A.RIGHT_HIP);
  const torsoRaw = dist3(midHip, midShoulder);
  if (!(torsoRaw > 1e-9)) return null;

  // Масштаб в см: world_landmarks уже в метрах (×100); нормированные — по росту и
  // вертикальному размаху «нос → лодыжка» в пикселях (cm / px).
  let scaleCm: number;
  if (useWorld) {
    scaleCm = 100;
  } else {
    const nose = P(A.NOSE);
    const ankle = P(A.LEFT_ANKLE) ?? P(A.RIGHT_ANKLE);
    const heightCm = opts?.heightCm ?? 178;
    const verticalSpan = nose && ankle ? Math.abs(ankle.y - nose.y) : 0;
    // Силуэт в кадре: нос→лодыжка ≈ 0.86 роста.
    scaleCm = verticalSpan > H * 0.1 ? heightCm / (verticalSpan / 0.86) : heightCm / Math.max(1, torsoRaw * 2.6);
  }
  const shoulderWidth = dist3(P(A.LEFT_SHOULDER)!, P(A.RIGHT_SHOULDER)!) * scaleCm;
  const thigh = ((dist3(P(A.LEFT_HIP)!, P(A.LEFT_KNEE)!) + dist3(P(A.RIGHT_HIP)!, P(A.RIGHT_KNEE)!)) / 2) * scaleCm;
  const shank = ((dist3(P(A.LEFT_KNEE)!, P(A.LEFT_ANKLE)!) + dist3(P(A.RIGHT_KNEE)!, P(A.RIGHT_ANKLE)!)) / 2) * scaleCm;
  const upperArm =
    ((dist3(P(A.LEFT_SHOULDER)!, P(A.LEFT_ELBOW)!) + dist3(P(A.RIGHT_SHOULDER)!, P(A.RIGHT_ELBOW)!)) / 2) * scaleCm;
  const forearm =
    ((dist3(P(A.LEFT_ELBOW)!, P(A.LEFT_WRIST)!) + dist3(P(A.RIGHT_ELBOW)!, P(A.RIGHT_WRIST)!)) / 2) * scaleCm;
  const torso = torsoRaw * scaleCm;
  const thighCm = thigh;
  const shankCm = shank;
  const upperArmCm = upperArm;
  const forearmCm = forearm;
  // Размах рук: ширина плеч + 2*(плечо + предплечье + кисть ~0.5 предплечья).
  const armSpanCm = shoulderWidth + 2 * (upperArmCm + forearmCm + forearmCm * 0.5);
  const heightCm = opts?.heightCm ?? torsoCmToHeight(torso, thighCm, shankCm);
  const apeIndexCm = armSpanCm - heightCm;
  return {
    heightCm: Math.round(heightCm * 10) / 10,
    thighCm: Math.round(thighCm * 10) / 10,
    shankCm: Math.round(shankCm * 10) / 10,
    torsoCm: Math.round(torso * 10) / 10,
    upperArmCm: Math.round(upperArmCm * 10) / 10,
    forearmCm: Math.round(forearmCm * 10) / 10,
    shoulderWidthCm: Math.round(shoulderWidth * 10) / 10,
    armSpanCm: Math.round(armSpanCm * 10) / 10,
    apeIndexRatio: Math.round((armSpanCm / Math.max(1, heightCm)) * 1000) / 1000,
    apeIndexCm: Math.round(apeIndexCm * 10) / 10,
    femurToTorso: Math.round((thighCm / Math.max(1, torso)) * 1000) / 1000,
    tibiaToFemur: Math.round((shankCm / Math.max(1, thighCm)) * 1000) / 1000,
    humerusToTorso: Math.round((upperArmCm / Math.max(1, torso)) * 1000) / 1000,
  };
}

function torsoCmToHeight(torso: number, thigh: number, shank: number): number {
  // Рост ≈ 1.15 * (torso + thigh + shank) + голова/стопа (приближённо, по пропорциям).
  return Math.round((torso + thigh + shank) * 1.17 * 10) / 10;
}

/** Строит карточку архетипа по измеренным пропорциям (детерминированно). */
export function buildArchetypeCard(
  m: ScanMeasurements,
  source: ArchetypeCard['source'] = 'CV_CALIBRATED',
  confidence = 0.85,
): ArchetypeCard {
  const longLever = m.femurToTorso >= 0.92 || m.apeIndexRatio >= 1.02;
  const quadDominant = m.tibiaToFemur >= 0.98 || m.femurToTorso >= 1.02;
  let archetypeId: ArchetypeCard['archetypeId'];
  if (Math.abs(m.femurToTorso - 0.95) < 0.06 && Math.abs(m.apeIndexRatio - 1.0) < 0.02) archetypeId = 'BALANCED';
  else if (longLever && quadDominant) archetypeId = 'LONG_LEVER_QUAD';
  else if (longLever) archetypeId = 'LONG_LEVER_BACK';
  else if (quadDominant) archetypeId = 'SHORT_LEVER_QUAD';
  else archetypeId = 'SHORT_LEVER_BACK';

  const titles: Record<ArchetypeCard['archetypeId'], { ru: string; en: string; summary: string }> = {
    LONG_LEVER_BACK: {
      ru: 'Длиннорычажный, доминанта спины',
      en: 'Long-lever, posterior-chain dominant',
      summary:
        'Длинное бедро относительно торса и/или положительный Ape Index: сильная тяга и становая, но больший момент на поясницу в глубоком приседе. Нужна более широкая постановка/каблук и контроль наклона корпуса.',
    },
    LONG_LEVER_QUAD: {
      ru: 'Длиннорычажный, квадрицепс-доминант',
      en: 'Long-lever, quad-dominant',
      summary:
        'Длинные голени/бёдра при относительно коротком торсе: глубокий присед даёт большую амплитуду и растяжение квадрицепса; следи за PFJ и вальгусом, используй каблук и Front/High-Bar.',
    },
    SHORT_LEVER_BACK: {
      ru: 'Короткорычажный, доминанта спины',
      en: 'Short-lever, posterior-chain dominant',
      summary:
        'Короткие рычаги и сильная задняя цепь: быстрый выход из «мёртвой точки» в тяге и хорошая механика Low-Bar; следи за глубиной и растяжением ягодичных.',
    },
    SHORT_LEVER_QUAD: {
      ru: 'Короткорычажный, квадрицепс-доминант',
      en: 'Short-lever, quad-dominant',
      summary:
        'Короткий торс/короткие рычаги: мощный толчок в приседе и жиме, легче держать вертикальный корпус; для гипертрофии добавь Lengthened Partials и паузы в растяжении.',
    },
    BALANCED: {
      ru: 'Сбалансированный атлет',
      en: 'Balanced athlete',
      summary:
        'Пропорции близки к «золотой середине»: подходят классические High-Bar присед, жим лёжа и рывок без выраженной антропометрической компенсации.',
    },
  };
  const t = titles[archetypeId];
  const stance = longLever
    ? quadDominant
      ? 'ширина плеч + 5–10 см, носки 25–30°'
      : 'широкая постановка, носки 30–35°'
    : 'на ширине плеч или чуть шире, носки 15–25°';
  const grip =
    m.apeIndexRatio > 1.02
      ? 'широкий хват (в жиме до 81 см по IPF), олимпийские тяги с запасом по ширине'
      : 'узкий/средний хват, акцент на трицепс и грудные';
  const shoes =
    longLever || quadDominant
      ? 'штангетка с каблуком 2.0–3.0 см (или подпятник 1.5–2.5 см)'
      : 'плоская подошва 0–1.5 см';
  const bench = quadDominant
    ? 'наклон 15–30° для акцента на ключичную порцию'
    : 'горизонтальная скамья + пауза на груди 0.5–1 с';
  const olympic = longLever ? ['snatch (широкий хват)', 'clean', 'snatch pull'] : ['clean', 'split jerk', 'clean pull'];
  return {
    archetypeId,
    titleRu: t.ru,
    titleEn: t.en,
    summary: t.summary,
    ratios: {
      femurToTorso: m.femurToTorso,
      tibiaToFemur: m.tibiaToFemur,
      apeIndex: m.apeIndexRatio,
      humerusToTorso: m.humerusToTorso,
    },
    recommendations: { stanceWidth: stance, gripWidth: grip, shoes, benchIncline: bench, olympicVariations: olympic },
    dominantSegment: quadDominant ? 'quad' : Math.abs(m.femurToTorso - 0.95) < 0.04 ? 'balanced' : 'back',
    source,
    confidence: Math.round(Math.max(0.3, Math.min(0.98, confidence)) * 100) / 100,
  };
}

export interface TwoPhotoScanResult {
  measurements: ScanMeasurements;
  card: ArchetypeCard;
  /** Обновлённая антропометрия для профиля (CV_CALIBRATED). */
  anthropometry: Anthropometry;
}

/** 2-фото скан (фронтальная + сагиттальная проекции): объединяет измерения и строит карточку. */
export function scanTwoPhotos(input: {
  frontalLandmarks: PoseLandmark[];
  sagittalLandmarks?: PoseLandmark[];
  frontalWorldLandmarks?: PoseLandmark[];
  sagittalWorldLandmarks?: PoseLandmark[];
  frontalImageWidth?: number;
  frontalImageHeight?: number;
  sagittalImageWidth?: number;
  sagittalImageHeight?: number;
  heightCm?: number;
  sex?: Sex;
  bodyWeightKg?: number;
}): TwoPhotoScanResult | null {
  const frontal = measureFromPose(input.frontalLandmarks, {
    heightCm: input.heightCm,
    worldLandmarks: input.frontalWorldLandmarks,
    imageWidth: input.frontalImageWidth,
    imageHeight: input.frontalImageHeight,
  });
  const sagittal = input.sagittalLandmarks
    ? measureFromPose(input.sagittalLandmarks, {
        heightCm: input.heightCm,
        worldLandmarks: input.sagittalWorldLandmarks,
        imageWidth: input.sagittalImageWidth,
        imageHeight: input.sagittalImageHeight,
      })
    : null;
  if (!frontal) return null;
  // Сагиттальная проекция уточняет длину бедра/торса (усреднение доступных измерений).
  const m: ScanMeasurements = sagittal
    ? {
        ...frontal,
        thighCm: round1((frontal.thighCm + sagittal.thighCm) / 2),
        torsoCm: round1((frontal.torsoCm + sagittal.torsoCm) / 2),
        shankCm: round1((frontal.shankCm + sagittal.shankCm) / 2),
        femurToTorso:
          Math.round(
            ((frontal.thighCm + sagittal.thighCm) / 2 / Math.max(1, (frontal.torsoCm + sagittal.torsoCm) / 2)) * 1000,
          ) / 1000,
      }
    : frontal;
  const card = buildArchetypeCard(m, 'CV_CALIBRATED', sagittal ? 0.9 : 0.78);
  const heightCm = input.heightCm ?? m.heightCm;
  // Клэмпы/нормализация: скан не должен портить антропометрию профиля экстремальными значениями.
  const anthropometry: Anthropometry = normalizeAnthropometry({
    ...defaultAnthropometry({
      sex: input.sex ?? 'MALE',
      heightCm,
      bodyWeightKg: input.bodyWeightKg ?? 80,
      shankCm: m.shankCm,
      thighCm: m.thighCm,
      torsoCm: m.torsoCm,
      upperArmCm: m.upperArmCm,
      forearmCm: m.forearmCm,
      shoulderWidthCm: m.shoulderWidthCm,
    }),
    apeIndex: m.apeIndexRatio,
    source: 'CV_CALIBRATED',
    updatedAt: Date.now(),
  });
  return { measurements: m, card, anthropometry };
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

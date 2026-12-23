/**
 * BbExerciseIllustration.tsx — D-09 (2026-12-21): статичная офлайн-иллюстрация
 * целевой зоны упражнения (SVG-схема тела без внешних ассетов/видео, бюджет APK не растёт).
 * Не заменяет технику/инструкцию и не является медицинской схемой.
 */
import React from 'react';

interface BbExerciseIllustrationProps {
  muscle?: string;
  size?: number;
}

type Zone = 'chest' | 'back' | 'legs' | 'shoulders' | 'arms' | 'core' | 'cardio';

function zoneOf(muscle?: string): Zone {
  const m = String(muscle || '').toLowerCase();
  if (/chest|груд/.test(m)) return 'chest';
  if (/back|lats|trap|спин|широч/.test(m)) return 'back';
  if (/quad|ham|glut|calf|leg|бедр|голен|ягод|икр/.test(m)) return 'legs';
  if (/delt|should|плеч|дельт/.test(m)) return 'shoulders';
  if (/bicep|tricep|forearm|arm|бицепс|трицепс|предплеч|рук/.test(m)) return 'arms';
  if (/abs|core|oblique|пресс|кор/.test(m)) return 'core';
  return 'cardio';
}

const ZONE_LABEL: Record<Zone, string> = {
  chest: 'грудь',
  back: 'спина',
  legs: 'ноги / ягодицы / икры',
  shoulders: 'плечи / дельты',
  arms: 'руки',
  core: 'кор / пресс',
  cardio: 'общая нагрузка',
};

const ACCENT = 'var(--accent, #00e68a)';
const BODY = 'var(--border-strong, rgba(255,255,255,0.16))';

/** Простая силуэт-схема: голова, торс, руки, ноги; целевая зона подсвечена. */
export const BbExerciseIllustration: React.FC<BbExerciseIllustrationProps> = ({ muscle, size = 64 }) => {
  const zone = zoneOf(muscle);
  const fill = (z: Zone) => (zone === z ? ACCENT : BODY);
  return (
    <svg
      data-bb="exercise-illustration"
      data-zone={zone}
      role="img"
      aria-label={`Схема целевой зоны: ${ZONE_LABEL[zone]}`}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      style={{ flex: '0 0 auto', borderRadius: 10, background: 'var(--surface-subtle, rgba(255,255,255,0.03))' }}
    >
      <title>{`Целевая зона: ${ZONE_LABEL[zone]} (схема, не инструкция по технике)`}</title>
      {/* голова */}
      <circle cx="32" cy="9" r="6" fill={BODY} />
      {/* торс: грудь / спина / кор */}
      <rect
        x="24"
        y="16"
        width="16"
        height="7"
        rx="2"
        fill={zone === 'chest' ? fill('chest') : zone === 'back' ? fill('back') : BODY}
      />
      <rect x="25" y="24" width="14" height="8" rx="2" fill={fill('core')} />
      {zone === 'back' && (
        <rect x="24" y="16" width="16" height="16" rx="5" fill="none" stroke={ACCENT} strokeWidth="2" />
      )}
      {/* плечи */}
      <circle cx="20" cy="20" r="3.5" fill={fill('shoulders')} />
      <circle cx="44" cy="20" r="3.5" fill={fill('shoulders')} />
      {/* руки */}
      <rect x="13" y="23" width="5" height="14" rx="2.5" fill={fill('arms')} />
      <rect x="46" y="23" width="5" height="14" rx="2.5" fill={fill('arms')} />
      {/* ноги */}
      <rect x="24" y="33" width="6" height="20" rx="3" fill={fill('legs')} />
      <rect x="34" y="33" width="6" height="20" rx="3" fill={fill('legs')} />
      {/* стопы */}
      <rect x="23" y="53" width="8" height="4" rx="2" fill={fill('legs')} />
      <rect x="33" y="53" width="8" height="4" rx="2" fill={fill('legs')} />
      {zone === 'cardio' && (
        <rect
          x="10"
          y="8"
          width="44"
          height="48"
          rx="12"
          fill="none"
          stroke={ACCENT}
          strokeWidth="1.5"
          strokeDasharray="3 3"
        />
      )}
    </svg>
  );
};

export default BbExerciseIllustration;

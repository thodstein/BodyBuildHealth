/**
 * bb-mobility.engine.ts — ограничения мобильности (биомеханика).
 *
 * В отличие от травм (защищают МЫШЦУ: исключение или щадящая нагрузка),
 * мобильность защищает ДВИЖЕНИЯ: упражнения с ограниченной амплитудой
 * заменяются на биомеханически безопасные альтернативы.
 *
 * Вынесено в отдельный модуль, чтобы и bb-builder (фильтр пула), и
 * bb-finalize (фильтр добавляемых упражнений) использовали единый
 * источник без циклических импортов.
 */

import type { Injury } from '../manual-plan-builder';

export const MOBILITY_PATTERNS: Record<string, RegExp> = {
  shoulder: /overhead|жим.*стоя|ohp|за.*голов|из.?за.*голов|behind.?neck|upright.?row|тяга.*подбород|арнольд|arnold|отжиман.*брус|dips/i,
  hip: /atg|ass.?to.?grass|глубок.*присед|гоблет.*присед|goblet.*squat|sissy|сисси|фронт.*присед|front.?squat|болгар|bulgarian|выпад|lunge|присед.*штанг|back.?squat|гакк|hack.?squat|пендул|pendulum.?squat/i,
  ankle: /присед.*штанг|back.?squat|front.?squat|выпад|lunge|болгар|bulgarian|гакк|hack.?squat|смит|squat.?smith|пендул|pendulum.?squat/i,
  knee: /разгибан.*ног|leg.?ext|сисси|sissy|глубок.*присед|atg|выпад|lunge|болгар|bulgarian|присед.*штанг|back.?squat|фронт.*присед|front.?squat|гакк|hack.?squat|жим.*ног|leg.?press|смит|squat.?smith|пендул|pendulum.?squat/i,
  lower_back: /станов.*классик|conventional.*deadlift|deadlift|тяга.*наклон|barbell.?row|good.?morning|гудморнинг|румынск|rdl|мёртв|мертв|присед.*штанг|back.?squat|тяга.*т-?гриф|t-?bar|гиперэкстенз|hyperext|ссб|safety.?squat|ssb|фронт.*присед|front.?squat/i,
  wrist: /штанг.*бицепс|бицепс.*штанг|подъ[её]м.*штанги.*бицепс|curl_bar|barbell.?curl|curl_ez|француз.*(штанг|гриф|жим)|french.?press.*bar|skullcrusher.*barbell|фронтальн.*присед|front.?squat|отжиман.*пол|push.?up|жим.*штанг|barbell.*bench|bench.*press/i,
};

export function isMobilityRestricted(ex: any, restrictions?: string[]): boolean {
  if (!restrictions || restrictions.length === 0) return false;
  const n = `${ex?.name || ''} ${ex?.exerciseName || ''} ${ex?.id || ''}`.toLowerCase();
  for (const r of restrictions) {
    const pattern = MOBILITY_PATTERNS[r];
    if (pattern && pattern.test(n)) return true;
  }
  return false;
}

/** Разрешить фильтры мобильности / осевой нагрузки / запрещённых паттернов по активным суставным синдромам. */
export function resolveInjurySyndromeFilters(
  injuries: Injury[],
  baseDate: string,
  baseMobility: string[] = [],
): {
  mobilityRestrictions: string[];
  syndromeBannedNeedles: string[];
  avoidAxialLoad: boolean;
} {
  const mob = new Set<string>(baseMobility);
  const banned: string[] = [];
  let avoidAxial = false;
  for (const inj of injuries || []) {
    if (!inj) continue;
    // Уже зажившая к старту плана/недели травма не активирует суставной запрет.
    if (inj.to && inj.to < baseDate) continue;
    const syn = (inj as any)?.jointSyndrome;
    if (inj.muscle === 'lower_back' || syn === 'lower_back') {
      avoidAxial = true;
      mob.add('lower_back');
    }
    if (syn === 'shoulder_impingement') mob.add('shoulder');
    if (syn === 'knee_patellar') {
      mob.add('hip');
      mob.add('ankle');
      mob.add('knee');
      if (inj.exclude !== false || inj.severity === 'severe') {
        banned.push('присед', 'squat', 'разгибание ног', 'разгибания ног', 'leg extension', 'сисси', 'sissy');
      }
    }
    if (syn === 'wrist') mob.add('wrist');
    if (syn === 'elbow_epicondylitis') banned.push('француз', 'skullcrusher');
  }
  return {
    mobilityRestrictions: [...mob],
    syndromeBannedNeedles: banned,
    avoidAxialLoad: avoidAxial,
  };
}

/**
 * strength-sport-ta-masters.engine.ts — периодизация Masters (35+).
 *
 * Источники:
 * - IMWA Handbook 2025/26: 5-летние группы M35-39 … M90+, W35-39 … W90+; Q-Masters.
 * - Huebner 2022 (PMID 35270401, n=1051): типично 3-4 сессии/нед по 1-2 ч;
 *   35-44 и 45-59 ≈ 7.5 ч/нед (в обсуждении 6-10), 60+ ≈ 6 ч/нед (4-7);
 *   older males 3 д/нед, older females 4 д/нед. Авторы прямо пишут, что данных
 *   о нагрузке/интенсивности/периодизации не собирали и «recommendations for
 *   optimal training regimens cannot be made».
 * - Huebner 2020 (PMID 33275639, n=958): 3-4 д/нед по 1-2 ч, возраст 34-87.
 * - Huebner 2019 (PMID 31169792, n=10225): доля результата от результата в 35 лет —
 *   40 лет 0.947 ♂ / 0.952 ♀, 60 лет 0.723 ♂ / 0.604 ♀.
 * - Winwood 2026 (PMID 42611173, SR): тейпер силовых видов 5-9 дней, объём −40-45%,
 *   пик объёма за 4-6 нед, пик интенсивности за 2-3 нед; по возрасту не стратифицирован.
 *
 * Чего здесь НЕТ и почему: процентов «от молодых», сетов/упражнение и таблиц %1RM
 * по возрастным бэндам в источниках нет. Такие числа не выдумываются — вместо
 * этого модуль отдаёт проверяемые ориентиры практики и частотный кап.
 */

import type { StrengthSportMastersInfo } from './strength-sport.types';

const SOURCE =
  'IMWA Handbook 2025/26 — https://www.imwa-reg.com/assets/pdfs/2025_26_IMWA_HANDBOOK.pdf; ' +
  'Huebner 2022 PMID 35270401; Huebner 2020 PMID 33275639; Huebner 2019 PMID 31169792; ' +
  'Winwood 2026 PMID 42611173';

/**
 * Доля результата относительно результата в 35 лет. Между опубликованными
 * точками (40 и 60 лет) — линейная интерполяция; после 60 не экстраполируем
 * (данных нет) и возвращаем значение 60 лет как ориентир, не потолок.
 */
function expectedResultShare(age: number, sex?: 'male' | 'female'): number {
  const at40 = sex === 'female' ? 0.952 : 0.947;
  const at60 = sex === 'female' ? 0.604 : 0.723;
  if (age <= 35) return 1;
  if (age <= 40) return Math.round((1 + ((at40 - 1) * (age - 35)) / 5) * 1000) / 1000;
  if (age <= 60) return Math.round((at40 + ((at60 - at40) * (age - 40)) / 20) * 1000) / 1000;
  return at60;
}

export function mastersInfo(age?: number | null, sex?: 'male' | 'female'): StrengthSportMastersInfo | null {
  if (age == null || !Number.isFinite(Number(age))) return null;
  const a = Math.floor(Number(age));
  if (a < 35) return null;

  const bandStart = a >= 90 ? 90 : 35 + Math.floor((a - 35) / 5) * 5;
  const ageGroup = bandStart >= 90 ? '90+' : `${bandStart}-${bandStart + 4}`;
  // 50+: частота 3, женщины 4 (Huebner 2022); 35-49 — 4 как у взрослых.
  const frequencyCap = a >= 50 ? (sex === 'female' ? 4 : 3) : 4;
  const over60 = a >= 60;
  const sessionsRange: [number, number] = a >= 50 ? (sex === 'female' ? [3, 4] : [3, 3]) : [3, 4];
  const weeklyHoursRange: [number, number] = over60 ? [4, 7] : [6, 10];
  const share = expectedResultShare(a, sex);

  return {
    ageGroup,
    frequencyCap,
    sessionsRange,
    weeklyHoursRange,
    taperDaysRange: [5, 9],
    taperVolumeDropPct: [40, 45],
    expectedResultShare: share,
    periodizationNote: (() => {
      const sessionsLabel =
        sessionsRange[0] === sessionsRange[1] ? String(sessionsRange[0]) : `${sessionsRange[0]}-${sessionsRange[1]}`;
      // После 60 лет данные Huebner 2019 не тянутся дальше: показываем значение
      // 60 лет с честной оговоркой, а не «результат к 70 годам».
      const shareLabel = a > 60 ? 'на 60 лет (данных после 60 нет)' : `к ${a} годам`;
      return (
        `Практика masters: ${sessionsLabel} сессий/нед по 1-2 ч, ` +
        `${weeklyHoursRange[0]}-${weeklyHoursRange[1]} ч/нед${over60 ? ' (60+)' : ''}; ` +
        `тейпер 5-9 дней с объёмом −40-45%. Ориентир результата ${shareLabel} ≈ ${Math.round(share * 100)}% от 35 лет. ` +
        `Числа сетов/%1RM для masters в источниках нет — объём не корректируем «на глаз».`
      );
    })(),
    note:
      'IWF Masters — 5-летние группы; 3-4 сессии/нед, больше — только при индивидуальной переносимости; ' +
      'Q-Masters считается IMWA, не Sinclair-ом.',
    source: SOURCE,
  };
}

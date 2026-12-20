/**
 * voice-workout-command.engine.ts — разбор коротких голосовых команд в зале.
 *
 * Работает офлайн и без побочных эффектов: UI сам решает, что подтвердить.
 * Команды записи подхода («запиши 82.5 на 8, RIR 2») требуют подтверждения в UI;
 * команды отдыха/паузы применяются сразу.
 */
import { formatWeight, lbToKg, type ProfileUnits } from '../core/profile-units';

export type VoiceWorkoutCommand =
  | { type: 'rest_delta'; deltaSec: number }
  | { type: 'rest_skip' }
  | { type: 'pause'; paused: boolean }
  | { type: 'repeat_set' }
  | { type: 'log_set'; weight: number; reps: number; rir?: number }
  | { type: 'unknown'; raw: string };

const NUM_WORDS: Record<string, number> = {
  ноль: 0,
  один: 1,
  одну: 1,
  два: 2,
  две: 2,
  три: 3,
  четыре: 4,
  пять: 5,
  шесть: 6,
  семь: 7,
  восемь: 8,
  девять: 9,
  десять: 10,
  пятнадцать: 15,
  двадцать: 20,
  тридцать: 30,
  сорок: 40,
  сорокпять: 45,
  шестьдесят: 60,
  девяносто: 90,
  сто: 100,
};

function normalizeText(raw: string): string {
  let t = String(raw ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/[,;]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // «плюс тридцать секунд» → «плюс 30 секунд» (простые числительные).
  // Не используем \b: в JS это ASCII-граница и с кириллицей не работает.
  t = t
    .split(' ')
    .map((tok) => {
      const bare = tok.replace(/[.!?]+$/g, '');
      const suffix = tok.slice(bare.length);
      const n = NUM_WORDS[bare];
      return n !== undefined ? String(n) + suffix : tok;
    })
    .join(' ');
  return t;
}

export function parseVoiceWorkoutCommand(raw: string, units: ProfileUnits = 'metric'): VoiceWorkoutCommand {
  const text = normalizeText(raw);
  if (!text) return { type: 'unknown', raw: String(raw ?? '') };

  // Отдых: «плюс 30 секунд», «добавь 15», «минус 15 секунд», «убери 15».
  const deltaMatch = text.match(
    /(плюс|плюсую|добавь|продли|больше|минус|убери|уменьши|сократи|меньше)\s*(?:на\s*)?(\d{1,3})\s*(?:сек(?:унд[аы]?)?|с)?/,
  );
  if (deltaMatch) {
    const sign = /^(плюс|плюсую|добавь|продли|больше)/.test(deltaMatch[1]) ? 1 : -1;
    const sec = Math.max(1, Math.min(600, Math.round(Number(deltaMatch[2]) || 0)));
    if (sec > 0) return { type: 'rest_delta', deltaSec: sign * sec };
  }
  if (/(пропусти|пропустить|сбрось|хватит)/.test(text) && /(отдых|таймер|перерыв|пропусти|хватит)/.test(text)) {
    return { type: 'rest_skip' };
  }
  if (/(пауза|останови|стоп тренировк|поставь на паузу)/.test(text)) {
    return { type: 'pause', paused: true };
  }
  if (/(продолжи|возобнови|сними паузу|поехали)/.test(text)) {
    return { type: 'pause', paused: false };
  }
  if (/(повтори|как в прошлый раз|прошлый подход|так же)/.test(text)) {
    return { type: 'repeat_set' };
  }

  // «запиши 82.5 на 8», «записать 80 кг на 10 повторений rir 2», «82.5 на 8 rir 1».
  // Явные единицы после веса важнее профиля: «кг» всегда кг, «lb/lbs/фунт/паунд» всегда lb.
  const logMatch =
    text.match(
      /(?:запиши|записать|залогируй|лог)\s*(?:подход\s*)?(\d+(?:\.\d+)?)\s*(кг|килограмм[а-яё]*|lbs?|фунт[а-яё]*|паунд[а-яё]*)?\s*(?:на|х|x|\*)\s*(\d+)(?:\s*(?:повтор[а-яё]*|раз[а-яё]*))?(?:\s*rir\s*(\d{1,2}))?/,
    ) ||
    text.match(
      /(\d+(?:\.\d+)?)\s*(кг|килограмм[а-яё]*|lbs?|фунт[а-яё]*|паунд[а-яё]*)?\s*(?:на|х|x|\*)\s*(\d+)(?:\s*rir\s*(\d{1,2}))?/,
    );
  if (logMatch) {
    const rawWeight = Number(logMatch[1]) || 0;
    const unitToken = String(logMatch[2] || '');
    const poundToken = /^(?:lbs?|фунт|паунд)/.test(unitToken);
    const kgToken = /^(?:кг|килограмм)/.test(unitToken);
    // Канон результата — кг: голое число без единицы трактуем в единицах профиля.
    const canonicalKg = poundToken
      ? lbToKg(rawWeight)
      : kgToken
        ? rawWeight
        : units === 'imperial'
          ? lbToKg(rawWeight)
          : rawWeight;
    const weight = Math.max(0, Math.min(500, Math.round(canonicalKg * 10) / 10));
    const reps = Math.max(1, Math.min(100, Math.round(Number(logMatch[3]) || 1)));
    let rir: number | undefined;
    if (logMatch[4] !== undefined) {
      const n = Number(logMatch[4]);
      if (Number.isFinite(n) && n >= 0 && n <= 10) rir = Math.round(n);
    }
    return { type: 'log_set', weight, reps, ...(rir !== undefined ? { rir } : {}) };
  }
  return { type: 'unknown', raw: String(raw ?? '') };
}

/** Человеческая подпись команды для подтверждения/озвучки. */
export function voiceCommandLabel(cmd: VoiceWorkoutCommand, units: ProfileUnits = 'metric'): string {
  switch (cmd.type) {
    case 'rest_delta':
      return `${cmd.deltaSec > 0 ? '+' : '−'}${Math.abs(cmd.deltaSec)} с отдыха`;
    case 'rest_skip':
      return 'Пропустить отдых';
    case 'pause':
      return cmd.paused ? 'Пауза тренировки' : 'Продолжить тренировку';
    case 'repeat_set':
      return 'Повторить подход как в прошлый раз';
    case 'log_set':
      return `Записать ${formatWeight(cmd.weight, units)} × ${cmd.reps}${cmd.rir !== undefined ? ` · RIR ${cmd.rir}` : ''}`;
    default:
      return 'Команда не распознана';
  }
}

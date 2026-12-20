import { describe, it, expect } from 'vitest';
import { parseVoiceWorkoutCommand, voiceCommandLabel } from '../voice-workout-command.engine';

describe('voice-workout-command.engine: голосовые команды зала', () => {
  it('распознаёт ±секунды отдыха цифрами и словами', () => {
    expect(parseVoiceWorkoutCommand('плюс 30 секунд')).toEqual({ type: 'rest_delta', deltaSec: 30 });
    expect(parseVoiceWorkoutCommand('добавь пятнадцать')).toEqual({ type: 'rest_delta', deltaSec: 15 });
    expect(parseVoiceWorkoutCommand('минус 15')).toEqual({ type: 'rest_delta', deltaSec: -15 });
  });

  it('распознаёт пропуск отдыха, паузу и продолжение', () => {
    expect(parseVoiceWorkoutCommand('пропусти отдых')).toEqual({ type: 'rest_skip' });
    expect(parseVoiceWorkoutCommand('пауза')).toEqual({ type: 'pause', paused: true });
    expect(parseVoiceWorkoutCommand('продолжить тренировку')).toEqual({ type: 'pause', paused: false });
  });

  it('распознаёт повтор подхода', () => {
    expect(parseVoiceWorkoutCommand('повтори подход')).toEqual({ type: 'repeat_set' });
  });

  it('распознаёт запись подхода с весом, повторами и RIR', () => {
    expect(parseVoiceWorkoutCommand('запиши 82,5 на 8, RIR 2')).toEqual({
      type: 'log_set',
      weight: 82.5,
      reps: 8,
      rir: 2,
    });
    expect(parseVoiceWorkoutCommand('80 кг на 10 повторений')).toEqual({
      type: 'log_set',
      weight: 80,
      reps: 10,
    });
  });

  it('неизвестная строка не превращается в запись подхода', () => {
    expect(parseVoiceWorkoutCommand('привет').type).toBe('unknown');
    expect(parseVoiceWorkoutCommand('').type).toBe('unknown');
  });

  it('даёт подпись для подтверждения', () => {
    expect(voiceCommandLabel({ type: 'log_set', weight: 82.5, reps: 8, rir: 2 })).toContain('82.5 кг × 8');
    expect(voiceCommandLabel({ type: 'rest_delta', deltaSec: -15 })).toContain('−15');
  });
});

/**
 * apk-share-locale-w30.test.ts — волна 30: общий хелпер исхода выдачи знает
 * локаль интерфейса. RU-дефолт байт-в-байт прежний, EN — 💾 Saved/📤 Shared/
 * 📋 Copied/⚠ Failed; profile-i18n.shareOutcomeText берёт подписи оттуда же,
 * но снимает эмодзи-префиксы для UI профиля (UI-W2b/W2c).
 */
import { describe, expect, it } from 'vitest';
import { shareOutcomeLabel } from '../apk-share';
import { shareOutcomeText } from '../../ui/screens/ProfileScreen_v2/profile-i18n';

describe('shareOutcomeLabel — локаль (волна 30)', () => {
  it('RU по умолчанию и явный ru байт-в-байт прежние', () => {
    expect(shareOutcomeLabel('saved')).toBe('💾 Сохранено');
    expect(shareOutcomeLabel('shared')).toBe('📤 Отправлено');
    expect(shareOutcomeLabel('copied')).toBe('📋 Скопировано');
    expect(shareOutcomeLabel('failed')).toBe('⚠ Не удалось');
    expect(shareOutcomeLabel('saved', 'ru')).toBe(shareOutcomeLabel('saved'));
    expect(shareOutcomeLabel('shared', 'ru')).toBe(shareOutcomeLabel('shared'));
    expect(shareOutcomeLabel('copied', 'ru')).toBe(shareOutcomeLabel('copied'));
    expect(shareOutcomeLabel('failed', 'ru')).toBe(shareOutcomeLabel('failed'));
  });

  it('EN отдаёт английские подписи для всех исходов', () => {
    expect(shareOutcomeLabel('saved', 'en')).toBe('💾 Saved');
    expect(shareOutcomeLabel('shared', 'en')).toBe('📤 Shared');
    expect(shareOutcomeLabel('copied', 'en')).toBe('📋 Copied');
    expect(shareOutcomeLabel('failed', 'en')).toBe('⚠ Failed');
    expect(shareOutcomeLabel('unknown' as never, 'en')).toBe('⚠ Failed');
  });

  it('shareOutcomeText: подписи из общего хелпера, но без эмодзи-префиксов (UI-W2b/W2c)', () => {
    const plain = (s: string) =>
      s
        .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
    for (const outcome of ['saved', 'shared', 'copied', 'failed'] as const) {
      expect(shareOutcomeText(outcome, 'ru')).toBe(plain(shareOutcomeLabel(outcome)));
      expect(shareOutcomeText(outcome, 'en')).toBe(plain(shareOutcomeLabel(outcome, 'en')));
    }
    expect(shareOutcomeText('saved', 'en')).toBe('Saved');
    expect(shareOutcomeText('shared', 'en')).toBe('Shared');
    expect(shareOutcomeText('copied', 'en')).toBe('Copied');
    expect(shareOutcomeText('failed', 'en')).toBe('Failed');
    expect(shareOutcomeText('unknown', 'en')).toBe('Failed');
  });
});

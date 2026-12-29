/**
 * profile-notes-desktop.test.tsx — честный текст про диктовку в Windows-версии.
 *
 * Проверяем то, что видит человек:
 *  • распознавателя Windows нет → подсказка называет «Параметры → Время и
 *    язык → Речь», а не общее «недоступно»;
 *  • распознаватель установлен → строка источника говорит «распознаватель
 *    речи Windows», подсказки нет;
 *  • EN-локаль переводит оба текста.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';

vi.mock('../../../../core/native-bridge', () => ({
  pickPhoto: vi.fn(),
  registerBackInterceptor: () => () => {},
  runBackInterceptors: () => false,
}));

vi.mock('../../../../core/apk-share', () => ({
  saveBlobApk: vi.fn(async () => 'saved'),
  copyOrShareText: vi.fn(async () => 'copied'),
  saveTextFileApk: vi.fn(async () => 'saved'),
  shareOutcomeLabel: (outcome: string) => (outcome === 'saved' ? 'Сохранено' : 'Не удалось'),
}));

import { resetAppPlatformCache } from '../../../../core/app-platform';
import { setLocale } from '../../../../data/interactions-labels';
import { ProfileNotesTab } from '../ProfileNotesTab';

function installDesktop(recognizers: Array<{ culture: string; name: string }>) {
  const openExternal = vi.fn(async () => true);
  (window as unknown as { heDesktop?: unknown }).heDesktop = {
    isDesktop: true,
    getSpeechCapabilities: vi.fn(async () => ({ ok: true, recognizers, error: '' })),
    openExternal,
  };
  resetAppPlatformCache();
  return { openExternal };
}

function removeDesktop() {
  delete (window as unknown as { heDesktop?: unknown }).heDesktop;
  resetAppPlatformCache();
}

const hintText = (c: HTMLElement) => c.querySelector('[data-notes="dictation-hint"]')?.textContent ?? '';
const sourceText = (c: HTMLElement) => c.querySelector('[data-notes="speech-source"]')?.textContent ?? '';
const openEditor = (c: HTMLElement) => fireEvent.click(c.querySelector('[data-notes="new"]') as HTMLElement);

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  removeDesktop();
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  removeDesktop();
  setLocale('ru');
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('заметки · Windows desktop · диктовка', () => {
  it('распознавателя речи нет — подсказка про Параметры → Время и язык → Речь и кнопка параметров', async () => {
    const { openExternal } = installDesktop([]);
    const { container } = render(<ProfileNotesTab />);
    openEditor(container);
    await waitFor(() => {
      expect(hintText(container)).toContain('В Windows не установлен распознаватель речи');
      expect(hintText(container)).toContain('Время и язык');
      expect(hintText(container)).toContain('Речь');
      expect(hintText(container)).toContain('расшифровка останется за вами');
      expect(hintText(container)).not.toContain('Речь в текст здесь недоступна');
    });
    expect(sourceText(container)).toBe('');
    const settings = container.querySelector('[data-notes="speech-settings"]') as HTMLElement | null;
    expect(settings).not.toBeNull();
    expect(settings?.textContent).toContain('Открыть параметры речи Windows');
    expect(parseInt(settings?.style.minHeight ?? '', 10)).toBeGreaterThanOrEqual(44);
    fireEvent.click(settings as HTMLElement);
    await waitFor(() => expect(openExternal).toHaveBeenCalledWith('ms-settings:speech'));
  });

  it('распознаватель Windows установлен — строка источника называет его, подсказки и кнопки нет', async () => {
    installDesktop([{ culture: 'ru-RU', name: 'Microsoft Speech Recognizer 8.0 for Windows (Russian - Russia)' }]);
    const { container } = render(<ProfileNotesTab />);
    openEditor(container);
    await waitFor(() => expect(sourceText(container)).toContain('Распознавание: распознаватель речи Windows'));
    expect(sourceText(container)).toBe('Распознавание: распознаватель речи Windows');
    expect(container.querySelector('[data-notes="dictation-hint"]')).toBeNull();
    expect(container.querySelector('[data-notes="speech-settings"]')).toBeNull();
  });

  it('несколько распознавателей — культуры установлены и видны в строке источника', async () => {
    installDesktop([
      { culture: 'ru-RU', name: 'Microsoft Speech Recognizer 8.0 for Windows (Russian - Russia)' },
      { culture: 'en-US', name: 'MSR English (United States)' },
    ]);
    const { container } = render(<ProfileNotesTab />);
    openEditor(container);
    await waitFor(() =>
      expect(sourceText(container)).toBe('Распознавание: распознаватель речи Windows (ru-RU, en-US)'),
    );
    expect(container.querySelector('[data-notes="dictation-hint"]')).toBeNull();
    expect(container.querySelector('[data-notes="speech-settings"]')).toBeNull();
  });

  it('EN: подсказка без распознавателя — со Settings → Time & Language → Speech и кнопкой', async () => {
    setLocale('en');
    const { openExternal } = installDesktop([]);
    const { container } = render(<ProfileNotesTab />);
    openEditor(container);
    await waitFor(() => {
      expect(hintText(container)).toContain('No Windows speech recognizer is installed');
      expect(hintText(container)).toContain('Time & Language');
      expect(hintText(container)).toContain('Speech');
    });
    const settings = container.querySelector('[data-notes="speech-settings"]') as HTMLElement | null;
    expect(settings?.textContent).toContain('Open Windows speech settings');
    fireEvent.click(settings as HTMLElement);
    await waitFor(() => expect(openExternal).toHaveBeenCalledWith('ms-settings:speech'));
  });

  it('EN: распознаватель есть — Recognition: Windows speech recognizer', async () => {
    setLocale('en');
    installDesktop([{ culture: 'en-US', name: 'MSR English (United States)' }]);
    const { container } = render(<ProfileNotesTab />);
    openEditor(container);
    await waitFor(() => expect(sourceText(container)).toContain('Recognition: Windows speech recognizer'));
    expect(sourceText(container)).toBe('Recognition: Windows speech recognizer');
    expect(container.querySelector('[data-notes="dictation-hint"]')).toBeNull();
  });

  it('EN: несколько распознавателей — культуры в строке источника', async () => {
    setLocale('en');
    installDesktop([
      { culture: 'en-US', name: 'MSR English (United States)' },
      { culture: 'ru-RU', name: 'RU' },
    ]);
    const { container } = render(<ProfileNotesTab />);
    openEditor(container);
    await waitFor(() => expect(sourceText(container)).toBe('Recognition: Windows speech recognizer (en-US, ru-RU)'));
  });

  it('не desktop — кнопки параметров речи Windows нет, подсказка общая', async () => {
    const { container } = render(<ProfileNotesTab />);
    openEditor(container);
    await waitFor(() => expect(hintText(container)).toContain('недоступна'));
    expect(hintText(container)).not.toContain('Windows');
    expect(container.querySelector('[data-notes="speech-settings"]')).toBeNull();
  });
});

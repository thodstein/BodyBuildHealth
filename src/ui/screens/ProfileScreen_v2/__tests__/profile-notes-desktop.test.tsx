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
  (window as unknown as { heDesktop?: unknown }).heDesktop = {
    isDesktop: true,
    getSpeechCapabilities: vi.fn(async () => ({ ok: true, recognizers, error: '' })),
  };
  resetAppPlatformCache();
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
  it('распознавателя речи нет — подсказка про Параметры → Время и язык → Речь', async () => {
    installDesktop([]);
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
  });

  it('распознаватель Windows установлен — строка источника называет его, подсказки нет', async () => {
    installDesktop([{ culture: 'ru-RU', name: 'Microsoft Speech Recognizer 8.0 for Windows (Russian - Russia)' }]);
    const { container } = render(<ProfileNotesTab />);
    openEditor(container);
    await waitFor(() => expect(sourceText(container)).toContain('Распознавание: распознаватель речи Windows'));
    expect(container.querySelector('[data-notes="dictation-hint"]')).toBeNull();
  });

  it('EN: подсказка без распознавателя — со Settings → Time & Language → Speech', async () => {
    setLocale('en');
    installDesktop([]);
    const { container } = render(<ProfileNotesTab />);
    openEditor(container);
    await waitFor(() => {
      expect(hintText(container)).toContain('No Windows speech recognizer is installed');
      expect(hintText(container)).toContain('Time & Language');
      expect(hintText(container)).toContain('Speech');
    });
  });

  it('EN: распознаватель есть — Recognition: Windows speech recognizer', async () => {
    setLocale('en');
    installDesktop([{ culture: 'en-US', name: 'MSR English (United States)' }]);
    const { container } = render(<ProfileNotesTab />);
    openEditor(container);
    await waitFor(() => expect(sourceText(container)).toContain('Recognition: Windows speech recognizer'));
    expect(container.querySelector('[data-notes="dictation-hint"]')).toBeNull();
  });
});

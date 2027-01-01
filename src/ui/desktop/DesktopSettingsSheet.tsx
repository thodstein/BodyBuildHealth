/**
 * DesktopSettingsSheet.tsx — лист настроек Windows-оболочки (Precision Glass Workspace).
 *
 * Оверлей-шит с вертикальной навигацией категорий: «Внешний вид» (тема,
 * плотность, стекло, анимации через desktop-prefs), «Windows» (трей,
 * автозапуск, глобальный хоткей быстрого ввода), «Клавиши» (переназначение
 * сочетаний), «Обновления» (карточка обновлений, бета-канал, «Что нового»),
 * «Безопасность входа», «Данные» (переходы в профиль, хранилище/видео),
 * «Диагностика» (локальный журнал, повтор обучения) и «О приложении»
 * (версия, платформа, диагностика, «Что нового»).
 *
 * Доступность: role=dialog + aria-modal, фокус-трап (Tab/Shift+Tab), возврат
 * фокуса на элемент-источник, Escape и клик по подложке закрывают лист,
 * блокировка прокрутки body; категории — tablist/tab/tabpanel с roving
 * tabindex и стрелками ↑/↓/←/→/Home/End.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { desktopGetSettings, desktopInfoSync, desktopSetSettings } from '../../core/desktop-bridge';
import {
  REBINDABLE_KEYBINDINGS,
  effectiveKey,
  loadKeybindings,
  resetAllKeybindings,
  resetKeybinding,
  saveKeybindings,
  setKeybinding,
  type KeybindingGroup,
  type KeybindingOverrides,
} from '../../core/desktop-keybindings';
import { resetOnboarding } from '../../core/desktop-onboarding';
import { comboFromShortcutEvent, KEYBINDING_GROUP_LABELS } from '../../core/desktop-shortcuts';
import {
  setDesktopPrefs,
  setDesktopThemeMode,
  setDesktopUiScale,
  useDesktopPrefs,
  type DesktopDensity,
  type DesktopGlass,
  type DesktopMotion,
  type DesktopTheme,
  type DesktopUiScale,
} from '../../core/desktop-prefs';
import { pick, setLocale, useLocale, type Locale } from '../../data/interactions-labels';
import { DesktopDiagnosticsPanel } from './DesktopDiagnosticsPanel';
import { DesktopIcon, type DesktopIconName } from './DesktopIcons';
import { DesktopSecurityCard } from './DesktopSecurityCard';
import { DesktopStoragePanel } from './DesktopStoragePanel';
import { DesktopUpdateCard } from './DesktopUpdateCard';
import { DesktopWindowsCard } from './DesktopWindowsCard';

export interface DesktopSettingsSheetProps {
  open: boolean;
  onClose: () => void;
  onOpenRoute: (route: { tab: string; subTab: string | null }, title?: string) => void;
  onOpenShortcuts?: () => void;
}

type SettingsCategory = 'appearance' | 'windows' | 'keys' | 'updates' | 'security' | 'data' | 'diagnostics' | 'about';

interface SettingsSection {
  id: SettingsCategory;
  ru: string;
  en: string;
  icon: DesktopIconName;
}

const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  { id: 'appearance', ru: 'Внешний вид', en: 'Appearance', icon: 'theme' },
  { id: 'windows', ru: 'Windows', en: 'Windows', icon: 'sidebar' },
  { id: 'keys', ru: 'Клавиши', en: 'Shortcuts', icon: 'keyboard' },
  { id: 'updates', ru: 'Обновления', en: 'Updates', icon: 'refresh' },
  { id: 'security', ru: 'Безопасность входа', en: 'Sign-in security', icon: 'support' },
  { id: 'data', ru: 'Данные', en: 'Data', icon: 'journal' },
  { id: 'diagnostics', ru: 'Диагностика', en: 'Diagnostics', icon: 'settings' },
  { id: 'about', ru: 'О приложении', en: 'About', icon: 'brand' },
];

const PANEL_ID = 'd-settings-panel';

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface SegOption<T extends string | number> {
  value: T;
  label: string;
}

interface SegRowProps<T extends string | number> {
  name: string;
  label: string;
  hint: string;
  groupLabel: string;
  options: readonly SegOption<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}

function SegRow<T extends string | number>({
  name,
  label,
  hint,
  groupLabel,
  options,
  value,
  onChange,
  disabled = false,
}: SegRowProps<T>) {
  return (
    <div className="d-settings-row" data-settings-row={name}>
      <div className="d-settings-row-label">
        <span>{label}</span>
        <small>{hint}</small>
      </div>
      <div className="d-settings-row-control">
        <div className="d-seg" role="group" aria-label={groupLabel} data-seg={name}>
          {options.map((option) => {
            const selected = option.value === value;
            return (
              <button
                key={option.value}
                type="button"
                className={`d-seg-btn${selected ? ' is-active' : ''}`}
                aria-pressed={selected}
                data-value={option.value}
                disabled={disabled}
                onClick={() => onChange(option.value)}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

type ThemeChoice = DesktopTheme | 'system';

const AppearanceSection: React.FC<{ locale: Locale; onOpenShortcuts?: () => void }> = ({ locale, onOpenShortcuts }) => {
  const prefs = useDesktopPrefs();
  const themeValue: ThemeChoice = prefs.themeMode === 'system' ? 'system' : prefs.theme;
  return (
    <div className="d-settings-section" data-settings-section="appearance">
      <SegRow<ThemeChoice>
        name="theme"
        label={pick(locale, 'Тема', 'Theme')}
        hint={pick(locale, 'Цветовая схема интерфейса', 'Interface color scheme')}
        groupLabel={pick(locale, 'Тема', 'Theme')}
        value={themeValue}
        onChange={(theme) => {
          if (theme === 'system') setDesktopThemeMode('system');
          else setDesktopPrefs({ theme });
        }}
        options={[
          { value: 'dark', label: pick(locale, 'Тёмная', 'Dark') },
          { value: 'light', label: pick(locale, 'Светлая', 'Light') },
          { value: 'amoled', label: 'AMOLED' },
          { value: 'system', label: pick(locale, 'Системная', 'System') },
        ]}
      />
      <SegRow<DesktopDensity>
        name="density"
        label={pick(locale, 'Плотность', 'Density')}
        hint={pick(locale, 'Размер отступов и высота строк', 'Spacing and row height')}
        groupLabel={pick(locale, 'Плотность', 'Density')}
        value={prefs.density}
        onChange={(density) => setDesktopPrefs({ density })}
        options={[
          { value: 'comfortable', label: pick(locale, 'Комфортная', 'Comfortable') },
          { value: 'compact', label: pick(locale, 'Компактная', 'Compact') },
        ]}
      />
      <SegRow<DesktopGlass>
        name="glass"
        label={pick(locale, 'Стекло', 'Glass')}
        hint={pick(
          locale,
          'Полупрозрачные панели; «Авто» отключает стекло при уменьшенной прозрачности Windows',
          'Translucent panels; “Auto” turns glass off when Windows reduces transparency',
        )}
        groupLabel={pick(locale, 'Стекло', 'Glass')}
        value={prefs.glass}
        onChange={(glass) => setDesktopPrefs({ glass })}
        options={[
          { value: 'on', label: pick(locale, 'Вкл', 'On') },
          { value: 'off', label: pick(locale, 'Выкл', 'Off') },
          { value: 'auto', label: pick(locale, 'Авто', 'Auto') },
        ]}
      />
      <SegRow<DesktopMotion>
        name="motion"
        label={pick(locale, 'Анимации', 'Motion')}
        hint={pick(
          locale,
          'Переходы и анимации; «Уменьшенные» отключают их принудительно',
          'Transitions and animations; “Reduced” turns them off',
        )}
        groupLabel={pick(locale, 'Анимации', 'Motion')}
        value={prefs.motion}
        onChange={(motion) => setDesktopPrefs({ motion })}
        options={[
          { value: 'full', label: pick(locale, 'Полные', 'Full') },
          { value: 'reduced', label: pick(locale, 'Уменьшенные', 'Reduced') },
        ]}
      />
      <SegRow<'horizontal' | 'vertical'>
        name="tabsLayout"
        label={pick(locale, 'Панель вкладок', 'Tab bar')}
        hint={pick(locale, 'Сверху над содержимым или вертикально слева', 'On top or vertically on the left')}
        groupLabel={pick(locale, 'Панель вкладок', 'Tab bar')}
        value={prefs.verticalTabs ? 'vertical' : 'horizontal'}
        onChange={(value) => setDesktopPrefs({ verticalTabs: value === 'vertical' })}
        options={[
          { value: 'horizontal', label: pick(locale, 'Сверху', 'Top') },
          { value: 'vertical', label: pick(locale, 'Слева', 'Left') },
        ]}
      />
      <SegRow<'off' | 'on'>
        name="amoledArt"
        label={pick(locale, 'Тонкий арт в AMOLED', 'Thin art in AMOLED')}
        hint={pick(
          locale,
          'Тонкие линии фонового арта на чистом чёрном; по умолчанию выкл — экономия OLED',
          'Thin background line art on pure black; off by default to save OLED power',
        )}
        groupLabel={pick(locale, 'Тонкий арт в AMOLED', 'Thin art in AMOLED')}
        value={prefs.amoledArt ? 'on' : 'off'}
        onChange={(value) => setDesktopPrefs({ amoledArt: value === 'on' })}
        options={[
          { value: 'off', label: pick(locale, 'Выкл', 'Off') },
          { value: 'on', label: pick(locale, 'Вкл', 'On') },
        ]}
      />
      <SegRow<DesktopUiScale>
        name="uiScale"
        label={pick(locale, 'Масштаб интерфейса', 'Interface scale')}
        hint={pick(locale, 'Масштаб окна: 100, 110, 125, 150 или 200%', 'Window zoom: 100, 110, 125, 150 or 200%')}
        groupLabel={pick(locale, 'Масштаб интерфейса', 'Interface scale')}
        value={prefs.uiScale}
        onChange={(scale) => setDesktopUiScale(scale)}
        options={[
          { value: 100, label: '100%' },
          { value: 110, label: '110%' },
          { value: 125, label: '125%' },
          { value: 150, label: '150%' },
          { value: 200, label: '200%' },
        ]}
      />
      <SegRow<Locale>
        name="language"
        label={pick(locale, 'Язык', 'Language')}
        hint={pick(locale, 'Язык интерфейса', 'Interface language')}
        groupLabel={pick(locale, 'Язык', 'Language')}
        value={locale}
        onChange={(next) => setLocale(next === 'en' ? 'en' : 'ru')}
        options={[
          { value: 'ru', label: 'Русский' },
          { value: 'en', label: 'English' },
        ]}
      />
      <div className="d-settings-row" data-settings-row="shortcuts">
        <div className="d-settings-row-label">
          <span>{pick(locale, 'Горячие клавиши', 'Keyboard shortcuts')}</span>
          <small>{pick(locale, 'Полная карта сочетаний клавиш (F1)', 'Full shortcut map (F1)')}</small>
        </div>
        <div className="d-settings-row-control">
          <button type="button" className="d-btn d-btn-ghost" onClick={() => onOpenShortcuts?.()}>
            <DesktopIcon name="keyboard" size={16} />
            {pick(locale, 'Горячие клавиши', 'Keyboard shortcuts')}
          </button>
        </div>
      </div>
    </div>
  );
};

function readBooleanField(raw: unknown, field: 'quickCaptureHotkey' | 'betaChannel'): boolean | null {
  if (raw === true) return true;
  if (raw === false) return false;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const value = (raw as Record<string, unknown>)[field];
  return typeof value === 'boolean' ? value : null;
}

function dispatchDesktopWhatsNew(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('he:desktop-whats-new'));
}

/**
 * Глобальный хоткей быстрого ввода (Ctrl+Shift+Space): состояние читается из
 * desktop-settings.json, включение проверяется по фактическому ответу main
 * (если ОС не дала зарегистрировать сочетание — «Сочетание занято»).
 */
const QuickCaptureHotkeyRow: React.FC<{ locale: Locale }> = ({ locale }) => {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<'' | 'busy' | 'save'>('');
  const aliveRef = useRef(true);
  const busyRef = useRef(false);

  useEffect(() => {
    aliveRef.current = true;
    let cancelled = false;
    void (async () => {
      try {
        const raw = await desktopGetSettings();
        if (!cancelled) setEnabled(readBooleanField(raw, 'quickCaptureHotkey') === true);
      } catch {
        if (!cancelled) setEnabled(false);
      }
    })();
    return () => {
      cancelled = true;
      aliveRef.current = false;
    };
  }, []);

  const apply = useCallback(async (next: boolean) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await desktopSetSettings({ quickCaptureHotkey: next });
      if (!aliveRef.current) return;
      const parsed = readBooleanField(result, 'quickCaptureHotkey');
      if (parsed === false && next) {
        let actual = false;
        try {
          actual = readBooleanField(await desktopGetSettings(), 'quickCaptureHotkey') === true;
        } catch {
          actual = false;
        }
        if (!aliveRef.current) return;
        setEnabled(actual);
        setError('busy');
        return;
      }
      if (parsed === null) {
        let actual = false;
        try {
          actual = readBooleanField(await desktopGetSettings(), 'quickCaptureHotkey') === true;
        } catch {
          actual = false;
        }
        if (!aliveRef.current) return;
        setEnabled(actual);
        if (actual !== next) setError('save');
        return;
      }
      setEnabled(parsed);
      if (parsed !== next) setError('save');
    } catch {
      if (aliveRef.current) setError('save');
    } finally {
      busyRef.current = false;
      if (aliveRef.current) setBusy(false);
    }
  }, []);

  const errorText =
    error === 'busy'
      ? pick(locale, 'Сочетание занято', 'Shortcut is already in use')
      : error === 'save'
        ? pick(locale, 'Не удалось сохранить настройку', 'Could not save the setting')
        : '';
  const label = pick(locale, 'Быстрый ввод', 'Quick capture');

  return (
    <>
      <SegRow<'off' | 'on'>
        name="quick-capture-hotkey"
        label={label}
        hint={pick(
          locale,
          'Ctrl+Shift+Space — глобальный хоткей: открыть быстрый ввод из любого приложения',
          'Ctrl+Shift+Space — global hotkey: open quick capture from any app',
        )}
        groupLabel={label}
        value={enabled ? 'on' : 'off'}
        disabled={busy}
        onChange={(value) => void apply(value === 'on')}
        options={[
          { value: 'off', label: pick(locale, 'Выкл', 'Off') },
          { value: 'on', label: pick(locale, 'Вкл', 'On') },
        ]}
      />
      {errorText ? (
        <p className="d-settings-note" role="alert" data-settings-error="quick-capture-hotkey">
          {errorText}
        </p>
      ) : null}
    </>
  );
};

/** Бета-канал обновлений (prerelease-сборки GitHub): opt-in в desktop-settings.json. */
const BetaChannelRow: React.FC<{ locale: Locale }> = ({ locale }) => {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const aliveRef = useRef(true);
  const busyRef = useRef(false);

  useEffect(() => {
    aliveRef.current = true;
    let cancelled = false;
    void (async () => {
      try {
        const raw = await desktopGetSettings();
        if (!cancelled) setEnabled(readBooleanField(raw, 'betaChannel') === true);
      } catch {
        if (!cancelled) setEnabled(false);
      }
    })();
    return () => {
      cancelled = true;
      aliveRef.current = false;
    };
  }, []);

  const apply = useCallback(async (next: boolean) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(false);
    try {
      const result = await desktopSetSettings({ betaChannel: next });
      if (!aliveRef.current) return;
      const parsed = readBooleanField(result, 'betaChannel');
      if (parsed !== null) {
        setEnabled(parsed);
        if (parsed !== next) setError(true);
        return;
      }
      let actual: boolean | null = null;
      try {
        actual = readBooleanField(await desktopGetSettings(), 'betaChannel');
      } catch {
        actual = null;
      }
      if (!aliveRef.current) return;
      if (actual === null) {
        setError(true);
        return;
      }
      setEnabled(actual);
      if (actual !== next) setError(true);
    } catch {
      if (aliveRef.current) setError(true);
    } finally {
      busyRef.current = false;
      if (aliveRef.current) setBusy(false);
    }
  }, []);

  const label = pick(locale, 'Бета-канал', 'Beta channel');

  return (
    <>
      <SegRow<'off' | 'on'>
        name="beta-channel"
        label={label}
        hint={pick(
          locale,
          'Предрелизные сборки обновлений (prerelease); проверка целостности не ослабляется',
          'Pre-release update builds (prerelease); integrity checks stay enabled',
        )}
        groupLabel={label}
        value={enabled ? 'on' : 'off'}
        disabled={busy}
        onChange={(value) => void apply(value === 'on')}
        options={[
          { value: 'off', label: pick(locale, 'Выкл', 'Off') },
          { value: 'on', label: pick(locale, 'Вкл', 'On') },
        ]}
      />
      {error ? (
        <p className="d-settings-note" role="alert" data-settings-error="beta-channel">
          {pick(locale, 'Не удалось сохранить бета-канал', 'Could not save the beta channel')}
        </p>
      ) : null}
    </>
  );
};

const KEYBINDING_GROUP_ORDER: KeybindingGroup[] = ['navigation', 'tabs', 'view', 'system'];

interface KeybindingErrorState {
  id: string;
  reason: 'invalid' | 'reserved' | 'conflict';
  conflictWith?: string;
}

function keybindingErrorText(locale: Locale, error: KeybindingErrorState): string {
  if (error.reason === 'conflict') {
    const conflict = error.conflictWith
      ? REBINDABLE_KEYBINDINGS.find((def) => def.id === error.conflictWith)
      : undefined;
    const label = conflict ? pick(locale, conflict.labelRu, conflict.labelEn) : error.conflictWith || '';
    return pick(locale, `Занято командой «${label}»`, `Taken by “${label}”`);
  }
  if (error.reason === 'reserved') return pick(locale, 'Зарезервировано системой', 'Reserved by the system');
  return pick(locale, 'Недопустимая комбинация', 'Invalid combination');
}

/** «Клавиши»: переназначение сочетаний (he_desktop_keybindings_v1), конфликты и сброс. */
const KeysSection: React.FC<{ locale: Locale }> = ({ locale }) => {
  const [overrides, setOverrides] = useState<KeybindingOverrides>(() => loadKeybindings().overrides);
  const [recordingId, setRecordingId] = useState<string | null>(null);
  const [error, setError] = useState<KeybindingErrorState | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  useEffect(() => {
    if (!recordingId) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
      const key = event.key;
      if (key === 'Control' || key === 'Alt' || key === 'Shift' || key === 'Meta' || key === 'OS') return;
      if (key === 'Escape') {
        setRecordingId(null);
        return;
      }
      const combo = comboFromShortcutEvent({
        key,
        code: event.code,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        shiftKey: event.shiftKey,
      });
      const result = setKeybinding(overrides, recordingId, combo);
      setRecordingId(null);
      if (result.ok) {
        const saved = saveKeybindings(result.overrides);
        setOverrides(saved);
        setError(null);
        setSavedId(recordingId);
      } else {
        setSavedId(null);
        setError({
          id: recordingId,
          reason: result.reason === 'unknown' ? 'invalid' : result.reason,
          conflictWith: result.conflictWith,
        });
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [recordingId, overrides]);

  const startRecording = useCallback((id: string) => {
    setError(null);
    setSavedId(null);
    setRecordingId(id);
  }, []);

  const resetOne = useCallback(
    (id: string) => {
      const next = saveKeybindings(resetKeybinding(overrides, id));
      setOverrides(next);
      setRecordingId((current) => (current === id ? null : current));
      setError(null);
      setSavedId(null);
    },
    [overrides],
  );

  const resetAll = useCallback(() => {
    const next = saveKeybindings(resetAllKeybindings());
    setOverrides(next);
    setRecordingId(null);
    setError(null);
    setSavedId(null);
  }, []);

  const hasOverrides = Object.keys(overrides).length > 0;

  return (
    <div className="d-settings-section" data-settings-section="keys">
      <div className="d-settings-row" data-settings-row="keys-overview">
        <div className="d-settings-row-label">
          <span>{pick(locale, 'Сочетания клавиш', 'Keyboard shortcuts')}</span>
          <small>
            {pick(
              locale,
              'Нажмите на клавишу и введите новое сочетание. Esc — отмена, изменения применяются сразу.',
              'Click a key and press a new combination. Esc cancels; changes apply immediately.',
            )}
          </small>
        </div>
        <div className="d-settings-row-control">
          {savedId ? (
            <span className="d-settings-note" role="status" data-keybinding-saved="">
              {pick(locale, 'Сохранено', 'Saved')}
            </span>
          ) : null}
          <button
            type="button"
            className="d-btn d-btn-ghost"
            data-keybinding-reset-all=""
            disabled={!hasOverrides}
            onClick={resetAll}
          >
            {pick(locale, 'Сбросить все', 'Reset all')}
          </button>
        </div>
      </div>

      {KEYBINDING_GROUP_ORDER.map((group) => {
        const defs = REBINDABLE_KEYBINDINGS.filter((def) => def.group === group);
        if (defs.length === 0) return null;
        return (
          <div className="d-keybinding-group" key={group} data-keybinding-group={group}>
            <div className="d-settings-row-label" data-keybinding-group-title={group}>
              <span>{pick(locale, KEYBINDING_GROUP_LABELS[group].ru, KEYBINDING_GROUP_LABELS[group].en)}</span>
            </div>
            {defs.map((def) => {
              const label = pick(locale, def.labelRu, def.labelEn);
              const recording = recordingId === def.id;
              const hasOverride = Object.prototype.hasOwnProperty.call(overrides, def.id);
              const rowError = error && error.id === def.id ? error : null;
              return (
                <React.Fragment key={def.id}>
                  <div className="d-keybinding-row" data-keybinding-row={def.id}>
                    <span className="d-keybinding-label">{label}</span>
                    <button
                      type="button"
                      className="d-keybinding-key"
                      data-id={def.id}
                      data-recording={recording ? '1' : undefined}
                      aria-label={pick(locale, `Изменить сочетание: ${label}`, `Change shortcut: ${label}`)}
                      onClick={() => startRecording(def.id)}
                    >
                      {recording ? pick(locale, 'Нажмите клавиши…', 'Press keys…') : effectiveKey(def.id, overrides)}
                    </button>
                    <button
                      type="button"
                      className="d-btn d-btn-ghost d-keybinding-reset"
                      data-keybinding-reset={def.id}
                      disabled={!hasOverride}
                      aria-label={pick(locale, `Сбросить сочетание: ${label}`, `Reset shortcut: ${label}`)}
                      onClick={() => resetOne(def.id)}
                    >
                      {pick(locale, 'Сброс', 'Reset')}
                    </button>
                  </div>
                  {rowError ? (
                    <div className="d-keybinding-error" role="alert" data-keybinding-error={def.id}>
                      {keybindingErrorText(locale, rowError)}
                    </div>
                  ) : null}
                </React.Fragment>
              );
            })}
          </div>
        );
      })}

      <p className="d-settings-note">
        {pick(
          locale,
          'Переназначения хранятся локально (he_desktop_keybindings_v1). Win/Meta, Alt+F4, Alt+Tab, Ctrl+Alt+Delete, Ctrl+Shift+Escape и F11 зарезервированы системой. Конфликтующие сочетания не сохраняются.',
          'Overrides are stored locally (he_desktop_keybindings_v1). Win/Meta, Alt+F4, Alt+Tab, Ctrl+Alt+Delete, Ctrl+Shift+Escape and F11 are reserved by the system. Conflicting combinations are not saved.',
        )}
      </p>
    </div>
  );
};

function formatPlatform(platformRaw?: string, archRaw?: string): string {
  const platform = (platformRaw || '').trim();
  const arch = (archRaw || '').trim();
  const name =
    platform === 'win32' || platform === 'windows'
      ? 'Windows'
      : platform === 'darwin'
        ? 'macOS'
        : platform === 'linux'
          ? 'Linux'
          : platform;
  if (!name) return arch || '—';
  return arch ? `${name} · ${arch}` : name;
}

export const DesktopSettingsSheet: React.FC<DesktopSettingsSheetProps> = ({
  open,
  onClose,
  onOpenRoute,
  onOpenShortcuts,
}) => {
  const locale = useLocale();
  const [active, setActive] = useState<SettingsCategory>('appearance');
  const sheetRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const navRefs = useRef<Partial<Record<SettingsCategory, HTMLButtonElement | null>>>({});
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) {
      setActive('appearance');
      return;
    }
    setActive('appearance');
    const activeElement = typeof document !== 'undefined' ? document.activeElement : null;
    previousFocusRef.current =
      activeElement && typeof (activeElement as HTMLElement).focus === 'function'
        ? (activeElement as HTMLElement)
        : null;
    const body = document.body;
    const previousOverflow = body.style.overflow;
    body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      body.style.overflow = previousOverflow;
      const target = previousFocusRef.current;
      previousFocusRef.current = null;
      if (target && target.isConnected && typeof target.focus === 'function') {
        try {
          target.focus();
        } catch {
          /* возврат фокуса — необязательный слой */
        }
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const sheet = sheetRef.current;
      if (!sheet) return;
      const focusables = Array.from(sheet.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (element) => !element.hasAttribute('disabled') && element.tabIndex >= 0,
      );
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const current = document.activeElement as HTMLElement | null;
      if (event.shiftKey) {
        if (!current || current === first || !sheet.contains(current)) {
          event.preventDefault();
          last.focus();
        }
      } else if (!current || current === last || !sheet.contains(current)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const title = pick(locale, 'Настройки', 'Settings');
  const closeLabel = pick(locale, 'Закрыть', 'Close');
  const navLabel = pick(locale, 'Разделы настроек', 'Settings sections');

  const info = (() => {
    try {
      return desktopInfoSync();
    } catch {
      return null;
    }
  })();
  const version = (info?.version || '').trim() || '—';
  const platformText = formatPlatform(info?.platform, info?.arch);

  const openRoute = (subTab: string, routeTitle: string) => {
    onOpenRoute({ tab: 'profile', subTab }, routeTitle);
  };

  const replayOnboarding = () => {
    resetOnboarding();
    onClose();
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('he:desktop-onboarding'));
  };

  const handleNavKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const count = SETTINGS_SECTIONS.length;
    let nextIndex: number | null = null;
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') nextIndex = (index + 1) % count;
    else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') nextIndex = (index - 1 + count) % count;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = count - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const next = SETTINGS_SECTIONS[nextIndex];
    setActive(next.id);
    navRefs.current[next.id]?.focus();
  };

  const renderSection = () => {
    switch (active) {
      case 'appearance':
        return <AppearanceSection locale={locale} onOpenShortcuts={onOpenShortcuts} />;
      case 'windows':
        return (
          <div className="d-settings-section" data-settings-section="windows">
            <DesktopWindowsCard />
            <QuickCaptureHotkeyRow locale={locale} />
          </div>
        );
      case 'keys':
        return <KeysSection locale={locale} />;
      case 'updates':
        return (
          <div className="d-settings-section" data-settings-section="updates">
            <DesktopUpdateCard />
            <BetaChannelRow locale={locale} />
            <div className="d-settings-row" data-settings-row="whats-new">
              <div className="d-settings-row-label">
                <span>{pick(locale, 'Что нового', "What's new")}</span>
                <small>
                  {pick(locale, 'Изменения и новые возможности версии', 'Changes and new features in this version')}
                </small>
              </div>
              <div className="d-settings-row-control">
                <button type="button" className="d-btn" onClick={dispatchDesktopWhatsNew}>
                  <DesktopIcon name="articles" size={16} />
                  {pick(locale, 'Что нового', "What's new")}
                </button>
              </div>
            </div>
          </div>
        );
      case 'security':
        return (
          <div className="d-settings-section" data-settings-section="security">
            <DesktopSecurityCard />
          </div>
        );
      case 'data':
        return (
          <div className="d-settings-section" data-settings-section="data">
            <div className="d-settings-row" data-settings-row="data-export">
              <div className="d-settings-row-label">
                <span>{pick(locale, 'Резервная копия', 'Backup')}</span>
                <small>
                  {pick(
                    locale,
                    'Профиль или все данные приложения — в файл и обратно',
                    'Profile or all app data — to file and back',
                  )}
                </small>
              </div>
              <div className="d-settings-row-control">
                <button
                  type="button"
                  className="d-btn"
                  onClick={() =>
                    openRoute('settings-export', pick(locale, 'Экспорт и резервная копия', 'Export and backup'))
                  }
                >
                  {pick(locale, 'Экспорт и резервная копия', 'Export and backup')}
                </button>
              </div>
            </div>
            <div className="d-settings-row" data-settings-row="data-notifications">
              <div className="d-settings-row-label">
                <span>{pick(locale, 'Уведомления', 'Notifications')}</span>
                <small>
                  {pick(
                    locale,
                    'Напоминания о взвешивании, еде, тренировках, заметках и задачах',
                    'Reminders for weigh-ins, meals, workouts, notes and tasks',
                  )}
                </small>
              </div>
              <div className="d-settings-row-control">
                <button
                  type="button"
                  className="d-btn"
                  onClick={() =>
                    openRoute('notifications', pick(locale, 'Уведомления и напоминания', 'Notifications and reminders'))
                  }
                >
                  {pick(locale, 'Уведомления и напоминания', 'Notifications and reminders')}
                </button>
              </div>
            </div>
            <div className="d-settings-row" data-settings-row="data-reset">
              <div className="d-settings-row-label">
                <span>{pick(locale, 'Сброс', 'Reset')}</span>
                <small>
                  {pick(
                    locale,
                    'Очистить кэши, дневники или весь профиль',
                    'Clear caches, diaries or the whole profile',
                  )}
                </small>
              </div>
              <div className="d-settings-row-control">
                <button
                  type="button"
                  className="d-btn d-btn-danger"
                  onClick={() => openRoute('settings-reset', pick(locale, 'Сброс данных', 'Reset data'))}
                >
                  {pick(locale, 'Сброс данных', 'Reset data')}
                </button>
              </div>
            </div>
            <p className="d-settings-note">
              {pick(
                locale,
                'Приложение работает по принципу local-first: тренировки, питание, анализы и настройки хранятся локально на этом компьютере. Резервная копия, экспорт и сброс — в разделе «Профиль → Настройки».',
                'The app is local-first: training, nutrition, labs and settings are stored locally on this computer. Backup, export and reset live in “Profile → Settings”.',
              )}
            </p>
            <div
              className="d-settings-separator"
              role="separator"
              aria-hidden="true"
              data-settings-separator="storage"
              style={{ height: 1, margin: '12px 0 4px', background: 'var(--d-line, rgba(255, 255, 255, 0.12))' }}
            />
            <DesktopStoragePanel locale={locale} />
          </div>
        );
      case 'diagnostics':
        return (
          <div className="d-settings-section" data-settings-section="diagnostics">
            <DesktopDiagnosticsPanel locale={locale} />
            <div className="d-settings-row" data-settings-row="onboarding-replay">
              <div className="d-settings-row-label">
                <span>{pick(locale, 'Обучение', 'Onboarding')}</span>
                <small>{pick(locale, 'Повторить знакомство с приложением', 'Replay the app tour')}</small>
              </div>
              <div className="d-settings-row-control">
                <button type="button" className="d-btn" data-onboarding-replay="" onClick={replayOnboarding}>
                  {pick(locale, 'Пройти обучение заново', 'Replay onboarding')}
                </button>
              </div>
            </div>
          </div>
        );
      case 'about':
        return (
          <div className="d-settings-section" data-settings-section="about">
            <div className="d-settings-row" data-settings-row="about-app">
              <div className="d-settings-row-label">
                <span>{pick(locale, 'Приложение', 'Application')}</span>
              </div>
              <div className="d-settings-row-control">
                <span data-setting-value="app-name">Health Engine</span>
              </div>
            </div>
            <div className="d-settings-row" data-settings-row="about-version">
              <div className="d-settings-row-label">
                <span>{pick(locale, 'Версия', 'Version')}</span>
              </div>
              <div className="d-settings-row-control">
                <span data-setting-value="version">{version}</span>
              </div>
            </div>
            <div className="d-settings-row" data-settings-row="about-platform">
              <div className="d-settings-row-label">
                <span>{pick(locale, 'Платформа', 'Platform')}</span>
              </div>
              <div className="d-settings-row-control">
                <span data-setting-value="platform">{platformText}</span>
              </div>
            </div>
            <div className="d-settings-row" data-settings-row="about-diagnostics">
              <div className="d-settings-row-label">
                <span>{pick(locale, 'Диагностика', 'Diagnostics')}</span>
                <small>{pick(locale, 'Открыть системные настройки профиля', 'Open system profile settings')}</small>
              </div>
              <div className="d-settings-row-control">
                <button
                  type="button"
                  className="d-btn"
                  onClick={() =>
                    openRoute('settings-system', pick(locale, 'Диагностика обновлений', 'Update diagnostics'))
                  }
                >
                  {pick(locale, 'Диагностика обновлений', 'Update diagnostics')}
                </button>
              </div>
            </div>
            <div className="d-settings-row" data-settings-row="about-export">
              <div className="d-settings-row-label">
                <span>{pick(locale, 'Файл настроек', 'Settings file')}</span>
                <small>
                  {pick(
                    locale,
                    'Профиль или все данные приложения — в файл и обратно',
                    'Profile or all app data — to file and back',
                  )}
                </small>
              </div>
              <div className="d-settings-row-control">
                <button
                  type="button"
                  className="d-btn"
                  onClick={() => openRoute('settings-export', pick(locale, 'Экспорт настроек', 'Export settings'))}
                >
                  {pick(locale, 'Экспорт настроек', 'Export settings')}
                </button>
              </div>
            </div>
            <div className="d-settings-row" data-settings-row="about-whats-new">
              <div className="d-settings-row-label">
                <span>{pick(locale, 'Что нового', "What's new")}</span>
                <small>
                  {pick(locale, 'Изменения и новые возможности версии', 'Changes and new features in this version')}
                </small>
              </div>
              <div className="d-settings-row-control">
                <button type="button" className="d-btn" onClick={dispatchDesktopWhatsNew}>
                  <DesktopIcon name="articles" size={16} />
                  {pick(locale, 'Что нового', "What's new")}
                </button>
              </div>
            </div>
            <p className="d-settings-note">
              {pick(
                locale,
                'Health Engine — инструмент для личного учёта тренировок, питания и здоровья. Не является медицинским изделием, не ставит диагноз и не заменяет консультацию врача.',
                'Health Engine is a personal tool for tracking training, nutrition and health. It is not a medical device, does not diagnose and does not replace a doctor’s advice.',
              )}
            </p>
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <div
      className="d-drawer-overlay d-settings-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={sheetRef}
        className="d-sheet d-settings-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="d-settings-title"
      >
        <div className="d-sheet-head">
          <div>
            <span className="d-home-eyebrow">WINDOWS</span>
            <h2 id="d-settings-title">{title}</h2>
          </div>
          <button ref={closeRef} type="button" className="d-sheet-close" aria-label={closeLabel} onClick={onClose}>
            <DesktopIcon name="close" size={18} />
          </button>
        </div>

        <div className="d-sheet-nav" role="tablist" aria-orientation="vertical" aria-label={navLabel}>
          {SETTINGS_SECTIONS.map((section, index) => {
            const selected = section.id === active;
            return (
              <button
                key={section.id}
                id={`d-settings-tab-${section.id}`}
                ref={(element) => {
                  navRefs.current[section.id] = element;
                }}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={PANEL_ID}
                tabIndex={selected ? 0 : -1}
                className={`d-sheet-nav-item${selected ? ' is-active' : ''}`}
                onClick={() => setActive(section.id)}
                onKeyDown={(event) => handleNavKeyDown(event, index)}
              >
                <DesktopIcon name={section.icon} size={16} />
                <span>{pick(locale, section.ru, section.en)}</span>
              </button>
            );
          })}
        </div>

        <div id={PANEL_ID} className="d-sheet-body" role="tabpanel" aria-labelledby={`d-settings-tab-${active}`}>
          {renderSection()}
        </div>
      </div>
    </div>
  );
};

export default DesktopSettingsSheet;

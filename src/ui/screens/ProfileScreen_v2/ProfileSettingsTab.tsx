/**
 * ProfileSettingsTab — вкладка "Настройки" + контакты + экспорт/импорт + сброс.
 * Использует PopupValueEditor для ввода значений через попап.
 */
import React, { useRef, useState } from 'react';
import {
  useProfileRefresh,
  updateProfile,
  clearSnapshots,
  hasStoredProfile,
  getFreshInstallSettings,
} from '../../../core/profile-manager';
import type { UnifiedSettings } from '../../../core/types';
import { AccordionSection, FieldRow, PopupValueEditor, colors, withAlpha } from './ui';
import { NativeIcon } from '../../native/NativeIcons';
import { isNativeApp } from '../../../core/app-platform';
import { ruCount, RU_ENTRIES, RU_SETTINGS } from '../../../engines/ru-plural';
import { WidgetsSetupCard } from '../../../ui/native/WidgetsSetupCard';
import { localIsoDate } from '../../../core/local-date';
import { AppearanceSetupCard } from '../../../ui/native/AppearanceSetupCard';
import { BiometrySetupCard } from '../../../ui/native/BiometrySetupCard';
import { NativeFeaturesCard } from '../../../ui/native/NativeFeaturesCard';
import { UpdateCheckCard } from '../../../ui/native/UpdateCheckCard';
import { RemindersCard } from '../../../ui/native/RemindersCard';
import { SyncLinkSection } from './SyncLinkSection';
import { copyOrShareText, saveTextFileApk, shareOutcomeLabel } from '../../../core/apk-share';
import { toastStore } from '../../../core/toast';
import { ConfirmDialogProvider, useConfirmDialog } from '../TrainingScreen_parts/ConfirmDialog';

const EMPTY_SETTINGS = {} as any;

const MC_RUNS = [
  { id: '500', label: '500' },
  { id: '1000', label: '1000' },
  { id: '5000', label: '5000' },
  { id: '10000', label: '10000' },
];

type ProfileSettingsTabProps = { onNavigate?: (screen: string) => void; initialSection?: string };

/** Deep-link subTab (`settings-export`) и короткие алиасы (`export`/`import`) → id секции. */
const SETTINGS_SECTION_ALIASES: Record<string, string> = {
  notifications: 'notifications',
  system: 'system',
  export: 'export',
  import: 'export',
  reset: 'reset',
  apk: 'apk',
  sync: 'sync',
};

function resolveOpenSection(initialSection?: string): string | undefined {
  const raw = String(initialSection ?? '')
    .trim()
    .toLowerCase()
    .replace(/^settings-/, '');
  return SETTINGS_SECTION_ALIASES[raw];
}

type BusyAction = 'export' | 'import' | 'copy' | 'full-export' | 'full-import' | 'reset' | 'clear-diaries' | null;

interface ImportFailureSummary {
  failedKeys?: string[];
  failedRemovals?: string[];
  failedPhotos?: string[];
  noteMediaFailed?: number;
  errors?: string[];
}

function describeImportFailure(r: ImportFailureSummary): string {
  const parts: string[] = [];
  if (r.failedKeys?.length) parts.push(`не записано ключей: ${r.failedKeys.length}`);
  if (r.failedRemovals?.length) parts.push(`не удалено старых ключей: ${r.failedRemovals.length}`);
  if (r.failedPhotos?.length) parts.push(`не восстановлено фото веса: ${r.failedPhotos.length}`);
  if (r.noteMediaFailed) parts.push(`не восстановлено вложений заметок: ${r.noteMediaFailed}`);
  if (!parts.length && r.errors?.length) parts.push(r.errors[0]);
  return parts.join('; ') || 'часть данных не записана';
}

const ProfileSettingsTabInner: React.FC<ProfileSettingsTabProps> = ({ initialSection }) => {
  const { confirm: confirmDialog } = useConfirmDialog();
  const profile = useProfileRefresh();
  const openSection = resolveOpenSection(initialSection);
  // Свежая установка: getProfile() отдаёт seeded-дефолты для движков, но настройки
  // не должны показывать/сохранять их как введённые пользователем.
  const settings = (hasStoredProfile() ? profile.settings || EMPTY_SETTINGS : EMPTY_SETTINGS) as any;
  const [system, setSystem] = useState<UnifiedSettings['system']>(
    settings.system || {
      mcRuns: 0,
      forceNoLabsPenalty: false,
      preferredUnits: 'metric',
      notificationsEnabled: false,
      privacyLevel: 'private',
      nutritionFactor: 1,
      trainingFactor: 1,
      hasHIIT: false,
      volumeTonnes: 0,
      lissMinutesPerWeek: 0,
    },
  );

  React.useEffect(() => {
    setSystem((prev) => ({ ...prev, ...(settings.system || {}) }));
  }, [settings.system]);

  const update = (patch: Partial<UnifiedSettings['system']>) => {
    // Берём свежие настройки из useProfileRefresh, чтобы избежать stale closure
    const cur = (hasStoredProfile() ? profile.settings || EMPTY_SETTINGS : EMPTY_SETTINGS) as any;
    const next = { ...(cur.system || {}), ...patch };
    setSystem(next);
    updateProfile({ settings: { ...cur, system: next } });
  };

  // Экспорт/копия на чистой установке не должны уносить seeded-дефолты
  // (30 лет / 70 кг / 15% жира): иначе импорт на другом устройстве сделает
  // демо-числа «настоящими» данными пользователя.
  const exportProfile = hasStoredProfile() ? profile : { ...profile, settings: getFreshInstallSettings() };

  const [busyAction, setBusyAction] = useState<BusyAction>(null);
  const busyRef = useRef<BusyAction>(null);
  const beginBusy = (action: Exclude<BusyAction, null>): boolean => {
    if (busyRef.current) return false;
    busyRef.current = action;
    setBusyAction(action);
    return true;
  };
  const endBusy = () => {
    busyRef.current = null;
    setBusyAction(null);
  };
  const busy = busyAction !== null;
  const backupBusy = busyAction === 'full-export';
  const fullImportBusy = busyAction === 'full-import';

  /**
   * Общий выбор JSON-файла: пока системный диалог открыт или файл читается,
   * повторный запуск заблокирован (busyRef), а отмена снимает блокировку.
   */
  const openJsonFile = (
    accept: string,
    action: Exclude<BusyAction, null>,
    onFile: (file: File, release: () => void) => void,
  ) => {
    if (busyRef.current) return;
    if (!beginBusy(action)) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    let settled = false;
    let picked = false;
    function release() {
      if (settled) return;
      settled = true;
      window.removeEventListener('focus', onFocus);
      input.removeEventListener('cancel', onCancel);
      endBusy();
    }
    function onFocus() {
      // Страховка для старых WebView без события cancel: фокус вернулся, файл не выбран.
      window.setTimeout(() => {
        if (!picked && (!input.files || input.files.length === 0)) release();
      }, 250);
    }
    function onCancel() {
      release();
    }
    input.addEventListener('cancel', onCancel);
    window.addEventListener('focus', onFocus, { once: true });
    input.onchange = (e: Event) => {
      picked = true;
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) {
        release();
        return;
      }
      window.removeEventListener('focus', onFocus);
      try {
        onFile(file, release);
      } catch (err) {
        toastStore.error('Ошибка: ' + (err as Error).message);
        release();
      }
    };
    input.click();
  };

  const handleExport = async () => {
    if (!beginBusy('export')) return;
    try {
      const data = JSON.stringify(exportProfile, null, 2);
      // АПК: <a download> в WebView не сохраняет — Documents + Share.
      const o = await saveTextFileApk(`profile_backup_${localIsoDate()}.json`, data, 'application/json;charset=utf-8');
      const label = shareOutcomeLabel(o);
      if (o === 'failed') toastStore.error('Не удалось экспортировать профиль: ' + label);
      else toastStore.success(label);
    } catch (e) {
      toastStore.error('Ошибка экспорта: ' + (e as Error).message);
    } finally {
      endBusy();
    }
  };

  const handleImport = () => {
    openJsonFile('application/json', 'import', (file, release) => {
      const reader = new FileReader();
      reader.onerror = () => {
        toastStore.error('Не удалось прочитать файл профиля');
        release();
      };
      reader.onload = (ev) => {
        void (async () => {
          try {
            const data = JSON.parse(String(ev.target?.result || '{}'));
            if (!data.settings) {
              toastStore.warning('Файл не содержит профиль');
              return;
            }
            const ok = await confirmDialog({
              title: 'Импортировать профиль?',
              message:
                'Текущий профиль будет заменён данными из файла, снимки истории очистятся. ' +
                'Дневники, заметки, анализы и данные атлетов останутся как есть.',
              confirmLabel: 'Импортировать',
              danger: true,
            });
            if (!ok) return;
            updateProfile(data);
            clearSnapshots();
            toastStore.success('✅ Профиль импортирован');
          } catch (err) {
            toastStore.error('Ошибка импорта: ' + (err as Error).message);
          } finally {
            release();
          }
        })();
      };
      reader.readAsText(file);
    });
  };

  const handleCopy = async () => {
    if (!beginBusy('copy')) return;
    try {
      const data = JSON.stringify(exportProfile, null, 2);
      // АПК: clipboard в WebView ненадёжен — Share-диалог как основной путь.
      const o = await copyOrShareText(data, 'Профиль');
      const label = shareOutcomeLabel(o);
      if (o === 'failed') toastStore.error('Не удалось скопировать профиль: ' + label);
      else toastStore.success(label);
    } catch (e) {
      toastStore.error('Ошибка: ' + (e as Error).message);
    } finally {
      endBusy();
    }
  };

  const handleReset = async () => {
    if (!beginBusy('reset')) return;
    try {
      const ok = await confirmDialog({
        title: 'Сбросить профиль?',
        message:
          'Профиль и снимки истории вернутся к значениям по умолчанию. ' +
          'Дневники, заметки, анализы и данные атлетов останутся. Отменить это нельзя.',
        confirmLabel: 'Сбросить профиль',
        danger: true,
      });
      if (!ok) return;
      localStorage.removeItem('he_profile_v2');
      localStorage.removeItem('he_profile_snapshots_v1');
      // Профиль станет «свежим» (мастер уведомлений выключен), но старые
      // будильники в системе остались бы — снимаем все диапазоны до reload.
      // cancelAllUserNotifications заодно гасит he_coach_reminders.
      let notifyFailed = false;
      try {
        const mod = await import('../../../core/notifications');
        await mod.cancelAllUserNotifications();
      } catch {
        notifyFailed = true;
      }
      if (notifyFailed) {
        toastStore.warning('Профиль и снимки сброшены, но старые напоминания отключить не удалось — перезагружаю…');
      } else {
        toastStore.success('Профиль и снимки сброшены — перезагружаю…');
      }
      try {
        window.location.reload();
      } catch {
        /* среда без перезагрузки */
      }
    } catch (e) {
      toastStore.error('Ошибка: ' + (e as Error).message);
    } finally {
      endBusy();
    }
  };

  /**
   * Полная копия всех данных приложения (профиль, дневники, планы, анализы и
   * данные всех атлетов) в один файл. Это не «экспорт профиля» выше: тот несёт
   * только профиль, и после смены телефона дневники и анализы в нём не спасти.
   *
   * `core/data-backup` импортируется ЛЕНИВО: он тянет движок IndexedDB, а
   * статический импорт вернул бы тяжёлый движок в граф экрана профиля (это уже
   * проходили с `core/db` в карточке тренера — холодный старт страдал).
   */
  const handleFullExport = async () => {
    if (!beginBusy('full-export')) return;
    try {
      const { backupFile } = await import('../../../core/data-backup');
      const { name, text, info } = await backupFile();
      const outcome = await saveTextFileApk(name, text, 'application/json;charset=utf-8');
      // Про вложения говорим сразу: «копия готова» соврала бы, если файл их не взял.
      const media = info?.noteMediaOmitted
        ? ' Вложения заметок не вошли: их объём больше лимита копии.'
        : info && info.noteMedia > 0
          ? ` Вложений заметок в копии: ${info.noteMedia}.`
          : '';
      const label = shareOutcomeLabel(outcome) + media;
      if (outcome === 'failed') toastStore.error(label);
      else if (info?.noteMediaOmitted) toastStore.warning(label);
      else toastStore.success(label);
    } catch (e) {
      toastStore.error('Ошибка экспорта: ' + (e as Error).message);
    } finally {
      endBusy();
    }
  };

  /** Файл больше этого не читаем: JSON.parse такого размера подвесит вкладку. */
  const BACKUP_MAX_BYTES = 60 * 1024 * 1024;
  const handleFullImport = () => {
    openJsonFile('application/json,.json', 'full-import', (file, release) => {
      if (file.size > BACKUP_MAX_BYTES) {
        toastStore.error('Файл слишком большой для восстановления на этом устройстве.');
        release();
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => {
        toastStore.error('Не удалось прочитать файл копии');
        release();
      };
      reader.onload = (ev) => {
        void (async () => {
          try {
            const { describeBackup, importBackup, parseBackup } = await import('../../../core/data-backup');
            let parsed;
            try {
              parsed = parseBackup(String(ev.target?.result || ''));
            } catch (err) {
              toastStore.warning('Это не файл резервной копии Health Engine.\n' + (err as Error).message);
              return;
            }
            const info = describeBackup(parsed);
            const date = info.createdAt.slice(0, 10) || 'без даты';
            const spaces = info.spaces === 1 ? '1 пространство данных' : `${info.spaces} пространств(а)`;
            const photos = info.photosOmitted
              ? 'Фотографии веса в файл не вошли (слишком большой объём).'
              : info.photos > 0
                ? `Фотографий веса в файле: ${info.photos}.`
                : 'Фотографий веса в файле нет.';
            const noteFiles = info.noteMediaOmitted
              ? 'Фото и голос заметок в файл не вошли (слишком большой объём).'
              : info.noteMedia > 0
                ? `Вложений заметок в файле: ${info.noteMedia}.`
                : 'Вложений заметок (фото/голос) в файле нет.';
            const ok = await confirmDialog({
              title: 'Восстановить всё из копии?',
              message:
                `Копия от ${date}: ${spaces}, ${ruCount(info.records, RU_ENTRIES)} в базе, ${ruCount(info.keys, RU_SETTINGS)}.\n\n` +
                'Восстановление ЗАМЕНИТ все данные на этом устройстве — профиль, дневники, анализы и ' +
                'данные всех атлетов; старые ключи и фото веса, которых нет в файле, будут удалены. ' +
                photos +
                ' ' +
                noteFiles +
                ' ' +
                'Черновики в файл не входят и будут очищены. ' +
                'Отменить это нельзя.\n\nПродолжить?',
              confirmLabel: 'Восстановить',
              danger: true,
            });
            if (!ok) return;
            try {
              const result = await importBackup(parsed);
              if (result && result.ok === false) {
                const rolledBack = result.rolledBack === true;
                toastStore.error(
                  (rolledBack ? 'Восстановление отменено: ' : 'Восстановлено не полностью: ') +
                    describeImportFailure(result) +
                    (rolledBack
                      ? '. Данные на устройстве остались прежними.'
                      : '. Данные на устройстве могли измениться частично.'),
                );
                return;
              }
              // После замены всех данных старые напоминания прежнего профиля
              // не должны сработать: снимаем все диапазоны до перезапуска
              // (при включённом мастере приложение после reload пересоберёт нужные).
              try {
                const mod = await import('../../../core/notifications');
                await mod.cancelAllUserNotifications();
              } catch {
                /* напоминания — необязательный слой; данные уже восстановлены */
              }
              toastStore.success('✅ Данные восстановлены — приложение перезапустится.');
              try {
                window.location.reload();
              } catch {
                /* среда без перезагрузки */
              }
            } catch (err) {
              toastStore.error('Ошибка восстановления: ' + (err as Error).message);
            }
          } finally {
            release();
          }
        })();
      };
      reader.readAsText(file);
    });
  };

  const handleClearDiaries = async () => {
    if (!beginBusy('clear-diaries')) return;
    try {
      const ok = await confirmDialog({
        title: 'Очистить дневники?',
        message:
          'Будут удалены записи всех дневников (вес, сон, АД, инъекции, здоровье, кардио), цели, ' +
          'фото прогресса, заметки отчётов, черновики и фото веса, а напоминания отключены. ' +
          'Профиль, заметки и данные атлетов останутся. Отменить это нельзя.',
        confirmLabel: 'Очистить дневники',
        danger: true,
      });
      if (!ok) return;
      // Забираем id разовых напоминаний (заметки/задачи) ДО удаления ключа:
      // cancelAllUserNotifications вызывается асинхронно уже после чистки
      // localStorage, поэтому без этого отмена не узнала бы, что снимать.
      let trackedDue: number[] = [];
      let trackedSS: number[] = [];
      try {
        const raw = localStorage.getItem('he_notify_due_ids_v1');
        const arr = raw ? (JSON.parse(raw) as unknown) : [];
        if (Array.isArray(arr)) {
          trackedDue = arr.filter((x): x is number => Number.isInteger(x) && (x as number) >= 690000);
        }
      } catch {
        trackedDue = [];
      }
      // Напоминания силового плана (640000+): ключ удаляется в цикле ниже,
      // поэтому id забираем заранее — иначе отменить их будет уже нечем.
      try {
        const raw = localStorage.getItem('he_ss_reminder_ids_v1');
        const arr = raw ? (JSON.parse(raw) as unknown) : [];
        if (Array.isArray(arr)) {
          trackedSS = arr.filter(
            (x): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 640000 && x < 640200,
          );
        }
      } catch {
        trackedSS = [];
      }
      const DIARY_KEYS = [
        'he_weight_log',
        'he_bp_diary',
        'he_sleep_diary',
        'he_sleep_diary_archive',
        'he_injection_diary',
        'he_injection_diary_archive',
        'he_injection_schedule',
        'he_health_diary',
        'he_health_diary_archive',
        'he_bp_diary_archive',
        'he_cardio_sessions_archive',
        'he_symptom_diary',
        'he_health_diary_migrated_v1',
        'he_health_diary_symptoms_merged_v1',
        'he_cardio_sessions',
        'he_symptoms_diary',
        'he_pain_diary',
        'he_neuro_diary',
        'he_acne_diary',
        'he_hemato_diary',
        'he_sleep_goals',
        'he_diary_goals',
        'he_bp_alerts_dismissed',
        'he_daily_metrics',
        'he_progress_photos',
        'he_comprehensive_report_notes',
        // Настройки напоминаний снимаем вместе с дневниками — иначе остались бы
        // напоминания о взвешивании/еде/инъекциях без самих записей.
        'he_reminders_v1',
        'he_pharma_remind_v1',
        'he_weight_log_archive',
        'he_notify_prefs_v1',
        'he_notify_due_ids_v1',
        'he_ss_reminder_ids_v1',
      ];
      for (const k of DIARY_KEYS) localStorage.removeItem(k);
      // he_wd_* — настройки/состояние дневника веса (колонки, единицы).
      const wdKeys: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('he_wd_')) wdKeys.push(k);
      }
      for (const k of wdKeys) localStorage.removeItem(k);
      // Черновики дневников лежат в sessionStorage (и иногда в localStorage) — чистим оба.
      for (const storage of [localStorage, sessionStorage]) {
        try {
          for (let i = storage.length - 1; i >= 0; i--) {
            const k = storage.key(i);
            if (k && k.startsWith('he_draft_')) storage.removeItem(k);
          }
        } catch {
          /* хранилище недоступно — пропускаем */
        }
      }
      // Снимаем ВСЕ пользовательские напоминания (взвешивание/еда/тренировка,
      // инъекции, тренер, заметки/задачи, таймер отдыха) — вне APK тихий no-op.
      let notifyFailed = false;
      try {
        const mod = await import('../../../core/notifications');
        if (trackedSS.length > 0) await mod.cancelAllUserNotifications(trackedDue, trackedSS);
        else await mod.cancelAllUserNotifications(trackedDue);
      } catch {
        notifyFailed = true;
      }
      // Фото веса лежат в отдельной IndexedDB — без их очистки «дневники» остаются не пустыми.
      let photoFailed = false;
      try {
        const mod = await import('../../../engines/weight-photo-store');
        if (typeof mod.clearAllWeightPhotos === 'function') await mod.clearAllWeightPhotos();
      } catch {
        photoFailed = true;
      }
      if (photoFailed) {
        toastStore.error('Дневники очищены, но фото веса удалить не удалось');
      } else if (notifyFailed) {
        toastStore.warning('Дневники и фото веса очищены, но напоминания отключить не удалось');
      } else {
        toastStore.success('✅ Дневники, черновики и фото веса очищены, напоминания отключены');
      }
    } catch (e) {
      toastStore.error('Ошибка: ' + (e as Error).message);
    } finally {
      endBusy();
    }
  };

  return (
    <div className="profile-settings" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <AccordionSection
        title="Уведомления"
        subtitle="Напоминания о взвешивании, еде, тренировках, заметках и задачах"
        icon={<NativeIcon name="bell" size={20} />}
        color={colors.blue}
        id="profile-settings-notifications"
        defaultOpen={openSection === 'notifications'}
      >
        <RemindersCard />
      </AccordionSection>

      <AccordionSection
        title="4.1 Системные"
        subtitle="Имя пользователя и параметры расчётов"
        icon={<NativeIcon name="sliders" size={20} />}
        color={colors.blue}
        id="profile-settings-system"
        defaultOpen={openSection === 'system'}
      >
        <FieldRow cols={2}>
          <PopupValueEditor
            label="Monte Carlo прогонов"
            value={system.mcRuns ? String(system.mcRuns) : undefined}
            type="select"
            options={MC_RUNS}
            onChange={(v) => update({ mcRuns: Number(v) })}
            placeholder="—"
          />
          <PopupValueEditor
            label="Имя пользователя"
            value={profile.name}
            type="text"
            onChange={(v) => updateProfile({ name: v })}
            placeholder="Имя"
          />
        </FieldRow>
      </AccordionSection>

      <AccordionSection
        title="4.2 Экспорт / Импорт"
        subtitle="Профиль или ВСЕ данные приложения — в файл и обратно"
        icon={<NativeIcon name="inbox" size={20} />}
        color={colors.primary}
        id="profile-settings-export"
        defaultOpen={openSection === 'export'}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
          <button
            onClick={() => {
              void handleExport();
            }}
            disabled={busy}
            className="pf-set-btn"
            style={{
              ...btnStyle,
              opacity: busy ? 0.6 : 1,
              borderColor: withAlpha(colors.primary, '66'),
              color: '#fff',
              background: `linear-gradient(135deg, ${withAlpha(colors.primary, '38')}, ${withAlpha(colors.primary, '12')})`,
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                width: 30,
                height: 30,
                borderRadius: 10,
                alignItems: 'center',
                justifyContent: 'center',
                background: withAlpha(colors.primary, '2e'),
                border: `1px solid ${withAlpha(colors.primary, '59')}`,
                flexShrink: 0,
              }}
            >
              <NativeIcon name="share" size={14} />
            </span>
            Экспорт в файл
          </button>
          <button
            onClick={handleImport}
            disabled={busy}
            className="pf-set-btn"
            style={{
              ...btnStyle,
              opacity: busy ? 0.6 : 1,
              borderColor: 'rgba(59,130,246,0.4)',
              color: '#fff',
              background: 'linear-gradient(135deg, rgba(59,130,246,0.22), rgba(59,130,246,0.07))',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                width: 30,
                height: 30,
                borderRadius: 10,
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(59,130,246,0.18)',
                border: '1px solid rgba(59,130,246,0.35)',
                flexShrink: 0,
              }}
            >
              <NativeIcon name="inbox" size={14} />
            </span>
            Импорт из файла
          </button>
          <button
            onClick={() => {
              void handleCopy();
            }}
            disabled={busy}
            className="pf-set-btn"
            style={{
              ...btnStyle,
              opacity: busy ? 0.6 : 1,
              borderColor: 'rgba(139,92,246,0.4)',
              color: '#fff',
              background: 'linear-gradient(135deg, rgba(139,92,246,0.22), rgba(139,92,246,0.07))',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                width: 30,
                height: 30,
                borderRadius: 10,
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(139,92,246,0.18)',
                border: '1px solid rgba(139,92,246,0.35)',
                flexShrink: 0,
              }}
            >
              <NativeIcon name="file" size={14} />
            </span>
            Копировать в буфер
          </button>
        </div>

        {/* Полная копия — отдельный ряд: профиль без дневников и анализов не
            спасает после смены телефона, а человек читает «экспорт» как «всё». */}
        <div style={{ marginTop: 10, fontSize: 11.5, color: colors.textMuted, lineHeight: 1.5 }}>
          Копия профиля выше несёт только профиль. Ниже — копия <strong>всех</strong> данных: дневники, планы, анализы и
          пространства атлетов.
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: 10,
            marginTop: 8,
          }}
          data-backup="row"
        >
          <button
            onClick={() => {
              void handleFullExport();
            }}
            disabled={busy}
            data-backup="export"
            className="pf-set-btn"
            style={{
              ...btnStyle,
              opacity: busy ? 0.6 : 1,
              borderColor: 'rgba(34,211,238,0.4)',
              color: '#fff',
              background: 'linear-gradient(135deg, rgba(34,211,238,0.22), rgba(34,211,238,0.07))',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                width: 30,
                height: 30,
                borderRadius: 10,
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(34,211,238,0.18)',
                border: '1px solid rgba(34,211,238,0.35)',
                flexShrink: 0,
              }}
            >
              <NativeIcon name="share" size={14} />
            </span>
            {backupBusy ? 'Собираем копию…' : 'Полная копия данных'}
          </button>
          <button
            onClick={handleFullImport}
            disabled={busy}
            data-backup="import"
            className="pf-set-btn"
            style={{
              ...btnStyle,
              opacity: busy ? 0.6 : 1,
              borderColor: 'rgba(59,130,246,0.4)',
              color: '#fff',
              background: 'linear-gradient(135deg, rgba(59,130,246,0.22), rgba(59,130,246,0.07))',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                width: 30,
                height: 30,
                borderRadius: 10,
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(59,130,246,0.18)',
                border: '1px solid rgba(59,130,246,0.35)',
                flexShrink: 0,
              }}
            >
              <NativeIcon name="inbox" size={14} />
            </span>
            {fullImportBusy ? 'Восстанавливаем…' : 'Восстановить всё из файла'}
          </button>
        </div>
        <div style={{ marginTop: 8, fontSize: 11.5, color: colors.textSubtle, lineHeight: 1.5 }} data-backup="note">
          В копию входят все пространства: ваши данные и данные всех атлетов, включая фотографии веса, а также фото и
          голос из заметок — пока они влезают в лимит копии (иначе файл прямо скажет, что вложения не вошли). Чего в
          файле нет: недописанных черновиков и ключей входа, биометрии, PIN, синхронизации и самого устройства — они
          остаются на этом телефоне, а при восстановлении локальные значения не перетираются (старый файл мог их
          содержать, такие ключи игнорируются). Но личные данные в копии всё равно есть: храните файл как документ.
        </div>
      </AccordionSection>

      <AccordionSection
        title="4.3 Сброс"
        subtitle="Очистить кэши, дневники или весь профиль"
        icon={<NativeIcon name="trash" size={20} />}
        color={colors.danger}
        id="profile-settings-reset"
        defaultOpen={openSection === 'reset'}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
          <button
            onClick={() => {
              void handleClearDiaries();
            }}
            disabled={busy}
            className="pf-set-btn"
            style={{
              ...btnStyle,
              opacity: busy ? 0.6 : 1,
              borderColor: 'rgba(245,158,11,0.4)',
              color: '#fff',
              background: 'linear-gradient(135deg, rgba(245,158,11,0.20), rgba(245,158,11,0.06))',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                width: 30,
                height: 30,
                borderRadius: 10,
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(245,158,11,0.16)',
                border: '1px solid rgba(245,158,11,0.35)',
                flexShrink: 0,
              }}
            >
              <NativeIcon name="trash" size={14} />
            </span>
            Очистить дневники
          </button>
          <button
            onClick={() => {
              try {
                clearSnapshots();
                toastStore.success('✅ Снимки истории очищены');
              } catch (e) {
                toastStore.error('Ошибка: ' + (e as Error).message);
              }
            }}
            disabled={busy}
            className="pf-set-btn"
            style={{
              ...btnStyle,
              opacity: busy ? 0.6 : 1,
              borderColor: 'rgba(255,255,255,0.14)',
              color: 'rgba(255,255,255,0.8)',
              background: 'rgba(255,255,255,0.04)',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                width: 30,
                height: 30,
                borderRadius: 10,
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(255,255,255,0.12)',
                flexShrink: 0,
              }}
            >
              <NativeIcon name="clock" size={14} />
            </span>
            Очистить историю
          </button>
          <button
            onClick={() => {
              void handleReset();
            }}
            disabled={busy}
            className="pf-set-btn pf-set-danger"
            style={{
              ...btnStyle,
              opacity: busy ? 0.6 : 1,
              borderColor: 'rgba(239,68,68,0.45)',
              color: '#fff',
              background: 'linear-gradient(135deg, rgba(239,68,68,0.22), rgba(239,68,68,0.07))',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                width: 30,
                height: 30,
                borderRadius: 10,
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(239,68,68,0.16)',
                border: '1px solid rgba(239,68,68,0.4)',
                flexShrink: 0,
              }}
            >
              <NativeIcon name="alertTriangle" size={14} />
            </span>
            Сбросить профиль
          </button>
        </div>
      </AccordionSection>

      {/* 4.4 — только APK: виджеты, биометрия, возможности телефона.
          В Telegram Mini App этот раздел не рендерится вообще. */}
      {isNativeApp() && (
        <AccordionSection
          title="4.4 Телефон · APK"
          subtitle="Виджеты рабочего стола, биометрия и камера"
          icon={<NativeIcon name="phone" size={20} />}
          color={colors.primary}
          id="profile-settings-apk"
          defaultOpen={openSection === 'apk'}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
            <AppearanceSetupCard />
            <WidgetsSetupCard />
            <BiometrySetupCard />
            <NativeFeaturesCard />
            <UpdateCheckCard />
          </div>
        </AccordionSection>
      )}

      {/* 4.5 — синхронизация ТГ ↔ АПК: общая секция, внутри — ветвление по платформе. */}
      <AccordionSection
        title="4.5 Синхронизация"
        subtitle="Общие данные в Telegram и АПК по коду — без логина"
        icon={<NativeIcon name="share" size={20} />}
        color={colors.primary}
        id="profile-settings-sync"
        defaultOpen={openSection === 'sync'}
      >
        <SyncLinkSection />
      </AccordionSection>
    </div>
  );
};

export const ProfileSettingsTab: React.FC<ProfileSettingsTabProps> = (props) => (
  <ConfirmDialogProvider>
    <ProfileSettingsTabInner {...props} />
  </ConfirmDialogProvider>
);

const btnStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  padding: '12px 15px',
  borderRadius: 16,
  fontSize: 13.5,
  fontWeight: 800,
  cursor: 'pointer',
  border: '1px solid',
  minHeight: 56,
  transition: 'all 0.2s',
  textAlign: 'left',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.07)',
};

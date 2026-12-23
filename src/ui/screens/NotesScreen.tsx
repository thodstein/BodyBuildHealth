/**
 * NotesScreen — самостоятельный экран «Заметки» (вынесен из профиля).
 * Контент остаётся в ProfileNotesTab: его путь и data-notes-хуки закреплены
 * в verify:apk-design (scripts/check-apk-markers.mjs §7e/7f).
 *
 * Вкладки «Заметки» / «Покупки»: по умолчанию рендерится ProfileNotesTab
 * (хуки и поведение экрана заметок не меняются), «Покупки» открывают
 * ShoppingListPanel. Переключатель — сегментированные кнопки 44px.
 */
import React, { useState } from 'react';
import { ToolScreenShell, athleteIdFromSubTab, noteIdFromSubTab } from './ProfileScreen_v2/ToolScreenShell';
import { ProfileNotesTab } from './ProfileScreen_v2/ProfileNotesTab';
import { ShoppingListPanel } from './ShoppingListPanel';
import { pick, useLocale } from './ProfileScreen_v2/profile-i18n';

type NotesTab = 'notes' | 'shopping';

export const NotesScreen: React.FC<{ initialSubTab?: string; onBack?: () => void }> = ({ initialSubTab, onBack }) => {
  const locale = useLocale();
  const [tab, setTab] = useState<NotesTab>('notes');
  const athleteId = athleteIdFromSubTab(initialSubTab);
  const noteId = noteIdFromSubTab(initialSubTab);

  const tabStyle = (active: boolean): React.CSSProperties => ({
    flex: 1,
    minHeight: 44,
    padding: '8px 12px',
    borderRadius: 'var(--ath-radius-sm, 10px)',
    fontSize: 13,
    fontWeight: 800,
    cursor: 'pointer',
    border: active ? '1px solid var(--accent-line, rgba(0,230,138,0.45))' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
    color: active ? 'var(--accent-contrast, #06281c)' : 'var(--text-dim, rgba(248,250,252,0.68))',
    background: active ? 'var(--accent, #00e68a)' : 'var(--surface-2, #181d26)',
  });

  return (
    <ToolScreenShell
      title={tab === 'notes' ? pick(locale, 'Заметки', 'Notes') : pick(locale, 'Покупки', 'Shopping')}
      subtitle={
        tab === 'notes'
          ? pick(locale, 'Сроки, теги, фото и голос · авто-сохранение', 'Due dates, tags, photos and voice · autosave')
          : pick(locale, 'Списки, шаблоны, история и экспорт', 'Lists, templates, history and export')
      }
      icon={tab === 'notes' ? 'file' : 'cart'}
      color="#f59e0b"
      onBack={onBack}
      testId="notes"
    >
      <div className="ath-scope">
      <div
        role="tablist"
        aria-label={pick(locale, 'Разделы заметок', 'Notes sections')}
        data-notes="tabs"
        style={{ display: 'flex', gap: 8, padding: '2px 0 12px' }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'notes'}
          data-notes="tab-notes"
          onClick={() => setTab('notes')}
          style={tabStyle(tab === 'notes')}
        >
          {pick(locale, 'Заметки', 'Notes')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'shopping'}
          data-shopping="tab-shopping"
          onClick={() => setTab('shopping')}
          style={tabStyle(tab === 'shopping')}
        >
          {pick(locale, 'Покупки', 'Shopping')}
        </button>
      </div>

      {/* subtab в key: переход из поиска к другой заметке перемонтирует вкладку. */}
      {tab === 'notes' ? (
        <ProfileNotesTab
          key={`${athleteId ?? 'all'}:${initialSubTab ?? ''}`}
          initialAthleteId={athleteId}
          initialNoteId={noteId}
        />
      ) : (
        <div data-shopping="screen">
          <ShoppingListPanel />
        </div>
      )}
      </div>
    </ToolScreenShell>
  );
};

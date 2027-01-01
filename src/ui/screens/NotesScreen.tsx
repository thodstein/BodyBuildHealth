/**
 * NotesScreen — самостоятельный экран «Заметки» (вынесен из профиля).
 * Контент остаётся в ProfileNotesTab: его путь и data-notes-хуки закреплены
 * в verify:apk-design (scripts/check-apk-markers.mjs §7e/7f).
 *
 * Вкладки «Заметки» / «Покупки»: по умолчанию рендерится ProfileNotesTab
 * (хуки и поведение экрана заметок не меняются), «Покупки» открывают
 * ShoppingListPanel. Волна W2d: переключатель — v2-рейл Lumen Ledger
 * (классы .lx-rail/.lx-rail__item: стекло, 44px, roving focus, role=tablist/tab,
 * aria-selected), при этом сохранены data-notes="tabs"/"tab-notes" и
 * data-shopping="tab-shopping"/"screen" (их проверяют профильные тесты).
 */
import React, { useCallback, useRef, useState } from 'react';
import { Icon } from '../kit';
import { ToolScreenShell, athleteIdFromSubTab, noteIdFromSubTab } from './ProfileScreen_v2/ToolScreenShell';
import { ProfileNotesTab } from './ProfileScreen_v2/ProfileNotesTab';
import { ShoppingListPanel } from './ShoppingListPanel';
import { pick, useLocale } from './ProfileScreen_v2/profile-i18n';

type NotesTab = 'notes' | 'shopping';
const TAB_ORDER: readonly NotesTab[] = ['notes', 'shopping'];

export const NotesScreen: React.FC<{ initialSubTab?: string; onBack?: () => void }> = ({ initialSubTab, onBack }) => {
  const locale = useLocale();
  const [tab, setTab] = useState<NotesTab>('notes');
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const athleteId = athleteIdFromSubTab(initialSubTab);
  const noteId = noteIdFromSubTab(initialSubTab);

  const onRailKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const idx = TAB_ORDER.indexOf(tab);
      let next = idx;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (idx + 1) % TAB_ORDER.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (idx - 1 + TAB_ORDER.length) % TAB_ORDER.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = TAB_ORDER.length - 1;
      else return;
      e.preventDefault();
      setTab(TAB_ORDER[next]);
      tabRefs.current[next]?.focus();
    },
    [tab],
  );

  const notesLabel = pick(locale, 'Заметки', 'Notes');
  const shoppingLabel = pick(locale, 'Покупки', 'Shopping');

  return (
    <ToolScreenShell
      title={tab === 'notes' ? notesLabel : shoppingLabel}
      subtitle={
        tab === 'notes'
          ? pick(locale, 'Сроки, теги, фото и голос · авто-сохранение', 'Due dates, tags, photos and voice · autosave')
          : pick(locale, 'Списки, шаблоны, история и экспорт', 'Lists, templates, history and export')
      }
      icon={tab === 'notes' ? 'file' : 'cart'}
      color="var(--warn)"
      onBack={onBack}
      testId="notes"
    >
      <div className="ath-scope w2d-embed">
        <div
          role="tablist"
          aria-label={pick(locale, 'Разделы заметок', 'Notes sections')}
          data-notes="tabs"
          className="lx-rail w2d-rail"
          onKeyDown={onRailKeyDown}
        >
          <button
            ref={(el) => {
              tabRefs.current[0] = el;
            }}
            type="button"
            role="tab"
            id="notes-tab-notes"
            aria-selected={tab === 'notes'}
            aria-controls="notes-panel-notes"
            tabIndex={tab === 'notes' ? 0 : -1}
            data-notes="tab-notes"
            data-tab-id="notes"
            className="lx-rail__item"
            onClick={() => setTab('notes')}
          >
            <Icon name="notebook" size={16} />
            <span>{notesLabel}</span>
          </button>
          <button
            ref={(el) => {
              tabRefs.current[1] = el;
            }}
            type="button"
            role="tab"
            id="notes-tab-shopping"
            aria-selected={tab === 'shopping'}
            aria-controls="notes-panel-shopping"
            tabIndex={tab === 'shopping' ? 0 : -1}
            data-shopping="tab-shopping"
            data-tab-id="shopping"
            className="lx-rail__item"
            onClick={() => setTab('shopping')}
          >
            <Icon name="cart" size={16} />
            <span>{shoppingLabel}</span>
          </button>
        </div>

        {/* subtab в key: переход из поиска к другой заметке перемонтирует вкладку. */}
        {tab === 'notes' ? (
          <div role="tabpanel" id="notes-panel-notes" aria-labelledby="notes-tab-notes" className="w2d-rail-panel">
            <ProfileNotesTab
              key={`${athleteId ?? 'all'}:${initialSubTab ?? ''}`}
              initialAthleteId={athleteId}
              initialNoteId={noteId}
            />
          </div>
        ) : (
          <div
            data-shopping="screen"
            role="tabpanel"
            id="notes-panel-shopping"
            aria-labelledby="notes-tab-shopping"
            className="w2d-rail-panel"
          >
            <ShoppingListPanel />
          </div>
        )}
      </div>
    </ToolScreenShell>
  );
};

/**
 * NotesScreen — самостоятельный экран «Заметки» (вынесен из профиля).
 * Контент остаётся в ProfileNotesTab: его путь и data-notes-хуки закреплены
 * в verify:apk-design (scripts/check-apk-markers.mjs §7e/7f).
 */
import React from 'react';
import { ToolScreenShell, athleteIdFromSubTab, noteIdFromSubTab } from './ProfileScreen_v2/ToolScreenShell';
import { ProfileNotesTab } from './ProfileScreen_v2/ProfileNotesTab';

export const NotesScreen: React.FC<{ initialSubTab?: string; onBack?: () => void }> = ({ initialSubTab, onBack }) => {
  const athleteId = athleteIdFromSubTab(initialSubTab);
  const noteId = noteIdFromSubTab(initialSubTab);
  return (
    <ToolScreenShell
      title="Заметки"
      subtitle="Сроки, теги, фото и голос · авто-сохранение"
      icon="file"
      color="#f59e0b"
      onBack={onBack}
      testId="notes"
    >
      {/* subtab в key: переход из поиска к другой заметке перемонтирует вкладку. */}
      <ProfileNotesTab
        key={`${athleteId ?? 'all'}:${initialSubTab ?? ''}`}
        initialAthleteId={athleteId}
        initialNoteId={noteId}
      />
    </ToolScreenShell>
  );
};

/**
 * arm-annotations-panel.tsx — PRO-7 P2: заметки и видео к упражнениям плана.
 *
 * Чистый ввод: выбор упражнения из плана → текст заметки или ссылка на видео.
 * Список показан с привязкой (неделя/сессия/упражнение) и уходит в печать.
 */
import React from 'react';
import { AdBanner, AdBtn, AdField, AdGrid, AdSec } from './arm-design-system';
import { EditorPopupSelect } from './EditorPopup';
import { armPick, useArmLang } from '../../../data/arm-i18n';
import {
  addArmAnnotation,
  armAnnotationLines,
  loadArmAnnotations,
  removeArmAnnotation,
  saveArmAnnotations,
  type ArmAnnotation,
} from '../../../engines/arm/arm-annotations.engine';
import { ruCount, RU_ROWS } from '../../../engines/ru-plural';

interface ExerciseRef {
  week: number;
  sessionIndex: number;
  exerciseName: string;
}

function exerciseRefs(plan: any): ExerciseRef[] {
  const out: ExerciseRef[] = [];
  for (const week of plan?.weeks || []) {
    (week.sessions || []).forEach((session: any, sessionIndex: number) => {
      for (const ex of session.exercises || []) {
        out.push({ week: week.week, sessionIndex, exerciseName: ex.name });
      }
    });
  }
  return out;
}

export const ArmAnnotationsPanel: React.FC<{
  plan: any;
  lines: string[];
  defaultOpen?: boolean;
  onChanged?: () => void;
}> = ({ plan, lines, defaultOpen = false, onChanged }) => {
  const locale = useArmLang();
  const t = (ru: string, en: string) => armPick(locale, ru, en);
  const refs = React.useMemo(() => exerciseRefs(plan), [plan]);
  const [list, setList] = React.useState<ArmAnnotation[]>(() => loadArmAnnotations());
  const [refIdx, setRefIdx] = React.useState(0);
  const [note, setNote] = React.useState('');
  const [video, setVideo] = React.useState('');

  // P3-20: план мог смениться на более короткий — индекс выбора не должен
  // указывать в пустоту (иначе select невалиден, а commit молча выходит).
  React.useEffect(() => {
    setRefIdx((i) => (refs.length ? Math.min(Math.max(0, i), refs.length - 1) : 0));
  }, [refs.length]);
  const safeRefIdx = refs.length ? Math.min(Math.max(0, refIdx), refs.length - 1) : 0;
  const ref = refs[safeRefIdx];
  const target = ref
    ? t(
        `${ref.week} · сессия ${ref.sessionIndex + 1} · ${ref.exerciseName}`,
        `${ref.week} · session ${ref.sessionIndex + 1} · ${ref.exerciseName}`,
      )
    : t('нет упражнений в плане', 'no exercises in the plan');
  const annotationRows = armAnnotationLines(list).length;
  const [err, setErr] = React.useState('');
  const [dragAnnIdx, setDragAnnIdx] = React.useState<number | null>(null);

  const reorderAnnotation = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return;
    const next = [...list];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    const saved = saveArmAnnotations(next);
    if (saved == null) {
      setErr(
        t(
          'Не сохранено: хранилище недоступно или нет согласия — порядок заметок не изменён',
          'Not saved: storage unavailable or no consent — note order was not changed',
        ),
      );
      return;
    }
    setErr('');
    setList(saved);
    onChanged?.();
  };

  const commit = (kind: 'note' | 'video') => {
    if (!ref) return;
    const next = addArmAnnotation(list, {
      week: ref.week,
      sessionIndex: ref.sessionIndex,
      exerciseName: ref.exerciseName,
      kind,
      text: note,
      videoRef: video,
    });
    // Пустой ввод движок возвращает как копию списка (no-op): это не ошибка
    // сохранения и не повод показывать «включите согласие» при наличии согласия.
    const noOp =
      next.length === list.length &&
      next.every(
        (a, i) =>
          list[i] &&
          a.id === list[i].id &&
          a.text === list[i].text &&
          a.videoRef === list[i].videoRef &&
          a.kind === list[i].kind,
      );
    if (noOp) return;
    // saveArmAnnotations отдаёт null без согласия/при сбое хранилища — не врём «добавлено».
    const saved = saveArmAnnotations(next);
    if (saved == null || !saved.some((a) => a.id === next[next.length - 1].id)) {
      setErr(
        t(
          'Не сохранено: включите согласие на хранение замеров в Арм-диагностике или освободите хранилище',
          'Not saved: enable measurement-storage consent in Arm diagnostics or free up storage',
        ),
      );
      return;
    }
    setErr('');
    setList(saved);
    onChanged?.();
    if (kind === 'note') setNote('');
    else setVideo('');
  };

  return (
    <AdSec
      title={t('🎥 Заметки и видео к упражнениям', '🎥 Exercise notes and videos')}
      hook="annotations"
      collapsible
      defaultOpen={defaultOpen}
      summary={`${list.length}`}
    >
      {refs.length === 0 ? (
        <div className="ad-muted">
          {t(
            'Собери план — заметки привязываются к его упражнениям.',
            'Build a plan — notes are linked to its exercises.',
          )}
        </div>
      ) : (
        <>
          <AdField label={`${t('Упражнение', 'Exercise')}: ${target}`}>
            <EditorPopupSelect
              ariaLabel={t('Упражнение для заметки', 'Exercise for the note')}
              title={t('Упражнение для заметки', 'Exercise for the note')}
              value={String(safeRefIdx)}
              options={refs.map((r, i) => ({
                id: String(i),
                label: t(
                  `Н${r.week} · с${r.sessionIndex + 1} · ${r.exerciseName}`,
                  `W${r.week} · s${r.sessionIndex + 1} · ${r.exerciseName}`,
                ),
              }))}
              onChange={(v) => setRefIdx(Number(v) || 0)}
              buttonStyle={{
                width: '100%',
                minHeight: 48,
                padding: '10px 12px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                background: 'var(--ad-field)',
                border: '1px solid var(--ad-edge)',
                color: 'var(--ad-text)',
                fontSize: 16,
                fontVariantNumeric: 'tabular-nums',
                textAlign: 'left',
              }}
            />
          </AdField>
          <AdGrid cols="2">
            <AdField label={t('Заметка', 'Note')}>
              <input
                aria-label={t('Текст заметки', 'Note text')}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t('что чинить', 'what to fix')}
              />
            </AdField>
            <AdField label={t('Видео (ссылка/имя файла)', 'Video (link/file name)')}>
              <input
                aria-label={t('Ссылка на видео', 'Video link')}
                value={video}
                onChange={(e) => setVideo(e.target.value)}
                placeholder="clip-42"
              />
            </AdField>
          </AdGrid>
          <AdBtn variant="ghost" onClick={() => commit('note')}>
            {t('💬 Добавить заметку', '💬 Add note')}
          </AdBtn>
          <AdBtn variant="ghost" onClick={() => commit('video')}>
            {t('🎬 Привязать видео', '🎬 Link video')}
          </AdBtn>
          {err && (
            <div className="ad-tip" data-arm="annotations-error" role="status">
              ⚠ {err}
            </div>
          )}
          <div className="ad-list" data-arm="annotations-list">
            {list.length === 0 ? (
              <div className="ad-muted">
                {t(
                  'Заметок пока нет — они попадут в печать и экспорт.',
                  'No notes yet — they will appear in print and export.',
                )}
              </div>
            ) : (
              <>
                <p className="av2-hint">
                  {t(
                    'Порядок заметок: перетащите строку или используйте ↑/↓ (клавиатура/телефон).',
                    'Note order: drag a row or use ↑/↓ (keyboard/phone).',
                  )}
                </p>
                {list.map((a, idx) => (
                  <div
                    key={a.id}
                    className="ad-sec ad-bio"
                    data-valid="na"
                    data-arm="annotation-row"
                    draggable
                    onDragStart={(e) => {
                      setDragAnnIdx(idx);
                      try {
                        e.dataTransfer?.setData('text/plain', String(idx));
                        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
                      } catch {
                        /* ignore */
                      }
                    }}
                    onDragEnd={() => setDragAnnIdx(null)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      let raw: any = dragAnnIdx;
                      if (raw == null) {
                        try {
                          raw = Number(e.dataTransfer?.getData('text/plain'));
                        } catch {
                          raw = null;
                        }
                      }
                      setDragAnnIdx(null);
                      const from = Number(raw);
                      if (Number.isFinite(from)) reorderAnnotation(from, idx);
                    }}
                    style={dragAnnIdx === idx ? { outline: '2px solid var(--accent)' } : undefined}
                  >
                    <div className="ad-row">
                      <span>
                        <b>
                          {t(`Н${a.week} · с${a.sessionIndex + 1}`, `W${a.week} · s${a.sessionIndex + 1}`)} ·{' '}
                          {a.exerciseName}
                        </b>
                        <span className="ad-muted">
                          {' '}
                          —{' '}
                          {a.kind === 'video' ? t(`видео: ${a.videoRef ?? ''}`, `video: ${a.videoRef ?? ''}`) : a.text}
                        </span>
                      </span>
                      <span className="av2-row" style={{ gap: 4 }}>
                        <AdBtn
                          variant="ghost"
                          disabled={idx === 0}
                          onClick={() => reorderAnnotation(idx, idx - 1)}
                          aria-label={t(`Поднять заметку: ${a.exerciseName}`, `Move note up: ${a.exerciseName}`)}
                        >
                          ↑
                        </AdBtn>
                        <AdBtn
                          variant="ghost"
                          disabled={idx >= list.length - 1}
                          onClick={() => reorderAnnotation(idx, idx + 1)}
                          aria-label={t(`Опустить заметку: ${a.exerciseName}`, `Move note down: ${a.exerciseName}`)}
                        >
                          ↓
                        </AdBtn>
                        <AdBtn
                          variant="ghost"
                          onClick={() => {
                            const wanted = removeArmAnnotation(list, a.id);
                            const next = saveArmAnnotations(wanted);
                            if (next == null) {
                              setErr(
                                t(
                                  'Не сохранено: хранилище недоступно — заметка осталась в списке',
                                  'Not saved: storage unavailable — the note stayed in the list',
                                ),
                              );
                              return;
                            }
                            setErr('');
                            setList(next);
                            onChanged?.();
                          }}
                          aria-label={t(`Удалить заметку ${a.exerciseName}`, `Delete note ${a.exerciseName}`)}
                        >
                          ✕
                        </AdBtn>
                      </span>
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
          <AdBanner>
            {locale === 'ru'
              ? `В печать и сводку идут ${ruCount(annotationRows, RU_ROWS)} из этого списка.`
              : armPick(
                  locale,
                  `В печать и сводку идут ${
                    locale === 'es'
                      ? `${annotationRows} ${annotationRows === 1 ? 'fila' : 'filas'}`
                      : `${annotationRows} ${annotationRows === 1 ? 'row' : 'rows'}`
                  } из этого списка.`,
                  `This list adds ${annotationRows} ${annotationRows === 1 ? 'row' : 'rows'} to print and summary.`,
                )}
          </AdBanner>
          {lines.length > 0 && (
            <pre data-arm="annotations-print" style={{ display: 'none' }}>
              {lines.join('\n')}
            </pre>
          )}
        </>
      )}
    </AdSec>
  );
};

/**
 * arm-annotations-panel.tsx — PRO-7 P2: заметки и видео к упражнениям плана.
 *
 * Чистый ввод: выбор упражнения из плана → текст заметки или ссылка на видео.
 * Список показан с привязкой (неделя/сессия/упражнение) и уходит в печать.
 */
import React from 'react';
import { AdBanner, AdBtn, AdField, AdGrid, AdSec } from './arm-design-system';
import { EditorPopupSelect } from './EditorPopup';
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
  const target = ref ? `${ref.week} · сессия ${ref.sessionIndex + 1} · ${ref.exerciseName}` : 'нет упражнений в плане';
  const [err, setErr] = React.useState('');
  const [dragAnnIdx, setDragAnnIdx] = React.useState<number | null>(null);

  const reorderAnnotation = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return;
    const next = [...list];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    const saved = saveArmAnnotations(next);
    if (saved == null) {
      setErr('Не сохранено: хранилище недоступно или нет согласия — порядок заметок не изменён');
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
      setErr('Не сохранено: включите согласие на хранение замеров в Арм-диагностике или освободите хранилище');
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
      title="🎥 Заметки и видео к упражнениям"
      hook="annotations"
      collapsible
      defaultOpen={defaultOpen}
      summary={`${list.length}`}
    >
      {refs.length === 0 ? (
        <div className="ad-muted">Собери план — заметки привязываются к его упражнениям.</div>
      ) : (
        <>
          <AdField label={`Упражнение: ${target}`}>
            <EditorPopupSelect
              ariaLabel="Упражнение для заметки"
              title="Упражнение для заметки"
              value={String(safeRefIdx)}
              options={refs.map((r, i) => ({
                id: String(i),
                label: `Н${r.week} · с${r.sessionIndex + 1} · ${r.exerciseName}`,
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
            <AdField label="Заметка">
              <input
                aria-label="Текст заметки"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="что чинить"
              />
            </AdField>
            <AdField label="Видео (ссылка/имя файла)">
              <input
                aria-label="Ссылка на видео"
                value={video}
                onChange={(e) => setVideo(e.target.value)}
                placeholder="clip-42"
              />
            </AdField>
          </AdGrid>
          <AdBtn variant="ghost" onClick={() => commit('note')}>
            💬 Добавить заметку
          </AdBtn>
          <AdBtn variant="ghost" onClick={() => commit('video')}>
            🎬 Привязать видео
          </AdBtn>
          {err && (
            <div className="ad-tip" data-arm="annotations-error" role="status">
              ⚠ {err}
            </div>
          )}
          <div className="ad-list" data-arm="annotations-list">
            {list.length === 0 ? (
              <div className="ad-muted">Заметок пока нет — они попадут в печать и экспорт.</div>
            ) : (
              <>
                <p className="av2-hint">Порядок заметок: перетащите строку или используйте ↑/↓ (клавиатура/телефон).</p>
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
                          Н{a.week} · с{a.sessionIndex + 1} · {a.exerciseName}
                        </b>
                        <span className="ad-muted">
                          {' '}
                          — {a.kind === 'video' ? `видео: ${a.videoRef ?? ''}` : a.text}
                        </span>
                      </span>
                      <span className="av2-row" style={{ gap: 4 }}>
                        <AdBtn
                          variant="ghost"
                          disabled={idx === 0}
                          onClick={() => reorderAnnotation(idx, idx - 1)}
                          aria-label={`Поднять заметку: ${a.exerciseName}`}
                        >
                          ↑
                        </AdBtn>
                        <AdBtn
                          variant="ghost"
                          disabled={idx >= list.length - 1}
                          onClick={() => reorderAnnotation(idx, idx + 1)}
                          aria-label={`Опустить заметку: ${a.exerciseName}`}
                        >
                          ↓
                        </AdBtn>
                        <AdBtn
                          variant="ghost"
                          onClick={() => {
                            const wanted = removeArmAnnotation(list, a.id);
                            const next = saveArmAnnotations(wanted);
                            if (next == null) {
                              setErr('Не сохранено: хранилище недоступно — заметка осталась в списке');
                              return;
                            }
                            setErr('');
                            setList(next);
                            onChanged?.();
                          }}
                          aria-label={`Удалить заметку ${a.exerciseName}`}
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
            В печать и сводку идут {ruCount(armAnnotationLines(list).length, RU_ROWS)} из этого списка.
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

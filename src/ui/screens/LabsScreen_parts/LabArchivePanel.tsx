import React, { useCallback, useId, useMemo, useRef, useState } from 'react';
import {
  LAB_ARCHIVE_LIMIT,
  LAB_ARCHIVE_OCR_MAX,
  LabArchiveError,
  addLabArchiveEntry,
  exportLabArchiveJson,
  importLabArchive,
  labArchiveStats,
  listLabArchive,
  parseLabArchiveJson,
  removeLabArchiveEntry,
  searchLabArchive,
  type LabArchiveEntry,
} from '../../../engines/lab-archive.engine';
import { isIsoDate, localIsoDate } from '../../../core/local-date';
import { copyOrShareText, saveTextFileApk, type ApkShareOutcome } from '../../../core/apk-share';
import { ruCount, RU_ENTRIES, RU_MARKERS } from '../../../engines/ru-plural';
import './LabArchivePanel.css';

type NoticeTone = 'ok' | 'error';
interface Notice {
  tone: NoticeTone;
  text: string;
}

function errorText(err: unknown): string {
  if (err instanceof LabArchiveError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return 'Не удалось выполнить действие';
}

function shareOutcomeText(outcome: ApkShareOutcome): string {
  switch (outcome) {
    case 'saved':
      return 'Файл сохранён';
    case 'shared':
      return 'Файл отправлен';
    case 'copied':
      return 'Текст скопирован';
    default:
      return 'Не удалось выгрузить файл';
  }
}

function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    try {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
      reader.readAsText(file);
    } catch (err) {
      reject(err instanceof Error ? err : new Error('Не удалось прочитать файл'));
    }
  });
}

function parseMarkersInput(raw: string): number | undefined {
  const value = raw.trim();
  if (!value) return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || !Number.isInteger(parsed)) {
    throw new LabArchiveError('bad_entry', 'Число маркеров должно быть неотрицательным целым числом');
  }
  return parsed;
}

export const LabArchivePanel: React.FC = () => {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<LabArchiveEntry[]>(() => listLabArchive());

  const [query, setQuery] = useState('');
  const [labFilter, setLabFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const [date, setDate] = useState(() => localIsoDate());
  const [lab, setLab] = useState('');
  const [title, setTitle] = useState('');
  const [ocrText, setOcrText] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [markersInput, setMarkersInput] = useState('');

  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');

  const blankFileRef = useRef<HTMLInputElement>(null);
  const importFileRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(() => {
    setEntries(listLabArchive());
  }, []);

  const stats = useMemo(() => labArchiveStats(entries), [entries]);
  const visible = useMemo(
    () => searchLabArchive(query, { lab: labFilter, dateFrom, dateTo }),
    [entries, query, labFilter, dateFrom, dateTo],
  );
  const hasFilters = Boolean(query.trim() || labFilter || dateFrom || dateTo);

  const resetFilters = useCallback(() => {
    setQuery('');
    setLabFilter('');
    setDateFrom('');
    setDateTo('');
  }, []);

  const handleAdd = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      if (!isIsoDate(date)) {
        throw new LabArchiveError('bad_entry', 'Укажите дату бланка в формате ГГГГ-ММ-ДД');
      }
      const markersCount = parseMarkersInput(markersInput);
      const tags = tagsInput
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean);
      const saved = addLabArchiveEntry({
        date,
        lab: lab.trim() || undefined,
        title,
        ocrText,
        tags: tags.length > 0 ? tags : undefined,
        markersCount,
      });
      refresh();
      setTitle('');
      setOcrText('');
      setTagsInput('');
      setMarkersInput('');
      setConfirmDeleteId(null);
      const inputLength = ocrText.replace(/\r\n?/g, '\n').trim().length;
      const truncated = inputLength > saved.ocrText.length;
      setNotice({
        tone: 'ok',
        text: truncated
          ? `Бланк «${saved.title}» сохранён: текст обрезан до ${LAB_ARCHIVE_OCR_MAX} символов (было ${inputLength})`
          : `Бланк «${saved.title}» добавлен в архив (символов: ${saved.ocrText.length})`,
      });
    } catch (err) {
      setNotice({ tone: 'error', text: errorText(err) });
    }
  };

  const handleBlankFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files && input.files[0] ? input.files[0] : null;
    input.value = '';
    if (!file) return;
    if (!/\.(txt|md|csv)$/i.test(file.name)) {
      setNotice({ tone: 'error', text: 'Поддерживаются файлы .txt, .md и .csv' });
      return;
    }
    try {
      const text = await readFileText(file);
      if (!text.trim()) {
        setNotice({ tone: 'error', text: 'Файл пуст — нет текста бланка' });
        return;
      }
      setOcrText(text);
      const baseName = file.name.replace(/\.[^.]+$/, '').trim();
      if (baseName) setTitle((prev) => (prev.trim() ? prev : baseName.slice(0, 200)));
      setNotice({
        tone: 'ok',
        text:
          text.replace(/\r\n?/g, '\n').trim().length > LAB_ARCHIVE_OCR_MAX
            ? `Файл «${file.name}» загружен (символов: ${text.length}); при сохранении останутся первые ${LAB_ARCHIVE_OCR_MAX}`
            : `Файл «${file.name}» загружен в поле текста (символов: ${text.length})`,
      });
    } catch {
      setNotice({ tone: 'error', text: 'Не удалось прочитать файл' });
    }
  };

  const handleExport = async () => {
    try {
      if (entries.length === 0) {
        setNotice({ tone: 'error', text: 'Архив пуст — нечего экспортировать' });
        return;
      }
      const json = exportLabArchiveJson();
      const filename = `lab-archive-${localIsoDate()}.json`;
      const outcome = await saveTextFileApk(filename, json, 'application/json;charset=utf-8');
      if (outcome === 'failed') {
        const copied = await copyOrShareText(json, 'Архив бланков анализов');
        if (copied === 'failed') {
          setNotice({ tone: 'error', text: 'Не удалось сохранить JSON' });
        } else {
          setNotice({ tone: 'ok', text: 'Файл не сохранён — JSON скопирован в буфер' });
        }
        return;
      }
      setNotice({ tone: 'ok', text: `Экспорт JSON: ${shareOutcomeText(outcome)} (${filename})` });
    } catch (err) {
      setNotice({ tone: 'error', text: errorText(err) });
    }
  };

  const runImport = (text: string) => {
    try {
      const parsed = parseLabArchiveJson(text);
      const result = importLabArchive(parsed);
      refresh();
      setImportText('');
      setImportOpen(false);
      setConfirmDeleteId(null);
      if (result.added === 0) {
        setNotice({
          tone: 'ok',
          text: `Новых записей нет: все ${result.skipped} уже есть в архиве`,
        });
      } else {
        const skippedPart = result.skipped > 0 ? `, пропущено дублей: ${result.skipped}` : '';
        setNotice({
          tone: 'ok',
          text: `Импортировано: ${result.added}${skippedPart}. Всего в архиве: ${result.total}`,
        });
      }
    } catch (err) {
      setNotice({ tone: 'error', text: errorText(err) });
    }
  };

  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files && input.files[0] ? input.files[0] : null;
    input.value = '';
    if (!file) return;
    try {
      const text = await readFileText(file);
      setImportText(text);
      runImport(text);
    } catch {
      setNotice({ tone: 'error', text: 'Не удалось прочитать файл' });
    }
  };

  const handleDeleteClick = (entry: LabArchiveEntry) => {
    if (confirmDeleteId !== entry.id) {
      setConfirmDeleteId(entry.id);
      return;
    }
    try {
      const removed = removeLabArchiveEntry(entry.id);
      setConfirmDeleteId(null);
      if (expandedId === entry.id) setExpandedId(null);
      refresh();
      setNotice({
        tone: 'ok',
        text: removed ? `Запись «${entry.title}» удалена` : 'Запись уже отсутствует в архиве',
      });
    } catch (err) {
      setNotice({ tone: 'error', text: errorText(err) });
    }
  };

  const textLength = ocrText.replace(/\r\n?/g, '\n').trim().length;

  return (
    <section className="lab-arch" data-lab-arch="true" aria-label="Архив бланков (OCR)">
      <button
        type="button"
        className="lab-arch-toggle"
        aria-expanded={open}
        aria-controls={`${uid}-body`}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="lab-arch-toggle-title">Архив бланков (OCR)</span>
        <span className="lab-arch-toggle-meta">{ruCount(entries.length, RU_ENTRIES)}</span>
        <span className="lab-arch-toggle-chevron" aria-hidden="true">
          {open ? '−' : '+'}
        </span>
      </button>

      {open && (
        <div className="lab-arch-body" id={`${uid}-body`}>
          {notice && (
            <div
              className="lab-arch-notice"
              role={notice.tone === 'error' ? 'alert' : 'status'}
              data-lab-arch-notice={notice.tone}
            >
              {notice.text}
            </div>
          )}

          <form className="lab-arch-form" onSubmit={handleAdd} data-lab-arch-form>
            <h3 className="lab-arch-heading">Добавить бланк</h3>
            <div className="lab-arch-grid">
              <label className="lab-arch-field">
                <span className="lab-arch-label">Дата бланка</span>
                <input
                  className="lab-arch-input"
                  type="date"
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                />
              </label>
              <label className="lab-arch-field">
                <span className="lab-arch-label">Лаборатория</span>
                <input
                  className="lab-arch-input"
                  type="text"
                  value={lab}
                  placeholder="Например, Инвитро"
                  onChange={(event) => setLab(event.target.value)}
                />
              </label>
              <label className="lab-arch-field">
                <span className="lab-arch-label">Название бланка</span>
                <input
                  className="lab-arch-input"
                  type="text"
                  value={title}
                  placeholder="Общий анализ крови"
                  onChange={(event) => setTitle(event.target.value)}
                />
              </label>
              <label className="lab-arch-field">
                <span className="lab-arch-label">Маркеров в бланке</span>
                <input
                  className="lab-arch-input"
                  type="number"
                  min={0}
                  step={1}
                  inputMode="numeric"
                  value={markersInput}
                  placeholder="Необязательно"
                  onChange={(event) => setMarkersInput(event.target.value)}
                />
              </label>
              <label className="lab-arch-field lab-arch-field-wide">
                <span className="lab-arch-label">Метки (через запятую)</span>
                <input
                  className="lab-arch-input"
                  type="text"
                  value={tagsInput}
                  placeholder="ОАК, гормоны"
                  onChange={(event) => setTagsInput(event.target.value)}
                />
              </label>
              <label className="lab-arch-field lab-arch-field-wide">
                <span className="lab-arch-label">Текст бланка (OCR)</span>
                <textarea
                  className="lab-arch-textarea"
                  value={ocrText}
                  rows={6}
                  placeholder="Вставьте распознанный текст бланка или загрузите файл .txt, .md, .csv"
                  onChange={(event) => setOcrText(event.target.value)}
                />
                <span className="lab-arch-hint">
                  {textLength > LAB_ARCHIVE_OCR_MAX
                    ? `Символов: ${textLength} — сохранятся первые ${LAB_ARCHIVE_OCR_MAX}`
                    : `Символов: ${textLength} из ${LAB_ARCHIVE_OCR_MAX}`}
                </span>
              </label>
            </div>
            <div className="lab-arch-file-row">
              <input
                ref={blankFileRef}
                className="lab-arch-file-input"
                type="file"
                accept=".txt,.md,.csv,text/plain,text/markdown,text/csv"
                aria-label="Файл бланка (.txt, .md, .csv)"
                onChange={(event) => void handleBlankFile(event)}
              />
              <button type="button" className="lab-arch-btn" onClick={() => blankFileRef.current?.click()}>
                Выбрать файл бланка
              </button>
              <span className="lab-arch-hint">.txt, .md, .csv</span>
              <button type="submit" className="lab-arch-btn lab-arch-btn-primary" data-lab-arch-add>
                В архив
              </button>
            </div>
          </form>

          <div className="lab-arch-tools">
            <label className="lab-arch-field lab-arch-field-wide">
              <span className="lab-arch-label">Поиск по архиву</span>
              <input
                className="lab-arch-input"
                type="search"
                value={query}
                placeholder="Название, лаборатория, текст, метка"
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <div className="lab-arch-range">
              <label className="lab-arch-field">
                <span className="lab-arch-label">Дата с</span>
                <input
                  className="lab-arch-input"
                  type="date"
                  value={dateFrom}
                  onChange={(event) => setDateFrom(event.target.value)}
                />
              </label>
              <label className="lab-arch-field">
                <span className="lab-arch-label">Дата по</span>
                <input
                  className="lab-arch-input"
                  type="date"
                  value={dateTo}
                  onChange={(event) => setDateTo(event.target.value)}
                />
              </label>
            </div>
            {stats.labs.length > 0 && (
              <div className="lab-arch-chips" role="group" aria-label="Фильтр по лаборатории">
                <button
                  type="button"
                  className="lab-arch-chip"
                  aria-pressed={!labFilter}
                  onClick={() => setLabFilter('')}
                >
                  Все лаборатории
                </button>
                {stats.labs.map((item) => (
                  <button
                    key={item.lab}
                    type="button"
                    className="lab-arch-chip"
                    aria-pressed={labFilter === item.lab}
                    onClick={() => setLabFilter(labFilter === item.lab ? '' : item.lab)}
                  >
                    {`${item.lab} · ${item.count}`}
                  </button>
                ))}
              </div>
            )}
            {hasFilters && (
              <div className="lab-arch-tools-foot">
                <span className="lab-arch-hint">
                  Найдено: {visible.length} из {entries.length}
                </span>
                <button type="button" className="lab-arch-btn" onClick={resetFilters}>
                  Сбросить фильтры
                </button>
              </div>
            )}
          </div>

          <div className="lab-arch-actions">
            <button type="button" className="lab-arch-btn" data-lab-arch-export onClick={() => void handleExport()}>
              Экспорт JSON
            </button>
            <button
              type="button"
              className="lab-arch-btn"
              aria-expanded={importOpen}
              data-lab-arch-import-toggle
              onClick={() => setImportOpen((value) => !value)}
            >
              Импорт JSON
            </button>
          </div>

          {importOpen && (
            <div className="lab-arch-import" data-lab-arch-import>
              <label className="lab-arch-field lab-arch-field-wide">
                <span className="lab-arch-label">JSON архива</span>
                <textarea
                  className="lab-arch-textarea"
                  value={importText}
                  rows={5}
                  placeholder="Вставьте JSON, выгруженный кнопкой «Экспорт JSON»"
                  onChange={(event) => setImportText(event.target.value)}
                />
              </label>
              <div className="lab-arch-file-row">
                <input
                  ref={importFileRef}
                  className="lab-arch-file-input"
                  type="file"
                  accept=".json,application/json"
                  aria-label="Файл JSON архива"
                  onChange={(event) => void handleImportFile(event)}
                />
                <button type="button" className="lab-arch-btn" onClick={() => importFileRef.current?.click()}>
                  Выбрать JSON-файл
                </button>
                <button
                  type="button"
                  className="lab-arch-btn lab-arch-btn-primary"
                  data-lab-arch-import-run
                  onClick={() => runImport(importText)}
                >
                  Импортировать
                </button>
                <button
                  type="button"
                  className="lab-arch-btn"
                  onClick={() => {
                    setImportOpen(false);
                    setImportText('');
                  }}
                >
                  Отмена
                </button>
              </div>
              <p className="lab-arch-hint">
                Формат lab-archive v1. Дубли по id или по дате, названию и лаборатории пропускаются.
              </p>
            </div>
          )}

          <div className="lab-arch-list" data-lab-arch-list>
            {entries.length === 0 ? (
              <div className="lab-arch-empty" data-lab-arch-empty="archive">
                <div className="lab-arch-empty-title">Архив бланков пуст</div>
                <p className="lab-arch-empty-text">
                  Добавьте текст бланка выше или загрузите файл .txt, .md, .csv. Записи хранятся только на этом
                  устройстве, до {LAB_ARCHIVE_LIMIT} штук.
                </p>
              </div>
            ) : visible.length === 0 ? (
              <div className="lab-arch-empty" data-lab-arch-empty="search">
                <div className="lab-arch-empty-title">Ничего не найдено</div>
                <p className="lab-arch-empty-text">
                  Измените запрос или сбросьте фильтры дат и лаборатории кнопкой выше.
                </p>
              </div>
            ) : (
              visible.map((entry) => {
                const expanded = expandedId === entry.id;
                const confirming = confirmDeleteId === entry.id;
                const textId = `${uid}-text-${entry.id}`;
                return (
                  <article key={entry.id} className="lab-arch-item" data-lab-arch-entry={entry.id}>
                    <div className="lab-arch-item-head">
                      <div className="lab-arch-item-main">
                        <div className="lab-arch-item-date" data-lab-arch-date={entry.date}>
                          {entry.date}
                        </div>
                        <h4 className="lab-arch-item-title">{entry.title}</h4>
                        <div className="lab-arch-item-meta">
                          <span>{entry.lab || 'Лаборатория не указана'}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {entry.markersCount !== undefined
                              ? ruCount(entry.markersCount, RU_MARKERS)
                              : 'маркеры не указаны'}
                          </span>
                        </div>
                        {entry.tags && entry.tags.length > 0 && (
                          <div className="lab-arch-tags">
                            {entry.tags.map((tag) => (
                              <span key={tag} className="lab-arch-tag">
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="lab-arch-item-actions">
                        <button
                          type="button"
                          className="lab-arch-btn"
                          aria-expanded={expanded}
                          aria-controls={textId}
                          onClick={() => setExpandedId(expanded ? null : entry.id)}
                        >
                          {expanded ? 'Скрыть текст' : 'Показать текст'}
                        </button>
                        <button
                          type="button"
                          className={
                            confirming ? 'lab-arch-btn lab-arch-btn-danger' : 'lab-arch-btn lab-arch-btn-danger-quiet'
                          }
                          aria-label={confirming ? `Подтвердить удаление «${entry.title}»` : `Удалить «${entry.title}»`}
                          data-lab-arch-delete={entry.id}
                          data-confirm={confirming ? 'yes' : 'no'}
                          onClick={() => handleDeleteClick(entry)}
                        >
                          {confirming ? 'Точно?' : 'Удалить'}
                        </button>
                      </div>
                    </div>
                    {expanded && (
                      <pre className="lab-arch-text" id={textId} data-lab-arch-fulltext={entry.id}>
                        {entry.ocrText}
                      </pre>
                    )}
                  </article>
                );
              })
            )}
          </div>
        </div>
      )}
    </section>
  );
};

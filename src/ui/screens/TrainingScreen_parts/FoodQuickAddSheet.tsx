/** FoodQuickAddSheet.tsx — R-10 / X-05: быстрый ввод еды в студии восстановления.
 *
 * Четыре источника кандидатов поверх реального дневника (`nutrition_diary_v2`):
 *  • «Текст» — локальный разбор фразы («2 яйца, банан, 100 г творога») через
 *    `parseVoiceFoodUtterance`, без сети; непонятое честно показывается списком;
 *  • «Как вчера» — вчерашний приём целиком (`buildRepeatYesterday`);
 *  • «Обычно вместе» — продукты, которые чаще всего едят вместе в этом приёме
 *    за 14 дней (`buildUsualMeals`, минимум 2 дня);
 *  • «Повторить недавнее» — последние уникальные продукты из дневника за 7 дней.
 *
 * Запись — только через движок `commitQuickFoodItems` (санитизация, дедуп по
 * имени+количеству+foodId, один write, read-back). Штрихкод/Open Food Facts/
 * Nutri-Score/NOVA живут в дневнике питания — здесь честная подсказка, без дублей.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { localIsoDate, shiftIsoDate } from '../../../core/local-date';
import {
  commitQuickFoodItems,
  quickAddDedupeKey,
  type QuickFoodItem,
} from '../../../engines/studios/food-quick-add.engine';
import { readDiaryV2, writeDiaryV2, type DiaryData } from '../NutritionScreen_parts/diary-storage-v2';
import { parseVoiceFoodUtterance, type VoiceFoodParsedItem } from '../NutritionScreen_parts/diary/voice-food-parser';
import {
  buildRepeatYesterday,
  buildUsualMeals,
  type RepeatMealTemplate,
  type UsualMealItem,
  type UsualMealTemplate,
} from '../NutritionScreen_parts/diary/usual-meals';
import { diaryItemQty } from '../NutritionScreen_parts/diary/diary-item-qty';
import { ActionRow, EmptyState, Note, StatusTag } from './StudioKit';
import './FoodQuickAddSheet.css';

const MEAL_OPTIONS = ['Завтрак', 'Обед', 'Ужин', 'Перекус', 'До тренировки', 'После тренировки'] as const;
type MealOption = (typeof MEAL_OPTIONS)[number];

function isMealOption(value: unknown): value is MealOption {
  return typeof value === 'string' && (MEAL_OPTIONS as readonly string[]).includes(value);
}

/** Разумный дефолт приёма по локальному времени (пользователь может переключить чипом). */
function mealForNow(now: Date = new Date()): MealOption {
  const hour = now.getHours();
  if (hour >= 5 && hour < 11) return 'Завтрак';
  if (hour >= 11 && hour < 16) return 'Обед';
  if (hour >= 16 && hour < 22) return 'Ужин';
  return 'Перекус';
}

function fmtNum(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const rounded = Math.round(value * 10) / 10;
  return String(rounded).replace('.', ',');
}

function itemMeta(item: Pick<QuickFoodItem, 'kcal' | 'p' | 'f' | 'c' | 'qty'>): string {
  const parts: string[] = [];
  if (typeof item.qty === 'number' && Number.isFinite(item.qty) && item.qty > 0) {
    parts.push(`${fmtNum(item.qty)} г`);
  }
  parts.push(`${fmtNum(item.kcal)} ккал`);
  parts.push(`Б ${fmtNum(item.p)} · Ж ${fmtNum(item.f)} · У ${fmtNum(item.c)}`);
  return parts.join(' · ');
}

function voiceItemToQuick(item: VoiceFoodParsedItem): QuickFoodItem {
  const out: QuickFoodItem = {
    name: item.name,
    kcal: item.kcal,
    p: item.p,
    f: item.f,
    c: item.c,
    qty: item.qtyGrams,
  };
  if (item.foodId) out.foodId = item.foodId;
  if (item.category) out.category = item.category;
  if (item.micros && Object.keys(item.micros).length > 0) out.micros = item.micros;
  return out;
}

function pickQuickItem(item: {
  name: string;
  kcal: number;
  p: number;
  f: number;
  c: number;
  qty?: number;
  foodId?: string;
  category?: string;
  micros?: Record<string, number>;
}): QuickFoodItem {
  const out: QuickFoodItem = {
    name: item.name,
    kcal: item.kcal,
    p: item.p,
    f: item.f,
    c: item.c,
  };
  if (typeof item.qty === 'number' && Number.isFinite(item.qty)) out.qty = item.qty;
  if (item.foodId) out.foodId = item.foodId;
  if (item.category) out.category = item.category;
  if (item.micros) out.micros = item.micros;
  return out;
}

/** Последние уникальные продукты из дневника за 7 дней (до `limit`), свежие первыми. */
function collectRecentFoods(diary: DiaryData, todayIso: string, days = 7, limit = 10): QuickFoodItem[] {
  const seen = new Set<string>();
  const out: QuickFoodItem[] = [];
  for (let offset = 0; offset < days; offset += 1) {
    const date = shiftIsoDate(todayIso, -offset);
    const day = diary?.[date];
    if (!day || typeof day !== 'object' || !day.meals || typeof day.meals !== 'object') continue;
    for (const items of Object.values(day.meals)) {
      if (!Array.isArray(items)) continue;
      for (const raw of items) {
        if (!raw || typeof raw !== 'object') continue;
        const name = typeof raw.name === 'string' ? raw.name.trim() : '';
        if (!name) continue;
        const kcal = Number(raw.kcal);
        const p = Number(raw.p);
        const f = Number(raw.f);
        const c = Number(raw.c);
        if (![kcal, p, f, c].every((v) => Number.isFinite(v) && v >= 0)) continue;
        const item: QuickFoodItem = {
          name,
          kcal: Math.round(kcal),
          p: Math.round(p * 10) / 10,
          f: Math.round(f * 10) / 10,
          c: Math.round(c * 10) / 10,
          qty: Math.max(1, Math.round(diaryItemQty(raw.qty))),
        };
        if (typeof raw.foodId === 'string' && raw.foodId.trim()) item.foodId = raw.foodId.trim();
        if (typeof raw.category === 'string' && raw.category.trim()) item.category = raw.category.trim();
        if (raw.micros && typeof raw.micros === 'object' && !Array.isArray(raw.micros)) {
          const micros: Record<string, number> = {};
          for (const [key, value] of Object.entries(raw.micros)) {
            if (typeof value === 'number' && Number.isFinite(value) && value >= 0) micros[key] = value;
          }
          if (Object.keys(micros).length > 0) item.micros = micros;
        }
        const key = quickAddDedupeKey(item);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        out.push(item);
        if (out.length >= limit) return out;
      }
    }
  }
  return out;
}

/** Мультивыбор по умолчанию «всё выбрано»; при смене списка сбрасывается. */
function useDeselectedSelection(signature: string) {
  const [deselected, setDeselected] = useState<ReadonlySet<string>>(() => new Set<string>());
  useEffect(() => {
    setDeselected((prev) => (prev.size === 0 ? prev : new Set<string>()));
  }, [signature]);
  const isSelected = useCallback((id: string) => !deselected.has(id), [deselected]);
  const toggle = useCallback((id: string) => {
    setDeselected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  return { isSelected, toggle };
}

interface PickItem {
  id: string;
  name: string;
  meta: string;
}

const PickList: React.FC<{
  items: PickItem[];
  isSelected: (id: string) => boolean;
  onToggle: (id: string) => void;
  ariaLabel: string;
}> = ({ items, isSelected, onToggle, ariaLabel }) => (
  <ul className="tstudio-fqa-list" aria-label={ariaLabel}>
    {items.map((item) => {
      const on = isSelected(item.id);
      return (
        <li key={item.id}>
          <button type="button" className="tstudio-fqa-item-btn" aria-pressed={on} onClick={() => onToggle(item.id)}>
            <span className="tstudio-fqa-mark" aria-hidden="true">
              {on ? '✓' : '○'}
            </span>
            <span className="tstudio-fqa-item-body">
              <span className="tstudio-fqa-item-name">{item.name}</span>
              <span className="tstudio-fqa-item-meta">{item.meta}</span>
            </span>
          </button>
        </li>
      );
    })}
  </ul>
);

function templateSignature(prefix: string, items: QuickFoodItem[]): string {
  return `${prefix}|${items.map((item) => `${quickAddDedupeKey(item)}:${item.kcal}:${item.p}:${item.f}:${item.c}`).join('|')}`;
}

function listPickItems(
  prefix: string,
  items: QuickFoodItem[],
  extra?: (item: QuickFoodItem, index: number) => string,
): PickItem[] {
  return items.map((item, index) => ({
    id: `${prefix}-${index}`,
    name: item.name,
    meta: extra ? `${itemMeta(item)} · ${extra(item, index)}` : itemMeta(item),
  }));
}

export interface FoodQuickAddSheetProps {
  onCommitted?: (res: { added: number; duplicates: number }) => void;
}

export const FoodQuickAddSheet: React.FC<FoodQuickAddSheetProps> = ({ onCommitted }) => {
  const today = localIsoDate();
  const [meal, setMeal] = useState<MealOption>(() => mealForNow());
  const [text, setText] = useState('');
  const [diary, setDiary] = useState<DiaryData>(() => readDiaryV2());
  const [status, setStatus] = useState<{ tone: 'ok' | 'danger'; text: string } | null>(null);

  useEffect(() => {
    const refresh = () => setDiary(readDiaryV2());
    window.addEventListener('he-diary-updated', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('he-diary-updated', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  const parsed = useMemo(() => parseVoiceFoodUtterance(text), [text]);
  const textQuickItems = useMemo<QuickFoodItem[]>(() => parsed.items.map(voiceItemToQuick), [parsed]);
  const parsedMeal = isMealOption(parsed.mealType) ? parsed.mealType : null;
  const textSignature = templateSignature('text', textQuickItems);
  const textSel = useDeselectedSelection(textSignature);
  const selectedText = textQuickItems.filter((_, index) => textSel.isSelected(`t-${index}`));

  const yesterdayTemplates = useMemo<RepeatMealTemplate[]>(() => buildRepeatYesterday(diary, today), [diary, today]);
  const yesterdayTemplate = useMemo(
    () => yesterdayTemplates.find((template) => template.meal === meal),
    [yesterdayTemplates, meal],
  );
  const yesterdayItems = useMemo<QuickFoodItem[]>(
    () => (yesterdayTemplate ? yesterdayTemplate.items.map(pickQuickItem) : []),
    [yesterdayTemplate],
  );
  const yesterdaySignature = yesterdayTemplate ? `${meal}|${templateSignature('y', yesterdayItems)}` : `${meal}|none`;
  const yesterdaySel = useDeselectedSelection(yesterdaySignature);
  const selectedYesterday = yesterdayItems.filter((_, index) => yesterdaySel.isSelected(`y-${index}`));

  const usualTemplates = useMemo<UsualMealTemplate[]>(() => buildUsualMeals(diary, today), [diary, today]);
  const usualTemplate = useMemo(
    () => usualTemplates.find((template) => template.meal === meal),
    [usualTemplates, meal],
  );
  const usualItems = useMemo<QuickFoodItem[]>(
    () => (usualTemplate ? usualTemplate.items.map(pickQuickItem) : []),
    [usualTemplate],
  );
  const usualSignature = usualTemplate
    ? `${meal}|${usualTemplate.basedOnDays}|${templateSignature('u', usualItems)}`
    : `${meal}|none`;
  const usualSel = useDeselectedSelection(usualSignature);
  const selectedUsual = usualItems.filter((_, index) => usualSel.isSelected(`u-${index}`));

  const recentItems = useMemo<QuickFoodItem[]>(() => collectRecentFoods(diary, today), [diary, today]);
  const recentSignature = templateSignature('r', recentItems);
  const recentSel = useDeselectedSelection(recentSignature);
  const selectedRecent = recentItems.filter((_, index) => recentSel.isSelected(`r-${index}`));

  const commit = useCallback(
    (items: QuickFoodItem[], opts: { clearText?: boolean } = {}) => {
      if (items.length === 0) return;
      const res = commitQuickFoodItems({
        dateISO: localIsoDate(),
        meal,
        items,
        read: readDiaryV2,
        write: writeDiaryV2,
      });
      if (res.ok) {
        setStatus({ tone: 'ok', text: `Добавлено: ${res.added} · дублей: ${res.duplicates}` });
        setDiary(readDiaryV2());
        if (opts.clearText) setText('');
        onCommitted?.({ added: res.added, duplicates: res.duplicates });
        return;
      }
      if (res.error === 'quota') {
        setStatus({ tone: 'danger', text: 'Не удалось сохранить: хранилище переполнено' });
      } else if (res.error === 'invalid') {
        setStatus({ tone: 'danger', text: 'Не удалось сохранить: проверьте дату, приём пищи и позиции' });
      } else {
        setStatus({ tone: 'danger', text: 'Не удалось сохранить: запись в дневник не подтвердилась' });
      }
    },
    [meal, onCommitted],
  );

  const textPicks = useMemo(() => listPickItems('t', textQuickItems), [textQuickItems]);
  const yesterdayPicks = useMemo(() => listPickItems('y', yesterdayItems), [yesterdayItems]);
  const usualPicks = useMemo(
    () =>
      usualTemplate
        ? usualTemplate.items.map((item: UsualMealItem, index: number) => ({
            id: `u-${index}`,
            name: item.name,
            meta: `${itemMeta(item)} · ${item.days} дн.`,
          }))
        : [],
    [usualTemplate],
  );
  const recentPicks = useMemo(() => listPickItems('r', recentItems), [recentItems]);

  return (
    <div className="tstudio-fqa">
      <div className="tstudio-fqa-chips" role="group" aria-label="Приём пищи для быстрого ввода">
        <span className="tstudio-small tstudio-muted">Приём:</span>
        {MEAL_OPTIONS.map((option) => (
          <button
            key={option}
            type="button"
            className="tstudio-btn tstudio-fqa-chip"
            data-kind={meal === option ? 'primary' : undefined}
            aria-pressed={meal === option}
            onClick={() => setMeal(option)}
          >
            {option}
          </button>
        ))}
      </div>

      {status ? (
        <div role="status" aria-live="polite">
          <Note tone={status.tone === 'ok' ? 'signal' : 'danger'}>
            <span className="tstudio-fqa-status-text">{status.text}</span>
          </Note>
        </div>
      ) : null}

      <section className="tstudio-fqa-block" data-block="text" aria-label="Текст">
        <h4 className="tstudio-fqa-title">Текст</h4>
        <textarea
          className="tstudio-input tstudio-fqa-textarea"
          aria-label="Быстрый ввод еды текстом"
          placeholder="2 яйца, банан, 100 г творога"
          rows={3}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <p className="tstudio-fqa-sub">
          Например: «2 яйца, банан, 100 г творога». Разбор локальный, без сети; непонятое не выдумывается и не
          добавляется.
        </p>
        {text.trim() !== '' ? (
          <div className="tstudio-fqa-results">
            <div className="tstudio-row">
              <StatusTag tone={textQuickItems.length > 0 ? 'ok' : 'neutral'}>
                Распознано: {textQuickItems.length}
              </StatusTag>
              <span className="tstudio-small tstudio-muted">Запись в: {meal}</span>
              {parsedMeal && parsedMeal !== meal ? (
                <button type="button" className="tstudio-btn" data-kind="ghost" onClick={() => setMeal(parsedMeal)}>
                  В тексте «{parsedMeal}» — выбрать
                </button>
              ) : null}
            </div>
            {textQuickItems.length > 0 ? (
              <PickList
                items={textPicks}
                isSelected={textSel.isSelected}
                onToggle={textSel.toggle}
                ariaLabel="Распознанные продукты"
              />
            ) : null}
            {parsed.unresolved.length > 0 ? (
              <Note tone="warn">
                Не распознано: {parsed.unresolved.join(', ')}. Эти позиции не добавляются — уточните продукт или граммы.
              </Note>
            ) : null}
            {textQuickItems.length === 0 && parsed.unresolved.length === 0 ? (
              <Note>
                Не удалось выделить продукты — укажите название и количество, например «банан» или «100 г творога».
              </Note>
            ) : null}
            <ActionRow>
              <button
                type="button"
                className="tstudio-btn"
                data-kind="primary"
                disabled={selectedText.length === 0}
                onClick={() => commit(selectedText, { clearText: true })}
              >
                Добавить выбранные ({selectedText.length})
              </button>
            </ActionRow>
          </div>
        ) : null}
      </section>

      <section className="tstudio-fqa-block" data-block="yesterday" aria-label="Как вчера">
        <h4 className="tstudio-fqa-title">Как вчера</h4>
        {yesterdayTemplate ? (
          <>
            <p className="tstudio-fqa-sub">
              Вчерашний приём «{yesterdayTemplate.meal}» целиком — отметьте позиции и добавьте в «{meal}» за сегодня.
            </p>
            <PickList
              items={yesterdayPicks}
              isSelected={yesterdaySel.isSelected}
              onToggle={yesterdaySel.toggle}
              ariaLabel="Вчерашний приём"
            />
            <ActionRow>
              <button
                type="button"
                className="tstudio-btn"
                disabled={selectedYesterday.length === 0}
                onClick={() => commit(selectedYesterday)}
              >
                Добавить как вчера ({selectedYesterday.length})
              </button>
            </ActionRow>
          </>
        ) : yesterdayTemplates.length === 0 ? (
          <EmptyState
            title="Вчерашних записей нет"
            hint="Заполните дневник за вчера — приёмы появятся здесь для повтора."
          />
        ) : (
          <EmptyState
            title="Вчера этого приёма нет"
            hint={`Вчера были: ${yesterdayTemplates.map((template) => template.meal).join(', ')}.`}
          />
        )}
      </section>

      <section className="tstudio-fqa-block" data-block="usual" aria-label="Обычно вместе">
        <h4 className="tstudio-fqa-title">Обычно вместе</h4>
        {usualTemplate ? (
          <>
            <p className="tstudio-fqa-sub">
              Продукты, которые чаще всего едят вместе в этом приёме за 14 дней ({usualTemplate.basedOnDays} дн.).
            </p>
            <PickList
              items={usualPicks}
              isSelected={usualSel.isSelected}
              onToggle={usualSel.toggle}
              ariaLabel="Обычный набор продуктов"
            />
            <ActionRow>
              <button
                type="button"
                className="tstudio-btn"
                disabled={selectedUsual.length === 0}
                onClick={() => commit(selectedUsual)}
              >
                Добавить обычные ({selectedUsual.length})
              </button>
            </ActionRow>
          </>
        ) : (
          <EmptyState
            title={
              usualTemplates.length === 0 ? 'Обычных приёмов пока нет' : `Для приёма «${meal}» обычного набора нет`
            }
            hint="Нужно минимум 2 дня с записями этого приёма за последние 14 дней."
          />
        )}
      </section>

      <section className="tstudio-fqa-block" data-block="recent" aria-label="Повторить недавнее">
        <h4 className="tstudio-fqa-title">Повторить недавнее</h4>
        {recentItems.length > 0 ? (
          <>
            <p className="tstudio-fqa-sub">
              Последние уникальные продукты из дневника за 7 дней — отметьте и добавьте в «{meal}» за сегодня.
            </p>
            <PickList
              items={recentPicks}
              isSelected={recentSel.isSelected}
              onToggle={recentSel.toggle}
              ariaLabel="Недавние продукты"
            />
            <ActionRow>
              <button
                type="button"
                className="tstudio-btn"
                disabled={selectedRecent.length === 0}
                onClick={() => commit(selectedRecent)}
              >
                Добавить недавние ({selectedRecent.length})
              </button>
            </ActionRow>
          </>
        ) : (
          <EmptyState
            title="Недавних продуктов нет"
            hint="Добавьте еду в дневник — последние продукты появятся здесь."
          />
        )}
      </section>

      <Note>
        Штрихкод, Open Food Facts, Nutri-Score/NOVA — в дневнике питания: Добавить → Штрихкод (сканирование/ручной
        ввод).
      </Note>
    </div>
  );
};

export default FoodQuickAddSheet;

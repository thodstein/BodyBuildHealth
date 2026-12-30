/**
 * HealthHub.tsx — экран-хаб «Здоровье» (волна UI-W1): 4 карточки-сегмента
 * (Анализы · Риски · Фарма · БАДы) с живыми показаниями из localStorage.
 *
 * Показания читает чистая модель health-hub-model.ts: только чтение, без
 * выдуманных нулей — при пустых данных карточка показывает честное пустое
 * состояние и подсказку, что сделать. Карточки — настоящие <button type="button">
 * (HubCard), навигация — через onOpen(tab) без aria-current (это не активная
 * вкладка, а переход в сегмент).
 */
import React, { useMemo } from 'react';
import { pick, useLocale } from '../data/interactions-labels';
import { HEALTH_SEGMENTS, pickLabel, type HealthSegmentId } from './nav-registry';
import { HubCard, HubGrid } from './kit/HubGrid';
import { ScreenHeader } from './kit/ScreenHeader';
import { readHealthHubReadings, type HealthReading } from './health-hub-model';

export type HealthHubTab = 'labs' | 'risks' | 'pharma' | 'support';

export interface HealthHubProps {
  onOpen: (tab: HealthHubTab) => void;
}

const HEALTH_HUB_TABS: readonly HealthHubTab[] = ['labs', 'risks', 'pharma', 'support'];

function toHealthHubTab(tab: string): HealthHubTab | null {
  return (HEALTH_HUB_TABS as readonly string[]).includes(tab) ? (tab as HealthHubTab) : null;
}

/** Короткие названия карточек; оверлайн — метка сегмента из реестра. */
const SEGMENT_TITLES: Record<HealthSegmentId, { ru: string; en: string }> = {
  labs: { ru: 'Дневник анализов', en: 'Lab diary' },
  risks: { ru: 'Оценка рисков', en: 'Risk assessment' },
  pharma: { ru: 'Курс препаратов', en: 'Course & drugs' },
  support: { ru: 'Стек добавок', en: 'Supplement stack' },
};

export const HealthHub: React.FC<HealthHubProps> = ({ onOpen }) => {
  const locale = useLocale();
  const readings = useMemo(() => readHealthHubReadings(locale), [locale]);
  const readingById: Record<HealthSegmentId, HealthReading> = {
    labs: readings.labs,
    risks: readings.risks,
    pharma: readings.pharma,
    support: readings.support,
  };
  const title = pick(locale, 'Здоровье', 'Health');
  return (
    <section className="screen lx-hub" data-screen="health" aria-label={title}>
      <div className="lx-hub__body">
        <ScreenHeader
          overline={title}
          title={title}
          subtitle={pick(
            locale,
            'Анализы, риски, фарма и БАДы — в одном хабе',
            'Labs, risks, pharma and supplements in one hub',
          )}
        />
        <HubGrid ariaLabel={pick(locale, 'Разделы здоровья', 'Health sections')}>
          {HEALTH_SEGMENTS.map((seg) => {
            const tab = toHealthHubTab(seg.tab);
            if (!tab) return null;
            const reading = readingById[seg.id];
            return (
              <HubCard
                key={seg.id}
                icon={seg.icon}
                overline={pickLabel(seg.label, locale)}
                title={pick(locale, SEGMENT_TITLES[seg.id].ru, SEGMENT_TITLES[seg.id].en)}
                reading={reading.value}
                hint={reading.hint}
                dataTab={seg.tab}
                badge={seg.id === 'support' ? readings.supportBadge : seg.id === 'labs' ? readings.labsBadge : ''}
                onClick={() => onOpen(tab)}
                testId={`health-hub-${seg.id}`}
              />
            );
          })}
        </HubGrid>
        <p className="lx-hub__note">
          {pick(
            locale,
            'Разделы открываются и по прямым ссылкам (labs/risks/pharma/support)',
            'Sections also open from direct links (labs/risks/pharma/support)',
          )}
        </p>
      </div>
    </section>
  );
};

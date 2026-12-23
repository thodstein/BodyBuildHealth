import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { UCUM_MAP, ucumInfo } from '../../../core/constants';
import type { LabPoint } from '../../../core/types';
import { db } from '../../../core/db';
import { notifyDataChange } from '../../../core/data-link';
import { getLabNorm, FEMALE_LABS_NOTE } from '../../../engines/lab-norms.engine';
import { labValueLabel } from '../../../core/lab-value-label';
import { keptBound, boundProvesSide } from '../../../core/lab-bound';
// Проход 155: ручной ввод читает число тем же правилом, что и расчёт, и сохраняет
// знак границы. Свой `parseFloat` здесь выбрасывал «1+», «>1000» и «5,5» молча.
import { labFieldEntry, labFieldUnreadReason } from '../../../engines/support-plan/lab-field-number';
import { ruCount, RU_MARKERS } from '../../../engines/ru-plural';
// Проход 157: дату бланка выбирает человек. Раньше запись получала дату ввода
// (`new Date()`), и анализ месячной давности вставал в «сегодня» — дата главнее
// порядка хранения и решает, какой бланк текущий (проходы 136/151).
import { labEntryDate, todayLabDate } from './lab-entry-date';
import { LABS_ACCENT, LABS_CARD, LABS_CARD_FLAT, LABS_SYS_COLOR, LABS_SYS_LABEL, LABS_SYS_ICON, LabsBadge, labsWithAlpha } from './LabsUI';
import { NativeIcon } from '../../native/NativeIcons';

const uid = () => { try { return crypto.randomUUID?.() || `${Date.now()}_${Math.random().toString(36).slice(2)}`; } catch { return `${Date.now()}_${Math.random().toString(36).slice(2)}`; } };

// ── Investigations data ──
interface InvestigationItem {
  id: string; name: string; type: string; description: string;
  frequency: string; markers: string[]; isInstrumental: boolean;
}
const INVEST_TYPE_CONFIG: Record<string, { label: string }> = {
  blood: { label: 'Общий анализ крови' },
  biochemistry: { label: 'Биохимия' },
  hormones: { label: 'Гормональный профиль' },
  immunology: { label: 'Иммунология / Воспаление' },
  lipids: { label: 'Липидный профиль' },
  metabolic: { label: 'Метаболизм / Витамины' },
  minerals: { label: 'Минералы / Электролиты' },
  urinalysis: { label: 'Моча' },
  instrumental: { label: 'Инструментальные исследования' },
};
const INVESTIGATIONS: InvestigationItem[] = [
  { id:'cbc', name:'Общий анализ крови', type:'blood', description:'Базовый гематологический скрининг. Оценка эритропоэза, тромбоцитарного и лейкоцитарного ростков.', frequency:'Каждые 3-6 мес на курсе', markers:['HGB','HCT','WBC','PLT'], isInstrumental:false },
  { id:'cbc_ext', name:'Общий анализ крови (расширенный)', type:'blood', description:'Полная гемограмма с эритроцитарными индексами и RDW.', frequency:'Каждые 6 мес', markers:['HGB','HCT','WBC','PLT','RBC','MCV','MCH','MCHC','RDW'], isInstrumental:false },
  { id:'leukocyte_formula', name:'Лейкоцитарная формула', type:'blood', description:'Дифференцированный подсчёт лейкоцитов.', frequency:'Каждые 3-6 мес', markers:['WBC'], isInstrumental:false },
  { id:'liver_panel', name:'Печёночные пробы', type:'biochemistry', description:'Оценка цитолиза, холестаза и синтетической функции печени. Ключевой контроль гепатотоксичности ААС.', frequency:'Каждые 3-6 мес на курсе', markers:['ALT','AST','GGT','ALP','BIL','ALB','TP'], isInstrumental:false },
  { id:'renal_panel', name:'Почечный профиль', type:'biochemistry', description:'Функция почек, азотемия, фильтрация. Контроль нефротоксичности.', frequency:'Каждые 3-6 мес', markers:['CREATININE','UREA','EGFR','UA'], isInstrumental:false },
  { id:'enzymes', name:'Ферменты сыворотки', type:'biochemistry', description:'Дополнительные ферменты для оценки повреждения тканей.', frequency:'По показаниям', markers:['LDH','CK'], isInstrumental:false },
  { id:'hormone_basic', name:'Базовый гормональный профиль', type:'hormones', description:'Оценка HPTA-оси: андрогены, эстрогены, гонадотропины, ГСПГ.', frequency:'Каждые 4-6 нед на курсе', markers:['TT','FT','E2','PRL','LH','FSH','SHBG'], isInstrumental:false },
  { id:'hormone_thyroid', name:'Тиреоидный профиль', type:'hormones', description:'Функция щитовидной железы.', frequency:'1 раз/3-6 мес', markers:['TSH','FT3','FT4'], isInstrumental:false },
  { id:'hormone_adrenal', name:'Надпочечниковый профиль', type:'hormones', description:'Гормоны коры надпочечников и анаболического статуса.', frequency:'1 раз/6 мес', markers:['CORTISOL','DHEA_S','IGF1'], isInstrumental:false },
  { id:'hormone_fertility', name:'Фертильность / Репродукция', type:'hormones', description:'Маркёры фертильности, функции тестикул и овариального резерва.', frequency:'Через 3-4 мес после отмены ААС', markers:['AMH','INHB','PSA','PROG'], isInstrumental:false },
  { id:'inflammation', name:'Маркёры воспаления', type:'immunology', description:'Неспецифические маркёры системного воспаления и иммунного ответа.', frequency:'1 раз/3-6 мес', markers:['CRP','FIBRINOGEN','D_DIMER'], isInstrumental:false },
  { id:'lipid_basic', name:'Липидограмма (базовая)', type:'lipids', description:'Базовый скрининг атерогенности плазмы.', frequency:'Каждые 3-6 мес', markers:['LDL','HDL','TG'], isInstrumental:false },
  { id:'diabetes_screen', name:'Скрининг диабета / ИР', type:'metabolic', description:'Оценка углеводного обмена и инсулинорезистентности.', frequency:'Каждые 3-6 мес', markers:['GLU','INS','HOMA','HbA1c'], isInstrumental:false },
  { id:'vitamins', name:'Витамины и микронутриенты', type:'metabolic', description:'Ключевые витамины для метаболизма и иммунитета.', frequency:'1 раз/6 мес', markers:['VITD','B12','FOL'], isInstrumental:false },
  { id:'bone_metabolism', name:'Костный обмен', type:'metabolic', description:'Маркёры костного метаболизма и риска остеопороза.', frequency:'1 раз/год', markers:['CA','P','MG','VITD'], isInstrumental:false },
  { id:'electrolytes', name:'Электролиты плазмы', type:'minerals', description:'Контроль водно-электролитного баланса.', frequency:'Каждые 3-6 мес', markers:['NA','K','CA','P','MG'], isInstrumental:false },
  { id:'iron_panel', name:'Обмен железа', type:'minerals', description:'Маркёры дефицита или перегрузки железом.', frequency:'1 раз/3-6 мес', markers:['FERRITIN','TIBC'], isInstrumental:false },
  { id:'urinalysis', name:'Общий анализ мочи (ОАМ)', type:'urinalysis', description:'Скрининг мочевыводящих путей и функции почек: плотность, pH, белок, глюкоза, кетоны, кровь, лейкоциты, эритроциты, эпителий, цилиндры и нитриты.', frequency:'Каждые 4 недели на курсе и перед началом курса', markers:['URINE_SG','URINE_PH','URINE_PROTEIN_QR','URINE_GLUCOSE_QR','URINE_KETONES_QR','URINE_BILIRUBIN_QR','UROBILINOGEN_QR','URINE_NITRITE_QR','URINE_LEU_QR','URINE_BLOOD_QR','URINE_LEU','URINE_ERY','URINE_EPITHELIAL','URINE_CYLINDERS'], isInstrumental:false },
  { id:'echo_kg', name:'Эхокардиограмма (Эхо-КГ)', type:'instrumental', description:'Структура сердца, фракция выброса, клапаны, размеры камер.', frequency:'1 раз/год на курсе', markers:['ECHO_EF','ECHO_LV_MASS','ECHO_LA'], isInstrumental:true },
  { id:'ekg', name:'Электрокардиограмма (ЭКГ)', type:'instrumental', description:'Скрининг аритмий, гипертрофии ЛЖ, ишемии.', frequency:'Каждые 3-6 мес', markers:['HR','QTc'], isInstrumental:true },
  { id:'holter', name:'Холтер (суточное мониторирование ЭКГ)', type:'instrumental', description:'Аритмии, ишемия, вариабельность ритма.', frequency:'По показаниям', markers:['HR'], isInstrumental:true },
  { id:'usg_abd', name:'УЗИ органов брюшной полости', type:'instrumental', description:'Размеры печени, эхогенность, очаги.', frequency:'1 раз/6 мес на курсе', markers:[], isInstrumental:true },
  { id:'fibroscan', name:'Фиброскан (эластография печени)', type:'instrumental', description:'Степень фиброза и стеатоза (кПа, CAP).', frequency:'1 раз/год', markers:[], isInstrumental:true },
  { id:'usg_kidney', name:'УЗИ почек', type:'instrumental', description:'Размеры, структура, конкременты, кровоток.', frequency:'1 раз/год', markers:[], isInstrumental:true },
  { id:'mri_brain', name:'МРТ головного мозга', type:'instrumental', description:'Очаги, атрофия, гипофиз. При неврологической симптоматике.', frequency:'По показаниям', markers:[], isInstrumental:true },
  { id:'eeg', name:'Электроэнцефалограмма (ЭЭГ)', type:'instrumental', description:'Биоэлектрическая активность, эпиактивность.', frequency:'По показаниям', markers:[], isInstrumental:true },
  { id:'usg_thyroid', name:'УЗИ щитовидной железы', type:'instrumental', description:'Размеры, узлы, структура, кровоток.', frequency:'1 раз/год', markers:[], isInstrumental:true },
  { id:'usg_prostate', name:'УЗИ простаты (ТРУЗИ)', type:'instrumental', description:'Объём, структура, узлы.', frequency:'1 раз/год после 40', markers:['PSA'], isInstrumental:true },
  { id:'spermiogram', name:'Спермограмма', type:'instrumental', description:'Концентрация, подвижность, морфология, MAR-тест.', frequency:'Через 3-4 мес после отмены', markers:[], isInstrumental:true },
  { id:'densitometry', name:'Денситометрия (DXA)', type:'instrumental', description:'Минеральная плотность костей (T-критерий).', frequency:'1 раз/1-2 года', markers:['VITD','CA'], isInstrumental:true },
  { id:'usg_joints', name:'УЗИ суставов', type:'instrumental', description:'Выпот, синовит, энтезопатии, эрозии.', frequency:'По показаниям', markers:[], isInstrumental:true },
  { id:'blood_pressure_monitor', name:'Мониторинг артериального давления', type:'instrumental', description:'Контроль АД для скрининга гипертензии на фоне ААС и ГХСБ.', frequency:'Еженедельно на курсе', markers:['BP_SYSTOLIC','BP_DIASTOLIC'], isInstrumental:true },
];

const sysLabels: Record<string, string> = {
  cardio: 'Сердечно-сосудистая', hepatic: 'Печень', renal: 'Почки',
  neuro: 'Нервная система', endocrine: 'Эндокринная', hematologic: 'Кровь',
  reproductive: 'Репродуктивная', musculoskeletal: 'Мышечная', metabolic: 'Метаболизм',
  other: 'Прочее',
};

const sysColors: Record<string, string> = {
  hepatic: '#22c55e', renal: '#3b82f6', endocrine: '#a855f7',
  hematologic: '#ef4444', cardio: '#f97316', metabolic: '#eab308',
  reproductive: '#ec4899', neuro: '#14b8a6', other: '#6b7280',
};

const sysIcons: Record<string, string> = {
  hepatic: '\uD83E\uDEC1', renal: '\uD83E\uDED8', endocrine: '\uD83E\uDDEC', hematologic: '\uD83E\uDE78',
  cardio: '\u2764\uFE0F', metabolic: '\u26A1', reproductive: '\uD83E\uDDEB', neuro: '\uD83E\uDDE0', other: '\uD83D\uDCCB',
};

const LAB_SYSTEM_GROUPS: Record<string, string[]> = {
  hepatic: ['ALT','AST','GGT','ALP','BILIRUBIN_TOTAL','BIL','ALB','LDH','BILIRUBIN_DIRECT','BILIRUBIN_INDIRECT'],
  renal: ['CREATININE','BUN','EGFR','PROTEIN_TOTAL','TP','UA','UACR','K','NA','CA','P','MG'],
  endocrine: ['TT','TSH','FT3','FT4','E2','PRL','LH','FSH','SHBG','CORTISOL','INS','HOMA','IGF1','TOTAL_T3','TOTAL_T4','TG_AB','TPO_AB','THYROGLOBULIN'],
  hematologic: ['HGB','HCT','PLT','WBC','RBC','MCV','MCH','MCHC','RDW','IRON','TRANSFERRIN','TIBC','TRANSFERRIN_SAT','FERRITIN'],
  cardio: ['LDL','HDL','TG','CHOL','APO_B','APOB','APO_A1','APOA1','NON_HDL','LP_A','CRP','hsCRP','FIBRINOGEN','D_DIMER'],
  metabolic: ['GLUCOSE','GLU','HBA1C','INSULIN','HOMA_IR','VITD','VITAMIN_D','CALCIDIOL','B12','VITAMIN_B12','FOLATE','FOL'],
  reproductive: ['PSA','DHEA_S','AMH','INHIBIN_B','PROGESTERONE','DHT','FT','TESTOSTERONE','ESTRADIOL'],
  neuro: ['HOMOCYSTEINE','BDNF','SEROTONIN','DOPAMINE','GABA','VITAMIN_B12','FOLATE','FOL'],
};

const CATALOG_LAB_DESCRIPTIONS: Record<string, string> = {
  'ALT': 'Аланинаминотрансфераза. Ключевой маркёр повреждения печени. Повышается при гепатотоксичности ААС.',
  'AST': 'Аспартатаминотрансфераза. Маркёр повреждения печени и мышц. Соотношение AST/ALT — дифференциальная диагностика.',
  'HCT': 'Гематокрит. Объёмная доля эритроцитов. Повышается на ААС — риск тромбоза при >52%.',
  'HGB': 'Гемоглобин. Транспорт кислорода. Повышается на эритропоэтиках и ААС.',
  'PLT': 'Тромбоциты. Участвуют в свёртывании. Снижаются при некоторых ААС и антикоагулянтах.',
  'WBC': 'Лейкоциты. Показатель иммунного статуса и воспаления.',
  'TT': 'Общий тестостерон. Сумма свободного и связанного с SHBG и альбумином тестостерона.',
  'E2': 'Эстрадиол. Основной эстроген. Ароматизируется из тестостерона. Контролировать на курсе.',
  'PRL': 'Пролактин. Может расти на нандролоне, тренболоне и некоторых ААС.',
  'LH': 'Лютеинизирующий гормон. Стимулирует выработку тестостерона в тестикулах. Подавлен на курсе.',
  'FSH': 'Фолликулостимулирующий гормон. Стимулирует сперматогенез. Подавлен на курсе.',
  'SHBG': 'Глобулин, связывающий половые гормоны. Снижается на оральных ААС, повышается при гипертиреозе.',
  'CRP': 'С-реактивный белок. Неспецифический маркёр воспаления. Высокий — фактор сердечно-сосудистого риска.',
  'HBA1C': 'Гликированный гемоглобин. Средний уровень глюкозы за 3 месяца. Скрининг диабета.',
  'LDL': 'Липопротеины низкой плотности. «Плохой» холестерин. Растёт на многих ААС и ГХСБ.',
  'HDL': 'Липопротеины высокой плотности. «Хороший» холестерин. Падает на оральных ААС и некоторых инъекционных.',
  'TG': 'Триглицериды. Растут на ААС, особенно при потреблении простых углеводов.',
  'GLU': 'Глюкоза крови натощак. Скрининг инсулинорезистентности и диабета.',
  'INS': 'Инсулин. Повышен при инсулинорезистентности. Гормон роста и набора массы.',
  'HOMA': 'HOMA-IR. Инсулин × Глюкоза / 22.5. >2.7 — инсулинорезистентность.',
  'CREATININE': 'Креатинин. Продукт распада креатина. Маркёр функции почек.',
  'CORTISOL': 'Кортизол. Гормон стресса. Подавляется некоторыми ААС и ГХСБ.',
  'IGF1': 'Инсулиноподобный фактор роста-1. Опосредует эффекты ГР. Маркёр анаболического статуса.',
  'TSH': 'Тиреотропный гормон. Регулирует функцию щитовидной железы.',
  'FT3': 'Свободный трийодтиронин. Активная форма гормона щитовидной железы.',
  'FT4': 'Свободный тироксин. Предшественник T3. Контроль функции щитовидной железы.',
  'FERRITIN': 'Ферритин. Депозит железа в организме. Повышен при воспалении, гемохроматозе, на курсе.',
  'VITD': '25(OH) витамин D. Влияет на иммунитет, экспрессию генов, уровень тестостерона, здоровье костей.',
  'ALP': 'Щелочная фосфатаза. Маркёр холестаза и костного обмена.',
  'BIL': 'Билирубин общий. Продукт распада гема. Маркёр функции печени и гемолиза.',
  'ALB': 'Альбумин. Белок плазмы, отражает нутритивный статус и функцию печени.',
  'TP': 'Общий белок плазмы. Отражает нутритивный статус и функцию печени.',
  'EGFR': 'Расчётная скорость клубочковой фильтрации. Ключевой маркёр функции почек.',
  'UA': 'Мочевая кислота. Пуриновый обмен. Повышается на ААС — риск подагры.',
  'DHEA_S': 'ДГЭА-С. Надпочечниковый андроген. Предшественник тестостерона; у женщин — маркер андроген-продуцирующих состояний.',
  'AMH': 'Антимюллеров гормон. У женщин — овариальный резерв; у мужчин — функция клеток Сертоли.',
  'INHB': 'Ингибин B. У мужчин — маркер сперматогенеза и функции тестикул; у женщин — фолликулярной/гранулёзной функции.',
  'PSA': 'Простатический специфический антиген. Скрининг патологии простаты у мужчин (>40/на курсе); у женщин не оценивается.',
  'K': 'Калий. Основной внутриклеточный катион. Контроль электролитов на курсе.',
  'NA': 'Натрий. Основной внеклеточный катион. Регуляция водного баланса.',
  'CA': 'Кальций. Минерал для костей и мышечного сокращения.',
  'P': 'Фосфор. Участвует в энергетическом обмене и костной ткани.',
  'MG': 'Магний. Кофактор многих ферментов. Влияет на сон и восстановление.',
  'B12': 'Витамин B12. Кобаламин. Участвует в кроветворении и работе нервной системы.',
  'FOL': 'Фолат. Витамин B9. Участвует в синтезе ДНК и гомоцистеиновом обмене.',
  'TIBC': 'Общая железосвязывающая способность. Маркёр метаболизма железа.',
  'D_DIMER': 'D-димер. Продукт распада фибрина. Маркёр тромбообразования.',
  'FIBRINOGEN': 'Фибриноген. Фактор свёртывания. Повышается при воспалении.',
  'TROPONIN': 'Тропонин. Маркёр повреждения миокарда. Высокая специфичность.',
  'BNP': 'Натрийуретический пептид. Маркёр сердечной недостаточности.',
};

const PHASE_LABELS: Record<string, string> = {
  baseline: 'Базовый', on_cycle: 'На курсе', bridge: 'Мост',
  pct: 'ПКТ', post_pct: 'После ПКТ',
};

const systemOrder = ['hepatic','renal','endocrine','hematologic','cardio','metabolic','reproductive','neuro','other'];

type CatalogEntry = {
  code: string; name: string; unit: string; uln: number; lln: number;
  system: string; description: string;
  /** Л8: норма взята из женского слоя (бейдж «♀»). */
  female?: boolean;
};

function deviationColor(value: number, info: { uln: number; lln: number }): string {
  if (value > info.uln) return '#ef4444';
  if (value < info.lln) return '#f97316';
  return 'var(--accent)';
}

export default function LabsCatalogTab({
  labs,
  selectedPhase,
  onPhaseChange,
  tick,
  sex,
}: {
  labs: LabPoint[];
  selectedPhase: string;
  onPhaseChange: (phase: string) => void;
  tick: number;
  /** Л8: пол профиля — женские нормы в каталоге (без sex — мужской путь 1-в-1). */
  sex?: 'male' | 'female';
}) {
  const [search, setSearch] = useState('');
  const [filterSys, setFilterSys] = useState('all');
  const [detailEntry, setDetailEntry] = useState<CatalogEntry | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  /**
   * Проход 155: поля, из которых не вышло числа. Раньше цикл сохранения делал
   * `continue`, кнопка показывала «Сохранено», а записи не было: человек видел
   * зелёную галочку и считал, что анализ сохранён. Теперь такие поля называются
   * с причиной, как в форме калькулятора.
   */
  const [skipped, setSkipped] = useState<{ name: string; text: string; reason: string }[]>([]);
  /** Проход 157: дата бланка (по умолчанию — сегодня), а не дата сохранения. */
  const [entryDate, setEntryDate] = useState(todayLabDate);
  const [openSystems, setOpenSystems] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    systemOrder.forEach(s => { init[s] = true; });
    return init;
  });
  const [catalogMode, setCatalogMode] = useState<'markers' | 'investigations'>('markers');
  const [invExpandedTypes, setInvExpandedTypes] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const t of Object.keys(INVEST_TYPE_CONFIG)) init[t] = true;
    return init;
  });
  const [invExpandedCards, setInvExpandedCards] = useState<Record<string, boolean>>({});

  const phaseLabs = useMemo(() => {
    return labs.filter(l => !l.archived && (!l.phase || l.phase === selectedPhase));
  }, [labs, selectedPhase]);

  const existingCodes = useMemo(() => {
    const map: Record<string, LabPoint> = {};
    for (const l of phaseLabs) {
      const code = l.code.toUpperCase();
      if (!map[code]) map[code] = l;
    }
    return map;
  }, [phaseLabs]);

  const catalogEntries = useMemo(() => {
    const map: Record<string, CatalogEntry> = {};
    for (const [sys, codes] of Object.entries(LAB_SYSTEM_GROUPS)) {
      for (const code of codes) {
        if (map[code]) continue;
        const info = UCUM_MAP[code];
        if (info) {
          const norm = getLabNorm(code, sex);
          map[code] = {
            code, name: info.name, unit: info.prefUnit,
            uln: norm?.uln ?? info.uln, lln: norm?.lln ?? info.lln, female: norm?.female,
            system: sys,
            description: CATALOG_LAB_DESCRIPTIONS[code] || '',
          };
        }
      }
    }
    for (const code of Object.keys(UCUM_MAP)) {
      if (map[code]) continue;
      const info = UCUM_MAP[code];
      const norm = getLabNorm(code, sex);
      map[code] = {
        code, name: info.name, unit: info.prefUnit,
        uln: norm?.uln ?? info.uln, lln: norm?.lln ?? info.lln, female: norm?.female,
        system: 'other',
        description: CATALOG_LAB_DESCRIPTIONS[code] || '',
      };
    }
    return Object.values(map).sort((a, b) => a.name.localeCompare(b.name));
  }, [sex]);

  const filtered = useMemo(() => {
    let entries = catalogEntries;
    if (search) {
      const q = search.toLowerCase();
      entries = entries.filter(e => (e.code||'').toLowerCase().includes(q) || (e.name||'').toLowerCase().includes(q));
    }
    if (filterSys !== 'all') {
      entries = entries.filter(e => e.system === filterSys);
    }
    return entries;
  }, [catalogEntries, search, filterSys]);

  const grouped = useMemo(() => {
    const g: Record<string, CatalogEntry[]> = {};
    for (const e of filtered) {
      if (!g[e.system]) g[e.system] = [];
      g[e.system].push(e);
    }
    return g;
  }, [filtered]);

  useEffect(() => {
    const prefill: Record<string, string> = {};
    for (const entry of catalogEntries) {
      const upper = entry.code.toUpperCase();
      const existing = existingCodes[upper];
      // Проход 142: значение с границей в поле не переносим — «>1000» в
      // числовом поле станет 1000 и потеряет знак. Запись показывается рядом
      // (placeholder/подпись), а поле остаётся пустым, пока человек не впишет своё.
      if (existing && !existing.bound) {
        prefill[upper] = String(existing.value);
      }
    }
    setValues(prev => {
      const merged = { ...prefill };
      for (const k of Object.keys(prev)) {
        if (prev[k] !== '' && !merged[k]) merged[k] = prev[k];
      }
      return merged;
    });
  }, [selectedPhase, tick]);

  const handleValueChange = useCallback((code: string, val: string) => {
    setValues(prev => ({ ...prev, [code]: val }));
  }, []);

  const handleSave = useCallback(async () => {
    setSaving(true);
    setSaved(false);
    const skippedRows: { name: string; text: string; reason: string }[] = [];
    try {
      await db.init();
      let count = 0;
      const toArchive = labs.filter(l => !l.archived && (!l.phase || l.phase === selectedPhase));
      for (const lab of toArchive) {
        await db.put('labs_log', { ...lab, archived: true });
      }
      for (const [code, valStr] of Object.entries(values)) {
        if (!String(valStr ?? '').trim()) continue;
        // Проход 155: число и знак границы — из одного чтения (`labFieldEntry`).
        // Свой `parseFloat` терял знак и читал «1 000» как 1, «5,5» как 5.
        const entry = labFieldEntry(valStr);
        if (!entry) {
          skippedRows.push({
            name: ucumInfo(code)?.name || code,
            text: String(valStr).trim(),
            reason: labFieldUnreadReason(valStr),
          });
          continue;
        }
        const info = ucumInfo(code);
        const lab: LabPoint = {
          id: uid(),
          code: code.toUpperCase(),
          name: info?.name || code,
          value: entry.value,
          unit: info?.prefUnit || '',
          date: labEntryDate(entryDate),
          phase: selectedPhase,
          // Проход 142: число не меняли — знак границы принадлежит тому же
          // результату («>1000» не должен стать просто 1000 при пересохранении).
          // Проход 155: вписанный знак («>1000» в поле) главнее сохранённого ранее.
          bound: entry.bound ?? keptBound(existingCodes[code.toUpperCase()], entry.value),
        };
        await db.put('labs_log', lab);
        count++;
      }
      if (count > 0) notifyDataChange();
      setSkipped(skippedRows);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e: any) {
      console.error('Save failed', e);
    }
    setSaving(false);
  }, [values, selectedPhase, labs, existingCodes, entryDate]);

  const filledCount = useMemo(() => {
    return Object.values(values).filter(v => v.trim() !== '').length;
  }, [values]);

  const visibleSysCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const e of filtered) {
      counts[e.system] = (counts[e.system] || 0) + 1;
    }
    return counts;
  }, [filtered]);

  return (
    <div className="labs-labscatalog">
      {/* Header — TOP APK стекло + иконка 40 */}
      <div style={{ ...LABS_CARD, padding:14, marginBottom:10, display:'flex', alignItems:'center', gap:12 }}>
        <div style={{ width:40, height:40, borderRadius:13, display:'flex', alignItems:'center', justifyContent:'center', background: catalogMode==='markers'? 'rgba(var(--labs-accent-rgb, 0,230,138),0.14)' : 'rgba(168,85,247,0.14)', border:`1px solid ${catalogMode==='markers'?'rgba(var(--labs-accent-rgb, 0,230,138),0.22)':'rgba(168,85,247,0.22)'}`, color: catalogMode === 'markers' ? LABS_ACCENT : '#a855f7', flexShrink:0 }}><NativeIcon name={catalogMode === 'markers' ? 'bookOpen' : 'cross'} size={18} /></div>
        <div style={{ flex:1, minWidth:0 }}>
          <div style={{ fontSize:15, fontWeight:800, color: 'var(--text, #f8fafc)', letterSpacing:-0.2 }}>{catalogMode === 'markers' ? 'Каталог маркеров' : 'Обследования'}</div>
          <div style={{ fontSize:12, color: 'var(--text, #f8fafc)', marginTop:2, lineHeight:1.4 }}>{catalogMode === 'markers' ? `${ruCount(catalogEntries.length, RU_MARKERS)} • ${filledCount} заполнено для «${PHASE_LABELS[selectedPhase]}»` : `${INVESTIGATIONS.length} панелей • группировка по типу исследования`}</div>
        </div>
        <LabsBadge color={catalogMode==='markers'? LABS_ACCENT : '#a855f7'}>{catalogMode === 'markers' ? `${catalogEntries.length}` : `${INVESTIGATIONS.length}`}</LabsBadge>
      </div>

      {/* Л9: легенда женских порогов (только при sex=female) */}
      {sex === 'female' && catalogMode === 'markers' && (
        <div data-female-labs-legend style={{ marginBottom:10, padding:'10px 12px', borderRadius:12, background:'rgba(244,114,182,0.06)', border:'1px solid rgba(244,114,182,0.18)', fontSize:11, color: 'var(--text, #f8fafc)', lineHeight:1.45 }}>
          {FEMALE_LABS_NOTE}
        </div>
      )}

      {/* Mode toggle — TOP APK segmented 48px */}
      <div style={{ display:'flex', gap:6, padding:5, borderRadius: 'var(--ath-radius, 14px)', background:'var(--surface-2, #181d26)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', marginBottom:10 }}>
        <button onClick={() => setCatalogMode('markers')} aria-pressed={catalogMode==='markers'} style={{
          flex:1, padding:'12px 0', fontSize:13, fontWeight:800, cursor:'pointer', borderRadius:12, display:'flex', alignItems:'center', justifyContent:'center', gap:6, minHeight:48,
          background: catalogMode === 'markers' ? 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))' : 'transparent', color: catalogMode === 'markers' ? 'var(--accent-contrast, #06281c)' : 'var(--text-dim, rgba(248,250,252,0.68))', border:'none', boxShadow: 'none'
        }}><NativeIcon name="chart" size={14} /> Маркеры</button>
        <button onClick={() => setCatalogMode('investigations')} aria-pressed={catalogMode==='investigations'} style={{
          flex:1, padding:'12px 0', fontSize:13, fontWeight:800, cursor:'pointer', borderRadius:12, display:'flex', alignItems:'center', justifyContent:'center', gap:6, minHeight:48,
          background: catalogMode === 'investigations' ? 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))' : 'transparent', color: catalogMode === 'investigations' ? 'var(--accent-contrast, #06281c)' : 'var(--text-dim, rgba(248,250,252,0.68))', border:'none', boxShadow: 'none'
        }}><NativeIcon name="file" size={14} /> Обследования</button>
      </div>

      <div style={{ fontSize:11, color: 'var(--text, #f8fafc)', marginBottom:10, lineHeight:1.5 }}>
        {catalogMode === 'markers'
          ? 'Справочник лабораторных маркеров с референсами, описаниями и вводом значений. Группировка по системам организма.'
          : `${INVESTIGATIONS.length} исследований и лабораторных панелей для мониторинга на курсе.`}
      </div>

      {/* ── INVESTIGATIONS MODE ── */}
      {catalogMode === 'investigations' && (() => {
        const typeOrder = Object.keys(INVEST_TYPE_CONFIG);
        const grouped = typeOrder.map(t => ({ type: t, items: INVESTIGATIONS.filter(i => i.type === t) })).filter(g => g.items.length > 0);
        return (
          <div>
            {grouped.map(g => (
              <div key={g.type} style={{ marginBottom:10, borderRadius: 'var(--ath-radius, 14px)', overflow:'hidden', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', background:'var(--surface-1, #12161d)', borderLeft:'3px solid #a855f7' }}>
                <button onClick={() => setInvExpandedTypes(prev => ({ ...prev, [g.type]: !prev[g.type] }))} style={{
                  display:'flex', justifyContent:'space-between', alignItems:'center', width:'100%', padding:'12px 12px', minHeight:56,
                  cursor:'pointer', background: invExpandedTypes[g.type]? 'rgba(168,85,247,0.08)' : 'transparent', border:'none', color: 'var(--text, #f8fafc)', fontSize:14, fontWeight:800, textAlign:'left',
                  borderBottom: invExpandedTypes[g.type] ? '1px solid rgba(168,85,247,0.18)' : 'none',
                }}>
                  <div style={{ display:'flex', alignItems:'center', gap:10, minWidth:0 }}>
                    <span style={{ width:32, height:32, borderRadius:11, display:'flex', alignItems:'center', justifyContent:'center', background:'rgba(168,85,247,0.16)', border:'1px solid rgba(168,85,247,0.25)', fontSize:12, fontWeight:800, flexShrink:0 }}>{g.items.length}</span>
                    <span style={{ overflow:'hidden', textOverflow:'ellipsis' }}>{INVEST_TYPE_CONFIG[g.type].label}</span>
                  </div>
                  <span style={{ width:28, height:28, borderRadius:10, display:'flex', alignItems:'center', justifyContent:'center', background:'var(--surface-2, #181d26)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', fontSize:12, transition:'transform 0.2s', transform: invExpandedTypes[g.type] ? 'rotate(180deg)' : 'none', flexShrink:0 }}>▾</span>
                </button>
                {invExpandedTypes[g.type] && (
                  <div style={{ padding: '6px 10px 10px' }}>
                    {g.items.map(inv => {
                      const expanded = invExpandedCards[inv.id] || false;
                      return (
                        <div key={inv.id} onClick={() => setInvExpandedCards(prev => ({ ...prev, [inv.id]: !prev[inv.id] }))} style={{
                          background: expanded ? 'rgba(var(--labs-accent-rgb, 0,230,138),0.06)' : 'var(--surface-1, #12161d)',
                          borderRadius:14, padding:'12px 12px', marginBottom:8, cursor:'pointer', minHeight:64,
                          border: expanded ? '1px solid rgba(var(--labs-accent-rgb, 0,230,138),0.25)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          transition:'all 0.15s',
                        }}>
                          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:8, marginBottom: expanded ? 8 : 0 }}>
                            <div style={{ flex:1, minWidth:0 }}>
                              <div style={{ fontWeight:800, fontSize:13, color: expanded ? 'var(--accent, #00e68a)' : 'var(--text-dim, rgba(248,250,252,0.68))', marginBottom:4, lineHeight:1.4 }}>{inv.name}</div>
                              <div style={{ fontSize:12, color: 'var(--text, #f8fafc)', lineHeight:1.5, marginBottom:6 }}>{inv.description}</div>
                              <div style={{ display:'flex', gap:8, alignItems:'center', flexWrap:'wrap' }}>
                                <span style={{ fontSize:11, color:'var(--accent)', fontWeight:800, background:'rgba(var(--labs-accent-rgb, 0,230,138),0.10)', padding:'4px 8px', borderRadius:999, display:'inline-flex', alignItems:'center', gap:4 }}><NativeIcon name="clock" size={10} /> {inv.frequency}</span>
                                <span style={{ fontSize:11, color: 'var(--text, #f8fafc)', fontWeight:700 }}>
                                  {inv.markers.length > 0 ? ruCount(inv.markers.length, RU_MARKERS) : `${inv.isInstrumental ? 'Инструментальное' : 'Описательная оценка'}`}
                                </span>
                              </div>
                            </div>
                            <span style={{ fontSize:13, color: 'var(--text, #f8fafc)', flexShrink:0, marginLeft:8, transition:'transform 0.2s', transform: expanded ? 'rotate(180deg)' : 'none' }}>▾</span>
                          </div>
                          {expanded && (
                            <div style={{ marginTop:10, borderTop:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', paddingTop:10 }}>
                              {inv.isInstrumental ? (
                                <div style={{ fontSize:12, color: 'var(--text, #f8fafc)', lineHeight:1.6 }}>
                                  {inv.markers.length > 0 ? (
                                    <>
                                      <div style={{ fontSize:12, fontWeight:800, color: 'var(--text, #f8fafc)', marginBottom:6 }}>Контролируемые параметры:</div>
                                      {inv.markers.map(code => {
                                        const info = UCUM_MAP[code];
                                        const norm = getLabNorm(code, sex);
                                        return (
                                          <div key={code} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:8, padding:'8px 10px', fontSize:12, background:'var(--surface-subtle, rgba(255,255,255,0.045))', borderRadius:10, marginBottom:4, border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
                                            <span style={{ color: 'var(--text, #f8fafc)', fontWeight:600 }}>{info?.name || code}</span>
                                            {norm && <span style={{ color: 'var(--text, #f8fafc)', fontWeight:700, whiteSpace:'nowrap' }}>{norm.lln}–{norm.uln} {norm.unit}{norm.female ? ' ♀' : ''}</span>}
                                          </div>
                                        );
                                      })}
                                    </>
                                  ) : (
                                    <div style={{ color: 'var(--text, #f8fafc)', fontStyle:'italic', fontSize:12, lineHeight:1.6 }}>Описательное исследование — оценивается врачом по заключению</div>
                                  )}
                                </div>
                              ) : (
                                <div>
                                  <div style={{ fontSize:12, fontWeight:800, color: 'var(--text, #f8fafc)', marginBottom:6 }}>Входящие маркеры:</div>
                                  <div style={{ display:'grid', gap:6 }}>
                                    {inv.markers.map(code => {
                                      const info = UCUM_MAP[code];
                                      const norm = getLabNorm(code, sex);
                                      return (
                                        <div key={code} style={{
                                          display:'flex', justifyContent:'space-between', alignItems:'center', gap:8,
                                          padding:'10px 12px', borderRadius:12, fontSize:12, minHeight:48,
                                          background:'var(--surface-subtle, rgba(255,255,255,0.045))',
                                          border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                        }}>
                                          <span style={{ fontWeight:700, color: 'var(--text, #f8fafc)' }}>{info?.name || code}</span>
                                          <div style={{ display:'flex', gap:6, alignItems:'center', flexShrink:0 }}>
                                            <span style={{ color: 'var(--text, #f8fafc)', fontWeight:700 }}>{norm ? `${norm.lln}–${norm.uln}` : '—'}</span>
                                            <span style={{ color: 'var(--text, #f8fafc)', fontSize:11 }}>{norm?.unit || ''}</span>
                                            {norm?.female && <span style={{ fontSize:10, fontWeight:800, color:'#f9a8d4' }}>♀</span>}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        );
      })()}

      {/* ── MARKERS MODE ── */}
      {catalogMode === 'markers' && (<>
      {/* Phase selector — КАПИТАЛ: опшн-карточки 56px */}
      <div className="labs-phase-row" style={{ display:'flex', gap:10, overflowX:'auto', marginBottom:10, scrollbarWidth:'none', padding:'2px 2px 6px', scrollSnapType:'x proximity' }}>
        {Object.entries(PHASE_LABELS).map(([key, label]) => {
          const active = selectedPhase===key;
          return (
            <button key={key} onClick={() => onPhaseChange(key)} aria-pressed={active} style={{
              display:'flex', alignItems:'center', gap:12, padding:'12px 16px', borderRadius:14, minHeight:56, flexShrink:0, scrollSnapAlign:'start',
              whiteSpace:'nowrap', cursor:'pointer', transition:'all 0.18s ease',
              background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
              border: active ? '1px solid rgba(var(--labs-accent-rgb, 0,230,138),0.35)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              boxShadow: active ? 'none' : 'none',
              color: 'var(--text, #f8fafc)',
            }}>
              <span style={{ width:18, height:18, borderRadius:'50%', flexShrink:0, display:'flex', alignItems:'center', justifyContent:'center', border: active ? '2px solid var(--labs-accent, #00e68a)' : '2px solid rgba(255,255,255,0.22)', background: active ? 'var(--labs-accent, #00e68a)' : 'transparent' }}>
                {active && <span style={{ width:8, height:8, borderRadius:'50%', background:'var(--accent-contrast, #06281c)' }} />}
              </span>
              <span style={{ fontSize:13, fontWeight:800, color: active ? 'var(--accent, #00e68a)' : 'var(--text-dim, rgba(248,250,252,0.68))' }}>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Search — TOP APK 48px */}
      <div style={{ display:'flex', gap:8, marginBottom:10 }}>
        <div style={{ flex:1, position:'relative' }}>
          <span style={{ position:'absolute', left:12, top:'50%', transform:'translateY(-50%)', fontSize:14, opacity:0.8 }}>🔍</span>
          <input
            type="text"
            placeholder="Поиск по маркеру, коду..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{
              width:'100%', padding:'14px 12px 14px 36px', background:'var(--surface-2, #181d26)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              borderRadius: 'var(--ath-radius, 14px)', color: 'var(--text, #f8fafc)', fontSize:13, boxSizing:'border-box', outline:'none', minHeight:48,
            }}
          />
          {search && <button onClick={()=>setSearch('')} aria-label="Очистить поиск" style={{ position:'absolute', right:8, top:'50%', transform:'translateY(-50%)', background:'var(--surface-2, #181d26)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', color: 'var(--text, #f8fafc)', borderRadius:999, width:28, height:28, display:'flex', alignItems:'center', justifyContent:'center', fontSize:12, cursor:'pointer' }}>✕</button>}
        </div>
        <button onClick={handleSave} disabled={saving || filledCount === 0} style={{
          padding:'12px 16px', borderRadius: 'var(--ath-radius, 14px)', border:'none', cursor: (saving || filledCount === 0) ? 'not-allowed' : 'pointer', minHeight:48,
          background: saved ? '#22c55e' : filledCount > 0 ? `var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))` : 'var(--surface-2, #181d26)',
          color: saved ? '#fff' : filledCount > 0 ? 'var(--accent-contrast, #06281c)' : 'var(--text-dim, rgba(248,250,252,0.68))',
          fontWeight:800, fontSize:13, transition:'all 0.2s', whiteSpace:'nowrap', boxShadow: filledCount>0? 'none' : 'none',
        }}>
          {saving ? '⏳' : saved ? '✓ Сохранено' : `💾 ${filledCount}`}
        </button>
      </div>

      {/* Проход 157: дата бланка, а не дата сохранения. Она главнее порядка
          хранения и решает, какой бланк текущий, поэтому анализ месячной давности
          не должен получать сегодняшнюю дату. */}
      <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:10 }}>
        <span style={{ fontSize:11, fontWeight:700, color: 'var(--text, #f8fafc)', whiteSpace:'nowrap' }}>Дата бланка</span>
        <input
          type="date"
          aria-label="Дата бланка"
          data-lab-entry-date="1"
          value={entryDate}
          onChange={e => setEntryDate(e.target.value)}
          style={{
            flex:1, minHeight:48, padding:'10px 12px', background:'var(--surface-2, #181d26)',
            border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', borderRadius:14, color: 'var(--text, #f8fafc)',
            fontSize:13, boxSizing:'border-box', outline:'none',
          }}
        />
      </div>

      {/* Проход 155: «Сохранено» больше не значит «всё сохранено». Поле, из которого
          не вышло числа, называлось молча пропущенным — человек видел зелёную
          галочку и считал, что анализ записан. */}
      {skipped.length > 0 && (
        <div data-lab-save-skipped={skipped.length} style={{ ...LABS_CARD_FLAT, padding:'10px 12px', marginBottom:10, borderLeft:'3px solid #f59e0b' }}>
          <div style={{ fontSize:12, fontWeight:800, color:'#fbbf24', marginBottom:4 }}>
            ⚠ Не сохранено — {skipped.length}: в записи нет числа
          </div>
          <div style={{ fontSize:11, color: 'var(--text, #f8fafc)', lineHeight:1.5 }}>
            {skipped.map(s => (
              <div key={s.name + s.text} data-lab-save-skipped-field={s.name}>
                • {s.name} «{s.text}» — {s.reason}
              </div>
            ))}
            <div style={{ marginTop:4 }}>Впишите число или его границу («&gt;1000», «&lt;0.5»), и поле станет записью.</div>
          </div>
        </div>
      )}

      {/* System filter chips — TOP APK 44px, белый текст */}
      <div className="labs-filter-row" style={{ display:'flex', gap:8, overflowX:'auto', marginBottom:10, scrollbarWidth:'none', padding:'2px 2px 6px' }}>
        <button onClick={() => { setFilterSys('all'); }} style={{
          padding:'10px 16px', borderRadius:999, fontSize:12, fontWeight:800, whiteSpace:'nowrap', cursor:'pointer', flexShrink:0, minHeight:48,
          background: filterSys === 'all' ? `var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))` : 'var(--surface-2, #181d26)',
          color: filterSys === 'all' ? 'var(--accent-contrast, #06281c)' : 'var(--text-dim, rgba(248,250,252,0.68))',
          border: filterSys === 'all' ? '1px solid transparent' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          boxShadow: filterSys==='all' ? 'none' : 'none',
        }}>Все {filterSys==='all' && `• ${filtered.length}`}</button>
        {systemOrder.map(sys => {
          const active = filterSys===sys;
          return (
            <button key={sys} onClick={() => setFilterSys(sys === filterSys ? 'all' : sys)} aria-pressed={active} style={{
              padding:'10px 16px', borderRadius:999, fontSize:12, fontWeight:800, whiteSpace:'nowrap', cursor:'pointer', flexShrink:0, display:'flex', alignItems:'center', gap:6, minHeight:48,
              background: active? sysColors[sys]+'22' : 'var(--surface-2, #181d26)', color: 'var(--text, #f8fafc)', border: active? `1px solid ${sysColors[sys]+'45'}` : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              boxShadow: active? 'none' : 'none',
            }}>
              <span>{sysIcons[sys] || ''}</span> {sysLabels[sys] || sys}
            </button>
          );
        })}
      </div>

      {/* Filled count — premium */}
      <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:10 }}>
        <div style={{ flex:1, height:4, background:'var(--surface-2, #181d26)', borderRadius:999, overflow:'hidden' }}><div style={{ width:`${catalogEntries.length? Math.round(filledCount/catalogEntries.length*100):0}%`, height:'100%', background: filledCount===catalogEntries.length? LABS_ACCENT : '#eab308', transition:'width 0.4s' }} /></div>
        <span style={{ fontSize:10, fontWeight:700, color: 'var(--text, #f8fafc)', whiteSpace:'nowrap' }}>{filledCount} / {catalogEntries.length} • фаза «{PHASE_LABELS[selectedPhase] || selectedPhase}»</span>
      </div>

      {/* System groups */}
      {systemOrder.map(sys => {
        const entries = grouped[sys];
        if (!entries || entries.length === 0) return null;
        const isOpen = openSystems[sys] !== false;
        const sysFilled = entries.filter(e => values[e.code] && values[e.code].trim() !== '').length;
        return (
          <div key={sys} style={{ marginBottom:10, borderRadius: 'var(--ath-radius, 14px)', overflow:'hidden', border:`1px solid ${sysColors[sys]}22`, background:'var(--surface-1, #12161d)', borderLeft:`3px solid ${sysColors[sys]}`, boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))' }}>
            <button onClick={() => setOpenSystems(prev => ({ ...prev, [sys]: !prev[sys] }))} style={{
              display:'flex', alignItems:'center', gap:10, width:'100%', padding:'12px 12px', cursor:'pointer', minHeight:52,
              background: isOpen? sysColors[sys]+'12' : 'transparent', border:'none', color: 'var(--text, #f8fafc)', fontSize:14, fontWeight:800, textAlign:'left', borderBottom: isOpen? `1px solid ${sysColors[sys]}1E` : 'none',
            }}>
              <span style={{ width:28, height:28, borderRadius:10, display:'flex', alignItems:'center', justifyContent:'center', background: sysColors[sys]+'1E', border:`1px solid ${sysColors[sys]}30`, fontSize:11, transition:'transform 0.2s', transform: isOpen?'rotate(90deg)':'rotate(0deg)', flexShrink:0 }}>▶</span>
              <span style={{ fontSize:16, flexShrink:0 }}>{sysIcons[sys] || '📋'}</span>
              <span style={{ flex:1 }}>{sysLabels[sys] || sys}</span>
              <span style={{ fontSize:11, fontWeight:800, padding:'4px 10px', borderRadius:999, background: sysFilled===entries.length? 'rgba(var(--labs-accent-rgb, 0,230,138),0.14)' : 'var(--surface-2, #181d26)', border:`1px solid ${sysFilled===entries.length? 'rgba(var(--labs-accent-rgb, 0,230,138),0.18)' : 'var(--surface-2, #181d26)'}`, color: sysFilled===entries.length? LABS_ACCENT : 'var(--text, #f8fafc)' }}>
                {sysFilled}/{entries.length}
              </span>
            </button>
            {isOpen && (
              <div style={{ padding: '4px 10px 10px' }}>
                <div style={{ display: 'grid', gap: 3 }}>
                  {entries.map(entry => {
                    const upper = entry.code.toUpperCase();
                    const info = ucumInfo(entry.code);
                    const existing = existingCodes[upper];
                    const val = values[upper] ?? '';
                    // Проход 155: поле читается тем же правилом, что и расчёт. Знак
                    // границы («>1000») — часть записи, поэтому сторону стрелки
                    // доказывает `boundProvesSide`, а не сравнение обрезанного числа:
                    // «>5» при норме 30–300 не «ниже нормы», а «без вывода».
                    const typed = labFieldEntry(val);
                    const numVal = typed?.value ?? 0;
                    const hasVal = !!typed;
                    const side = typed ? boundProvesSide(typed.bound, typed.value, entry.lln, entry.uln) : undefined;
                    const rowColor = hasVal
                      ? (typed!.bound
                        ? (side === 'high' ? '#ef4444' : side === 'low' ? '#f97316' : '#94a3b8')
                        : deviationColor(numVal, { uln: entry.uln, lln: entry.lln }))
                      : '';
                    return (
                      <div key={entry.code} style={{
                        display:'flex', alignItems:'center', gap:10, padding:'12px 12px', borderRadius:14, minHeight:64,
                        background: hasVal? 'rgba(var(--labs-accent-rgb, 0,230,138),0.10)' : existing? 'rgba(59,130,246,0.10)' : 'var(--surface-subtle, rgba(255,255,255,0.045))',
                        border:`1px solid ${hasVal? 'rgba(var(--labs-accent-rgb, 0,230,138),0.22)' : existing? 'rgba(59,130,246,0.20)' : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                        borderLeft:`3px solid ${hasVal? rowColor : sysColors[sys]}`,
                        cursor:'pointer', transition:'transform 0.12s',
                      }} onClick={() => setDetailEntry(entry)}>
                        {/* Code chip */}
                        <div style={{
                          width:36, height:36, borderRadius:12, display:'flex', alignItems:'center', justifyContent:'center',
                          background: sysColors[sys] + '1E', color: sysColors[sys], fontWeight:800, fontSize:10, flexShrink:0, border:`1px solid ${sysColors[sys]}30`,
                        }}>
                          {entry.code.slice(0, 3)}
                        </div>
                        {/* Name + ref */}
                        <div style={{ flex:1, minWidth:0 }}>
                          <div style={{ fontWeight:800, fontSize:13, marginBottom:2, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis', color: 'var(--text, #f8fafc)' }}>
                            {entry.name}
                          </div>
                          <div style={{ fontSize:11, color: 'var(--text, #f8fafc)', display:'flex', alignItems:'center', gap:5 }}>
                            {entry.lln}–{entry.uln} {entry.unit}
                            {entry.female && <span data-female-lab-row={entry.code} style={{ fontSize:9, fontWeight:800, padding:'1px 5px', borderRadius:999, background:'rgba(244,114,182,0.14)', border:'1px solid rgba(244,114,182,0.30)', color:'#f9a8d4' }}>♀</span>}
                          </div>
                        </div>
                        {/* Value input — 320px-safe: группа ужата, инпут 44px */}
                        <div style={{ display:'flex', alignItems:'center', gap:6, flexShrink:0, minWidth:120, flexWrap:'nowrap' as const }}>
                          <input
                            value={val}
                            onChange={e => { e.stopPropagation(); handleValueChange(upper, e.target.value); }}
                            onClick={e => e.stopPropagation()}
                            placeholder={existing ? labValueLabel(existing.value, existing.bound) : '—'}
                            type="text"
                            inputMode="decimal"
                            aria-label={entry.name}
                            style={{
                              width:60, padding:'10px 8px', background:'var(--surface-2, #181d26)', minHeight:48,
                              border:`1px solid ${hasVal ? rowColor : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                              borderRadius:10, color: hasVal ? rowColor : 'var(--text, #f8fafc)',
                              fontSize:13, fontWeight:800, textAlign:'right',
                            }}
                          />
                          <span style={{ fontSize:10, color: 'var(--text, #f8fafc)', width:28, textAlign:'left', fontWeight:700 }}>
                            {entry.unit}
                          </span>
                          <span data-lab-bound={existing?.bound ? 'yes' : undefined} style={{ fontSize:12, width:32, textAlign:'center', fontWeight:800, color: hasVal ? rowColor : 'var(--text, #f8fafc)' }}>
                            {hasVal ? (typed!.bound ? (side === 'high' ? '▲' : side === 'low' ? '▼' : typed!.bound) : (numVal > entry.uln ? '▲' : numVal < entry.lln ? '▼' : '✓')) : existing ? (existing.bound ?? '📋') : '—'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      })}

      {catalogEntries.length > 0 && Object.keys(grouped).length === 0 && (
        <div style={{ textAlign: 'center', padding: 40, color: 'var(--text, #f8fafc)', fontSize: 12 }}>
          Ничего не найдено
        </div>
      )}

      {/* Detail modal */}
      {detailEntry && (() => {
        const info = UCUM_MAP[detailEntry.code];
        const upper = detailEntry.code.toUpperCase();
        const existing = existingCodes[upper];
        const val = values[upper] ?? '';
        // Проход 155: та же запись (число + знак), что и в строке каталога.
        const typed = labFieldEntry(val);
        const hasVal = !!typed;
        const side = typed ? boundProvesSide(typed.bound, typed.value, detailEntry.lln, detailEntry.uln) : undefined;
        const rowColor = hasVal
          ? (side === 'high' ? '#ef4444' : side === 'low' ? '#f97316' : typed!.bound ? '#94a3b8' : 'var(--accent)')
          : '';
        return (
          <div style={{ position:'fixed', inset:0, zIndex:200, background:'rgba(0,0,0,0.70)', display:'flex', alignItems:'flex-end', justifyContent:'center', padding:'12px 12px calc(var(--nav-height, 76px)*2 + max(env(safe-area-inset-bottom, 0px), 28px) + 40px)' }} onClick={() => setDetailEntry(null)}>
            <div style={{ width:'100%', maxWidth:560, zIndex:201, background:'var(--surface-1, #12161d)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', borderRadius: 'var(--ath-radius, 14px)', padding:'0 18px calc(18px + env(safe-area-inset-bottom,0px))', boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))', maxHeight:'80vh', overflowY:'auto' }} onClick={e => e.stopPropagation()}>
              <div style={{ width:40, height:4, borderRadius:999, background:'rgba(255,255,255,0.20)', margin:'10px auto 4px' }} />
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:10, marginBottom:12 }}>
                <div style={{ display:'flex', alignItems:'center', gap:10, minWidth:0 }}>
                  <div style={{
                    width:40, height:40, borderRadius:13, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0,
                    background: sysColors[detailEntry.system] + '22', color: sysColors[detailEntry.system], fontWeight:800, fontSize:12, border:`1px solid ${sysColors[detailEntry.system]}35`,
                  }}>
                    {detailEntry.code.slice(0, 3)}
                  </div>
                  <div style={{ minWidth:0 }}>
                    <div style={{ fontWeight:800, fontSize:15, color: 'var(--text, #f8fafc)' }}>{detailEntry.name}</div>
                    <div style={{ fontSize:12, color: 'var(--text, #f8fafc)', marginTop:1 }}>{detailEntry.code}</div>
                  </div>
                </div>
                <button onClick={() => setDetailEntry(null)} aria-label="Закрыть" style={{ background:'var(--surface-2, #181d26)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', color: 'var(--text, #f8fafc)', borderRadius:999, minWidth:44, minHeight:48, padding:'10px 14px', fontSize:14, fontWeight:800, cursor:'pointer', flexShrink:0 }}>✕</button>
              </div>

              <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(140px, 1fr))', gap:8, marginBottom:10 }}>
                <div style={{ padding:'10px 12px', background:'var(--surface-subtle, rgba(255,255,255,0.045))', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', borderRadius:12 }}>
                  <div style={{ fontSize:11, color: 'var(--text, #f8fafc)', marginBottom:3, fontWeight:700 }}>Система</div>
                  <div style={{ fontSize:13, fontWeight:800, color: 'var(--text, #f8fafc)' }}>{sysLabels[detailEntry.system] || detailEntry.system}</div>
                </div>
                <div style={{ padding:'10px 12px', background:'var(--surface-subtle, rgba(255,255,255,0.045))', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', borderRadius:12 }}>
                  <div style={{ fontSize:11, color: 'var(--text, #f8fafc)', marginBottom:3, fontWeight:700 }}>Референс</div>
                  <div style={{ fontSize:13, fontWeight:800, color:'var(--accent)' }}>{detailEntry.lln}–{detailEntry.uln}{detailEntry.female ? ' ♀' : ''}</div>
                </div>
                <div style={{ padding:'10px 12px', background:'var(--surface-subtle, rgba(255,255,255,0.045))', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', borderRadius:12 }}>
                  <div style={{ fontSize:11, color: 'var(--text, #f8fafc)', marginBottom:3, fontWeight:700 }}>Единица</div>
                  <div style={{ fontSize:13, fontWeight:800, color: 'var(--text, #f8fafc)' }}>{detailEntry.unit || '—'}</div>
                </div>
                {info && info.coeff !== 1 && (
                  <div style={{ padding:'10px 12px', background:'var(--surface-subtle, rgba(255,255,255,0.045))', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', borderRadius:12 }}>
                    <div style={{ fontSize:11, color: 'var(--text, #f8fafc)', marginBottom:3, fontWeight:700 }}>Коэффициент</div>
                    <div style={{ fontSize:13, fontWeight:800, color: 'var(--text, #f8fafc)' }}>{info.coeff}</div>
                  </div>
                )}
              </div>

              {/* Quick input in detail */}
              <div style={{ display:'flex', alignItems:'center', gap:8, padding:'12px 12px', background:'rgba(var(--labs-accent-rgb, 0,230,138),0.08)', border:'1px solid rgba(var(--labs-accent-rgb, 0,230,138),0.20)', borderRadius:14, marginBottom:10, flexWrap:'wrap' as const }}>
                <span style={{ fontSize:12, fontWeight:800, color: 'var(--text, #f8fafc)', flexShrink:0 }}>Значение:</span>
                <input
                  value={val}
                  onChange={e => handleValueChange(upper, e.target.value)}
                  placeholder={existing ? labValueLabel(existing.value, existing.bound) : ''}
                  type="text" inputMode="decimal" aria-label={detailEntry.name}
                  style={{
                    flex:1, minWidth:100, padding:'10px 12px', background:'var(--surface-2, #181d26)', minHeight:48,
                    border:`1px solid ${hasVal ? rowColor : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                    borderRadius:12, color: hasVal ? rowColor : 'var(--text, #f8fafc)',
                    fontSize:14, fontWeight:800, textAlign:'right', boxSizing:'border-box',
                  }}
                />
                <span style={{ fontSize:12, color: 'var(--text, #f8fafc)', flexShrink:0, fontWeight:700 }}>{detailEntry.unit}</span>
                {hasVal && (
                  <span style={{
                    fontSize:12, fontWeight:800, flexShrink:0,
                    color: rowColor,
                  }}>
                    {side === 'high' ? '↑ Выше нормы' : side === 'low' ? '↓ Ниже нормы' : typed!.bound ? `≈ Без вывода («${typed!.bound}${typed!.value}»)` : '✓ В норме'}
                  </span>
                )}
              </div>

              {existing && (
                <div style={{ padding:'10px 12px', background:'rgba(59,130,246,0.10)', border:'1px solid rgba(59,130,246,0.20)', borderRadius:12, marginBottom:10 }}>
                  <span style={{ fontSize:12, color: 'var(--text, #f8fafc)', fontWeight:600 }}>Текущее значение в фазе: <b>{labValueLabel(existing.value, existing.bound)} {existing.unit}</b></span>
                </div>
              )}

              {detailEntry.description && (
                <div style={{ fontSize:13, color: 'var(--text, #f8fafc)', lineHeight:1.7, padding:'12px 0', borderTop:'1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
                  {detailEntry.description}
                </div>
              )}
            </div>
          </div>
        );
      })()}
      </>)}
    </div>
  );
}

/**
 * PlanDraftInputs.tsx — черновые поля ввода StrengthSportPlanView
 * (вынесены из StrengthSportPlanView.tsx без изменения поведения).
 */
import React from 'react';
import { useSsT } from './strength-sport-i18n';

type DraftParseResult<T> = { ok: true; value: T } | { ok: false; msg: string };

/**
 * Локальный черновик поля: хранит строку, синхронизируется с prop вне фокуса, коммитит
 * на blur/Enter (пусто/невалидно → откат к prop + честное сообщение, без 0/мусора),
 * не коммитит при неизменном значении. Программный ввод без фокуса коммитится сразу.
 */
function DraftField<T>({
  value,
  toText,
  parse,
  same,
  onCommit,
  onMsg,
  type = 'number',
  inputMode,
  placeholder,
  title,
  ariaLabel,
  style,
}: {
  value: T;
  toText: (value: T) => string;
  parse: (raw: string) => DraftParseResult<T>;
  same: (a: T, b: T) => boolean;
  onCommit: (value: T) => void;
  onMsg: (msg: string) => void;
  type?: 'number' | 'text';
  inputMode?: 'decimal' | 'numeric';
  placeholder?: string;
  title?: string;
  ariaLabel: string;
  style: React.CSSProperties;
}) {
  const [draft, setDraft] = React.useState<string | null>(null);
  const focusedRef = React.useRef(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const valueRef = React.useRef(value);
  valueRef.current = value;
  const isFocused = () =>
    focusedRef.current ||
    (typeof document !== 'undefined' && !!inputRef.current && document.activeElement === inputRef.current);
  React.useEffect(() => {
    if (!isFocused()) setDraft(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  // Нативные focus/blur слушатели: фокус мог прийти не через React-событие
  // (fireEvent.focus в тестах/автофокус), а черновик обязан ждать blur/Enter.
  React.useEffect(() => {
    const el = inputRef.current;
    if (!el || typeof el.addEventListener !== 'function') return;
    const onFocus = () => {
      focusedRef.current = true;
    };
    const onBlur = () => {
      focusedRef.current = false;
    };
    el.addEventListener('focus', onFocus);
    el.addEventListener('blur', onBlur);
    return () => {
      el.removeEventListener('focus', onFocus);
      el.removeEventListener('blur', onBlur);
    };
  }, []);
  const text = draft ?? toText(value);
  const commit = (raw: string) => {
    const res = parse(raw);
    setDraft(null);
    if (!res.ok) {
      onMsg(res.msg);
      return;
    }
    if (same(res.value, valueRef.current)) return;
    onCommit(res.value);
  };
  return (
    <input
      ref={inputRef}
      type={type}
      inputMode={inputMode}
      value={text}
      placeholder={placeholder}
      title={title}
      aria-label={ariaLabel}
      onFocus={() => {
        focusedRef.current = true;
      }}
      onChange={(e) => {
        const next = e.target.value;
        const wasDrafting = draft != null;
        setDraft(next);
        // Программный ввод без фокуса (скрипт/старое e2e-ожидание) коммитим сразу,
        // но начатую серию правок (стёрли → перенабрали) доводим до blur/Enter.
        if (!isFocused() && !wasDrafting && next.trim() !== '') commit(next);
      }}
      onBlur={() => {
        focusedRef.current = false;
        if (draft != null) commit(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (draft != null) commit(draft);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          setDraft(null);
        }
      }}
      style={style}
    />
  );
}

type DraftNumberInputProps = {
  value: number | undefined;
  commit: (next: number) => void;
  min: number;
  max: number;
  msg: string;
  integer?: boolean;
  inputMode?: 'decimal' | 'numeric';
  type?: 'number' | 'text';
  placeholder?: string;
  title?: string;
  ariaLabel: string;
  style: React.CSSProperties;
  doMsg: (msg: string) => void;
};

export function DraftNumberInput(props: DraftNumberInputProps) {
  const { value, commit, min, max, msg, integer, doMsg, ...rest } = props;
  const parse = (raw: string): DraftParseResult<number | undefined> => {
    const s = String(raw ?? '')
      .trim()
      .replace(',', '.');
    if (s === '') return { ok: false, msg };
    const n = Number(s);
    if (!Number.isFinite(n) || (integer && !Number.isInteger(n)) || n < min || n > max) {
      return { ok: false, msg };
    }
    return { ok: true, value: n };
  };
  return (
    <DraftField<number | undefined>
      value={value}
      toText={(v) => (v == null ? '' : String(v))}
      parse={parse}
      same={(a, b) => a === b}
      onCommit={(n) => commit(n as number)}
      onMsg={doMsg}
      {...rest}
    />
  );
}

export function DraftRepsInput(props: {
  value: string;
  commit: (next: string) => void;
  doMsg: (msg: string) => void;
  inputMode?: 'decimal' | 'numeric';
  placeholder?: string;
  title?: string;
  ariaLabel: string;
  style: React.CSSProperties;
}) {
  const { L } = useSsT();
  const { value, commit, doMsg, ...rest } = props;
  const parse = (raw: string): DraftParseResult<string> => {
    const s = String(raw ?? '')
      .replace(/[–—]/g, '-')
      .replace(/\s*-\s*/g, '-')
      .trim();
    const parts = s === '' ? [] : s.split('-');
    if (parts.length < 1 || parts.length > 2 || parts.some((p) => !/^\d+$/.test(p))) {
      return { ok: false, msg: L('⚠ Повторы 1–20') };
    }
    const nums = parts.map(Number);
    if (nums.some((n) => !Number.isInteger(n) || n < 1 || n > 20)) {
      return { ok: false, msg: L('⚠ Повторы 1–20') };
    }
    if (nums.length === 2 && nums[1] < nums[0]) return { ok: false, msg: L('⚠ Повторы 1–20') };
    return { ok: true, value: s };
  };
  return (
    <DraftField<string>
      value={String(value ?? '')}
      toText={(v) => v}
      parse={parse}
      same={(a, b) => a === b}
      onCommit={commit}
      onMsg={doMsg}
      type="text"
      {...rest}
    />
  );
}

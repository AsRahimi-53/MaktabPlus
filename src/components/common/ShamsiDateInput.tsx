import React from 'react';
import { useI18n } from '../../context/I18nContext';
import {
  ensureShamsiISO,
  formatShamsiParts,
  getShamsiMonths,
  parseDateParts,
  shamsiMonthLength,
  todayShamsiISO,
  toLocalDigits,
} from '../../utils/date';

interface ShamsiDateInputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  inline?: boolean;
  ariaLabel?: string;
}

export const ShamsiDateInput: React.FC<ShamsiDateInputProps> = ({
  id,
  value,
  onChange,
  required,
  inline = false,
  ariaLabel,
}) => {
  const { lang } = useI18n();
  const months = getShamsiMonths(lang);

  const normalized = value ? ensureShamsiISO(value) : '';
  const fallbackParts = parseDateParts(todayShamsiISO()) || { year: 1405, month: 8, day: 24 };
  const parsed = parseDateParts(normalized) || fallbackParts;

  const maxDay = shamsiMonthLength(parsed.year, parsed.month);
  const safeDay = Math.min(parsed.day, maxDay);

  const emitChange = (y: number, m: number, d: number) => {
    const validYear = Math.min(1500, Math.max(1300, y || fallbackParts.year));
    const validMonth = Math.min(12, Math.max(1, m || 1));
    const limit = shamsiMonthLength(validYear, validMonth);
    const validDay = Math.min(limit, Math.max(1, d || 1));
    onChange(formatShamsiParts({ year: validYear, month: validMonth, day: validDay }));
  };

  const partClass =
    'rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15 tabular-nums';

  const years: number[] = [];
  for (let y = 1425; y >= 1330; y -= 1) {
    years.push(y);
  }
  if (normalized && !years.includes(parsed.year)) {
    years.unshift(parsed.year);
  }

  return (
    <div
      dir="ltr"
      aria-label={ariaLabel}
      className={`flex items-center gap-1.5 ${inline ? '' : 'w-full'}`}
    >
      <select
        id={id}
        required={required}
        value={normalized ? parsed.year : ''}
        onChange={(e) => emitChange(Number(e.target.value), parsed.month, safeDay)}
        aria-label="Year"
        className={`${partClass} w-[80px] shrink-0 text-center font-mono-num`}
      >
        {!normalized && <option value="">--</option>}
        {years.map((y) => (
          <option key={y} value={y}>
            {lang === 'en' ? String(y) : toLocalDigits(y, lang)}
          </option>
        ))}
      </select>
      <select
        value={normalized ? parsed.month : ''}
        onChange={(e) => emitChange(parsed.year, Number(e.target.value), safeDay)}
        aria-label="Month"
        className={`${partClass} ${inline ? 'w-auto' : 'flex-1 min-w-0'}`}
      >
        {!normalized && <option value="">--</option>}
        {months.map((mName, idx) => {
          const mNum = idx + 1;
          const numLabel = lang === 'en' ? String(mNum).padStart(2, '0') : toLocalDigits(String(mNum).padStart(2, '0'), lang);
          return (
            <option key={mNum} value={mNum}>
              {numLabel} - {mName}
            </option>
          );
        })}
      </select>
      <select
        value={normalized ? safeDay : ''}
        onChange={(e) => emitChange(parsed.year, parsed.month, Number(e.target.value))}
        aria-label="Day"
        className={`${partClass} w-[62px] shrink-0 font-mono-num`}
      >
        {!normalized && <option value="">--</option>}
        {Array.from({ length: maxDay }, (_, idx) => {
          const dNum = idx + 1;
          const label = lang === 'en' ? String(dNum).padStart(2, '0') : toLocalDigits(String(dNum).padStart(2, '0'), lang);
          return (
            <option key={dNum} value={dNum}>
              {label}
            </option>
          );
        })}
      </select>
    </div>
  );
};

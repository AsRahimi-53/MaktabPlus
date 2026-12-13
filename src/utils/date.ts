import type { Language } from '../types/schema';

export interface DateParts {
  year: number;
  month: number;
  day: number;
}

const PASHTO_MONTHS = [
  'وری',
  'غويی',
  'غبرګولی',
  'چنګاښ',
  'زمری',
  'وږی',
  'تله',
  'لړم',
  'لیندۍ',
  'مرغومی',
  'سلواغه',
  'کب',
];

const DARI_MONTHS = [
  'حمل',
  'ثور',
  'جوزا',
  'سرطان',
  'اسد',
  'سنبله',
  'میزان',
  'عقرب',
  'قوس',
  'جدی',
  'دلو',
  'حوت',
];

const ENGLISH_SHAMSI_MONTHS = [
  'Hamal',
  'Sawr',
  'Jawza',
  'Saratan',
  'Asad',
  'Sunbula',
  'Mizan',
  'Aqrab',
  'Qaws',
  'Jadi',
  'Dalw',
  'Hoot',
];

const WEEKDAYS_LOCAL = [
  'یکشنبه',
  'دوشنبه',
  'سه‌شنبه',
  'چهارشنبه',
  'پنجشنبه',
  'جمعه',
  'شنبه',
];

const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toLocalDigits(input: string | number, lang: Language): string {
  const str = String(input);
  if (lang === 'en') return str;
  return str.replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)]);
}

function div(a: number, b: number): number {
  return Math.trunc(a / b);
}

function mod(a: number, b: number): number {
  return a - div(a, b) * b;
}

function g2d(gy: number, gm: number, gd: number): number {
  let d =
    div((gy + div(gm - 8, 6) + 100100) * 1461, 4) +
    div(153 * mod(gm + 9, 12) + 2, 5) +
    gd -
    34840408;
  d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  return d;
}

function d2g(jdn: number): DateParts {
  let j = 4 * jdn + 139361631;
  j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = div(mod(j, 1461), 4) * 5 + 308;
  const gd = div(mod(i, 153), 5) + 1;
  const gm = mod(div(i, 153), 12) + 1;
  const gy = div(j, 1461) - 100100 + div(8 - gm, 6);
  return { year: gy, month: gm, day: gd };
}

function jalCal(jy: number): { leap: number; gy: number; march: number } {
  const breaks = [
    -61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097,
    2192, 2262, 2324, 2394, 2456, 3178,
  ];
  const bl = breaks.length;
  const gy = jy + 621;
  let leapJ = -14;
  let jp = breaks[0];
  let jm = 0;
  let jump = 0;

  for (let i = 1; i < bl; i += 1) {
    jm = breaks[i];
    jump = jm - jp;
    if (jy < jm) break;
    leapJ = leapJ + div(jump, 33) * 8 + div(mod(jump, 33), 4);
    jp = jm;
  }

  let n = jy - jp;
  leapJ = leapJ + div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
  if (mod(jump, 33) === 4 && jump - n === 4) {
    leapJ += 1;
  }

  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  const march = 20 + leapJ - leapG;

  if (jump - n < 6) {
    n = n - jump + div(jump + 4, 33) * 33;
  }
  let leap = mod(mod(n + 1, 33) - 1, 4);
  if (leap === -1) {
    leap = 4;
  }

  return { leap, gy, march };
}

function j2d(jy: number, jm: number, jd: number): number {
  const r = jalCal(jy);
  return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
}

function d2j(jdn: number): DateParts {
  const gy = d2g(jdn).year;
  let jy = gy - 621;
  const r = jalCal(jy);
  const jdn1f = g2d(gy, 3, r.march);
  let k = jdn - jdn1f;
  let jm: number;
  let jd: number;

  if (k >= 0) {
    if (k <= 185) {
      jm = 1 + div(k, 31);
      jd = mod(k, 31) + 1;
      return { year: jy, month: jm, day: jd };
    }
    k -= 186;
  } else {
    jy -= 1;
    k += 179;
    if (r.leap === 1) k += 1;
  }
  jm = 7 + div(k, 30);
  jd = mod(k, 30) + 1;
  return { year: jy, month: jm, day: jd };
}

export function isShamsiLeapYear(jy: number): boolean {
  return jalCal(jy).leap === 0;
}

export function shamsiMonthLength(jy: number, jm: number): number {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  return isShamsiLeapYear(jy) ? 30 : 29;
}

export function gregorianToShamsi(gy: number, gm: number, gd: number): DateParts {
  return d2j(g2d(gy, gm, gd));
}

export function shamsiToGregorian(jy: number, jm: number, jd: number): DateParts {
  return d2g(j2d(jy, jm, jd));
}

export function formatShamsiParts(parts: DateParts): string {
  const y = String(parts.year).padStart(4, '0');
  const m = String(parts.month).padStart(2, '0');
  const d = String(parts.day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function dateToShamsiISO(date: Date): string {
  const parts = gregorianToShamsi(date.getFullYear(), date.getMonth() + 1, date.getDate());
  return formatShamsiParts(parts);
}

export function todayShamsiISO(): string {
  return dateToShamsiISO(new Date());
}

export function todayShamsiDateTimeISO(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  return `${dateToShamsiISO(now)}T${hh}:${mm}:${ss}`;
}

export function addDaysShamsi(dateOrStr: Date | string, days: number): string {
  let gDate: Date;
  if (dateOrStr instanceof Date) {
    gDate = new Date(dateOrStr.getTime());
  } else {
    const parsed = parseDateParts(dateOrStr);
    if (!parsed) {
      gDate = new Date();
    } else if (parsed.year < 1700) {
      const g = shamsiToGregorian(parsed.year, parsed.month, parsed.day);
      gDate = new Date(g.year, g.month - 1, g.day);
    } else {
      gDate = new Date(parsed.year, parsed.month - 1, parsed.day);
    }
  }
  gDate.setDate(gDate.getDate() + days);
  return dateToShamsiISO(gDate);
}

export function parseDateParts(value?: string | null): DateParts | null {
  if (!value) return null;
  const match = value.trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

export function ensureShamsiISO(value?: string | null): string {
  if (!value) return '';
  const parsed = parseDateParts(value);
  if (!parsed) return value;
  const datePart =
    parsed.year >= 1700
      ? formatShamsiParts(gregorianToShamsi(parsed.year, parsed.month, parsed.day))
      : formatShamsiParts(parsed);
  const timeMatch = value.match(/(T\d{2}:\d{2}(?::\d{2})?)/);
  return timeMatch ? `${datePart}${timeMatch[1]}` : datePart;
}

export function getShamsiMonths(lang: Language): string[] {
  if (lang === 'ps') return PASHTO_MONTHS;
  if (lang === 'fa') return DARI_MONTHS;
  return ENGLISH_SHAMSI_MONTHS;
}

export function formatShamsiDate(value?: string | Date | null, lang: Language = 'ps'): string {
  if (!value) return '—';
  let shamsiStr: string;
  if (value instanceof Date) {
    shamsiStr = dateToShamsiISO(value);
  } else {
    const trimmed = value.trim();
    if (!trimmed) return '—';
    const parsed = parseDateParts(trimmed);
    if (!parsed) return trimmed;
    shamsiStr =
      parsed.year >= 1700
        ? formatShamsiParts(gregorianToShamsi(parsed.year, parsed.month, parsed.day))
        : formatShamsiParts(parsed);
  }
  const display = shamsiStr.replace(/-/g, '/');
  return lang === 'en' ? display : toLocalDigits(display, lang);
}

export function formatShamsiDateTime(value?: string | null, lang: Language = 'ps'): string {
  if (!value) return '—';
  const datePart = formatShamsiDate(value, lang);
  const timeMatch = value.match(/T(\d{2}:\d{2})/);
  if (!timeMatch) return datePart;
  const time = lang === 'en' ? timeMatch[1] : toLocalDigits(timeMatch[1], lang);
  return `${datePart} ${time}`;
}

export function formatHeaderDate(date: Date, lang: Language): string {
  const { year, month, day } = gregorianToShamsi(
    date.getFullYear(),
    date.getMonth() + 1,
    date.getDate(),
  );
  const months = getShamsiMonths(lang);
  const monthName = months[month - 1] || '';
  const weekdayIdx = date.getDay();

  if (lang === 'en') {
    return `${WEEKDAYS_EN[weekdayIdx]}, ${day} ${monthName} ${year}`;
  }
  const dayStr = toLocalDigits(day, lang);
  const yearStr = toLocalDigits(year, lang);
  return `${WEEKDAYS_LOCAL[weekdayIdx]}، ${dayStr} ${monthName} ${yearStr}`;
}

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDaysShamsi,
  ensureShamsiISO,
  formatHeaderDate,
  formatShamsiDate,
  gregorianToShamsi,
  shamsiMonthLength,
  shamsiToGregorian,
  todayShamsiDateTimeISO,
} from './date';

test('gregorianToShamsi converts key Afghan Solar Hijri boundary dates accurately', () => {
  assert.deepEqual(gregorianToShamsi(2025, 3, 21), { year: 1404, month: 1, day: 1 });
  assert.deepEqual(gregorianToShamsi(2026, 3, 20), { year: 1404, month: 12, day: 29 });
  assert.deepEqual(gregorianToShamsi(2026, 3, 21), { year: 1405, month: 1, day: 1 });
  assert.deepEqual(gregorianToShamsi(2026, 11, 15), { year: 1405, month: 8, day: 24 });
  assert.deepEqual(gregorianToShamsi(2027, 3, 20), { year: 1405, month: 12, day: 29 });
});

test('shamsiToGregorian round-trips cleanly and month lengths respect leap years', () => {
  assert.deepEqual(shamsiToGregorian(1405, 8, 24), { year: 2026, month: 11, day: 15 });
  assert.equal(shamsiMonthLength(1403, 12), 30);
  assert.equal(shamsiMonthLength(1404, 12), 29);
  assert.equal(shamsiMonthLength(1405, 12), 29);
});

test('ensureShamsiISO converts Gregorian strings and preserves Solar Hijri strings and time suffixes', () => {
  assert.equal(ensureShamsiISO('2026-11-15'), '1405-08-24');
  assert.equal(ensureShamsiISO('1405-08-24'), '1405-08-24');
  assert.equal(ensureShamsiISO('2026-11-15T10:30:00'), '1405-08-24T10:30:00');
  assert.equal(ensureShamsiISO('1405-08-24T08:15:00'), '1405-08-24T08:15:00');
  assert.equal(addDaysShamsi('1405-08-24', 14), '1405-09-08');
  assert.match(todayShamsiDateTimeISO(), /^14\d{2}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
});

test('formatHeaderDate and formatShamsiDate format Solar Hijri dates in ps, fa, and en', () => {
  const sample = new Date(2026, 10, 15, 10, 0, 0);
  const ps = formatHeaderDate(sample, 'ps');
  const fa = formatHeaderDate(sample, 'fa');
  const en = formatHeaderDate(sample, 'en');
  assert.ok(ps.includes('لړم') && ps.includes('۱۴۰۵'), `Expected Pashto Shamsi date, got: ${ps}`);
  assert.ok(fa.includes('عقرب') && fa.includes('۱۴۰۵'), `Expected Dari Shamsi date, got: ${fa}`);
  assert.ok(en.includes('Aqrab') && en.includes('1405'), `Expected English Shamsi date, got: ${en}`);
  assert.equal(formatShamsiDate('2026-11-15', 'en'), '1405/08/24');
  assert.equal(formatShamsiDate('1405-08-24', 'ps'), '۱۴۰۵/۰۸/۲۴');
});

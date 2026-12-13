import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { createSeedDatabase } from '../db/seedData';
import {
  applyImportToDatabase,
  buildTemplateWorkbookSheets,
  normalizeDigits,
  normalizeHeaderName,
  parseAndValidateImportRows,
  parseExcelDateToShamsi,
  parseNumberCell,
  type ImportEntityKind,
} from './excelImport';
import type { StudentImportBundle } from './excelImport';
import type { LibraryBook, Personnel, StationeryItem, Textbook, UserAccount } from '../types/schema';

test('digit, header normalization, numeric & Excel date parsing work across Pashto/Dari/English', () => {
  assert.equal(normalizeDigits('۱۴۰۵-۰۲-۱۳'), '1405-02-13');
  assert.equal(normalizeDigits('٤٥٦'), '456');
  assert.equal(normalizeHeaderName('نوم* (لازمي):'), 'نوم لازمي');
  assert.equal(parseNumberCell('۱۲،۵۰۰'), 12500);
  assert.equal(parseNumberCell('', 7), 7);
  assert.equal(parseExcelDateToShamsi('۱۴۰۵/۰۳/۲۰'), '1405-03-20');
  // Excel serial date (around 2026-03-21 -> 1405-01-01)
  const serialShamsi = parseExcelDateToShamsi(46102);
  assert.match(serialShamsi, /^14\d{2}-\d{2}-\d{2}$/);
});

test('all 7 entity template workbooks round-trip cleanly through XLSX into ready rows', () => {
  const baseDb = createSeedDatabase();
  const activeYearId = baseDb.schoolYears.find((y) => y.IsCurrent)?.Id || baseDb.schoolYears[0].Id;
  const kinds: ImportEntityKind[] = [
    'personnel',
    'users',
    'students',
    'inventory',
    'libraryBooks',
    'textbooks',
    'stationery',
  ];

  for (const kind of kinds) {
    for (const lang of ['ps', 'fa', 'en'] as const) {
      const tpl = buildTemplateWorkbookSheets(kind, lang);
      assert.equal(tpl.sheets.length, 2);

      // Write real XLSX binary in memory and read it back via SheetJS
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet([tpl.sheets[0].headers, ...tpl.sheets[0].rows]);
      XLSX.utils.book_append_sheet(wb, ws, tpl.sheets[0].sheetName.slice(0, 31));
      const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
      const readWb = XLSX.read(buf, { type: 'array' });
      const firstSheet = readWb.Sheets[readWb.SheetNames[0]];
      const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });

      const parsed = parseAndValidateImportRows(kind, jsonRows, baseDb, activeYearId, lang);
      assert.equal(parsed.totalRows, 2, `${kind} (${lang}) expected 2 rows`);
      assert.equal(
        parsed.readyCount,
        2,
        `${kind} (${lang}) expected 2 ready rows, got errors: ${JSON.stringify(parsed.rows.filter((r) => r.status !== 'ready'))}`,
      );
      assert.equal(parsed.duplicateCount, 0);
      assert.equal(parsed.errorCount, 0);
    }
  }
});

test('personnel import detects duplicates and missing required fields, and commits valid records', () => {
  const db = createSeedDatabase();
  const activeYearId = db.schoolYears[0].Id;
  const existingCode = db.personnel[0].PersonnelCode;

  const parsed = parseAndValidateImportRows(
    'personnel',
    [
      { 'کوډ': 'EMP-901', 'نوم*': 'حافظ عبدالرحمن', 'د پلار نوم*': 'محمد داود', 'د دندې ډول': 'مدرس', 'هفته وار ساعتونه': '۲۰', 'کاري شفت': 'مازدیګر' },
      { 'کوډ': existingCode, 'نوم*': 'تکراري', 'د پلار نوم*': 'پلار' },
      { 'کوډ': 'EMP-902', 'نوم*': '', 'د پلار نوم*': 'بې نومه' },
      { 'کوډ': 'EMP-901', 'نوم*': 'په فایل کې تکراري', 'د پلار نوم*': 'پلار' },
    ],
    db,
    activeYearId,
    'ps',
  );

  assert.equal(parsed.readyCount, 1);
  assert.equal(parsed.duplicateCount, 2);
  assert.equal(parsed.errorCount, 1);

  const pPayload = parsed.rows[0].payload as Personnel;
  assert.equal(pPayload.PersonnelType, 'Mudarris');
  assert.equal(pPayload.WeeklyTeachingHours, 20);
  assert.equal(pPayload.WorkShift, 'Afternoon');

  const updated = applyImportToDatabase(db, parsed);
  assert.equal(updated.personnel.length, db.personnel.length + 1);
  assert.equal(updated.personnel[0].PersonnelCode, 'EMP-901');
});

test('users import matches roles & personnel and blocks duplicate usernames', () => {
  const db = createSeedDatabase();
  const activeYearId = db.schoolYears[0].Id;
  const existingUsername = db.users[0].Username;
  const existingEmpCode = db.personnel[0].PersonnelCode;

  const parsed = parseAndValidateImportRows(
    'users',
    [
      { Username: 'new.mudarris', Password: 'Secret@1405', Role: 'استاد', PersonnelCode: existingEmpCode, IsActive: 'هو' },
      { Username: existingUsername, Password: '123' },
      { Username: 'no.pass', Password: '' },
    ],
    db,
    activeYearId,
    'ps',
  );

  assert.equal(parsed.readyCount, 1);
  assert.equal(parsed.duplicateCount, 1);
  assert.equal(parsed.errorCount, 1);

  const user = parsed.rows[0].payload as UserAccount;
  assert.equal(user.PersonnelId, db.personnel[0].Id);
  assert.equal(user.IsActive, true);

  const updated = applyImportToDatabase(db, parsed);
  assert.equal(updated.users.length, db.users.length + 1);
});

test('students import creates Student + Enrollment + Admission + History + Guardian bundles', () => {
  const db = createSeedDatabase();
  const activeYearId = db.schoolYears.find((y) => y.IsCurrent)?.Id || db.schoolYears[0].Id;

  const parsed = parseAndValidateImportRows(
    'students',
    [
      {
        'د شاګرد کوډ': 'STU-IMP-01',
        'نوم*': 'زبیر',
        'د پلار نوم*': 'محمد نعیم',
        'جنس': 'نارینه',
        'د زېږون نېټه': '۱۳۹۱-۰۵-۱۲',
        'ټولګی': 'اووم ټولګی (الف)',
        'د ولي / سرپرست نوم': 'محمد نعیم',
        'د سرپرست تلیفون': '۰۷۰۰۱۲۳۴۵۶',
      },
    ],
    db,
    activeYearId,
    'ps',
  );

  assert.equal(parsed.readyCount, 1);
  const bundle = parsed.rows[0].payload as StudentImportBundle;
  assert.equal(bundle.student.BirthDate, '1391-05-12');
  assert.ok(bundle.enrollment);
  assert.ok(bundle.admission);
  assert.ok(bundle.guardian);
  assert.equal(bundle.guardian?.Phone, '0700123456');

  const updated = applyImportToDatabase(db, parsed);
  assert.equal(updated.students.length, db.students.length + 1);
  assert.equal(updated.studentEnrollments.length, db.studentEnrollments.length + 1);
  assert.equal(updated.studentAdmissions.length, db.studentAdmissions.length + 1);
  assert.equal(updated.studentGuardians.length, db.studentGuardians.length + 1);
});

test('inventory, libraryBooks, textbooks & stationery imports validate quantities and class matches', () => {
  const db = createSeedDatabase();
  const activeYearId = db.schoolYears.find((y) => y.IsCurrent)?.Id || db.schoolYears[0].Id;

  const invParsed = parseAndValidateImportRows(
    'inventory',
    [
      { Name: 'پروجکتور', Quantity: '۳', UnitPrice: '۲۵۰۰۰', Condition: 'نوی' },
      { Name: 'خالي', Quantity: '-2' },
    ],
    db,
    activeYearId,
    'ps',
  );
  assert.equal(invParsed.readyCount, 1);
  assert.equal(invParsed.errorCount, 1);
  const afterInv = applyImportToDatabase(db, invParsed);
  assert.equal(afterInv.inventoryItems.length, db.inventoryItems.length + 1);

  const libParsed = parseAndValidateImportRows(
    'libraryBooks',
    [{ 'د کتاب سرلیک*': 'تفسیر کابلي', 'د نسخو شمېر*': '۱۲', 'ژبه': 'پښتو' }],
    db,
    activeYearId,
    'ps',
  );
  assert.equal(libParsed.readyCount, 1);
  assert.equal((libParsed.rows[0].payload as LibraryBook).AvailableCopies, 12);

  const tbParsed = parseAndValidateImportRows(
    'textbooks',
    [
      { 'د درسي کتاب نوم*': 'تجوید او قرائت', 'ټولګی*': 'اووم ټولګی', 'ترلاسه شوی شمېر*': '۷۵', 'فی جلد قیمت': '۹۰' },
      { 'د درسي کتاب نوم*': 'ناپېژندلی ټولګی', 'ټولګی*': 'نامعلوم', 'ترلاسه شوی شمېر*': '۱۰' },
    ],
    db,
    activeYearId,
    'ps',
  );
  assert.equal(tbParsed.readyCount, 1);
  assert.equal(tbParsed.errorCount, 1);
  assert.equal((tbParsed.rows[0].payload as Textbook).RemainingCount, 75);

  const stParsed = parseAndValidateImportRows(
    'stationery',
    [{ 'د قرطاسيې نوم*': 'تباشیر بسته', 'ترلاسه شوی شمېر*': '۴۰', 'فی واحد قیمت': '۱۲۰' }],
    db,
    activeYearId,
    'ps',
  );
  assert.equal(stParsed.readyCount, 1);
  assert.equal((stParsed.rows[0].payload as StationeryItem).RemainingCount, 40);
});

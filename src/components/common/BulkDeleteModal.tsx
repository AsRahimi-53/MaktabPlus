import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { useDatabase } from '../../context/DatabaseContext';
import { useI18n } from '../../context/I18nContext';
import { Field, selectClassName } from './FormField';
import { Modal } from './Modal';
import { formatClassSectionLabel } from '../../logic/classLabels';
import {
  applyBulkDelete,
  getAuditModuleForBulkDomain,
  getBulkDeletePreview,
  getDistinctInventoryCategories,
  getDistinctLibraryCategories,
  getDistinctStationeryCategories,
  getModuleKeyForBulkDomain,
  type BulkDeleteDomain,
  type BulkDeleteSpec,
} from '../../logic/bulkDelete';

interface BulkDeletePanelProps {
  lockedDomain?: BulkDeleteDomain;
  initialClassSectionId?: string;
  onSuccess?: (info: { domain: BulkDeleteDomain; deletedCount: number; message: string }) => void;
  onCancel?: () => void;
  showCancelButton?: boolean;
}

export const BulkDeletePanel: React.FC<BulkDeletePanelProps> = ({
  lockedDomain,
  initialClassSectionId,
  onSuccess,
  onCancel,
  showCancelButton = false,
}) => {
  const { db, activeYearId, canMutateNow, updateDb } = useDatabase();
  const { t, tri } = useI18n();

  const allDomains: BulkDeleteDomain[] = [
    'students',
    'personnel',
    'stationery',
    'textbooks',
    'inventory',
    'library',
    'exams',
    'attendance',
    'finance',
    'timetable',
    'plans',
  ];

  const permittedDomains = useMemo(
    () => allDomains.filter((d) => canMutateNow(getModuleKeyForBulkDomain(d), 'delete')),
    [canMutateNow],
  );

  const [domain, setDomain] = useState<BulkDeleteDomain>(
    lockedDomain || permittedDomains[0] || 'students',
  );
  const [studentScope, setStudentScope] = useState<'classSection' | 'all' | 'unassigned'>(
    initialClassSectionId ? 'classSection' : 'classSection',
  );
  const [selectedClassSectionId, setSelectedClassSectionId] = useState(initialClassSectionId || '');
  const [personnelScope, setPersonnelScope] = useState<
    'all' | 'teachingAll' | 'Teacher' | 'Mudarris' | 'Admin' | 'Support'
  >('teachingAll');
  const [stationeryScope, setStationeryScope] = useState<'all' | 'category'>('all');
  const [stationeryCategory, setStationeryCategory] = useState('');
  const [textbookScope, setTextbookScope] = useState<'all' | 'class'>('all');
  const [textbookClassId, setTextbookClassId] = useState('');
  const [inventoryScope, setInventoryScope] = useState<'all' | 'category'>('all');
  const [inventoryCategory, setInventoryCategory] = useState('');
  const [libraryScope, setLibraryScope] = useState<'all' | 'category'>('all');
  const [libraryCategory, setLibraryCategory] = useState('');
  const [attendanceScope, setAttendanceScope] = useState<'all' | 'students' | 'personnel'>('all');
  const [financeScope, setFinanceScope] = useState<'all' | 'income' | 'expenses'>('all');
  const [plansScope, setPlansScope] = useState<'all' | 'plans' | 'tasks'>('all');

  const [confirmed, setConfirmed] = useState(false);

  const activeDomain = lockedDomain || domain;

  useEffect(() => {
    if (lockedDomain) setDomain(lockedDomain);
  }, [lockedDomain]);

  useEffect(() => {
    setConfirmed(false);
  }, [
    activeDomain,
    studentScope,
    selectedClassSectionId,
    personnelScope,
    stationeryScope,
    stationeryCategory,
    textbookScope,
    textbookClassId,
    inventoryScope,
    inventoryCategory,
    libraryScope,
    libraryCategory,
    attendanceScope,
    financeScope,
    plansScope,
  ]);

  const yearClassSections = useMemo(() => {
    if (!db) return [];
    const list = db.classSections.filter((cs) => !activeYearId || cs.SchoolYearId === activeYearId);
    return list.length > 0 ? list : db.classSections;
  }, [db, activeYearId]);

  const stationeryCategories = useMemo(
    () => (db ? getDistinctStationeryCategories(db) : []),
    [db],
  );
  const inventoryCategories = useMemo(
    () => (db ? getDistinctInventoryCategories(db) : []),
    [db],
  );
  const libraryCategories = useMemo(() => (db ? getDistinctLibraryCategories(db) : []), [db]);

  useEffect(() => {
    if (
      activeDomain === 'students' &&
      studentScope === 'classSection' &&
      !selectedClassSectionId &&
      yearClassSections.length > 0
    ) {
      setSelectedClassSectionId(yearClassSections[0].Id);
    }
  }, [activeDomain, studentScope, selectedClassSectionId, yearClassSections]);

  useEffect(() => {
    if (
      activeDomain === 'stationery' &&
      stationeryScope === 'category' &&
      !stationeryCategory &&
      stationeryCategories.length > 0
    ) {
      setStationeryCategory(stationeryCategories[0]);
    }
  }, [activeDomain, stationeryScope, stationeryCategory, stationeryCategories]);

  useEffect(() => {
    if (
      activeDomain === 'inventory' &&
      inventoryScope === 'category' &&
      !inventoryCategory &&
      inventoryCategories.length > 0
    ) {
      setInventoryCategory(inventoryCategories[0]);
    }
  }, [activeDomain, inventoryScope, inventoryCategory, inventoryCategories]);

  useEffect(() => {
    if (
      activeDomain === 'library' &&
      libraryScope === 'category' &&
      !libraryCategory &&
      libraryCategories.length > 0
    ) {
      setLibraryCategory(libraryCategories[0]);
    }
  }, [activeDomain, libraryScope, libraryCategory, libraryCategories]);

  useEffect(() => {
    if (
      activeDomain === 'textbooks' &&
      textbookScope === 'class' &&
      !textbookClassId &&
      db &&
      db.classes.length > 0
    ) {
      setTextbookClassId(db.classes[0].Id);
    }
  }, [activeDomain, textbookScope, textbookClassId, db]);

  if (!db) return null;

  const getDomainLabel = (d: BulkDeleteDomain): string => {
    switch (d) {
      case 'students':
        return tri('زده‌کوونکي (شاګردان)', 'شاگردان', 'Students');
      case 'personnel':
        return tri('کارکوونکي او ښوونکي', 'کارمندان و استادان', 'Personnel & Teachers');
      case 'stationery':
        return tri('قرطاسیه', 'قرطاسیه', 'Stationery');
      case 'textbooks':
        return tri('درسي کتابونه', 'کتب درسی', 'Textbooks');
      case 'inventory':
        return tri('ګدام او اجناس', 'اجناس تحویلخانه', 'Inventory Items');
      case 'library':
        return tri('عمومي کتابتون', 'کتابخانه عمومی', 'General Library');
      case 'exams':
        return tri('ازموینې او نمرې', 'امتحانات و نمرات', 'Exams & Grades');
      case 'attendance':
        return tri('حاضري', 'حاضری', 'Attendance');
      case 'finance':
        return tri('مالي اسناد', 'اسناد مالی', 'Finance Records');
      case 'timetable':
        return tri('درسي مهالویش', 'تقسیم اوقات', 'Timetable');
      case 'plans':
        return tri('پلانونه او دندې', 'پلان‌ها و وظایف', 'Plans & Tasks');
    }
  };

  const currentSpec: BulkDeleteSpec = (() => {
    switch (activeDomain) {
      case 'students':
        return {
          domain: 'students',
          scope: studentScope,
          classSectionId: studentScope === 'classSection' ? selectedClassSectionId : undefined,
        };
      case 'personnel':
        return { domain: 'personnel', scope: personnelScope };
      case 'stationery':
        return {
          domain: 'stationery',
          scope: stationeryScope,
          category: stationeryScope === 'category' ? stationeryCategory : undefined,
        };
      case 'textbooks':
        return {
          domain: 'textbooks',
          scope: textbookScope,
          classId: textbookScope === 'class' ? textbookClassId : undefined,
        };
      case 'inventory':
        return {
          domain: 'inventory',
          scope: inventoryScope,
          category: inventoryScope === 'category' ? inventoryCategory : undefined,
        };
      case 'library':
        return {
          domain: 'library',
          scope: libraryScope,
          category: libraryScope === 'category' ? libraryCategory : undefined,
        };
      case 'attendance':
        return { domain: 'attendance', scope: attendanceScope };
      case 'exams':
        return { domain: 'exams', scope: 'all' };
      case 'finance':
        return { domain: 'finance', scope: financeScope };
      case 'timetable':
        return { domain: 'timetable', scope: 'all' };
      case 'plans':
        return { domain: 'plans', scope: plansScope };
    }
  })();

  const preview = getBulkDeletePreview(db, currentSpec, activeYearId);
  const canDeleteSelectedDomain = canMutateNow(getModuleKeyForBulkDomain(activeDomain), 'delete');

  const handleExecuteDelete = () => {
    if (!confirmed || preview.primaryCount === 0 || !canDeleteSelectedDomain) return;
    let deletedNow = 0;
    const ok = updateDb(
      (prev) => {
        const res = applyBulkDelete(prev, currentSpec, activeYearId);
        deletedNow = res.deletedCount;
        return res.nextDb;
      },
      {
        action: 'BULK_DELETE',
        module: getAuditModuleForBulkDomain(activeDomain),
        recordId: activeDomain,
        details: `Bulk delete on ${activeDomain} (${preview.primaryCount} records)`,
      },
    );
    if (!ok) return;
    setConfirmed(false);
    const countShown = deletedNow || preview.primaryCount;
    onSuccess?.({
      domain: activeDomain,
      deletedCount: countShown,
      message: tri(
        `${countShown} ریکارډونه د اړوند معلوماتو په شمول په بریالیتوب پاک شول.`,
        `${countShown} ریکارد همراه با معلومات مرتبط با موفقیت حذف شد.`,
        `${countShown} record(s) and linked data deleted successfully.`,
      ),
    });
  };

  const countStudentsInCs = (csId: string) =>
    getBulkDeletePreview(
      db,
      { domain: 'students', scope: 'classSection', classSectionId: csId },
      activeYearId,
    ).primaryCount;

  return (
    <div className="space-y-4" data-testid="bulk-delete-panel">
      {!lockedDomain && (
        <Field label={tri('برخه انتخاب کړئ', 'بخش را انتخاب کنید', 'Select Section')}>
          {(id) => (
            <select
              id={id}
              data-testid="bulk-delete-domain-select"
              className={selectClassName}
              value={activeDomain}
              onChange={(e) => setDomain(e.target.value as BulkDeleteDomain)}
            >
              {(permittedDomains.length > 0 ? permittedDomains : allDomains).map((d) => (
                <option key={d} value={d}>
                  {getDomainLabel(d)}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}

      {activeDomain === 'students' && (
        <div className="space-y-3">
          <Field label={tri('د حذف ډول', 'روش حذف', 'Deletion Scope')}>
            {(id) => (
              <select
                id={id}
                data-testid="bulk-delete-student-scope"
                className={selectClassName}
                value={studentScope}
                onChange={(e) =>
                  setStudentScope(e.target.value as 'classSection' | 'all' | 'unassigned')
                }
              >
                <option value="classSection">
                  {tri('د ټولګي او شعبې په اساس', 'بر اساس صنف و شعبه', 'By Class & Section')}
                </option>
                <option value="all">
                  {tri('ټول زده‌کوونکي', 'تمام شاگردان', 'All Students')}
                </option>
                <option value="unassigned">
                  {tri('بې ټولګي زده‌کوونکي', 'شاگردان بدون صنف', 'Unassigned Students')}
                </option>
              </select>
            )}
          </Field>

          {studentScope === 'classSection' && (
            <Field label={tri('ټولګی او شعبه انتخاب کړئ', 'انتخاب صنف و شعبه', 'Select Class & Section')}>
              {(id) => (
                <select
                  id={id}
                  data-testid="bulk-delete-class-select"
                  className={selectClassName}
                  value={selectedClassSectionId}
                  onChange={(e) => setSelectedClassSectionId(e.target.value)}
                >
                  {yearClassSections.length === 0 && (
                    <option value="">{tri('هیڅ ټولګی نشته', 'صنفی موجود نیست', 'No classes available')}</option>
                  )}
                  {yearClassSections.map((cs) => (
                    <option key={cs.Id} value={cs.Id}>
                      {formatClassSectionLabel(cs, db.classes, db.sections)} — {countStudentsInCs(cs.Id)}{' '}
                      {tri('شاګردان', 'شاگرد', 'students')}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
        </div>
      )}

      {activeDomain === 'personnel' && (
        <Field label={tri('د کارکوونکو کټګوري / ډول', 'کتگوری پرسونل / استادان', 'Personnel Category')}>
          {(id) => (
            <select
              id={id}
              data-testid="bulk-delete-personnel-scope"
              className={selectClassName}
              value={personnelScope}
              onChange={(e) =>
                setPersonnelScope(
                  e.target.value as 'all' | 'teachingAll' | 'Teacher' | 'Mudarris' | 'Admin' | 'Support',
                )
              }
            >
              <option value="teachingAll">
                {tri('ټول ښوونکي او مدرسین', 'تمام معلمین و مدرسین', 'All Teachers & Mudarris')}
              </option>
              <option value="Teacher">
                {tri('یوازې ښوونکي (Teacher)', 'فقط معلمین (Teacher)', 'Teachers Only')}
              </option>
              <option value="Mudarris">
                {tri('یوازې مدرسین (Mudarris)', 'فقط مدرسین (Mudarris)', 'Mudarris Only')}
              </option>
              <option value="Admin">
                {tri('یوازې اداري کارکوونکي', 'فقط کارمندان اداری', 'Admin Staff Only')}
              </option>
              <option value="Support">
                {tri('یوازې خدماتي کارکوونکي', 'فقط پرسونل خدماتی', 'Support Staff Only')}
              </option>
              <option value="all">
                {tri('ټول کارکوونکي (هر ډول)', 'تمام کارمندان (همه)', 'All Personnel')}
              </option>
            </select>
          )}
        </Field>
      )}

      {activeDomain === 'stationery' && (
        <div className="space-y-3">
          <Field label={tri('د حذف ډول', 'روش حذف', 'Deletion Scope')}>
            {(id) => (
              <select
                id={id}
                data-testid="bulk-delete-stationery-scope"
                className={selectClassName}
                value={stationeryScope}
                onChange={(e) => setStationeryScope(e.target.value as 'all' | 'category')}
              >
                <option value="all">
                  {tri('ټوله قرطاسیه', 'تمام قرطاسیه', 'All Stationery')}
                </option>
                <option value="category">
                  {tri('د کټګورۍ په اساس', 'بر اساس کتگوری', 'By Category')}
                </option>
              </select>
            )}
          </Field>

          {stationeryScope === 'category' && (
            <Field label={tri('کټګوري انتخاب کړئ', 'انتخاب کتگوری', 'Select Category')}>
              {(id) => (
                <select
                  id={id}
                  data-testid="bulk-delete-stationery-category"
                  className={selectClassName}
                  value={stationeryCategory}
                  onChange={(e) => setStationeryCategory(e.target.value)}
                >
                  {stationeryCategories.length === 0 && (
                    <option value="">{tri('کټګوري نشته', 'کتگوری موجود نیست', 'No categories')}</option>
                  )}
                  {stationeryCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
        </div>
      )}

      {activeDomain === 'textbooks' && (
        <div className="space-y-3">
          <Field label={tri('د حذف ډول', 'روش حذف', 'Deletion Scope')}>
            {(id) => (
              <select
                id={id}
                data-testid="bulk-delete-textbooks-scope"
                className={selectClassName}
                value={textbookScope}
                onChange={(e) => setTextbookScope(e.target.value as 'all' | 'class')}
              >
                <option value="all">
                  {tri('ټول درسي کتابونه', 'تمام کتب درسی', 'All Textbooks')}
                </option>
                <option value="class">
                  {tri('د ټولګي په اساس', 'بر اساس صنف', 'By Class')}
                </option>
              </select>
            )}
          </Field>

          {textbookScope === 'class' && (
            <Field label={tri('ټولګی انتخاب کړئ', 'انتخاب صنف', 'Select Class')}>
              {(id) => (
                <select
                  id={id}
                  data-testid="bulk-delete-textbooks-class"
                  className={selectClassName}
                  value={textbookClassId}
                  onChange={(e) => setTextbookClassId(e.target.value)}
                >
                  {db.classes.map((cls) => (
                    <option key={cls.Id} value={cls.Id}>
                      {cls.Name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
        </div>
      )}

      {activeDomain === 'inventory' && (
        <div className="space-y-3">
          <Field label={tri('د حذف ډول', 'روش حذف', 'Deletion Scope')}>
            {(id) => (
              <select
                id={id}
                data-testid="bulk-delete-inventory-scope"
                className={selectClassName}
                value={inventoryScope}
                onChange={(e) => setInventoryScope(e.target.value as 'all' | 'category')}
              >
                <option value="all">
                  {tri('ټول اجناس او اړوند اسناد', 'تمام اجناس و اسناد مرتبط', 'All Inventory Items')}
                </option>
                <option value="category">
                  {tri('د کټګورۍ په اساس', 'بر اساس کتگوری', 'By Category')}
                </option>
              </select>
            )}
          </Field>

          {inventoryScope === 'category' && (
            <Field label={tri('کټګوري انتخاب کړئ', 'انتخاب کتگوری', 'Select Category')}>
              {(id) => (
                <select
                  id={id}
                  data-testid="bulk-delete-inventory-category"
                  className={selectClassName}
                  value={inventoryCategory}
                  onChange={(e) => setInventoryCategory(e.target.value)}
                >
                  {inventoryCategories.length === 0 && (
                    <option value="">{tri('کټګوري نشته', 'کتگوری موجود نیست', 'No categories')}</option>
                  )}
                  {inventoryCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
        </div>
      )}

      {activeDomain === 'library' && (
        <div className="space-y-3">
          <Field label={tri('د حذف ډول', 'روش حذف', 'Deletion Scope')}>
            {(id) => (
              <select
                id={id}
                className={selectClassName}
                value={libraryScope}
                onChange={(e) => setLibraryScope(e.target.value as 'all' | 'category')}
              >
                <option value="all">{tri('ټول کتابونه', 'تمام کتاب‌ها', 'All Library Books')}</option>
                <option value="category">{tri('د کټګورۍ په اساس', 'بر اساس کتگوری', 'By Category')}</option>
              </select>
            )}
          </Field>

          {libraryScope === 'category' && (
            <Field label={tri('کټګوري انتخاب کړئ', 'انتخاب کتگوری', 'Select Category')}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={libraryCategory}
                  onChange={(e) => setLibraryCategory(e.target.value)}
                >
                  {libraryCategories.length === 0 && (
                    <option value="">{tri('کټګوري نشته', 'کتگوری موجود نیست', 'No categories')}</option>
                  )}
                  {libraryCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
        </div>
      )}

      {activeDomain === 'attendance' && (
        <Field label={tri('د حاضري ډول', 'نوع حاضری', 'Attendance Scope')}>
          {(id) => (
            <select
              id={id}
              className={selectClassName}
              value={attendanceScope}
              onChange={(e) =>
                setAttendanceScope(e.target.value as 'all' | 'students' | 'personnel')
              }
            >
              <option value="all">{tri('ټولې حاضرۍ (شاګردان او کارکوونکي)', 'تمام حاضری‌ها', 'All Attendance')}</option>
              <option value="students">{tri('یوازې د شاګردانو حاضري', 'فقط حاضری شاگردان', 'Student Attendance Only')}</option>
              <option value="personnel">{tri('یوازې د کارکوونکو حاضري', 'فقط حاضری پرسونل', 'Personnel Attendance Only')}</option>
            </select>
          )}
        </Field>
      )}

      {activeDomain === 'finance' && (
        <Field label={tri('مالي برخه', 'بخش مالی', 'Finance Scope')}>
          {(id) => (
            <select
              id={id}
              className={selectClassName}
              value={financeScope}
              onChange={(e) => setFinanceScope(e.target.value as 'all' | 'income' | 'expenses')}
            >
              <option value="all">{tri('ټول عواید او مصارف', 'تمام عواید و مصارف', 'All Income & Expenses')}</option>
              <option value="income">{tri('یوازې عواید', 'فقط عواید', 'Income Only')}</option>
              <option value="expenses">{tri('یوازې مصارف', 'فقط مصارف', 'Expenses Only')}</option>
            </select>
          )}
        </Field>
      )}

      {activeDomain === 'plans' && (
        <Field label={tri('برخه', 'بخش', 'Scope')}>
          {(id) => (
            <select
              id={id}
              className={selectClassName}
              value={plansScope}
              onChange={(e) => setPlansScope(e.target.value as 'all' | 'plans' | 'tasks')}
            >
              <option value="all">{tri('ټول پلانونه او دندې', 'تمام پلان‌ها و وظایف', 'All Plans & Tasks')}</option>
              <option value="plans">{tri('یوازې پلانونه', 'فقط پلان‌ها', 'Plans Only')}</option>
              <option value="tasks">{tri('یوازې دندې', 'فقط وظایف', 'Tasks Only')}</option>
            </select>
          )}
        </Field>
      )}

      {/* Preview Box */}
      <div
        data-testid="bulk-delete-preview"
        className={`rounded-xl border p-3.5 text-xs ${
          preview.primaryCount > 0
            ? 'border-rose-200 bg-rose-50/70 text-rose-950'
            : 'border-slate-200 bg-slate-50 text-slate-600'
        }`}
      >
        <div className="flex items-start gap-2.5">
          <AlertTriangle
            className={`w-4 h-4 shrink-0 mt-0.5 ${
              preview.primaryCount > 0 ? 'text-rose-700' : 'text-slate-400'
            }`}
          />
          <div className="space-y-1">
            <div className="font-semibold">
              {preview.primaryCount > 0
                ? tri(
                    `د حذف لپاره چمتو: ${preview.primaryCount} اصلي ریکارډونه`,
                    `آماده حذف: ${preview.primaryCount} ریکارد اصلی`,
                    `Ready to delete: ${preview.primaryCount} primary record(s)`,
                  )
                : tri(
                    'په دې انتخاب کې د حذف لپاره کوم ریکارډ ونه موندل شو.',
                    'در این انتخاب هیچ ریکاردی برای حذف یافت نشد.',
                    'No matching records found for deletion.',
                  )}
            </div>
            {preview.primaryCount > 0 && preview.linkedCount > 0 && (
              <div className="text-[11px] text-rose-800">
                {tri(
                  `سربېره پر دې به ${preview.linkedCount} اړوند ریکارډونه (لکه شمولیت، نمرې، حاضري، توزیع یا اسناد) هم پاک شي.`,
                  `همچنان ${preview.linkedCount} ریکارد مرتبط دیگر نیز حذف خواهد شد.`,
                  `${preview.linkedCount} linked record(s) (such as enrollments, grades, attendance, or transactions) will also be cleaned up.`,
                )}
              </div>
            )}
            <div className="text-[11px] opacity-80">
              {tri(
                'دا عمل د ښوونځي اساسي معلومات او د کاروونکو اکاونټونه نه ړنګوي.',
                'این عمل اطلاعات اساسی مکتب و اکانت‌های کاربران را حذف نمی‌کند.',
                'This action preserves school settings and user login accounts.',
              )}
            </div>
          </div>
        </div>
      </div>

      {preview.primaryCount > 0 && canDeleteSelectedDomain && (
        <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer select-none">
          <input
            type="checkbox"
            data-testid="bulk-delete-confirm-checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            {tri(
              'زه تاییدوم چې یاد ټول ټاکل شوي معلومات د تل لپاره ړنګ شي او بیرته نه راګرځي.',
              'تأیید می‌کنم که تمام اطلاعات انتخاب‌شده برای همیشه حذف شوند.',
              'I confirm permanent deletion of all selected records.',
            )}
          </span>
        </label>
      )}

      <div className="flex justify-end gap-2 pt-1">
        {showCancelButton && onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            {t.cancel}
          </button>
        )}
        <button
          type="button"
          data-testid="bulk-delete-submit-btn"
          disabled={!confirmed || preview.primaryCount === 0 || !canDeleteSelectedDomain}
          onClick={handleExecuteDelete}
          className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-4 py-2 text-xs font-medium text-white hover:bg-rose-800 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>
            {tri(
              `د ټاکل شویو پاکول (${preview.primaryCount})`,
              `حذف انتخاب‌شده (${preview.primaryCount})`,
              `Delete Selected (${preview.primaryCount})`,
            )}
          </span>
        </button>
      </div>
    </div>
  );
};

interface BulkDeleteModalProps {
  open: boolean;
  onClose: () => void;
  lockedDomain: BulkDeleteDomain;
  initialClassSectionId?: string;
  title?: string;
  onSuccess?: (info: { domain: BulkDeleteDomain; deletedCount: number; message: string }) => void;
}

export const BulkDeleteModal: React.FC<BulkDeleteModalProps> = ({
  open,
  onClose,
  lockedDomain,
  initialClassSectionId,
  title,
  onSuccess,
}) => {
  const { tri } = useI18n();
  const defaultTitle = tri(
    'ډله‌ییز حذف (په کټګوري يا ټولګي اساس)',
    'حذف گروهی (بر اساس کتگوری یا صنف)',
    'Bulk Delete (By Category or All)',
  );

  return (
    <Modal open={open} onClose={onClose} title={title || defaultTitle} size="md">
      <BulkDeletePanel
        lockedDomain={lockedDomain}
        initialClassSectionId={initialClassSectionId}
        showCancelButton
        onCancel={onClose}
        onSuccess={(info) => {
          onSuccess?.(info);
          onClose();
        }}
      />
    </Modal>
  );
};

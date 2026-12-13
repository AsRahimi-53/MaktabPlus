import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckSquare,
  CreditCard,
  FileDown,
  Printer,
  Search,
  Square,
} from 'lucide-react';
import { useDatabase } from '../context/DatabaseContext';
import { useI18n } from '../context/I18nContext';
import type { ModuleKey } from '../i18n/translations';
import { canMutateModule } from '../logic/permissions';
import { getClassEnrollmentSummary } from '../logic/promotion';
import {
  ID_CARD_THEMES,
  buildStudentIdCardRecords,
  computeIdCardValidityRange,
  paginateIdCardsForPrint,
  type IdCardOrientation,
  type IdCardTemplateOptions,
  type IdCardThemeId,
  type StudentIdCardRecord,
} from '../logic/idCard';
import { todayShamsiISO } from '../utils/date';
import { Field, inputClassName, selectClassName } from '../components/common/FormField';
import { BrandLogo } from '../components/common/BrandLogo';
import { EmptyState } from '../components/common/StatusText';
import { StudentIdCardFace } from '../components/idcards/StudentIdCardPreview';
import { exportIdCardsToPdf } from '../utils/idCardPdf';

interface IdCardsViewProps {
  initialStudentId?: string | null;
  onConsumeInitialStudent?: () => void;
  onNavigate?: (mod: ModuleKey) => void;
}

export const IdCardsView: React.FC<IdCardsViewProps> = ({
  initialStudentId,
  onConsumeInitialStudent,
  onNavigate,
}) => {
  const {
    db,
    activeYearId,
    userAccess,
    pendingEntitySelection,
    clearPendingEntitySelection,
  } = useDatabase();
  const { lang, dir, t, tri } = useI18n();
  const canExport = userAccess.restrictions.canExport;
  const canCreateStudents = canMutateModule(userAccess, 'students', 'create');

  const [search, setSearch] = useState('');
  const [classSectionFilter, setClassSectionFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Active' | 'Graduated' | 'Transferred'>(
    'Active',
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const validityDefaults = useMemo(
    () => (db ? computeIdCardValidityRange(db.schoolYears, activeYearId) : { issueDate: todayShamsiISO(), expiryDate: '1405-12-29', yearName: '۱۴۰۵' }),
    [db, activeYearId],
  );

  const [orientation, setOrientation] = useState<IdCardOrientation>('landscape');
  const [theme, setTheme] = useState<IdCardThemeId>('emerald');
  const [includeBackSide, setIncludeBackSide] = useState(true);
  const [showFatherName, setShowFatherName] = useState(true);
  const [showPhone, setShowPhone] = useState(true);
  const [showBirthDate, setShowBirthDate] = useState(false);
  const [showQrCode, setShowQrCode] = useState(true);
  const [schoolMotto, setSchoolMotto] = useState('');
  const [schoolPhone, setSchoolPhone] = useState('');
  const [issueDate, setIssueDate] = useState(validityDefaults.issueDate);
  const [expiryDate, setExpiryDate] = useState(validityDefaults.expiryDate);
  const [backNotice, setBackNotice] = useState('');

  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [printCards, setPrintCards] = useState<StudentIdCardRecord[] | null>(null);

  useEffect(() => {
    setIssueDate(validityDefaults.issueDate);
    setExpiryDate(validityDefaults.expiryDate);
  }, [validityDefaults.issueDate, validityDefaults.expiryDate]);

  useEffect(() => {
    const targetId =
      initialStudentId ||
      (pendingEntitySelection?.kind === 'student' ? pendingEntitySelection.id : null);
    if (targetId && db?.students.some((s) => s.Id === targetId)) {
      setStatusFilter('ALL');
      setClassSectionFilter('ALL');
      setSearch('');
      setSelectedIds([targetId]);
      if (initialStudentId) onConsumeInitialStudent?.();
      if (pendingEntitySelection?.kind === 'student') clearPendingEntitySelection();
    }
  }, [
    initialStudentId,
    pendingEntitySelection,
    db,
    onConsumeInitialStudent,
    clearPendingEntitySelection,
  ]);

  useEffect(() => {
    if (!printCards || typeof window === 'undefined') return;
    document.body.dataset.printIdcards = 'true';
    const clear = () => {
      delete document.body.dataset.printIdcards;
      setPrintCards(null);
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const raf = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        if (typeof window.print === 'function') window.print();
        timer = setTimeout(clear, 1400);
      });
    });
    window.addEventListener('afterprint', clear);
    return () => {
      window.cancelAnimationFrame(raf);
      if (timer) clearTimeout(timer);
      window.removeEventListener('afterprint', clear);
      delete document.body.dataset.printIdcards;
    };
  }, [printCards]);

  if (!db) return null;

  const classSummaries = getClassEnrollmentSummary(db, activeYearId);
  const templateOptions: IdCardTemplateOptions = {
    orientation,
    theme,
    includeBackSide,
    showFatherName,
    showPhone,
    showBirthDate,
    showQrCode,
    schoolMotto,
    schoolPhone,
    issueDate,
    expiryDate,
    backNotice,
  };

  const filteredCards = buildStudentIdCardRecords(
    db,
    activeYearId,
    {
      search,
      classSectionId: classSectionFilter,
      status: statusFilter,
    },
    { issueDate, expiryDate },
    lang,
  );

  const selectedSet = new Set(selectedIds);
  const effectiveTargetCards =
    selectedIds.length > 0
      ? filteredCards.filter((c) => selectedSet.has(c.studentId))
      : filteredCards;
  const exportTargets =
    effectiveTargetCards.length > 0
      ? effectiveTargetCards
      : buildStudentIdCardRecords(
          db,
          activeYearId,
          { selectedStudentIds: selectedIds },
          { issueDate, expiryDate },
          lang,
        );

  const toggleStudent = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleSelectAllFiltered = () => {
    setSelectedIds(filteredCards.map((c) => c.studentId));
  };

  const handleClearSelection = () => {
    setSelectedIds([]);
  };

  const pdfLabels = {
    cardSubtitleSchool: tri('د زده کوونکي هویت کارت', 'کارت هویت شاگرد', 'STUDENT IDENTITY CARD'),
    cardSubtitleMadrasa: tri('د طالب العلم هویت کارت', 'کارت هویت طالب العلم', 'STUDENT IDENTITY CARD'),
    yearLabel: tri('تعلیمي کال', 'سال', 'Year'),
    fatherLabel: tri('د پلار نوم', 'فرزند', 'Father'),
    classLabel: tri('ټولګی', 'صنف', 'Class'),
    phoneLabel: tri('اړیکه', 'تماس', 'Phone'),
    birthLabel: tri('زېږون نېټه', 'تاریخ تولد', 'DOB'),
    idLabel: tri('اساس / کوډ', 'کود شاگرد', 'ID No.'),
    issuedLabel: tri('صدور', 'صدور', 'Issued'),
    expiryLabel: tri('پای', 'اعتبار', 'Exp'),
    backPolicyTitle: tri('د کارت کارونې لارښوونه', 'رهنمای استفاده از کارت', 'Card Policy & Verification'),
    defaultBackPolicy: tri(
      'دا کارت د یاد تعلیمي مرکز رسمي ملکیت دی. زده کوونکی مکلف دی چې په ښوونځي کې یې له ځان سره ولري. د موندلو پر مهال یې ادارې ته وسپارئ.',
      'این کارت ملکیت رسمی مرکز تعلیمی است. در صورت یافتن لطفاً به اداره یا شماره تماس زیر تحویل دهید.',
      'This card remains property of the institution. Present upon entry. If found, return to school administration.',
    ),
    signatureLabel: tri('د مدیر مهر او لاسلیک', 'امضا و مهر مدیر', 'Principal Signature & Seal'),
    pageHeader: tri('د زده کوونکو د هویت کارتونو چاپ پاڼه', 'برگه چاپ کارت‌های هویت شاگردان', 'Student ID Cards Print Sheet'),
  };

  const handleDownloadPdf = async (cardsToExport: StudentIdCardRecord[], filenameSuffix: string) => {
    if (!canExport || cardsToExport.length === 0) return;
    setIsExportingPdf(true);
    try {
      await exportIdCardsToPdf({
        cards: cardsToExport,
        options: templateOptions,
        labels: pdfLabels,
        dir,
        filename: `student-id-cards-${filenameSuffix}-${todayShamsiISO()}`,
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const themeChoices: { id: IdCardThemeId; label: string }[] = [
    { id: 'emerald', label: tri('زمردي شين', 'سبز زمردی', 'Emerald') },
    { id: 'navy', label: tri('رسمي آبي', 'آبی رسمی', 'Navy') },
    { id: 'forest', label: tri('زرغون', 'سبز تیره', 'Forest') },
    { id: 'crimson', label: tri('عنابي', 'عنابی', 'Crimson') },
  ];

  const cardsPerPrintPage = includeBackSide
    ? orientation === 'portrait'
      ? 3
      : 4
    : orientation === 'portrait'
      ? 9
      : 8;
  const printPages = printCards ? paginateIdCardsForPrint(printCards, cardsPerPrintPage) : [];

  return (
    <div className="space-y-6" data-testid="idcards-view">
      {/* Top Toolbar */}
      <section className="rounded-xl border border-slate-200/80 bg-white p-5 space-y-4 no-print">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-teal-700" />
              <span>{t.modules.idcards}</span>
            </h2>
            <p className="text-xs text-slate-600">
              {tri(
                'معیاري CR-80 هویت کارتونه له QR کوډ سره جوړ، تنظیم، په A4 پاڼه چاپ او PDF ډاونلوډ کړئ.',
                'ساخت، تنظیم، چاپ گروهی در کاغذ A4 و دانلود PDF کارت‌های معیاری CR-80 همراه با QR کد.',
                'Design, customize, batch print on A4 sheets (CR-80 size), and export QR-verified Student ID Cards to PDF.',
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="idcards-print-btn"
              disabled={!canExport || exportTargets.length === 0}
              onClick={() => setPrintCards(exportTargets)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-teal-50 hover:border-teal-300 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 text-teal-700" />
              <span>
                {tri('چاپ / پرنټ', 'چاپ / پرینت', 'Print Sheet')} ({exportTargets.length})
              </span>
            </button>
            <button
              type="button"
              data-testid="idcards-export-pdf-btn"
              disabled={!canExport || isExportingPdf || exportTargets.length === 0}
              onClick={() => void handleDownloadPdf(exportTargets, 'batch')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>
                {isExportingPdf
                  ? tri('PDF جوړېږي...', 'در حال ساخت PDF...', 'Generating PDF...')
                  : `${tri('PDF ډاونلوډ', 'دانلود PDF', 'Download PDF')} (${exportTargets.length})`}
              </span>
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="search"
              data-testid="idcards-search-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tri(
                'د شاګرد نوم، کوډ یا تلیفون...',
                'جستجو با نام، کد یا تلفن...',
                'Search name, code, or phone...',
              )}
              className={`${inputClassName} ps-8`}
            />
          </div>

          <select
            data-testid="idcards-class-filter"
            value={classSectionFilter}
            onChange={(e) => setClassSectionFilter(e.target.value)}
            className={selectClassName}
          >
            <option value="ALL">{tri('ټول ټولګي', 'همه صنوف', 'All Classes')}</option>
            {classSummaries.map((c) => (
              <option key={c.classSection.Id} value={c.classSection.Id}>
                {c.label} ({c.studentCount})
              </option>
            ))}
          </select>

          <select
            data-testid="idcards-status-filter"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(
                e.target.value as 'ALL' | 'Active' | 'Graduated' | 'Transferred',
              )
            }
            className={selectClassName}
          >
            <option value="Active">{tri('فعال شاګردان', 'شاگردان فعال', 'Active Students')}</option>
            <option value="ALL">{t.all}</option>
            <option value="Graduated">{tri('فارغ شوي', 'فارغ', 'Graduated')}</option>
            <option value="Transferred">{tri('تبدیل شوي', 'تبدیلی', 'Transferred')}</option>
          </select>

          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs">
            <span className="text-slate-600 font-mono-num">
              {selectedIds.length > 0
                ? tri(`غوره شوي: ${selectedIds.length}`, `انتخاب‌شده: ${selectedIds.length}`, `Selected: ${selectedIds.length}`)
                : tri(`موندل شوي: ${filteredCards.length}`, `یافت‌شده: ${filteredCards.length}`, `Found: ${filteredCards.length}`)}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="idcards-select-all-btn"
                onClick={handleSelectAllFiltered}
                disabled={filteredCards.length === 0}
                className="font-semibold text-teal-800 hover:underline disabled:opacity-40 cursor-pointer"
              >
                {tri('ټول انتخاب', 'انتخاب همه', 'Select All')}
              </button>
              {selectedIds.length > 0 && (
                <button
                  type="button"
                  data-testid="idcards-clear-selection-btn"
                  onClick={handleClearSelection}
                  className="font-medium text-slate-600 hover:underline cursor-pointer"
                >
                  {tri('پاکول', 'لغو', 'Clear')}
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {db.students.length === 0 ? (
        <div className="rounded-xl border border-slate-200/80 bg-white p-8 text-center space-y-3">
          <EmptyState
            title={tri(
              'تر اوسه هېڅ زده کوونکی نه دی ثبت شوی. لومړی زده کوونکي ثبت کړئ ترڅو یې هویت کارتونه جوړ کړئ.',
              'هنوز شاگردی ثبت نشده است. ابتدا شاگردان را ثبت نمایید تا کارت هویت ساخته شود.',
              'No students registered yet. Register students first to generate ID cards.',
            )}
            actionLabel={
              onNavigate && canCreateStudents
                ? tri('د شاګردانو برخې ته تلل', 'رفتن به بخش شاگردان', 'Go to Students')
                : undefined
            }
            onAction={
              onNavigate && canCreateStudents ? () => onNavigate('students') : undefined
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[310px_1fr] gap-5 items-start no-print">
          {/* Template Customization Studio */}
          <aside className="rounded-xl border border-slate-200/80 bg-white p-5 space-y-5">
            <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2.5">
              {tri('د کارت قالب او تنظیمات', 'تنظیمات و قالب کارت', 'Card Template Settings')}
            </h3>

            {/* Orientation */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700">
                {tri('د کارت بڼه / جهت', 'جهت کارت', 'Card Orientation')}
              </div>
              <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  data-testid="idcards-orient-landscape"
                  onClick={() => setOrientation('landscape')}
                  className={`rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    orientation === 'landscape'
                      ? 'bg-white text-teal-900 shadow-2xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tri('افقي (CR-80)', 'افقی (CR-80)', 'Landscape')}
                </button>
                <button
                  type="button"
                  data-testid="idcards-orient-portrait"
                  onClick={() => setOrientation('portrait')}
                  className={`rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    orientation === 'portrait'
                      ? 'bg-white text-teal-900 shadow-2xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tri('عمودي (CR-80)', 'عمودی (CR-80)', 'Portrait')}
                </button>
              </div>
            </div>

            {/* Color Theme */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700">
                {tri('د کارت رنګ', 'رنگ قالب', 'Card Color Theme')}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {themeChoices.map((item) => {
                  const pal = ID_CARD_THEMES[item.id];
                  const active = theme === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`idcards-theme-${item.id}`}
                      onClick={() => setTheme(item.id)}
                      className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'border-teal-600 bg-teal-50/70 text-slate-900 font-semibold'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-sm shrink-0"
                        style={{ backgroundColor: pal.primaryHex }}
                      />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Toggles */}
            <div className="space-y-2 border-t border-slate-100 pt-4">
              <div className="text-xs font-semibold text-slate-700 mb-1">
                {tri('د کارت معلومات', 'فیلدهای قابل نمایش', 'Visible Card Fields')}
              </div>
              {(
                [
                  {
                    checked: includeBackSide,
                    set: setIncludeBackSide,
                    testid: 'idcards-toggle-back',
                    label: tri('د کارت شاته مخ شاملول', 'شامل کردن پشت کارت', 'Include Card Back Side'),
                  },
                  {
                    checked: showQrCode,
                    set: setShowQrCode,
                    testid: 'idcards-toggle-qr',
                    label: tri('تاییدي QR کوډ ښودل', 'نمایش QR کد تایید', 'Show Verification QR Code'),
                  },
                  {
                    checked: showFatherName,
                    set: setShowFatherName,
                    testid: 'idcards-toggle-father',
                    label: tri('د پلار نوم ښودل', 'نمایش نام پدر', 'Show Father Name'),
                  },
                  {
                    checked: showPhone,
                    set: setShowPhone,
                    testid: 'idcards-toggle-phone',
                    label: tri('د اړیکې شمېره ښودل', 'نمایش شماره تماس', 'Show Contact Phone'),
                  },
                  {
                    checked: showBirthDate,
                    set: setShowBirthDate,
                    testid: 'idcards-toggle-dob',
                    label: tri('د زېږون نېټه ښودل', 'نمایش تاریخ تولد', 'Show Birth Date'),
                  },
                ] as const
              ).map((opt) => (
                <label
                  key={opt.testid}
                  className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer py-0.5"
                >
                  <input
                    type="checkbox"
                    data-testid={opt.testid}
                    checked={opt.checked}
                    onChange={(e) => opt.set(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>

            {/* Custom Dates & Header Texts */}
            <div className="space-y-3 border-t border-slate-100 pt-4">
              <div className="grid grid-cols-2 gap-2.5">
                <Field label={tri('د صدور نېټه', 'تاریخ صدور', 'Issue Date')}>
                  {(id) => (
                    <input
                      id={id}
                      className={`${inputClassName} font-mono-num`}
                      value={issueDate}
                      onChange={(e) => setIssueDate(e.target.value)}
                    />
                  )}
                </Field>
                <Field label={tri('د اعتبار پای', 'تاریخ ختم اعتبار', 'Expiry Date')}>
                  {(id) => (
                    <input
                      id={id}
                      className={`${inputClassName} font-mono-num`}
                      value={expiryDate}
                      onChange={(e) => setExpiryDate(e.target.value)}
                    />
                  )}
                </Field>
              </div>

              <Field label={tri('اختیاري فرعي سرلیک / شعار', 'عنوان فرعی / شعار مکتب', 'Optional Subtitle / Motto')}>
                {(id) => (
                  <input
                    id={id}
                    className={inputClassName}
                    placeholder={tri('د بېلګې په توګه: علم رڼا ده', 'مثلاً: علم نور است', 'e.g. Excellence in Learning')}
                    value={schoolMotto}
                    onChange={(e) => setSchoolMotto(e.target.value)}
                  />
                )}
              </Field>

              <Field label={tri('د ادارې اړیکې شمېره (د کارت شاته)', 'شماره تماس اداره', 'School Contact Phone')}>
                {(id) => (
                  <input
                    id={id}
                    className={`${inputClassName} font-mono-num`}
                    placeholder="0700..."
                    value={schoolPhone}
                    onChange={(e) => setSchoolPhone(e.target.value)}
                  />
                )}
              </Field>

              {includeBackSide && (
                <Field label={tri('د شاته مخ یادښت', 'متن پشت کارت', 'Back Side Notice')}>
                  {(id) => (
                    <textarea
                      id={id}
                      rows={2}
                      className={inputClassName}
                      placeholder={pdfLabels.defaultBackPolicy}
                      value={backNotice}
                      onChange={(e) => setBackNotice(e.target.value)}
                    />
                  )}
                </Field>
              )}
            </div>
          </aside>

          {/* Live Preview Gallery */}
          <section className="space-y-4">
            {filteredCards.length === 0 ? (
              <div className="rounded-xl border border-slate-200/80 bg-white p-8">
                <EmptyState title={t.noRecords} />
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4" data-testid="idcards-preview-list">
                {filteredCards.map((card) => {
                  const isChecked = selectedSet.has(card.studentId);
                  return (
                    <article
                      key={card.studentId}
                      data-testid={`idcard-item-${card.studentId}`}
                      className={`rounded-xl border bg-white p-4 space-y-3 transition-colors ${
                        isChecked ? 'border-teal-500 bg-teal-50/20' : 'border-slate-200/80'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-2.5">
                        <button
                          type="button"
                          onClick={() => toggleStudent(card.studentId)}
                          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900 cursor-pointer"
                        >
                          {isChecked ? (
                            <CheckSquare className="w-4 h-4 text-teal-700 shrink-0" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-400 shrink-0" />
                          )}
                          <span>
                            {card.firstName} {card.fatherName}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono-num text-teal-800">{card.studentCode}</span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-600 font-normal">{card.classLabel}</span>
                        </button>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={!canExport}
                            onClick={() => setPrintCards([card])}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-teal-50 hover:border-teal-300 disabled:opacity-50 cursor-pointer"
                          >
                            <Printer className="w-3 h-3 text-teal-700" />
                            <span>{t.print}</span>
                          </button>
                          <button
                            type="button"
                            disabled={!canExport || isExportingPdf}
                            onClick={() => void handleDownloadPdf([card], card.studentCode)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-teal-50 hover:border-teal-300 disabled:opacity-50 cursor-pointer"
                          >
                            <FileDown className="w-3 h-3 text-rose-600" />
                            <span>PDF</span>
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-4 overflow-x-auto py-1">
                        <StudentIdCardFace card={card} options={templateOptions} side="front" />
                        {includeBackSide && (
                          <StudentIdCardFace card={card} options={templateOptions} side="back" />
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* CR-80 Physical Dimension A4 Print Portal */}
      {printCards &&
        typeof document !== 'undefined' &&
        createPortal(
          <div dir={dir} className="idcards-print-portal hidden print:block bg-white text-slate-900">
            {printPages.map((pageCards, pageIdx) => (
              <div
                key={`page-${pageIdx}`}
                className="idcards-print-page p-[10mm] space-y-[4mm]"
              >
                <div className="flex items-center justify-between text-[9pt] text-slate-600 border-b border-slate-300 pb-[2mm]">
                  <span className="flex items-center gap-1.5 font-semibold">
                    <BrandLogo size={16} variant="mark" title={t.appName} className="rounded bg-white" />
                    <span>
                      {pdfLabels.pageHeader} · {pageCards[0]?.schoolName || t.appName} ({t.appName})
                    </span>
                  </span>
                  <span className="font-mono-num">
                    {pageIdx + 1} / {printPages.length}
                  </span>
                </div>

                {includeBackSide ? (
                  <div className="space-y-[5mm]">
                    {pageCards.map((card) => (
                      <div
                        key={card.studentId}
                        className="flex items-center justify-center gap-[6mm]"
                      >
                        <div className="border border-dashed border-slate-400 p-[1mm]">
                          <StudentIdCardFace
                            card={card}
                            options={templateOptions}
                            side="front"
                            physicalSize
                          />
                        </div>
                        <div className="border border-dashed border-slate-400 p-[1mm]">
                          <StudentIdCardFace
                            card={card}
                            options={templateOptions}
                            side="back"
                            physicalSize
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div
                    className={`grid gap-[5mm] justify-items-center ${
                      orientation === 'portrait' ? 'grid-cols-3' : 'grid-cols-2'
                    }`}
                  >
                    {pageCards.map((card) => (
                      <div
                        key={card.studentId}
                        className="border border-dashed border-slate-400 p-[1mm]"
                      >
                        <StudentIdCardFace
                          card={card}
                          options={templateOptions}
                          side="front"
                          physicalSize
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
};

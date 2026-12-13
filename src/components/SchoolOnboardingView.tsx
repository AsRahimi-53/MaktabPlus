import React, { useState } from 'react';
import { BookOpenCheck, CheckCircle2, CloudDownload, Eye, Gift, GraduationCap, LogIn } from 'lucide-react';
import { useDatabase } from '../context/DatabaseContext';
import { useI18n } from '../context/I18nContext';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import { lookupReferralCodeOnline } from '../firebase/client';
import { normalizeReferralCode } from '../logic/referral';
import { BrandLogo } from './common/BrandLogo';
import { Field, inputClassName, selectClassName } from './common/FormField';
import { ShamsiDateInput } from './common/ShamsiDateInput';
import { parseDateParts, todayShamsiDateTimeISO, todayShamsiISO } from '../utils/date';
import type { Language, ReferralCodeRecord, School } from '../types/schema';

export const SchoolOnboardingView: React.FC = () => {
  const { initializeInstitution, activationCert, syncAndOpenLogin, isSyncingCloud, enterDemoMode } = useDatabase();
  const { lang, dir, setLang, t, tri } = useI18n();

  const currentShamsiYear = parseDateParts(todayShamsiISO())?.year || 1405;

  const [institutionType, setInstitutionType] = useState<'School' | 'Madrasa'>(
    activationCert?.institutionType || 'School',
  );
  const [levelType, setLevelType] = useState<School['LevelType']>(
    activationCert?.levelType || 'HighSchool',
  );
  const [code, setCode] = useState(activationCert?.uniqueCode || 'SCH-001');
  const [name, setName] = useState(activationCert?.schoolName || '');
  const [ownershipType, setOwnershipType] = useState<School['OwnershipType']>('Public');
  const [genderType, setGenderType] = useState<School['GenderType']>('Boys');
  const [establishmentYear, setEstablishmentYear] = useState<number>(currentShamsiYear);
  const [province, setProvince] = useState(activationCert?.province || '');
  const [district, setDistrict] = useState(activationCert?.district || '');
  const isOnline = useOnlineStatus();
  const [address, setAddress] = useState('');
  const [referredByCode, setReferredByCode] = useState(activationCert?.referredByCode || '');
  const [verifiedReferral, setVerifiedReferral] = useState<ReferralCodeRecord | null>(null);
  const [referralLookupMsg, setReferralLookupMsg] = useState('');
  const [checkingReferral, setCheckingReferral] = useState(false);
  const [academicYearName, setAcademicYearName] = useState(String(currentShamsiYear));
  const [yearStartDate, setYearStartDate] = useState(`${currentShamsiYear}-01-01`);
  const [yearEndDate, setYearEndDate] = useState(`${currentShamsiYear}-12-29`);
  const [error, setError] = useState('');

  const isReferralLockedByLicense = Boolean(activationCert?.referredByCode);

  const handleCheckReferral = async () => {
    const clean = normalizeReferralCode(referredByCode);
    if (!clean) {
      setVerifiedReferral(null);
      setReferralLookupMsg('');
      return;
    }
    if (!isOnline) {
      setReferralLookupMsg(
        tri(
          'انټرنېټ نشته — کوډ ثبتېږي خو آنلاین تایید نه شو.',
          'انترنت نیست — کود ثبت می‌شود اما بررسی آنلاین نشد.',
          'Offline — code will be recorded without online lookup.',
        ),
      );
      return;
    }
    setCheckingReferral(true);
    setReferralLookupMsg('');
    try {
      const res = await lookupReferralCodeOnline(clean);
      if (res.ok && res.referral) {
        setVerifiedReferral(res.referral);
        setReferredByCode(res.referral.code);
      } else {
        setVerifiedReferral(null);
        setReferralLookupMsg(
          res.reason === 'limitReached'
            ? tri(
                'دا ریفرل کوډ خپل اعظمي حد (۵ ښوونځي) ته رسېدلی دی او نور نوي ښوونځي پرې نشي ثبتېدلی.',
                'این کود ریفرل به سقف مجاز (۵ مکتب) رسیده است و دیگر قابل استفاده نیست.',
                'This referral code has reached its maximum limit of 5 schools.',
              )
            : tri(
                'دا ریفرل کوډ ونه موندل شو یا غیرفعال دی.',
                'این کود ریفرل یافت نشد یا غیرفعال است.',
                'Referral code not found or inactive.',
              ),
        );
      }
    } finally {
      setCheckingReferral(false);
    }
  };

  const handleSelectInstitutionType = (nextType: 'School' | 'Madrasa') => {
    setInstitutionType(nextType);
    if (nextType === 'Madrasa') {
      setLevelType((prev) => (prev === 'DarulUloom' ? 'DarulUloom' : 'Madrasa'));
      setCode((prev) => (prev === 'SCH-001' ? 'MDR-001' : prev));
    } else {
      setLevelType((prev) =>
        prev === 'Primary' || prev === 'Secondary' || prev === 'HighSchool' ? prev : 'HighSchool',
      );
      setCode((prev) => (prev === 'MDR-001' ? 'SCH-001' : prev));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError(
        tri(
          'مهرباني وکړئ د مکتب یا مدرسې نوم ولیکئ.',
          'لطفاً نام مکتب یا مدرسه را وارد کنید.',
          'Please enter the institution name.',
        ),
      );
      return;
    }
    if (!code.trim()) {
      setError(
        tri(
          'مهرباني وکړئ د مکتب یا مدرسې کوډ ولیکئ.',
          'لطفاً کود مکتب یا مدرسه را وارد کنید.',
          'Please enter the institution code.',
        ),
      );
      return;
    }
    setError('');
    initializeInstitution({
      code: code.trim(),
      name: name.trim(),
      institutionType,
      levelType,
      ownershipType,
      genderType,
      establishmentYear: Number(establishmentYear) || currentShamsiYear,
      province: province.trim(),
      district: district.trim(),
      address: address.trim(),
      academicYearName: academicYearName.trim() || String(currentShamsiYear),
      yearStartDate: yearStartDate || `${currentShamsiYear}-01-01`,
      yearEndDate: yearEndDate || `${currentShamsiYear}-12-29`,
      referredByCode: normalizeReferralCode(referredByCode),
      todayIso: todayShamsiISO(),
      nowIso: todayShamsiDateTimeISO(),
    });
  };

  return (
    <div
      dir={dir}
      data-testid="school-onboarding-view"
      className="min-h-screen bg-gradient-to-br from-[#EAF5F2] via-[#F3F8F7] to-[#E9F1F8] flex flex-col justify-center py-8 px-4 sm:px-6"
    >
      <div className="max-w-3xl w-full mx-auto space-y-5">
        {/* Top Bar with Language Selector */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-white border border-slate-200/90 p-1 shadow-sm shrink-0">
              <BrandLogo size={48} variant="full" title={t.appName} />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-bold text-slate-900">{t.appName}</h1>
              <p className="text-xs text-teal-800 font-medium">
                {tri(
                  'د سیسټم لومړنی تنظیم — نوی مکتب یا مدرسه ثبت کړئ',
                  'راه‌اندازی اولیه سیستم — ثبت مکتب یا مدرسه جدید',
                  'Initial System Setup — Register Your School or Madrasa',
                )}
              </p>
            </div>
          </div>

          <div
            className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5 shadow-2xs"
            role="group"
            aria-label="Language switcher"
          >
            {(
              [
                { code: 'ps', label: 'پښتو' },
                { code: 'fa', label: 'دری' },
                { code: 'en', label: 'EN' },
              ] as { code: Language; label: string }[]
            ).map((item) => (
              <button
                key={item.code}
                type="button"
                onClick={() => setLang(item.code)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  lang === item.code
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Main Setup Card */}
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-teal-200/80 bg-white shadow-sm p-6 sm:p-8 space-y-6"
        >
          <div className="border-b border-slate-100 pb-4 space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {tri(
                  'سیسټم اوس مهال بشپړ تش دی. د پیل لپاره د تعلیمي مرکز معلومات داخل کړئ:',
                  'سیستم در حال حاضر کاملاً خالی است. برای شروع معلومات مرکز تعلیمی را وارد نمایید:',
                  'The system starts completely empty. Enter your institution profile to begin:',
                )}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                {tri(
                  'له ثبت وروسته تاسو کولی شئ زده کوونکي، استادان، ټولګي، مهالوېش او نور معلومات په خپله اضافه یا له اکسل وارد کړئ.',
                  'پس از ثبت می‌توانید شاگردان، اساتید، صنوف، تقسیم اوقات و سایر معلومات را اضافه یا از اکسل وارد نمایید.',
                  'Once saved, you can add or Excel-import students, staff, classes, schedules, and financial records.',
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-3">
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="text-xs font-bold text-teal-950">
                  {tri(
                    'مخکې مو دا ښوونځی او اکاونټ په بل موبایل یا کمپیوټر کې جوړ کړی؟',
                    'قبلاً این مکتب و اکانت را در موبایل یا کمپیوتر دیگری ساخته‌اید؟',
                    'Already registered this school & account on another device?',
                  )}
                </div>
                <p className="text-[11px] text-teal-900/90 leading-relaxed">
                  {tri(
                    'د نوي ثبت پر ځای د «ننوتل» برخې ته لاړ شئ؛ سیسټم به له کلاوډ ډیټابیس څخه ستاسو ثبت شوی ښوونځی، اکاونټونه او ټوله ډیټا راولي.',
                    'به‌جای ثبت دوباره، مستقیم به بخش «ورود» بروید تا مکتب و اکانت شما از دیتابیس کلود بازیابی شود.',
                    'Skip creating a duplicate school and sign in directly to pull your school and accounts from the cloud database.',
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="onboarding-demo-btn"
                  onClick={enterDemoMode}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#0B3B66]/25 bg-white px-3 py-2 text-xs font-semibold text-[#0B3B66] hover:bg-slate-50 cursor-pointer shrink-0"
                >
                  <Eye className="w-3.5 h-3.5 text-[#C89526]" />
                  <span>{tri('Demo اکاونټ', 'اکانت Demo', 'Demo')}</span>
                </button>
                <button
                  type="button"
                  disabled={isSyncingCloud}
                  data-testid="onboarding-existing-signin-btn"
                  onClick={() => void syncAndOpenLogin()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 cursor-pointer shrink-0"
                >
                  {isSyncingCloud ? (
                    <CloudDownload className="w-3.5 h-3.5 animate-pulse" />
                  ) : (
                    <LogIn className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isSyncingCloud
                      ? tri('د ډیټابیس کتنه...', 'در حال اتصال...', 'Connecting...')
                      : tri('ننوتل / له ډیټابیس سره وصلول', 'ورود / اتصال به دیتابیس', 'Sign In to Existing Account')}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}

          {/* Institution Type Selector: School (مکتب) vs Madrasa (مدرسه) */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-800">
              {tri('د تعلیمي مرکز ډول انتخاب کړئ', 'نوعیت مرکز تعلیمی را انتخاب کنید', 'Select Institution Type')}{' '}
              <span className="text-rose-600">*</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                data-testid="onboarding-type-school"
                onClick={() => handleSelectInstitutionType('School')}
                className={`flex items-center gap-3 rounded-xl border-2 p-4 text-start transition-all cursor-pointer ${
                  institutionType === 'School'
                    ? 'border-teal-600 bg-teal-50/80 text-teal-950'
                    : 'border-slate-200 bg-slate-50/50 text-slate-700 hover:border-slate-300'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                    institutionType === 'School'
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  <GraduationCap className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold">
                    {tri('مکتب', 'مکتب', 'School')}
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {tri('لومړنی، منځنی یا عالي لېسه', 'ابتدائیه، متوسطه یا لیسه', 'Primary, Secondary or High School')}
                  </div>
                </div>
                {institutionType === 'School' && (
                  <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
                )}
              </button>

              <button
                type="button"
                data-testid="onboarding-type-madrasa"
                onClick={() => handleSelectInstitutionType('Madrasa')}
                className={`flex items-center gap-3 rounded-xl border-2 p-4 text-start transition-all cursor-pointer ${
                  institutionType === 'Madrasa'
                    ? 'border-teal-600 bg-teal-50/80 text-teal-950'
                    : 'border-slate-200 bg-slate-50/50 text-slate-700 hover:border-slate-300'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                    institutionType === 'Madrasa'
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  <BookOpenCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold">
                    {tri('مدرسه', 'مدرسه', 'Madrasa')}
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {tri('دیني مدرسه، حفظ یا دارالعلوم', 'مدرسه دینی، حفظ یا دارالعلوم', 'Madrasa, Hifz or Darul Uloom')}
                  </div>
                </div>
                {institutionType === 'Madrasa' && (
                  <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
                )}
              </button>
            </div>
          </div>

          {/* Core Identity Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <Field
                label={
                  institutionType === 'Madrasa'
                    ? tri('د مدرسې نوم', 'نام مدرسه', 'Madrasa Name')
                    : tri('د مکتب / ښوونځي نوم', 'نام مکتب', 'School Name')
                }
                required
              >
                {(id) => (
                  <input
                    id={id}
                    data-testid="onboarding-name-input"
                    className={inputClassName}
                    placeholder={
                      institutionType === 'Madrasa'
                        ? tri('د بېلګې په توګه: دارالعلوم ابوحنیفه', 'مثلاً: دارالعلوم ابوحنیفه', 'e.g. Abu Hanifa Madrasa')
                        : tri('د بېلګې په توګه: خوشحال خان لېسه', 'مثلاً: لیسه خوشحال خان', 'e.g. Khushal Khan High School')
                    }
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                )}
              </Field>
            </div>

            <Field label={tri('رسمي کوډ', 'کود رسمی', 'Code')} required>
              {(id) => (
                <input
                  id={id}
                  data-testid="onboarding-code-input"
                  className={inputClassName}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  required
                />
              )}
            </Field>

            <Field label={tri('تعلیمي سطحه', 'سطح تعلیمی', 'Education Level')}>
              {(id) => (
                <select
                  id={id}
                  data-testid="onboarding-level-select"
                  className={selectClassName}
                  value={levelType}
                  onChange={(e) => setLevelType(e.target.value as School['LevelType'])}
                >
                  {institutionType === 'School' ? (
                    <>
                      <option value="Primary">{tri('لومړنۍ (ابتدائیه)', 'ابتدائیه', 'Primary')}</option>
                      <option value="Secondary">{tri('منځنۍ (متوسطه)', 'متوسطه', 'Secondary')}</option>
                      <option value="HighSchool">{tri('عالي لېسه', 'لیسه عالی', 'High School')}</option>
                    </>
                  ) : (
                    <>
                      <option value="Madrasa">{tri('دیني مدرسه', 'مدرسه دینی', 'Madrasa')}</option>
                      <option value="DarulUloom">{tri('دارالعلوم', 'دارالعلوم', 'Darul Uloom')}</option>
                    </>
                  )}
                </select>
              )}
            </Field>

            <Field label={tri('د زده کوونکو ډول', 'نوعیت جنسیت', 'Student Gender')}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={genderType}
                  onChange={(e) => setGenderType(e.target.value as School['GenderType'])}
                >
                  <option value="Boys">{tri('هلکان', 'پسرانه', 'Boys')}</option>
                  <option value="Girls">{tri('نجونې', 'دخترانه', 'Girls')}</option>
                  <option value="Mixed">{tri('ګډ', 'مختلط', 'Mixed')}</option>
                </select>
              )}
            </Field>

            <Field label={tri('ملکیت ډول', 'نوع مالکیت', 'Ownership')}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={ownershipType}
                  onChange={(e) => setOwnershipType(e.target.value as School['OwnershipType'])}
                >
                  <option value="Public">{tri('دولتي / رسمي', 'دولتی / رسمی', 'Public')}</option>
                  <option value="Private">{tri('خصوصي', 'خصوصی', 'Private')}</option>
                  <option value="Community">{tri('ولسي', 'مردمی', 'Community')}</option>
                  <option value="Waqf">{tri('وقف', 'وقف', 'Waqf')}</option>
                </select>
              )}
            </Field>

            <Field label={t.common.province}>
              {(id) => (
                <input
                  id={id}
                  data-testid="onboarding-province-input"
                  className={inputClassName}
                  placeholder={tri('ولایت', 'ولایت', 'Province')}
                  value={province}
                  onChange={(e) => setProvince(e.target.value)}
                />
              )}
            </Field>

            <Field label={t.common.district}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  placeholder={tri('ولسوالی / ناحیه', 'ولسوالی / ناحیه', 'District')}
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                />
              )}
            </Field>

            <Field label={tri('تاسیس کال', 'سال تاسیس', 'Establishment Year')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  className={inputClassName}
                  value={establishmentYear}
                  onChange={(e) => setEstablishmentYear(Number(e.target.value))}
                />
              )}
            </Field>

            <div className="sm:col-span-2 lg:col-span-3">
              <Field label={t.common.address}>
                {(id) => (
                  <input
                    id={id}
                    className={inputClassName}
                    placeholder={tri('بشپړ آدرس', 'آدرس مکمل', 'Full Address')}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                )}
              </Field>
            </div>
          </div>

          {/* Academic Year & Admin Setup */}
          <div className="border-t border-slate-100 pt-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field label={tri('فعال تعلیمي کال', 'سال تعلیمی فعال', 'Initial Academic Year')} required>
              {(id) => (
                <input
                  id={id}
                  data-testid="onboarding-year-input"
                  className={inputClassName}
                  value={academicYearName}
                  onChange={(e) => setAcademicYearName(e.target.value)}
                  required
                />
              )}
            </Field>
            <Field label={tri('د کال پیل نېټه', 'تاریخ شروع سال', 'Year Start Date')}>
              {(id) => (
                <ShamsiDateInput
                  id={id}
                  value={yearStartDate}
                  onChange={setYearStartDate}
                />
              )}
            </Field>
            <Field label={tri('د کال پای نېټه', 'تاریخ ختم سال', 'Year End Date')}>
              {(id) => (
                <ShamsiDateInput
                  id={id}
                  value={yearEndDate}
                  onChange={setYearEndDate}
                />
              )}
            </Field>
          </div>

          {/* Optional Referral Code */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
              <Gift className="w-4 h-4 text-teal-700" />
              <span>
                {tri(
                  'د بلنې / ریفرل کوډ (اختیاري)',
                  'کود دعوت / ریفرل (اختیاری)',
                  'Referral / Invitation Code (Optional)',
                )}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                dir={referredByCode.trim() ? 'ltr' : dir}
                data-testid="onboarding-referral-input"
                className={`${inputClassName} ${referredByCode.trim() ? 'font-mono-num' : ''} flex-1 min-w-[200px]`}
                placeholder={tri(
                  'که بل ښوونځي درته بلنه درکړې وي، کوډ یې ولیکئ (اختیاري)',
                  'در صورت معرفی از طرف مکتب دیگر کود را وارد کنید (اختیاری)',
                  'Optional: enter referral code from inviting school',
                )}
                value={referredByCode}
                readOnly={isReferralLockedByLicense}
                onChange={(e) => {
                  setReferredByCode(e.target.value);
                  setVerifiedReferral(null);
                  setReferralLookupMsg('');
                }}
              />
              {!isReferralLockedByLicense && referredByCode.trim() && (
                <button
                  type="button"
                  disabled={checkingReferral}
                  onClick={() => void handleCheckReferral()}
                  className="rounded-lg border border-teal-200 bg-white px-3 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-60 cursor-pointer"
                >
                  {checkingReferral ? t.loading : tri('کوډ چک کول', 'بررسی کود', 'Verify Code')}
                </button>
              )}
            </div>
            {isReferralLockedByLicense ? (
              <p className="text-[11px] font-medium text-emerald-800">
                {tri(
                  `دا ښوونځی د ریفرل کوډ (${activationCert?.referredByCode}) په اساس له تخفیف سره ثبت شوی دی.`,
                  `این مکتب با کود ریفرل (${activationCert?.referredByCode}) و تخفیف ثبت شده است.`,
                  `Registered with verified referral code (${activationCert?.referredByCode}).`,
                )}
              </p>
            ) : verifiedReferral ? (
              <p className="text-[11px] font-medium text-emerald-800">
                {tri(
                  `تایید شو: د «${verifiedReferral.schoolName}» (${verifiedReferral.province}) له لارې بلنه.`,
                  `تایید شد: معرفی توسط «${verifiedReferral.schoolName}» (${verifiedReferral.province}).`,
                  `Verified: Referred by ${verifiedReferral.schoolName} (${verifiedReferral.province}).`,
                )}
              </p>
            ) : referralLookupMsg ? (
              <p className="text-[11px] text-amber-800">{referralLookupMsg}</p>
            ) : (
              <p className="text-[11px] text-slate-500">
                {tri(
                  'دا برخه اختیاري ده — که ریفرل کوډ ونلرئ تش یې پرېږدئ.',
                  'این بخش اختیاری است — اگر کود ندارید خالی بگذارید.',
                  'Optional — leave blank if signing up directly without a referral.',
                )}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end pt-2">
            <button
              type="submit"
              data-testid="onboarding-submit-btn"
              className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-6 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 transition-colors cursor-pointer shadow-xs"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {tri(
                  'ثبت او د اکاونټ جوړولو ته تلل',
                  'ثبت و رفتن به ساخت اکانت',
                  'Save School & Continue to Account Setup',
                )}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

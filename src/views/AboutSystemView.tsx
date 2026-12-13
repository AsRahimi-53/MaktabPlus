import React, { useState } from 'react';
import {
  Building2,
  Check,
  Code2,
  Copy,
  ExternalLink,
  Mail,
  MessageCircle,
  RefreshCw,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { useDatabase } from '../context/DatabaseContext';
import { useI18n } from '../context/I18nContext';
import { usePwaUpdate, type ManualUpdateCheckResult } from '../context/PwaUpdateContext';
import { BrandLogo } from '../components/common/BrandLogo';
import { SchoolReferralCard } from '../components/common/SchoolReferralCard';
import { DEVELOPER_CONTACT } from '../logic/licensing';

export const AboutSystemView: React.FC = () => {
  const { db } = useDatabase();
  const { t, tri } = useI18n();
  const { buildLabel, isChecking, updateAvailable, checkForUpdates, applyUpdate } = usePwaUpdate();
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [checkFeedback, setCheckFeedback] = useState<ManualUpdateCheckResult | null>(null);

  const school = db?.schools[0];

  const handleManualUpdateCheck = async () => {
    const result = await checkForUpdates(true);
    setCheckFeedback(result);
  };

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(key);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const contactRows = [
    {
      key: 'developer',
      icon: Code2,
      label: tri('جوړونکی', 'سازنده / توسعه\u200cدهنده', 'Developer'),
      value: DEVELOPER_CONTACT.developerName,
      dir: 'ltr' as const,
      href: undefined as string | undefined,
      actionLabel: undefined as string | undefined,
    },
    {
      key: 'telegram',
      icon: Send,
      label: tri('ټلیګرام چینل', 'کانال تلگرام', 'Telegram Channel'),
      value: DEVELOPER_CONTACT.telegramUrl,
      dir: 'ltr' as const,
      href: DEVELOPER_CONTACT.telegramUrl,
      actionLabel: tri('چینل پرانیستل', 'باز کردن کانال', 'Open Channel'),
    },
    {
      key: 'whatsapp',
      icon: MessageCircle,
      label: tri('د واټساپ شمېره', 'شماره واتساپ', 'WhatsApp'),
      value: DEVELOPER_CONTACT.whatsappDisplay,
      dir: 'ltr' as const,
      href: DEVELOPER_CONTACT.whatsappUrl,
      actionLabel: tri('واټساپ اړیکه', 'پیام در واتساپ', 'Message on WhatsApp'),
    },
    {
      key: 'email',
      icon: Mail,
      label: tri('رسمي ایمیل', 'ایمیل رسمی', 'Official Email'),
      value: DEVELOPER_CONTACT.email,
      dir: 'ltr' as const,
      href: `mailto:${DEVELOPER_CONTACT.email}`,
      actionLabel: tri('ایمیل استول', 'ارسال ایمیل', 'Send Email'),
    },
  ];

  return (
    <div data-testid="about-system-view" className="space-y-6 max-w-4xl">
      {/* Header Summary */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="rounded-xl bg-white border border-slate-200/90 p-1.5 shadow-2xs shrink-0">
              <BrandLogo size={54} variant="full" title={t.appName} />
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-slate-900">
                {t.modules.about}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                {t.appName} — {t.appSubtitle}
              </p>
              {school && (
                <div className="pt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <Building2 className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                  <span className="font-medium text-slate-700">{school.Name}</span>
                  {(school.Province || school.District) && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {[school.Province, school.District].filter(Boolean).join('، ')}
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500">
            <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" />
            <span>{tri('رسمي جواز لرونکې نسخه', 'نسخه رسمی دارای جواز', 'Licensed Edition')}</span>
          </div>
        </div>
      </section>

      {/* Auto-Update & Build Version */}
      <section
        data-testid="about-pwa-update-section"
        className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm sm:text-base font-bold text-slate-900">
              {tri(
                'اتومات اپډېټ او د سیسټم نسخه',
                'به‌روزرسانی خودکار و نسخه سیستم',
                'Automatic Updates & Build Version',
              )}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              {tri(
                'کله چې نوی ورژن خپور شي، نصب شوی اپلیکېشن له انټرنېټ سره له وصلېدو سره سم پرته له حذف او بیا نصبولو په اتومات ډول اپډېټ کېږي.',
                'هنگام انتشار نسخه جدید، اپلیکیشن نصب‌شده پس از اتصال به انترنت بدون نیاز به حذف و نصب مجدد به‌طور خودکار به‌روزرسانی می‌شود.',
                'Installed apps automatically pull newly published releases online without uninstalling or losing local records.',
              )}
            </p>
            <div className="pt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{tri('فعلي نسخه:', 'نسخه فعلی:', 'Current build:')}</span>
              <span
                dir="ltr"
                data-testid="about-build-label"
                className="font-mono-num font-semibold text-slate-800"
              >
                {buildLabel}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {updateAvailable ? (
              <button
                type="button"
                data-testid="about-apply-update-btn"
                onClick={applyUpdate}
                className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{tri('نوی اپډېټ پلي کول', 'اعمال به‌روزرسانی جدید', 'Apply Update Now')}</span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="check-pwa-update-btn"
                onClick={handleManualUpdateCheck}
                disabled={isChecking}
                className="inline-flex items-center gap-2 rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-900 hover:bg-teal-100 disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`} />
                <span>
                  {isChecking
                    ? tri('چک روان دی...', 'در حال بررسی...', 'Checking...')
                    : tri('د نوي اپډېټ چک کول', 'بررسی نسخه جدید', 'Check for Updates')}
                </span>
              </button>
            )}
          </div>
        </div>

        {checkFeedback && (
          <div
            role="status"
            data-testid="about-update-feedback"
            className={`rounded-lg border px-3 py-2 text-xs ${
              checkFeedback === 'offline'
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : checkFeedback === 'updateFound'
                  ? 'border-teal-200 bg-teal-50 text-teal-900'
                  : 'border-slate-200 bg-slate-50 text-slate-700'
            }`}
          >
            {checkFeedback === 'upToDate' &&
              tri(
                'ستاسو سیسټم همدا اوس په وروستي ورژن باندې دی.',
                'سیستم شما هم‌اکنون به آخرین نسخه به‌روز است.',
                'Your app is already on the latest version.',
              )}
            {checkFeedback === 'updateFound' &&
              tri(
                'نوی ورژن وموندل شو — ډاونلوډ او نصب یې روان دی.',
                'نسخه جدید یافت شد — در حال دریافت و اعمال است.',
                'A new update was found and is being applied.',
              )}
            {checkFeedback === 'offline' &&
              tri(
                'تاسو اوس آفلاین یاست؛ له انټرنېټ سره له وصلېدو سره به اپډېټ په اتومات ډول وڅېړل شي.',
                'شما فعلاً آفلاین هستید؛ پس از اتصال به انترنت به‌روزرسانی خودکار بررسی می‌شود.',
                'You are currently offline. Updates will be checked automatically when online.',
              )}
            {(checkFeedback === 'unsupported' || checkFeedback === 'error') &&
              tri(
                'په دې براوزر حالت کې مستقیم اپډېټ چک ممکن نه شو.',
                'بررسی مستقیم به‌روزرسانی در این حالت مرورگر ممکن نشد.',
                'Direct update check is unavailable in this browser context.',
              )}
          </div>
        )}
      </section>

      {/* School Referral Program */}
      <SchoolReferralCard />

      {/* Developer & Official Contact Details */}
      <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-100 px-6 py-4">
          <h3 className="text-sm sm:text-base font-bold text-slate-900">
            {tri(
              'د سيستم د جوړونکي او رسمي اړیکې معلومات',
              'معلومات سازنده سیستم و راه‌های تماس رسمی',
              'Developer & Official Support Contact',
            )}
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            {tri(
              'د تخنیکي ملاتړ، نوي جواز اخیستلو او مشورې لپاره له لاندې رسمي پتو سره اړیکه ونیسئ.',
              'برای پشتیبانی فنی، دریافت جواز جدید و راهنمایی از راه‌های رسمی زیر تماس بگیرید.',
              'Reach out via the official channels below for technical support, licensing, and updates.',
            )}
          </p>
        </div>

        <dl className="divide-y divide-slate-100">
          {contactRows.map((row) => {
            const Icon = row.icon;
            const isCopied = copiedField === row.key;
            return (
              <div
                key={row.key}
                className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/60"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg border border-slate-200 bg-slate-50 text-teal-800 flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs font-medium text-slate-500">{row.label}</dt>
                    <dd
                      dir={row.dir}
                      className="text-sm font-bold text-slate-900 font-mono-num truncate"
                    >
                      {row.value}
                    </dd>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopy(row.key, row.value)}
                    aria-label={`${tri('کاپي', 'کاپی', 'Copy')} ${row.label}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    {isCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                        <span className="text-emerald-800">{tri('کاپي شو', 'کاپی شد', 'Copied')}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>{tri('کاپي', 'کاپی', 'Copy')}</span>
                      </>
                    )}
                  </button>

                  {row.href && row.actionLabel && (
                    <a
                      href={row.href}
                      target={row.href.startsWith('http') ? '_blank' : undefined}
                      rel={row.href.startsWith('http') ? 'noopener noreferrer' : undefined}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                    >
                      <span>{row.actionLabel}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </dl>
      </section>

      {/* System Capabilities Summary */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
        <h3 className="text-sm sm:text-base font-bold text-slate-900">
          {tri('د سيستم لنډه پېژندنه', 'معرفی کوتاه سیستم', 'System Overview')}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 text-xs text-slate-600 leading-relaxed pt-1">
          <div>
            <span className="font-semibold text-slate-800">
              {tri('آفلاین او چټک فعالیت:', 'کارکرد آفلاین و سریع:', 'Offline-First Operation:')}
            </span>{' '}
            {tri(
              'له فعالولو وروسته ټول علمي، مالي، کتابتون، ګدام او حاضري چارې پرته له انټرنېټ کار کوي.',
              'پس از فعال‌سازی تمام امور علمی، مالی، کتابخانه، تحویلخانه و حاضری بدون انترنت کار می‌کند.',
              'All academic, financial, library, inventory, and attendance records work offline after activation.',
            )}
          </div>
          <div>
            <span className="font-semibold text-slate-800">
              {tri('هجري لمریز کال او درې ژبې:', 'تقویم هجری شمسی و سه‌زبانه:', 'Solar Hijri & Multilingual:')}
            </span>{' '}
            {tri(
              'د افغانستان د رسمي تعلیمي نظام مطابق په پښتو، دري او انګلیسي ژبو بشپړ ملاتړ لري.',
              'مطابق تقویم تعلیمی افغانستان با پشتیبانی کامل از زبان‌های پشتو، دری و انگلیسی.',
              'Designed for the Afghan academic calendar with full Pashto, Dari, and English support.',
            )}
          </div>
        </div>
      </section>
    </div>
  );
};

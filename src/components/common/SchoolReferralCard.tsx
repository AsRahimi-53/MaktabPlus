import React, { useEffect, useState } from 'react';
import { Check, Copy, Gift, Share2, Users, Wallet } from 'lucide-react';
import { useDatabase } from '../../context/DatabaseContext';
import { useI18n } from '../../context/I18nContext';
import { useOnlineStatus } from '../../hooks/usePWAInstall';
import { lookupReferralCodeOnline } from '../../firebase/client';
import { deriveDeterministicReferralCode, MAX_REFERRALS_PER_SCHOOL } from '../../logic/referral';
import type { ReferralCodeRecord } from '../../types/schema';

export const SchoolReferralCard: React.FC = () => {
  const { db, activationCert } = useDatabase();
  const { tri } = useI18n();
  const isOnline = useOnlineStatus();

  const [referralStats, setReferralStats] = useState<ReferralCodeRecord | null>(null);
  const [copiedKey, setCopiedKey] = useState<'code' | 'invite' | null>(null);

  const ownReferralCode = activationCert
    ? activationCert.referralCode ||
      deriveDeterministicReferralCode(activationCert.licenseId, activationCert.province)
    : '';

  const schoolName = activationCert?.schoolName || db?.schools[0]?.Name || '';
  const referredBySetting =
    activationCert?.referredByCode ||
    db?.systemSettings.find((s) => s.Key === 'SchoolReferredByCode')?.Value ||
    '';

  useEffect(() => {
    let active = true;
    if (!ownReferralCode || !isOnline) {
      return () => {
        active = false;
      };
    }
    void lookupReferralCodeOnline(ownReferralCode).then((res) => {
      if (!active) return;
      if (res.referral) {
        setReferralStats(res.referral);
      }
    });
    return () => {
      active = false;
    };
  }, [ownReferralCode, isOnline]);

  if (!activationCert || !ownReferralCode) return null;

  const invitedCount = referralStats?.invitedCount ?? 0;
  const totalEarned = referralStats?.totalEarnedDiscount ?? 0;
  const settledDiscount = referralStats?.settledDiscount ?? 0;
  const pendingDiscount = Math.max(0, totalEarned - settledDiscount);

  const handleCopy = async (kind: 'code' | 'invite', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(kind);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // ignore restricted clipboard environments
    }
  };

  const invitationText = [
    tri(
      `السلام علیکم! موږ د «${schoolName}» د چارو د تنظیم لپاره د مکتب او مدرسې عصري مدیریتي سیسټم کاروو.`,
      `سلام! ما برای مدیریت امور «${schoolName}» از سیستم مدیریت مکتب و مدرسه استفاده می‌کنیم.`,
      `Hello! We use this School & Madrasa Management System for ${schoolName}.`,
    ),
    tri(
      `که تاسو هم خپل ښوونځی یا مدرسه ثبتوئ، د بلنې (ریفرل) دا کوډ ولیکئ ترڅو پر فیس تخفیف ترلاسه کړئ:`,
      `اگر شما نیز مکتب یا مدرسه خود را ثبت می‌کنید، این کود دعوت (ریفرل) را وارد نمایید تا تخفیف بگیرید:`,
      `Enter this Referral Code during registration to receive a fee discount:`,
    ),
    `Referral Code: ${ownReferralCode}`,
  ].join('\n');

  return (
    <section
      data-testid="school-referral-card"
      className="rounded-2xl border border-teal-200 bg-white overflow-hidden"
    >
      <div className="border-b border-teal-100 bg-teal-50/70 px-6 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-800 text-white flex items-center justify-center shrink-0">
            <Gift className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900">
              {tri(
                'د بلنې (ریفرل) کوډ او د فیس تخفیف پروګرام',
                'کود دعوت (ریفرل) و برنامه تخفیف فیس',
                'School Referral Code & Fee Discount Program',
              )}
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              {tri(
                'نور ښوونځي د خپل ریفرل کوډ له لارې راوبولئ: نوی ښوونځی تخفیف ترلاسه کوي او تاسو ته هم د فیس تخفیف / امتیاز جمع کېږي.',
                'مکاتب دیگر را با کود خود دعوت کنید: مکتب جدید تخفیف می‌گیرد و برای شما نیز امتیاز تخفیف فیس ثبت می‌شود.',
                'Invite other schools with your code: the new school gets a registration discount and your school earns fee discount credit.',
              )}
            </p>
          </div>
        </div>

        {referredBySetting && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-900">
            {tri('راوستل شوی په ریفرل:', 'معرفی‌شده با کود:', 'Referred By:')}{' '}
            <span dir="ltr" className="font-mono-num font-bold">
              {referredBySetting}
            </span>
            {activationCert.discountPercent && activationCert.discountPercent > 0
              ? ` (-${activationCert.discountPercent}%)`
              : ''}
          </div>
        )}
      </div>

      <div className="p-6 space-y-5">
        {/* Own Referral Code Box */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3.5">
          <div>
            <div className="text-[11px] font-medium text-slate-500">
              {tri('ستاسو د ښوونځي ځانګړی ریفرل کوډ', 'کود ریفرل اختصاصی مکتب شما', 'Your School Referral Code')}
            </div>
            <div
              dir="ltr"
              data-testid="school-own-referral-code"
              className="text-lg font-bold tracking-wider text-teal-900 font-mono-num mt-0.5"
            >
              {ownReferralCode}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="copy-own-referral-code-btn"
              onClick={() => handleCopy('code', ownReferralCode)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              {copiedKey === 'code' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                  <span className="text-emerald-800">{tri('کاپي شو', 'کاپی شد', 'Copied')}</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-teal-700" />
                  <span>{tri('کوډ کاپي کول', 'کاپی کود', 'Copy Code')}</span>
                </>
              )}
            </button>

            <button
              type="button"
              data-testid="copy-referral-invite-msg-btn"
              onClick={() => handleCopy('invite', invitationText)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
            >
              {copiedKey === 'invite' ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>{tri('د بلنې پیغام کاپي شو', 'پیام دعوت کاپی شد', 'Invite Copied')}</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5" />
                  <span>{tri('د بلنې پیغام کاپي', 'کاپی پیام دعوت', 'Copy Invite Message')}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Live Referral Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-200 p-3.5 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-teal-50 text-teal-800 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[11px] text-slate-500">
                {tri('راوستل شوي ښوونځي (حد: ۵)', 'مکاتب دعوت‌شده (سقف: ۵)', 'Invited Schools (Max 5)')}
              </div>
              <div
                data-testid="school-referral-quota"
                className="text-base font-bold text-slate-900 font-mono-num"
              >
                {invitedCount} / {MAX_REFERRALS_PER_SCHOOL}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                {invitedCount >= MAX_REFERRALS_PER_SCHOOL
                  ? tri('د ۵ ښوونځیو حد بشپړ شوی', 'سقف ۵ مکتب تکمیل شد', 'Limit reached')
                  : tri(
                      `پاتې سهمیه: ${MAX_REFERRALS_PER_SCHOOL - invitedCount}`,
                      `سهمیه باقی: ${MAX_REFERRALS_PER_SCHOOL - invitedCount}`,
                      `${MAX_REFERRALS_PER_SCHOOL - invitedCount} remaining`,
                    )}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 p-3.5 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-800 flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[11px] text-slate-500">
                {tri('ټول ترلاسه شوی د فیس تخفیف', 'مجموع امتیاز تخفیف فیس', 'Total Earned Discount')}
              </div>
              <div className="text-base font-bold text-emerald-800 font-mono-num">
                {totalEarned.toLocaleString()} AFN
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 p-3.5 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-800 flex items-center justify-center shrink-0">
              <Gift className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[11px] text-slate-500">
                {tri('پاتې / تصفیه شوی تخفیف', 'امتیاز باقی / تسویه‌شده', 'Pending / Settled')}
              </div>
              <div className="text-xs font-bold text-slate-800 font-mono-num mt-0.5">
                {pendingDiscount.toLocaleString()} / {settledDiscount.toLocaleString()} AFN
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

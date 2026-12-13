import React from 'react';
import { BookOpenCheck, GraduationCap, Phone, ShieldCheck } from 'lucide-react';
import { useI18n } from '../../context/I18nContext';
import {
  ID_CARD_THEMES,
  type IdCardTemplateOptions,
  type StudentIdCardRecord,
} from '../../logic/idCard';
import { QrCodeSvg } from './QrCodeSvg';

interface StudentIdCardFaceProps {
  card: StudentIdCardRecord;
  options: IdCardTemplateOptions;
  side: 'front' | 'back';
  physicalSize?: boolean;
}

export const StudentIdCardFace: React.FC<StudentIdCardFaceProps> = ({
  card,
  options,
  side,
  physicalSize = false,
}) => {
  const { dir, tri } = useI18n();
  const palette = ID_CARD_THEMES[options.theme];
  const isPortrait = options.orientation === 'portrait';

  const dimensionsStyle: React.CSSProperties = physicalSize
    ? isPortrait
      ? { width: '53.98mm', height: '85.6mm' }
      : { width: '85.6mm', height: '53.98mm' }
    : isPortrait
      ? { width: '246px', height: '390px' }
      : { width: '332px', height: '210px' };

  const cardSubtitle = tri(
    card.institutionType === 'Madrasa' ? 'د طالب العلم هویت کارت' : 'د زده کوونکي هویت کارت',
    card.institutionType === 'Madrasa' ? 'کارت هویت طالب العلم' : 'کارت هویت شاگرد',
    'STUDENT IDENTITY CARD',
  );

  const initials = `${card.firstName.trim().charAt(0) || ''}${card.fatherName.trim().charAt(0) || ''}`.trim() || 'S';

  if (side === 'back') {
    return (
      <div
        dir={dir}
        data-idcard-face="true"
        style={{
          ...dimensionsStyle,
          borderColor: palette.borderHex,
        }}
        className="relative overflow-hidden rounded-xl border bg-white text-slate-900 flex flex-col justify-between select-none shrink-0"
      >
        {/* Top stripe */}
        <div
          style={{
            background: `linear-gradient(135deg, ${palette.primaryDarkHex}, ${palette.primaryHex})`,
          }}
          className="px-3 py-2 text-white flex items-center justify-between gap-2"
        >
          <span className="text-[10px] font-bold truncate">{card.schoolName}</span>
          <span className="text-[9px] font-mono-num opacity-90 shrink-0">{card.schoolCode}</span>
        </div>

        {/* Body */}
        <div className={`flex-1 px-3 py-2.5 flex ${isPortrait ? 'flex-col justify-between gap-2' : 'flex-col justify-between gap-1.5'}`}>
          <div className="space-y-1">
            <div className="text-[9px] font-bold text-slate-700">
              {tri('د کارت کارونې لارښوونه', 'رهنمای استفاده از کارت', 'Card Policy & Verification')}
            </div>
            <p className="text-[8.5px] leading-relaxed text-slate-600 line-clamp-3">
              {options.backNotice.trim() ||
                tri(
                  'دا کارت د یاد تعلیمي مرکز رسمي ملکیت دی. زده کوونکی مکلف دی چې په ښوونځي کې یې له ځان سره ولري. د موندلو پر مهال یې لاندې پتې یا شمېرې ته وسپارئ.',
                  'این کارت ملکیت رسمی مرکز تعلیمی است. در صورت یافتن لطفاً به اداره یا شماره تماس زیر تحویل دهید.',
                  'This card remains property of the institution. Present upon entry. If found, please return to the school administration.',
                )}
            </p>
          </div>

          <div
            className={`flex items-center ${isPortrait ? 'flex-col items-stretch gap-2' : 'justify-between gap-2'} border-t border-slate-100 pt-2`}
          >
            <div className="space-y-1 text-[8.5px] text-slate-700 min-w-0 flex-1">
              <div className="flex items-center gap-1 font-medium">
                <Phone className="w-2.5 h-2.5 shrink-0" style={{ color: palette.primaryHex }} />
                <span className="truncate font-mono-num">
                  {options.schoolPhone.trim() || card.emergencyPhone || '—'}
                </span>
              </div>
              {card.schoolLocation && (
                <div className="text-slate-500 truncate">{card.schoolLocation}</div>
              )}
              <div className="pt-2 border-t border-dashed border-slate-300 text-[8px] text-slate-500">
                {tri('د مدیر مهر او لاسلیک', 'امضا و مهر مدیر', 'Principal Signature & Seal')}
              </div>
            </div>

            {options.showQrCode && (
              <div
                className="rounded-lg border p-1 bg-white shrink-0 self-center"
                style={{ borderColor: palette.borderHex }}
              >
                <QrCodeSvg
                  value={card.qrPayload}
                  size={isPortrait ? (physicalSize ? 82 : 80) : physicalSize ? 64 : 62}
                  fgColor="#000000"
                />
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div
          style={{ backgroundColor: palette.tintBgHex, borderTopColor: palette.borderHex }}
          className="border-t px-3 py-1 flex items-center justify-between text-[8px] text-slate-600"
        >
          <span className="font-mono-num">{card.studentCode}</span>
          <span className="font-mono-num">
            {tri('اعتبار', 'اعتبار', 'Valid')}: {card.expiryDate}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      dir={dir}
      data-idcard-face="true"
      style={{
        ...dimensionsStyle,
        borderColor: palette.borderHex,
      }}
      className="relative overflow-hidden rounded-xl border bg-white text-slate-900 flex flex-col justify-between select-none shrink-0"
    >
      {/* Card Header */}
      <div
        style={{
          background: `linear-gradient(135deg, ${palette.primaryDarkHex}, ${palette.primaryHex})`,
        }}
        className={`text-white ${isPortrait ? 'px-3 py-2.5' : 'px-3.5 py-2'} flex items-center justify-between gap-2`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
            {card.institutionType === 'Madrasa' ? (
              <BookOpenCheck className="w-4 h-4 text-white" />
            ) : (
              <GraduationCap className="w-4 h-4 text-white" />
            )}
          </div>
          <div className="min-w-0">
            <div className={`${isPortrait ? 'text-[9.5px] line-clamp-2' : 'text-[10.5px] truncate'} font-bold leading-tight`}>
              {card.schoolName}
            </div>
            <div className="text-[8px] text-white/85 truncate">
              {options.schoolMotto.trim() || cardSubtitle}
            </div>
          </div>
        </div>
        <div className="text-end shrink-0">
          <div className="text-[8px] text-white/80">{tri('تعلیمي کال', 'سال', 'Year')}</div>
          <div className="text-[9.5px] font-bold font-mono-num leading-tight">{card.academicYearName}</div>
        </div>
      </div>

      {/* Main Content */}
      {isPortrait ? (
        <div className="flex-1 px-3 py-2.5 flex flex-col items-center justify-between text-center gap-2">
          <div className="text-[9px] font-bold tracking-wide" style={{ color: palette.primaryHex }}>
            {cardSubtitle}
          </div>

          <div
            style={{ borderColor: palette.primaryHex }}
            className="w-20 h-24 rounded-lg border-2 overflow-hidden bg-slate-100 flex items-center justify-center shrink-0"
          >
            {card.photoPath ? (
              <img
                src={card.photoPath}
                alt={`${card.firstName} ${card.fatherName}`}
                className="w-full h-full object-cover"
              />
            ) : (
              <span
                style={{ color: palette.primaryHex }}
                className="text-xl font-bold"
              >
                {initials}
              </span>
            )}
          </div>

          <div className="w-full space-y-1">
            <div className="text-xs font-bold text-slate-900 truncate">{card.firstName}</div>
            {options.showFatherName && (
              <div className="text-[10px] text-slate-600 truncate">
                {tri('د پلار نوم', 'فرزند', 'S/O')}: {card.fatherName || '—'}
              </div>
            )}
          </div>

          <dl className="w-full rounded-lg border border-slate-200/80 bg-slate-50/70 px-2.5 py-1.5 text-[9px] space-y-1 text-start">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-500">{tri('اساس / کوډ', 'کود شاگرد', 'ID No.')}</dt>
              <dd className="font-mono-num font-bold text-slate-900">{card.studentCode}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-500">{tri('ټولګی', 'صنف', 'Class')}</dt>
              <dd className="font-semibold text-slate-900 truncate">{card.classLabel}</dd>
            </div>
            {options.showPhone && (
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">{tri('اړیکه', 'تماس', 'Phone')}</dt>
                <dd className="font-mono-num text-slate-800">{card.emergencyPhone}</dd>
              </div>
            )}
            {options.showBirthDate && card.birthDate && (
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">{tri('زېږون', 'تولد', 'DOB')}</dt>
                <dd className="font-mono-num text-slate-800">{card.birthDate}</dd>
              </div>
            )}
          </dl>

          {options.showQrCode && (
            <div className="flex items-center justify-between w-full gap-2 pt-0.5">
              <div className="text-start text-[8px] text-slate-500 space-y-0.5">
                <div className="inline-flex items-center gap-1 font-medium text-slate-700">
                  <ShieldCheck className="w-3 h-3" style={{ color: palette.primaryHex }} />
                  <span>{tri('تایید شوی', 'تاییدشده', 'Verified ID')}</span>
                </div>
                <div className="font-mono-num">{card.schoolCode}</div>
              </div>
              <div
                className="rounded border p-0.5 bg-white shrink-0"
                style={{ borderColor: palette.borderHex }}
              >
                <QrCodeSvg value={card.qrPayload} size={physicalSize ? 56 : 54} fgColor="#000000" />
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1 px-3.5 py-2.5 flex items-center gap-3 min-h-0">
          {/* Student Photo */}
          <div className="flex flex-col items-center gap-1.5 shrink-0">
            <div
              style={{ borderColor: palette.primaryHex }}
              className="w-[70px] h-[86px] rounded-lg border-2 overflow-hidden bg-slate-100 flex items-center justify-center"
            >
              {card.photoPath ? (
                <img
                  src={card.photoPath}
                  alt={`${card.firstName} ${card.fatherName}`}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span style={{ color: palette.primaryHex }} className="text-lg font-bold">
                  {initials}
                </span>
              )}
            </div>
            <div
              style={{ color: palette.primaryHex }}
              className="text-[8.5px] font-bold font-mono-num text-center"
            >
              {card.studentCode}
            </div>
          </div>

          {/* Fields */}
          <div className="flex-1 min-w-0 flex flex-col justify-between h-full py-0.5">
            <div className="space-y-0.5">
              <div className="text-[12px] font-bold text-slate-900 truncate">
                {card.firstName}
              </div>
              {options.showFatherName && (
                <div className="text-[9.5px] text-slate-600 truncate">
                  {tri('د پلار نوم', 'فرزند', 'Father')}: <span className="font-medium text-slate-800">{card.fatherName || '—'}</span>
                </div>
              )}
            </div>

            <dl className="space-y-1 text-[9px] my-1">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-0.5">
                <dt className="text-slate-500">{tri('ټولګی', 'صنف', 'Class')}</dt>
                <dd className="font-semibold text-slate-900 truncate">{card.classLabel}</dd>
              </div>
              {options.showPhone && (
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-0.5">
                  <dt className="text-slate-500">{tri('اړیکه', 'تماس', 'Phone')}</dt>
                  <dd className="font-mono-num text-slate-800">{card.emergencyPhone}</dd>
                </div>
              )}
              {options.showBirthDate && card.birthDate && (
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-0.5">
                  <dt className="text-slate-500">{tri('زېږون نېټه', 'تاریخ تولد', 'Birth Date')}</dt>
                  <dd className="font-mono-num text-slate-800">{card.birthDate}</dd>
                </div>
              )}
            </dl>
          </div>

          {/* QR Code */}
          {options.showQrCode && (
            <div className="flex flex-col items-center justify-end h-full shrink-0 pb-0.5">
              <div
                className="rounded-lg border p-1 bg-white"
                style={{ borderColor: palette.borderHex }}
              >
                <QrCodeSvg value={card.qrPayload} size={physicalSize ? 64 : 62} fgColor="#000000" />
              </div>
              <span className="text-[7.5px] text-slate-500 mt-1 font-mono-num">QR ID</span>
            </div>
          )}
        </div>
      )}

      {/* Footer Strip */}
      <div
        style={{ backgroundColor: palette.tintBgHex, borderTopColor: palette.borderHex }}
        className="border-t px-3 py-1 flex items-center justify-between gap-2 text-[8px] text-slate-600"
      >
        <span className="font-mono-num">
          {tri('صدور', 'صدور', 'Issued')}: {card.issueDate}
        </span>
        <span className="font-mono-num font-semibold" style={{ color: palette.primaryDarkHex }}>
          {tri('پای', 'اعتبار', 'Exp')}: {card.expiryDate}
        </span>
      </div>
    </div>
  );
};

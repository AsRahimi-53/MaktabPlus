import React, { useId, useRef, useState } from 'react';
import { Camera, Trash2, Upload } from 'lucide-react';
import { useI18n } from '../../context/I18nContext';
import {
  estimateDataUrlBytes,
  formatKilobytes,
  isRenderablePhotoSrc,
  PHOTO_MAX_DIMENSION,
  resizeImageFileToDataUrl,
  validatePhotoFile,
} from '../../utils/photo';

interface PhotoUploadFieldProps {
  value: string;
  onChange: (dataUrl: string) => void;
  previewName?: string;
}

export const PhotoUploadField: React.FC<PhotoUploadFieldProps> = ({
  value,
  onChange,
  previewName,
}) => {
  const { tri } = useI18n();
  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const hasPhoto = isRenderablePhotoSrc(value);
  const compressedBytes = hasPhoto && value.startsWith('data:image/') ? estimateDataUrlBytes(value) : 0;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');

    const check = validatePhotoFile({ type: file.type, size: file.size });
    if (!check.valid) {
      setError(
        check.reason === 'too_large'
          ? tri(
              'د عکس حجم باید تر ۱۰ مګابایټ کم وي.',
              'حجم عکس باید کمتر از ۱۰ مگابایت باشد.',
              'Photo size must be under 10 MB.',
            )
          : tri(
              'مهرباني وکړئ یوازې انځور (JPG/PNG) انتخاب کړئ.',
              'لطفاً فقط فایل تصویر (JPG/PNG) انتخاب کنید.',
              'Please select a valid image file (JPG/PNG).',
            ),
      );
      return;
    }

    setBusy(true);
    try {
      const dataUrl = await resizeImageFileToDataUrl(file);
      onChange(dataUrl);
    } catch {
      setError(
        tri(
          'د عکس لوستل ناکام شول.',
          'خواندن تصویر ناموفق بود.',
          'Could not process image.',
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
      <div className="flex flex-wrap items-center gap-4">
        <div className="w-16 h-16 rounded-lg border border-slate-200 bg-white overflow-hidden flex items-center justify-center shrink-0">
          {hasPhoto ? (
            <img
              src={value}
              alt={previewName || tri('شخصي عکس', 'عکس پروفایل', 'Profile photo')}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <Camera className="w-6 h-6 text-slate-400" aria-hidden="true" />
          )}
        </div>

        <div className="flex-1 min-w-[200px] space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor={inputId} className="block text-xs font-semibold text-slate-800">
              {tri('شخصي عکس', 'عکس پروفایل', 'Profile Photo')}
            </label>
            {compressedBytes > 0 && (
              <span
                data-testid="photo-compressed-size"
                className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-mono-num font-semibold text-emerald-800"
              >
                {formatKilobytes(compressedBytes)}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500">
            {tri(
              `انځور اتومات تر ${PHOTO_MAX_DIMENSION}×${PHOTO_MAX_DIMENSION}px او <25KB پورې کمپرس کیږي.`,
              `تصویر خودکار به ${PHOTO_MAX_DIMENSION}×${PHOTO_MAX_DIMENSION} پیکسل و کمتر از 25KB فشرده می‌شود.`,
              `Auto-compressed to ${PHOTO_MAX_DIMENSION}×${PHOTO_MAX_DIMENSION} px WebP/JPG (<25 KB).`,
            )}
          </p>

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <input
              id={inputId}
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              aria-label={tri('عکس انتخابول', 'انتخاب عکس', 'Upload Photo')}
              className="sr-only"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700/30 bg-white px-3 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-50 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>
                {busy
                  ? tri('پروسس کیږي...', 'در حال پردازش...', 'Processing...')
                  : hasPhoto
                    ? tri('عکس بدلول', 'تغییر عکس', 'Change Photo')
                    : tri('عکس پورته کول', 'انتخاب عکس', 'Upload Photo')}
              </span>
            </button>

            {hasPhoto && (
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setError('');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{tri('لرې کول', 'حذف عکس', 'Remove')}</span>
              </button>
            )}
          </div>

          {error && (
            <p role="alert" className="text-[11px] font-medium text-red-600">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

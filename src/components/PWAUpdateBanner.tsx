import React from 'react';
import { CheckCircle2, RefreshCw, X } from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { usePwaUpdate } from '../context/PwaUpdateContext';

export const PWAUpdateBanner: React.FC = () => {
  const { tri } = useI18n();
  const { updateAvailable, justUpdated, applyUpdate, dismissJustUpdated } = usePwaUpdate();

  if (updateAvailable) {
    return (
      <div
        role="status"
        data-testid="pwa-update-ready-banner"
        className="fixed bottom-4 end-4 z-50 max-w-sm rounded-xl border border-teal-300 bg-white px-4 py-3 shadow-lg no-print"
      >
        <div className="flex items-start gap-3">
          <div className="mt-0.5 rounded-lg bg-teal-50 p-1.5 text-teal-700 shrink-0">
            <RefreshCw className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="text-xs font-bold text-slate-900">
              {tri(
                'د سیسټم نوی ورژن چمتو دی',
                'نسخه جدید سیستم آماده است',
                'A new app update is ready',
              )}
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              {tri(
                'پرته له دې چې اپ حذف کړئ، په یو کلیک سره نوي بدلونونه پلي کړئ (ستاسو ټول معلومات خوندي پاتې کېږي).',
                'بدون نیاز به حذف برنامه، با یک کلیک تغییرات جدید را اعمال کنید (تمام معلومات شما محفوظ می‌ماند).',
                'Apply the latest published update without reinstalling (all saved data remains intact).',
              )}
            </p>
            <button
              type="button"
              data-testid="pwa-apply-update-btn"
              onClick={applyUpdate}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>
                {tri('اوس اپډېټ او ریفریش کړئ', 'هم‌اکنون به‌روزرسانی و تازه‌سازی شود', 'Update & Refresh Now')}
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (justUpdated) {
    return (
      <div
        role="status"
        data-testid="pwa-just-updated-banner"
        className="fixed bottom-4 end-4 z-50 max-w-sm rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 shadow-md no-print"
      >
        <div className="flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1 text-xs text-emerald-950 leading-relaxed">
            {tri(
              'سیسټم په اتومات ډول وروستي خپاره شوي ورژن ته اپډېټ شو.',
              'سیستم به‌طور خودکار به آخرین نسخه منتشرشده به‌روزرسانی شد.',
              'The app automatically updated to the latest published version.',
            )}
          </div>
          <button
            type="button"
            onClick={dismissJustUpdated}
            aria-label={tri('تړل', 'بستن', 'Close')}
            className="rounded p-0.5 text-emerald-800 hover:bg-emerald-100 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return null;
};

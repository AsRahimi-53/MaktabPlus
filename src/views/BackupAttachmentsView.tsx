import React, { useState } from 'react';
import { Archive, Cloud, Download, RotateCcw, Trash2, Upload } from 'lucide-react';
import { uid, useDatabase } from '../context/DatabaseContext';
import { useI18n } from '../context/I18nContext';
import { Field, inputClassName, selectClassName } from '../components/common/FormField';
import { ConfirmModal } from '../components/common/Modal';
import { BulkDeletePanel } from '../components/common/BulkDeleteModal';
import { StatusText } from '../components/common/StatusText';
import { deserializeBackup, serializeBackup } from '../logic/backup';
import { formatShamsiDate, formatShamsiDateTime, todayShamsiDateTimeISO, todayShamsiISO } from '../utils/date';

export const BackupAttachmentsView: React.FC = () => {
  const {
    db,
    currentUser,
    canMutateNow,
    updateDb,
    replaceDatabase,
    resetToEmpty,
    loadDemoData,
    syncWorkspaceWithCloud,
    isSyncingCloud,
    isDemoMode,
  } = useDatabase();
  const { lang, t, tri } = useI18n();
  const canModifyBackup = canMutateNow('backup');

  const [encryptBackup, setEncryptBackup] = useState(false);
  const [passphrase, setPassphrase] = useState('');
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [message, setMessage] = useState<{ text: string; tone: 'success' | 'danger' } | null>(null);
  const [attachModule, setAttachModule] = useState('School');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  if (!db) return null;

  const handleCreateBackup = () => {
    if (!canModifyBackup) {
      setMessage({
        text: tri('تاسو په دې برخه کې یوازې لیدونکی یاست.', 'شما در این بخش فقط بیننده هستید.', 'Read-only permission.'),
        tone: 'danger',
      });
      return;
    }
    if (encryptBackup && !passphrase.trim()) {
      setMessage({
        text: tri('د کوډ کولو لپاره پټنوم ولیکئ.', 'رمز عبور برای رمزگذاری وارد کنید.', 'Enter a passphrase for encrypted backup.'),
        tone: 'danger',
      });
      return;
    }
    const { jsonString, byteSize } = serializeBackup(db, {
      encrypt: encryptBackup,
      passphrase,
    });
    const fileName = `maktabplus-backup-${todayShamsiISO()}.json`;

    // Download file offline
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    const id = uid('bak');
    updateDb(
      (prev) => ({
        ...prev,
        backups: [
          {
            Id: id,
            FileName: fileName,
            CreatedAt: todayShamsiDateTimeISO(),
            CreatedBy: currentUser?.Username || 'admin',
            FileSize: byteSize,
            IsEncrypted: encryptBackup,
            Notes: encryptBackup ? 'Encrypted JSON' : 'Standard JSON',
          },
          ...prev.backups,
        ],
      }),
      { action: 'BACKUP_CREATE', module: 'Backup', recordId: id, details: `Created backup ${fileName}` },
    );
    setMessage({
      text: tri('آفلاین بیک اپ په بریالیتوب جوړ او ډاونلوډ شو.', 'بکاپ آفلاین با موفقیت ساخته شد.', 'Offline backup created and downloaded.'),
      tone: 'success',
    });
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!canModifyBackup) {
      setMessage({
        text: tri('تاسو په دې برخه کې یوازې لیدونکی یاست.', 'شما در این بخش فقط بیننده هستید.', 'Read-only permission.'),
        tone: 'danger',
      });
      e.target.value = '';
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = deserializeBackup(text, restorePassphrase);
    if (!res.ok) {
      setMessage({ text: `Restore failed: ${res.error}`, tone: 'danger' });
      return;
    }
    replaceDatabase(res.db, `Restored from ${file.name}`);
    setMessage({
      text: tri('ډیټابیس په بریالیتوب راوګرځول شو.', 'دیتابیس با موفقیت بازیابی شد.', 'Database restored successfully.'),
      tone: 'success',
    });
    e.target.value = '';
  };

  const handleAttachmentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const id = uid('att');
      updateDb(
        (prev) => ({
          ...prev,
          attachments: [
            {
              Id: id,
              FileName: file.name,
              FilePath: `offline://attachments/${file.name}`,
              FileType: file.type || 'application/octet-stream',
              Module: attachModule,
              RecordId: 'manual',
              UploadedBy: currentUser?.Username || 'admin',
              UploadedAt: todayShamsiDateTimeISO(),
              DataUrl: dataUrl,
            },
            ...prev.attachments,
          ],
        }),
        { action: 'ATTACHMENT_ADD', module: 'Backup', recordId: id, details: `Uploaded ${file.name}` },
      );
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs font-medium text-slate-600">
          {tri('د بیک اپ او ضمایمو ریکارډونه', 'سوابق بکاپ و ضمایم', 'Backup & Attachment Records')}
        </div>
      </div>

      {message && (
        <div
          className={`rounded-xl border p-4 text-xs font-medium ${
            message.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {message.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Backup Export & Restore */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <h2 className="text-sm font-semibold text-slate-900">
              {tri('آفلاین بیک اپ او راګرځول', 'بکاپ و بازیابی آفلاین', 'Offline Backup & Restore')}
            </h2>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => void loadDemoData()}
                className="inline-flex items-center gap-1 text-xs text-teal-700 hover:text-teal-900 hover:underline cursor-pointer"
              >
                <span>{tri('نمونوي ډیټا بارول', 'بارگذاری دیتای نمونه', 'Load Demo Data')}</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                className="inline-flex items-center gap-1 text-xs text-rose-600 hover:text-rose-800 hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{tri('سیسټم له سره تش کول', 'خالی کردن کامل سیستم', 'Reset to Empty')}</span>
              </button>
            </div>
          </div>

          <div className="space-y-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={encryptBackup}
                onChange={(e) => setEncryptBackup(e.target.checked)}
              />
              <span>{tri('بیک اپ د پټنوم په واسطه کوډ کول', 'رمزگذاری بکاپ با رمز عبور', 'Encrypt backup with passphrase')}</span>
            </label>

            {encryptBackup && (
              <Field label={t.password} required>
                {(id) => (
                  <input
                    id={id}
                    type="password"
                    className={inputClassName}
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                  />
                )}
              </Field>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleCreateBackup}
                className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>{tri('نوی بیک اپ جوړول (JSON)', 'ساخت بکاپ جدید', 'Create & Download Backup')}</span>
              </button>

              <button
                type="button"
                disabled={isSyncingCloud || isDemoMode}
                data-testid="manual-cloud-sync-btn"
                onClick={async () => {
                  const res = await syncWorkspaceWithCloud('auto');
                  if (res.ok) {
                    setMessage({
                      text:
                        res.action === 'pulled'
                          ? tri(
                              'له کلاوډ ډیټابیس څخه نوي معلومات په بریالیتوب راوړل شول.',
                              'معلومات جدید با موفقیت از دیتابیس کلود دریافت شد.',
                              'Latest updates pulled from cloud database.',
                            )
                          : res.action === 'pushed'
                            ? tri(
                                'د دې ښوونځي ډیټابیس او اکاونټونه کلاوډ ته په بریالیتوب ذخیره شول.',
                                'دیتابیس و اکانت‌های این مکتب با موفقیت در کلود ذخیره شد.',
                                'School database & accounts synced to cloud.',
                              )
                            : tri(
                                'ستاسو ډیټابیس له کلاوډ سره بشپړ برابر (همغږی) دی.',
                                'دیتابیس شما با کلود کاملاً همگام است.',
                                'Your database is already up to date with cloud.',
                              ),
                      tone: 'success',
                    });
                  } else {
                    setMessage({
                      text:
                        res.action === 'offline'
                          ? tri('انټرنېټ بند دی؛ د همغږۍ لپاره انټرنېټ وصل کړئ.', 'انترنت قطع است.', 'Offline: connect to internet to sync.')
                          : tri('د کلاوډ همغږۍ پر مهال ستونزه راغله.', 'خطا در همگام‌سازی کلود.', 'Cloud sync failed.'),
                      tone: 'danger',
                    });
                  }
                }}
                className="inline-flex items-center gap-2 rounded-lg border border-teal-200 bg-teal-50 px-4 py-2 text-xs font-medium text-teal-900 hover:bg-teal-100 disabled:opacity-60 cursor-pointer"
              >
                <Cloud className="w-3.5 h-3.5 text-teal-700" />
                <span>
                  {isSyncingCloud
                    ? tri('همغږي روانه ده...', 'در حال همگام‌سازی...', 'Syncing...')
                    : tri('له کلاوډ سره همغږي (Sync)', 'همگام‌سازی با کلود', 'Sync with Cloud')}
                </span>
              </button>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4 space-y-3">
            <div className="text-xs font-semibold text-slate-800">
              {tri('له فایل څخه ډیټابیس راګرځول', 'بازیابی از فایل بکاپ', 'Restore from Backup File')}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="password"
                placeholder={tri('پټنوم (که کوډ شوی وي)', 'رمز (در صورت رمزگذاری)', 'Passphrase (if encrypted)')}
                className={`${inputClassName} max-w-[200px]`}
                value={restorePassphrase}
                onChange={(e) => setRestorePassphrase(e.target.value)}
              />
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{tri('فایل انتخابول', 'انتخاب فایل', 'Choose Backup File')}</span>
                <input type="file" accept=".json" onChange={handleRestoreFile} className="hidden" />
              </label>
            </div>
          </div>
        </section>

        {/* Attachments Manager */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-sm font-semibold text-slate-900">
              {tri('ضمایم او اسناد (Attachments)', 'ضمایم و اسناد', 'Offline Attachments')}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Module"
              className={`${selectClassName} w-auto`}
              value={attachModule}
              onChange={(e) => setAttachModule(e.target.value)}
            >
              <option value="School">School</option>
              <option value="Personnel">Personnel</option>
              <option value="Students">Students</option>
              <option value="Finance">Finance</option>
              <option value="Plans">Plans</option>
            </select>
            <label className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>{tri('سند اپلوډول', 'آپلود سند', 'Attach File')}</span>
              <input type="file" onChange={handleAttachmentUpload} className="hidden" />
            </label>
          </div>

          <div className="divide-y divide-slate-100 text-xs">
            {db.attachments.map((att) => (
              <div key={att.Id} className="py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 truncate">{att.FileName}</div>
                  <div className="text-slate-500">
                    {att.Module} · {formatShamsiDate(att.UploadedAt, lang)}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {att.DataUrl && (
                    <a
                      href={att.DataUrl}
                      download={att.FileName}
                      className="inline-flex items-center gap-1 text-teal-700 hover:underline"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      updateDb((prev) => ({
                        ...prev,
                        attachments: prev.attachments.filter((x) => x.Id !== att.Id),
                      }))
                    }
                    className="text-red-600 hover:underline cursor-pointer"
                  >
                    {t.delete}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Section / Category-based Bulk Data Cleanup */}
      <section
        data-testid="backup-bulk-delete-section"
        className="rounded-xl border border-rose-200 bg-white p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Trash2 className="w-4 h-4 text-rose-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              {tri(
                'د برخو او کټګوریو له مخې ډله‌ییز حذف',
                'حذف گروهی بر اساس بخش، صنف و کتگوری',
                'Bulk Data Deletion by Section & Category',
              )}
            </h2>
          </div>
          <span className="text-[11px] text-slate-500">
            {tri(
              'یوازې د یوې ټاکل شوې برخې، ټولګي یا کټګورۍ معلومات پاکول (بې له دې چې ښوونځی تش شي)',
              'پاک کردن معلومات یک بخش، صنف یا کتگوری مشخص بدون ریست کامل سیستم',
              'Delete records of a specific section, class, or category without wiping school setup',
            )}
          </span>
        </div>

        <BulkDeletePanel
          onSuccess={(info) =>
            setMessage({
              text: info.message,
              tone: 'success',
            })
          }
        />
      </section>

      {/* Backups History Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-start text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="px-4 py-3 text-start font-semibold">FileName</th>
              <th className="px-4 py-3 text-start font-semibold">CreatedBy</th>
              <th className="px-4 py-3 text-end font-semibold">FileSize</th>
              <th className="px-4 py-3 text-start font-semibold">Encrypted</th>
              <th className="px-4 py-3 text-start font-semibold">CreatedAt</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {db.backups.map((b) => (
              <tr key={b.Id}>
                <td className="px-4 py-3 font-mono-num font-medium text-slate-900">{b.FileName}</td>
                <td className="px-4 py-3 text-slate-600">{b.CreatedBy}</td>
                <td className="px-4 py-3 text-end font-mono-num text-slate-700">
                  {(b.FileSize / 1024).toFixed(1)} KB
                </td>
                <td className="px-4 py-3">
                  <StatusText
                    label={b.IsEncrypted ? 'Encrypted' : 'Plain JSON'}
                    tone={b.IsEncrypted ? 'success' : 'neutral'}
                  />
                </td>
                <td className="px-4 py-3 font-mono-num text-slate-500">{formatShamsiDateTime(b.CreatedAt, lang)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ConfirmModal
        open={confirmResetOpen}
        onClose={() => setConfirmResetOpen(false)}
        onConfirm={() => {
          setConfirmResetOpen(false);
          void resetToEmpty();
        }}
        title={tri('سیسټم له سره تش کول', 'خالی کردن کامل سیستم', 'Reset System to Empty')}
        tone="danger"
        confirmLabel={tri('هو، تش یې کړه', 'بله، خالی کن', 'Reset to Empty')}
        cancelLabel={t.cancel}
        message={tri(
          'ټول ثبت شوي شاګردان، کارکوونکي، مالي اسناد، نمرې او ترتیبات به پاک شي او سیسټم به لومړني تش حالت ته لاړ شي. ایا ډاډه یاست؟',
          'تمام اطلاعات ثبت‌شده پاک خواهد شد و سیستم به حالت اولیه خالی باز می‌گردد. آیا مطمئن هستید؟',
          'All records will be cleared and the system will return to empty first-launch setup. Are you sure?',
        )}
      />
    </div>
  );
};

import React, { useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { uid, useDatabase, useModuleSubTab } from '../context/DatabaseContext';
import { useI18n } from '../context/I18nContext';
import { Field, inputClassName, selectClassName, selectInlineClassName } from '../components/common/FormField';
import { ShamsiDateInput } from '../components/common/ShamsiDateInput';
import { Modal } from '../components/common/Modal';
import { ExportButtons } from '../components/common/ExportButtons';
import { computeFinanceSummary } from '../logic/inventoryLibrary';
import { canAccessSubTab } from '../logic/permissions';
import { formatShamsiDate, todayShamsiISO } from '../utils/date';

export const FinanceView: React.FC = () => {
  const { db, updateDb, userAccess } = useDatabase();
  const { lang, t, tri } = useI18n();
  const [tab, setTab] = useModuleSubTab<'income' | 'expenses' | 'categories'>('finance', 'income');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState<'income' | 'expense' | 'category' | null>(null);

  const [incForm, setIncForm] = useState({
    RecordNumber: '',
    DonorName: '',
    FatherName: '',
    Date: todayShamsiISO(),
    Amount: 0,
    CategoryId: '',
    Purpose: '',
    DocumentNumber: '',
    Description: '',
  });

  const [expForm, setExpForm] = useState({
    RecordNumber: '',
    Date: todayShamsiISO(),
    Amount: 0,
    CategoryId: '',
    Purpose: '',
    DocumentNumber: '',
    Description: '',
  });

  const [catForm, setCatForm] = useState({
    Name: '',
    Type: 'Income' as 'Income' | 'Expense',
  });

  if (!db) return null;

  const summary = computeFinanceSummary(db.income, db.expenses);
  const incomeCats = db.financeCategories.filter((c) => c.Type === 'Income');
  const expenseCats = db.financeCategories.filter((c) => c.Type === 'Expense');

  const q = search.trim().toLowerCase();
  const filteredIncome = db.income.filter((r) => {
    const matchCat = categoryFilter === 'ALL' || r.CategoryId === categoryFilter;
    const matchQ =
      !q ||
      r.RecordNumber.toLowerCase().includes(q) ||
      r.DonorName.toLowerCase().includes(q) ||
      r.Purpose.toLowerCase().includes(q) ||
      r.DocumentNumber.toLowerCase().includes(q);
    return matchCat && matchQ;
  });
  const filteredExpenses = db.expenses.filter((r) => {
    const matchCat = categoryFilter === 'ALL' || r.CategoryId === categoryFilter;
    const matchQ =
      !q ||
      r.RecordNumber.toLowerCase().includes(q) ||
      r.Purpose.toLowerCase().includes(q) ||
      r.DocumentNumber.toLowerCase().includes(q);
    return matchCat && matchQ;
  });
  const filteredCategories = db.financeCategories.filter((c) => {
    const matchType =
      categoryFilter === 'ALL' ||
      (categoryFilter === 'Income' && c.Type === 'Income') ||
      (categoryFilter === 'Expense' && c.Type === 'Expense');
    const matchQ = !q || c.Name.toLowerCase().includes(q);
    return matchType && matchQ;
  });

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/40 p-5">
          <div className="text-xs text-emerald-800">{t.dashboard.totalIncome}</div>
          <div className="mt-1.5 text-xl font-bold text-emerald-800 tabular-nums">
            +{summary.totalIncome.toLocaleString()} {t.currency}
          </div>
        </div>
        <div className="rounded-xl border border-rose-200/70 bg-rose-50/40 p-5">
          <div className="text-xs text-rose-800">{t.dashboard.totalExpenses}</div>
          <div className="mt-1.5 text-xl font-bold text-rose-800 tabular-nums">
            -{summary.totalExpenses.toLocaleString()} {t.currency}
          </div>
        </div>
        <div className="rounded-xl border border-sky-200/70 bg-sky-50/40 p-5">
          <div className="text-xs text-sky-900">{t.dashboard.netBalance}</div>
          <div className="mt-1.5 text-xl font-bold text-sky-900 tabular-nums">
            {summary.netBalance.toLocaleString()} {t.currency}
          </div>
        </div>
      </div>

      {/* Tabs & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
          {canAccessSubTab(userAccess, 'finance', 'income') && (
            <button
              type="button"
              onClick={() => {
                setTab('income');
                setCategoryFilter('ALL');
              }}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer ${
                tab === 'income' ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tri('عایدات (Income)', 'عواید', 'Income')}
            </button>
          )}
          {canAccessSubTab(userAccess, 'finance', 'expenses') && (
            <button
              type="button"
              onClick={() => {
                setTab('expenses');
                setCategoryFilter('ALL');
              }}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer ${
                tab === 'expenses' ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tri('لګښتونه (Expenses)', 'مصارف', 'Expenses')}
            </button>
          )}
          {canAccessSubTab(userAccess, 'finance', 'categories') && (
            <button
              type="button"
              onClick={() => {
                setTab('categories');
                setCategoryFilter('ALL');
              }}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer ${
                tab === 'categories' ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tri('مالي کټګورۍ', 'کتگوری‌های مالی', 'Categories')}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExportButtons
            title={
              tab === 'income'
                ? tri('مالي عایدات', 'عواید مالی', 'Income Records')
                : tab === 'expenses'
                  ? tri('مالي لګښتونه', 'مصارف مالی', 'Expense Records')
                  : tri('مالي کټګورۍ', 'کتگوری‌های مالی', 'Finance Categories')
            }
            filename={`finance-${tab}`}
            headers={
              tab === 'income'
                ? [
                    t.code,
                    tri('مرستندوی', 'کمک‌کننده', 'Donor'),
                    tri('کټګوري', 'کتگوری', 'Category'),
                    tri('مقصد', 'هدف', 'Purpose'),
                    t.date,
                    tri('مبلغ', 'مبلغ', 'Amount'),
                  ]
                : tab === 'expenses'
                  ? [
                      t.code,
                      tri('کټګوري', 'کتگوری', 'Category'),
                      tri('مقصد', 'هدف', 'Purpose'),
                      tri('سند', 'شماره سند', 'Doc No.'),
                      t.date,
                      tri('مبلغ', 'مبلغ', 'Amount'),
                    ]
                  : [t.name, tri('ډول', 'نوعیت', 'Type')]
            }
            rows={
              tab === 'income'
                ? filteredIncome.map((r) => [
                    r.RecordNumber,
                    r.DonorName,
                    db.financeCategories.find((c) => c.Id === r.CategoryId)?.Name || '—',
                    r.Purpose,
                    formatShamsiDate(r.Date, lang),
                    r.Amount,
                  ])
                : tab === 'expenses'
                  ? filteredExpenses.map((r) => [
                      r.RecordNumber,
                      db.financeCategories.find((c) => c.Id === r.CategoryId)?.Name || '—',
                      r.Purpose,
                      r.DocumentNumber,
                      formatShamsiDate(r.Date, lang),
                      r.Amount,
                    ])
                  : filteredCategories.map((c) => [c.Name, c.Type])
            }
          />
          <button
            type="button"
            onClick={() => {
              if (tab === 'income') {
                setIncForm({
                  ...incForm,
                  RecordNumber: `INC-${Math.floor(1000 + Math.random() * 9000)}`,
                  CategoryId: incomeCats[0]?.Id || '',
                });
                setModalOpen('income');
              } else if (tab === 'expenses') {
                setExpForm({
                  ...expForm,
                  RecordNumber: `EXP-${Math.floor(1000 + Math.random() * 9000)}`,
                  CategoryId: expenseCats[0]?.Id || '',
                });
                setModalOpen('expense');
              } else {
                setModalOpen('category');
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t.add}</span>
          </button>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/80 bg-white p-3.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.searchPlaceholder}
            aria-label={t.searchPlaceholder}
            className={`${inputClassName} ps-9`}
          />
        </div>
        {tab !== 'categories' ? (
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label={tri('کټګوري', 'کتگوری', 'Category')}
            className={selectInlineClassName}
          >
            <option value="ALL">{t.all}</option>
            {(tab === 'income' ? incomeCats : expenseCats).map((c) => (
              <option key={c.Id} value={c.Id}>
                {c.Name}
              </option>
            ))}
          </select>
        ) : (
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Type"
            className={selectInlineClassName}
          >
            <option value="ALL">{t.all}</option>
            <option value="Income">Income</option>
            <option value="Expense">Expense</option>
          </select>
        )}
      </div>

      {tab === 'income' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 text-start font-semibold">{t.code}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('مرستندوی', 'کمک‌کننده', 'Donor')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('کټګوري', 'کتگوری', 'Category')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('مقصد', 'هدف', 'Purpose')}</th>
                <th className="px-4 py-3 text-start font-semibold">{t.date}</th>
                <th className="px-4 py-3 text-end font-semibold">{tri('مبلغ', 'مبلغ', 'Amount')}</th>
                <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredIncome.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                    {t.noRecords}
                  </td>
                </tr>
              ) : (
                filteredIncome.map((r) => {
                  const cat = db.financeCategories.find((c) => c.Id === r.CategoryId);
                  return (
                    <tr key={r.Id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono-num text-slate-700">{r.RecordNumber}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {r.DonorName} {r.FatherName ? `(${r.FatherName})` : ''}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{cat?.Name || '—'}</td>
                    <td className="px-4 py-3 text-slate-700">{r.Purpose}</td>
                    <td className="px-4 py-3 font-mono-num text-slate-600">{formatShamsiDate(r.Date, lang)}</td>
                    <td className="px-4 py-3 text-end font-mono-num font-semibold text-emerald-700">
                      +{r.Amount.toLocaleString()} {t.currency}
                    </td>
                    <td className="px-4 py-3 text-end">
                      <button
                        type="button"
                        onClick={() =>
                          updateDb((prev) => ({
                            ...prev,
                            income: prev.income.filter((x) => x.Id !== r.Id),
                          }))
                        }
                        className="text-red-600 hover:text-red-800 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5 inline" />
                      </button>
                    </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'expenses' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 text-start font-semibold">{t.code}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('کټګوري', 'کتگوری', 'Category')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('مقصد', 'هدف', 'Purpose')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('سند', 'شماره سند', 'Doc No.')}</th>
                <th className="px-4 py-3 text-start font-semibold">{t.date}</th>
                <th className="px-4 py-3 text-end font-semibold">{tri('مبلغ', 'مبلغ', 'Amount')}</th>
                <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                    {t.noRecords}
                  </td>
                </tr>
              ) : (
                filteredExpenses.map((r) => {
                  const cat = db.financeCategories.find((c) => c.Id === r.CategoryId);
                  return (
                    <tr key={r.Id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono-num text-slate-700">{r.RecordNumber}</td>
                    <td className="px-4 py-3 text-slate-600">{cat?.Name || '—'}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{r.Purpose}</td>
                    <td className="px-4 py-3 font-mono-num text-slate-600">{r.DocumentNumber}</td>
                    <td className="px-4 py-3 font-mono-num text-slate-600">{formatShamsiDate(r.Date, lang)}</td>
                    <td className="px-4 py-3 text-end font-mono-num font-semibold text-red-700">
                      -{r.Amount.toLocaleString()} {t.currency}
                    </td>
                    <td className="px-4 py-3 text-end">
                      <button
                        type="button"
                        onClick={() =>
                          updateDb((prev) => ({
                            ...prev,
                            expenses: prev.expenses.filter((x) => x.Id !== r.Id),
                          }))
                        }
                        className="text-red-600 hover:text-red-800 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5 inline" />
                      </button>
                    </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'categories' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <table className="w-full text-start text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 text-start font-semibold">{t.name}</th>
                <th className="px-4 py-3 text-start font-semibold">Type</th>
                <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCategories.map((c) => (
                <tr key={c.Id}>
                  <td className="px-4 py-3 font-medium text-slate-900">{c.Name}</td>
                  <td className="px-4 py-3 text-slate-600">{c.Type}</td>
                  <td className="px-4 py-3 text-end">
                    <button
                      type="button"
                      onClick={() =>
                        updateDb((prev) => ({
                          ...prev,
                          financeCategories: prev.financeCategories.filter((x) => x.Id !== c.Id),
                        }))
                      }
                      className="text-red-600 hover:underline cursor-pointer"
                    >
                      {t.delete}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Income Modal */}
      <Modal
        open={modalOpen === 'income'}
        onClose={() => setModalOpen(null)}
        title={tri('نوی عاید ثبتول', 'ثبت عاید جدید', 'Record Income')}
        size="md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!incForm.DonorName.trim() || incForm.Amount <= 0) return;
            const id = uid('inc');
            updateDb(
              (prev) => ({ ...prev, income: [{ Id: id, ...incForm }, ...prev.income] }),
              { action: 'CREATE', module: 'Finance', recordId: id, details: `Income +${incForm.Amount}` },
            );
            setModalOpen(null);
          }}
          className="space-y-3"
        >
          <Field label={tri('مرستندوی نوم', 'نام کمک‌کننده', 'Donor Name')} required>
            {(id) => (
              <input
                id={id}
                className={inputClassName}
                value={incForm.DonorName}
                onChange={(e) => setIncForm({ ...incForm, DonorName: e.target.value })}
                required
              />
            )}
          </Field>
          <Field label={tri('مبلغ', 'مبلغ', 'Amount')} required>
            {(id) => (
              <input
                id={id}
                type="number"
                min={1}
                className={inputClassName}
                value={incForm.Amount}
                onChange={(e) => setIncForm({ ...incForm, Amount: Number(e.target.value) })}
                required
              />
            )}
          </Field>
          <Field label={tri('کټګوري', 'کتگوری', 'Category')}>
            {(id) => (
              <select
                id={id}
                className={selectClassName}
                value={incForm.CategoryId}
                onChange={(e) => setIncForm({ ...incForm, CategoryId: e.target.value })}
              >
                {incomeCats.map((c) => (
                  <option key={c.Id} value={c.Id}>
                    {c.Name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t.date} required>
            {(id) => (
              <ShamsiDateInput
                id={id}
                required
                value={incForm.Date}
                onChange={(val) => setIncForm({ ...incForm, Date: val })}
              />
            )}
          </Field>
          <Field label={tri('مقصد', 'هدف', 'Purpose')} required>
            {(id) => (
              <input
                id={id}
                className={inputClassName}
                value={incForm.Purpose}
                onChange={(e) => setIncForm({ ...incForm, Purpose: e.target.value })}
                required
              />
            )}
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white cursor-pointer"
            >
              {t.save}
            </button>
          </div>
        </form>
      </Modal>

      {/* Expense Modal */}
      <Modal
        open={modalOpen === 'expense'}
        onClose={() => setModalOpen(null)}
        title={tri('نوی لګښت ثبتول', 'ثبت مصرف جدید', 'Record Expense')}
        size="md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!expForm.Purpose.trim() || expForm.Amount <= 0) return;
            const id = uid('exp');
            updateDb(
              (prev) => ({ ...prev, expenses: [{ Id: id, ...expForm }, ...prev.expenses] }),
              { action: 'CREATE', module: 'Finance', recordId: id, details: `Expense -${expForm.Amount}` },
            );
            setModalOpen(null);
          }}
          className="space-y-3"
        >
          <Field label={tri('مبلغ', 'مبلغ', 'Amount')} required>
            {(id) => (
              <input
                id={id}
                type="number"
                min={1}
                className={inputClassName}
                value={expForm.Amount}
                onChange={(e) => setExpForm({ ...expForm, Amount: Number(e.target.value) })}
                required
              />
            )}
          </Field>
          <Field label={tri('کټګوري', 'کتگوری', 'Category')}>
            {(id) => (
              <select
                id={id}
                className={selectClassName}
                value={expForm.CategoryId}
                onChange={(e) => setExpForm({ ...expForm, CategoryId: e.target.value })}
              >
                {expenseCats.map((c) => (
                  <option key={c.Id} value={c.Id}>
                    {c.Name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={tri('مقصد', 'هدف', 'Purpose')} required>
            {(id) => (
              <input
                id={id}
                className={inputClassName}
                value={expForm.Purpose}
                onChange={(e) => setExpForm({ ...expForm, Purpose: e.target.value })}
                required
              />
            )}
          </Field>
          <Field label={t.date} required>
            {(id) => (
              <ShamsiDateInput
                id={id}
                required
                value={expForm.Date}
                onChange={(val) => setExpForm({ ...expForm, Date: val })}
              />
            )}
          </Field>
          <Field label={tri('سند شمېره', 'شماره سند', 'Doc No.')}>
            {(id) => (
              <input
                id={id}
                className={inputClassName}
                value={expForm.DocumentNumber}
                onChange={(e) => setExpForm({ ...expForm, DocumentNumber: e.target.value })}
              />
            )}
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white cursor-pointer"
            >
              {t.save}
            </button>
          </div>
        </form>
      </Modal>

      {/* Category Modal */}
      <Modal
        open={modalOpen === 'category'}
        onClose={() => setModalOpen(null)}
        title={t.add}
        size="md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!catForm.Name.trim()) return;
            updateDb((prev) => ({
              ...prev,
              financeCategories: [
                ...prev.financeCategories,
                { Id: uid('fc'), Name: catForm.Name.trim(), Type: catForm.Type, IsActive: true },
              ],
            }));
            setModalOpen(null);
            setCatForm({ Name: '', Type: 'Income' });
          }}
          className="space-y-3"
        >
          <Field label={t.name} required>
            {(id) => (
              <input
                id={id}
                className={inputClassName}
                value={catForm.Name}
                onChange={(e) => setCatForm({ ...catForm, Name: e.target.value })}
                required
              />
            )}
          </Field>
          <Field label="Type">
            {(id) => (
              <select
                id={id}
                className={selectClassName}
                value={catForm.Type}
                onChange={(e) => setCatForm({ ...catForm, Type: e.target.value as 'Income' | 'Expense' })}
              >
                <option value="Income">Income</option>
                <option value="Expense">Expense</option>
              </select>
            )}
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white cursor-pointer"
            >
              {t.save}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

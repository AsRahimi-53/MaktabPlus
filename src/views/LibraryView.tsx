import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { uid, useDatabase, useModuleSubTab } from '../context/DatabaseContext';
import { useI18n } from '../context/I18nContext';
import {
  Field,
  inputClassName,
  selectClassName,
  selectInlineClassName,
} from '../components/common/FormField';
import { ShamsiDateInput } from '../components/common/ShamsiDateInput';
import { ConfirmModal, Modal } from '../components/common/Modal';
import { EmptyState, StatusText } from '../components/common/StatusText';
import { ExportButtons } from '../components/common/ExportButtons';
import { ExcelImportButton } from '../components/common/ExcelImportModal';
import {
  computeEffectiveLibraryLoanStatus,
  computeLibraryAvailableCopies,
} from '../logic/inventoryLibrary';
import { addDaysShamsi, formatShamsiDate, todayShamsiISO } from '../utils/date';
import {
  getLibraryBookConditionLabel,
  getLibraryLoanStatusLabel,
} from '../utils/labels';
import { canAccessSubTab } from '../logic/permissions';
import type { LibraryBook, LibraryTransaction } from '../types/schema';

type LibraryTab = 'books' | 'circulation' | 'reports';

const BOOK_CONDITIONS: LibraryBook['Condition'][] = ['New', 'Good', 'Worn', 'Damaged'];
const RETURN_CONDITIONS: NonNullable<LibraryTransaction['ReturnCondition']>[] = [
  'New',
  'Good',
  'Worn',
  'Damaged',
  'Lost',
];

export const LibraryView: React.FC = () => {
  const { db, updateDb, userAccess } = useDatabase();
  const { lang, t, tri } = useI18n();

  const [tab, setTab] = useModuleSubTab<LibraryTab>('library', 'books');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [conditionFilter, setConditionFilter] = useState('ALL');
  const [loanStatusFilter, setLoanStatusFilter] = useState('ALL');
  const [borrowerTypeFilter, setBorrowerTypeFilter] = useState<'ALL' | 'Student' | 'Personnel'>('ALL');

  const [bookModalOpen, setBookModalOpen] = useState(false);
  const [editingBookId, setEditingBookId] = useState<string | null>(null);
  const [bookError, setBookError] = useState('');

  const [loanModalOpen, setLoanModalOpen] = useState(false);
  const [editingLoanId, setEditingLoanId] = useState<string | null>(null);
  const [loanError, setLoanError] = useState('');

  const [returnTargetLoan, setReturnTargetLoan] = useState<LibraryTransaction | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'book'; id: string; label: string; activeLoans: number }
    | { kind: 'loan'; id: string; label: string }
    | null
  >(null);

  const [bookForm, setBookForm] = useState({
    Code: '',
    Title: '',
    Author: '',
    Category: '',
    Language: 'پښتو',
    PublishYear: '',
    Copies: 1,
    UnitPrice: 0,
    Condition: 'New' as LibraryBook['Condition'],
    Source: '',
    Shelf: '',
    Location: 'عمومي کتابتون',
    Notes: '',
  });

  const [loanForm, setLoanForm] = useState({
    BookId: '',
    BorrowerType: 'Student' as 'Student' | 'Personnel',
    StudentId: '',
    PersonnelId: '',
    Quantity: 1,
    IssueDate: todayShamsiISO(),
    DueDate: addDaysShamsi(new Date(), 14),
    ReturnDate: '',
    Status: 'Borrowed' as LibraryTransaction['Status'],
    Notes: '',
  });

  const [returnForm, setReturnForm] = useState({
    ReturnDate: todayShamsiISO(),
    ReturnCondition: 'Good' as NonNullable<LibraryTransaction['ReturnCondition']>,
    Status: 'Returned' as 'Returned' | 'Lost',
    Notes: '',
  });

  const todayISO = todayShamsiISO();

  const categories = useMemo(() => {
    if (!db) return [];
    const set = new Set<string>();
    db.libraryBooks.forEach((b) => {
      if (b.Category?.trim()) set.add(b.Category.trim());
    });
    return Array.from(set);
  }, [db]);

  if (!db) return null;

  const getBorrowerLabel = (tr: LibraryTransaction) => {
    const bType = tr.BorrowerType || (tr.PersonnelId ? 'Personnel' : 'Student');
    if (bType === 'Personnel' && tr.PersonnelId) {
      const p = db.personnel.find((x) => x.Id === tr.PersonnelId);
      const rolePrefix = tri('کارکوونکی', 'پرسونل', 'Staff');
      return p ? `${p.FirstName} ${p.FatherName} (${rolePrefix})` : tr.PersonnelId;
    }
    const stu = db.students.find((s) => s.Id === tr.StudentId);
    const stuPrefix = tri('شاګرد', 'شاگرد', 'Student');
    return stu ? `${stu.FirstName} ${stu.FatherName} (${stuPrefix})` : tr.StudentId || '—';
  };

  const getBorrowerNameOnly = (tr: LibraryTransaction) => {
    const bType = tr.BorrowerType || (tr.PersonnelId ? 'Personnel' : 'Student');
    if (bType === 'Personnel' && tr.PersonnelId) {
      const p = db.personnel.find((x) => x.Id === tr.PersonnelId);
      return p ? `${p.FirstName} ${p.FatherName}` : tr.PersonnelId;
    }
    const stu = db.students.find((s) => s.Id === tr.StudentId);
    return stu ? `${stu.FirstName} ${stu.FatherName}` : tr.StudentId || '—';
  };

  const summary = useMemo(() => {
    const totalTitles = db.libraryBooks.length;
    const totalCopies = db.libraryBooks.reduce((s, b) => s + (Number(b.Copies) || 0), 0);
    const totalAvailable = db.libraryBooks.reduce(
      (s, b) => s + computeLibraryAvailableCopies(b, db.libraryTransactions),
      0,
    );
    const totalValue = db.libraryBooks.reduce(
      (s, b) => s + (Number(b.Copies) || 0) * (Number(b.UnitPrice) || 0),
      0,
    );
    let activeBorrowed = 0;
    let overdueCount = 0;
    let returnedCount = 0;
    let lostCount = 0;
    for (const tr of db.libraryTransactions) {
      const eff = computeEffectiveLibraryLoanStatus(tr, todayISO);
      const qty = Math.max(1, tr.Quantity ?? 1);
      if (eff === 'Borrowed') activeBorrowed += qty;
      else if (eff === 'Overdue') {
        activeBorrowed += qty;
        overdueCount += qty;
      } else if (eff === 'Lost') lostCount += qty;
      else if (eff === 'Returned') returnedCount += qty;
    }
    return {
      totalTitles,
      totalCopies,
      totalAvailable,
      activeBorrowed,
      overdueCount,
      returnedCount,
      lostCount,
      totalValue,
    };
  }, [db.libraryBooks, db.libraryTransactions, todayISO]);

  const q = search.trim().toLowerCase();

  const filteredBooks = db.libraryBooks.filter((b) => {
    const matchCat = categoryFilter === 'ALL' || b.Category === categoryFilter;
    const matchCond = conditionFilter === 'ALL' || b.Condition === conditionFilter;
    const matchQ =
      !q ||
      b.Code.toLowerCase().includes(q) ||
      b.Title.toLowerCase().includes(q) ||
      b.Author.toLowerCase().includes(q) ||
      (b.Category || '').toLowerCase().includes(q) ||
      (b.Shelf || '').toLowerCase().includes(q);
    return matchCat && matchCond && matchQ;
  });

  const filteredLoans = db.libraryTransactions.filter((tr) => {
    const effStatus = computeEffectiveLibraryLoanStatus(tr, todayISO);
    const bType = tr.BorrowerType || (tr.PersonnelId ? 'Personnel' : 'Student');
    const book = db.libraryBooks.find((b) => b.Id === tr.BookId);
    const borrowerName = getBorrowerNameOnly(tr);
    const matchStatus = loanStatusFilter === 'ALL' || effStatus === loanStatusFilter;
    const matchType = borrowerTypeFilter === 'ALL' || bType === borrowerTypeFilter;
    const matchQ =
      !q ||
      (book?.Title || '').toLowerCase().includes(q) ||
      (book?.Code || '').toLowerCase().includes(q) ||
      borrowerName.toLowerCase().includes(q) ||
      (tr.Notes || '').toLowerCase().includes(q);
    return matchStatus && matchType && matchQ;
  });

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, { category: string; titles: number; copies: number; available: number; value: number }>();
    for (const b of db.libraryBooks) {
      const cat = b.Category?.trim() || tri('بې کټګوري', 'بدون کتگوری', 'Uncategorized');
      const prev = map.get(cat) || { category: cat, titles: 0, copies: 0, available: 0, value: 0 };
      const avail = computeLibraryAvailableCopies(b, db.libraryTransactions);
      map.set(cat, {
        category: cat,
        titles: prev.titles + 1,
        copies: prev.copies + (Number(b.Copies) || 0),
        available: prev.available + avail,
        value: prev.value + (Number(b.Copies) || 0) * (Number(b.UnitPrice) || 0),
      });
    }
    return Array.from(map.values()).sort((a, b) => b.copies - a.copies);
  }, [db.libraryBooks, db.libraryTransactions, tri]);

  const topBorrowedBooks = useMemo(() => {
    const counts = new Map<string, number>();
    for (const tr of db.libraryTransactions) {
      counts.set(tr.BookId, (counts.get(tr.BookId) || 0) + Math.max(1, tr.Quantity ?? 1));
    }
    return db.libraryBooks
      .map((b) => ({ book: b, count: counts.get(b.Id) || 0 }))
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [db.libraryBooks, db.libraryTransactions]);

  const overdueAndLostLoans = useMemo(() => {
    return db.libraryTransactions.filter((tr) => {
      const eff = computeEffectiveLibraryLoanStatus(tr, todayISO);
      return eff === 'Overdue' || eff === 'Lost';
    });
  }, [db.libraryTransactions, todayISO]);

  const openAddBook = () => {
    setBookError('');
    setEditingBookId(null);
    setBookForm({
      Code: `LIB-${Math.floor(100 + Math.random() * 900)}`,
      Title: '',
      Author: '',
      Category: '',
      Language: 'پښتو',
      PublishYear: '',
      Copies: 1,
      UnitPrice: 0,
      Condition: 'New',
      Source: '',
      Shelf: '',
      Location: tri('عمومي کتابتون', 'کتابخانه عمومی', 'General Library'),
      Notes: '',
    });
    setBookModalOpen(true);
  };

  const openEditBook = (b: LibraryBook) => {
    setBookError('');
    setEditingBookId(b.Id);
    setBookForm({
      Code: b.Code,
      Title: b.Title,
      Author: b.Author,
      Category: b.Category,
      Language: b.Language || 'پښتو',
      PublishYear: b.PublishYear || '',
      Copies: b.Copies,
      UnitPrice: b.UnitPrice ?? 0,
      Condition: b.Condition,
      Source: b.Source,
      Shelf: b.Shelf,
      Location: b.Location || tri('عمومي کتابتون', 'کتابخانه عمومی', 'General Library'),
      Notes: b.Notes || '',
    });
    setBookModalOpen(true);
  };

  const handleSaveBook = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookForm.Title.trim() || !bookForm.Code.trim() || bookForm.Copies < 1) return;

    if (editingBookId) {
      const activeBorrowed = db.libraryTransactions.reduce((sum, tr) => {
        if (tr.BookId !== editingBookId) return sum;
        if (tr.Status === 'Borrowed' || tr.Status === 'Overdue' || tr.Status === 'Lost') {
          return sum + Math.max(1, tr.Quantity ?? 1);
        }
        return sum;
      }, 0);
      if (bookForm.Copies < activeBorrowed) {
        setBookError(
          tri(
            `د نسخو شمېر تر مستعار/ورک شوو نسخو (${activeBorrowed}) کم نشي کېدای.`,
            `تعداد نسخ نمی‌تواند کمتر از نسخ امانت/گم‌شده (${activeBorrowed}) باشد.`,
            `Copies cannot be fewer than currently active/lost loans (${activeBorrowed}).`,
          ),
        );
        return;
      }

      const nextAvail = Math.max(0, bookForm.Copies - activeBorrowed);
      updateDb(
        (prev) => ({
          ...prev,
          libraryBooks: prev.libraryBooks.map((b) =>
            b.Id === editingBookId
              ? {
                  ...b,
                  ...bookForm,
                  AvailableCopies: nextAvail,
                }
              : b,
          ),
        }),
        {
          action: 'UPDATE',
          module: 'Library',
          recordId: editingBookId,
          details: `Updated library book ${bookForm.Title}`,
        },
      );
    } else {
      const id = uid('lb');
      updateDb(
        (prev) => ({
          ...prev,
          libraryBooks: [
            {
              Id: id,
              ...bookForm,
              AvailableCopies: bookForm.Copies,
            },
            ...prev.libraryBooks,
          ],
        }),
        {
          action: 'CREATE',
          module: 'Library',
          recordId: id,
          details: `Added library book ${bookForm.Title}`,
        },
      );
    }
    setBookModalOpen(false);
    setEditingBookId(null);
  };

  const openCreateLoan = () => {
    setLoanError('');
    setEditingLoanId(null);
    setLoanForm({
      BookId: db.libraryBooks[0]?.Id || '',
      BorrowerType: 'Student',
      StudentId: db.students[0]?.Id || '',
      PersonnelId: db.personnel[0]?.Id || '',
      Quantity: 1,
      IssueDate: todayShamsiISO(),
      DueDate: addDaysShamsi(new Date(), 14),
      ReturnDate: '',
      Status: 'Borrowed',
      Notes: '',
    });
    setLoanModalOpen(true);
  };

  const openEditLoan = (tr: LibraryTransaction) => {
    setLoanError('');
    setEditingLoanId(tr.Id);
    const bType = tr.BorrowerType || (tr.PersonnelId ? 'Personnel' : 'Student');
    setLoanForm({
      BookId: tr.BookId,
      BorrowerType: bType,
      StudentId: tr.StudentId || db.students[0]?.Id || '',
      PersonnelId: tr.PersonnelId || db.personnel[0]?.Id || '',
      Quantity: Math.max(1, tr.Quantity ?? 1),
      IssueDate: tr.IssueDate,
      DueDate: tr.DueDate,
      ReturnDate: tr.ReturnDate || '',
      Status: tr.Status,
      Notes: tr.Notes || '',
    });
    setLoanModalOpen(true);
  };

  const handleSaveLoan = (e: React.FormEvent) => {
    e.preventDefault();
    const targetBook = db.libraryBooks.find((b) => b.Id === loanForm.BookId);
    if (!targetBook || loanForm.Quantity <= 0) return;
    if (loanForm.BorrowerType === 'Student' && !loanForm.StudentId) return;
    if (loanForm.BorrowerType === 'Personnel' && !loanForm.PersonnelId) return;

    // Exclude the edited transaction itself when checking available copies
    const otherTransactions = editingLoanId
      ? db.libraryTransactions.filter((tr) => tr.Id !== editingLoanId)
      : db.libraryTransactions;
    const availForBook = computeLibraryAvailableCopies(targetBook, otherTransactions);
    const isConsumingLoan = loanForm.Status !== 'Returned';

    if (isConsumingLoan && loanForm.Quantity > availForBook) {
      setLoanError(
        tri(
          `په کتابتون کې د دې کتاب یوازې ${availForBook} نسخې موجودې دي.`,
          `در کتابخانه فقط ${availForBook} جلد از این کتاب موجود است.`,
          `Only ${availForBook} copies are currently available.`,
        ),
      );
      return;
    }

    const recordId = editingLoanId || uid('lt');
    const nextTx: LibraryTransaction = {
      Id: recordId,
      BookId: loanForm.BookId,
      BorrowerType: loanForm.BorrowerType,
      StudentId: loanForm.BorrowerType === 'Student' ? loanForm.StudentId : '',
      PersonnelId: loanForm.BorrowerType === 'Personnel' ? loanForm.PersonnelId : undefined,
      Quantity: loanForm.Quantity,
      IssueDate: loanForm.IssueDate || todayShamsiISO(),
      DueDate: loanForm.DueDate,
      ReturnDate:
        loanForm.Status === 'Returned'
          ? loanForm.ReturnDate || todayShamsiISO()
          : loanForm.ReturnDate,
      Status: loanForm.Status,
      Notes: loanForm.Notes.trim(),
    };

    updateDb(
      (prev) => {
        const nextTransactions = editingLoanId
          ? prev.libraryTransactions.map((tr) => (tr.Id === editingLoanId ? nextTx : tr))
          : [nextTx, ...prev.libraryTransactions];
        return {
          ...prev,
          libraryTransactions: nextTransactions,
          libraryBooks: prev.libraryBooks.map((b) => ({
            ...b,
            AvailableCopies: computeLibraryAvailableCopies(b, nextTransactions),
          })),
        };
      },
      {
        action: editingLoanId ? 'UPDATE_LOAN' : 'ISSUE_BOOK',
        module: 'Library',
        recordId,
        details: `${editingLoanId ? 'Updated' : 'Issued'} library book ${targetBook.Title}`,
      },
    );

    setLoanModalOpen(false);
    setEditingLoanId(null);
  };

  const openReturnModal = (tr: LibraryTransaction) => {
    setReturnTargetLoan(tr);
    setReturnForm({
      ReturnDate: todayShamsiISO(),
      ReturnCondition: 'Good',
      Status: 'Returned',
      Notes: tr.Notes || '',
    });
  };

  const handleConfirmReturn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnTargetLoan) return;
    const book = db.libraryBooks.find((b) => b.Id === returnTargetLoan.BookId);
    const finalStatus: LibraryTransaction['Status'] =
      returnForm.Status === 'Lost' || returnForm.ReturnCondition === 'Lost' ? 'Lost' : 'Returned';

    updateDb(
      (prev) => {
        const nextTransactions = prev.libraryTransactions.map((tr) =>
          tr.Id === returnTargetLoan.Id
            ? {
                ...tr,
                Status: finalStatus,
                ReturnDate: finalStatus === 'Returned' ? returnForm.ReturnDate || todayShamsiISO() : '',
                ReturnCondition: returnForm.ReturnCondition,
                Notes: returnForm.Notes.trim(),
              }
            : tr,
        );
        return {
          ...prev,
          libraryTransactions: nextTransactions,
          libraryBooks: prev.libraryBooks.map((b) => ({
            ...b,
            AvailableCopies: computeLibraryAvailableCopies(b, nextTransactions),
          })),
        };
      },
      {
        action: finalStatus === 'Lost' ? 'MARK_BOOK_LOST' : 'RETURN_BOOK',
        module: 'Library',
        recordId: returnTargetLoan.Id,
        details: `${finalStatus} library book ${book?.Title || ''}`,
      },
    );
    setReturnTargetLoan(null);
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    if (deleteTarget.kind === 'book') {
      updateDb(
        (prev) => ({
          ...prev,
          libraryBooks: prev.libraryBooks.filter((b) => b.Id !== deleteTarget.id),
          libraryTransactions: prev.libraryTransactions.filter((tr) => tr.BookId !== deleteTarget.id),
        }),
        {
          action: 'DELETE',
          module: 'Library',
          recordId: deleteTarget.id,
          details: `Deleted library book ${deleteTarget.label}`,
        },
      );
    } else {
      updateDb(
        (prev) => {
          const nextTransactions = prev.libraryTransactions.filter((tr) => tr.Id !== deleteTarget.id);
          return {
            ...prev,
            libraryTransactions: nextTransactions,
            libraryBooks: prev.libraryBooks.map((b) => ({
              ...b,
              AvailableCopies: computeLibraryAvailableCopies(b, nextTransactions),
            })),
          };
        },
        {
          action: 'DELETE',
          module: 'Library',
          recordId: deleteTarget.id,
          details: `Deleted library loan ${deleteTarget.label}`,
        },
      );
    }
    setDeleteTarget(null);
  };

  const exportConfig = (() => {
    if (tab === 'books') {
      return {
        title: tri('د عمومي کتابتون کتابونه', 'کتاب‌های کتابخانه عمومی', 'General Library Catalog'),
        filename: 'general-library-books',
        headers: [
          t.code,
          tri('د کتاب نوم', 'عنوان کتاب', 'Title'),
          tri('لیکوال', 'نویسنده', 'Author'),
          tri('کټګوري', 'کتگوری', 'Category'),
          tri('ژبه', 'زبان', 'Language'),
          tri('المارۍ', 'قفسه', 'Shelf'),
          tri('حالت', 'حالت', 'Condition'),
          tri('موجود / ټول', 'موجود / کل', 'Available / Copies'),
          tri('فی قیمت', 'قیمت فی واحد', 'Unit Price'),
          tri('عمومي ارزښت', 'ارزش کل', 'Total Value'),
        ],
        rows: filteredBooks.map((b) => [
          b.Code,
          b.Title,
          b.Author,
          b.Category || '—',
          b.Language || '—',
          b.Shelf || '—',
          getLibraryBookConditionLabel(b.Condition, lang),
          `${computeLibraryAvailableCopies(b, db.libraryTransactions)} / ${b.Copies}`,
          b.UnitPrice || 0,
          (Number(b.Copies) || 0) * (Number(b.UnitPrice) || 0),
        ]),
      };
    }
    if (tab === 'circulation') {
      return {
        title: tri('د کتابتون توزیع او بیرته راټولول', 'توزیع و جمع‌آوری کتابخانه', 'Library Circulation'),
        filename: 'general-library-circulation',
        headers: [
          tri('کتاب', 'کتاب', 'Book'),
          tri('اخیستونکی', 'امانت‌گیرنده', 'Borrower'),
          tri('تعداد', 'تعداد', 'Qty'),
          tri('توزیع نېټه', 'تاریخ توزیع', 'Issue Date'),
          tri('د راوړلو نېټه', 'موعد برگشت', 'Due Date'),
          tri('د تسلیمۍ نېټه', 'تاریخ برگشت', 'Return Date'),
          t.status,
        ],
        rows: filteredLoans.map((tr) => {
          const eff = computeEffectiveLibraryLoanStatus(tr, todayISO);
          return [
            db.libraryBooks.find((b) => b.Id === tr.BookId)?.Title || tr.BookId,
            getBorrowerLabel(tr),
            Math.max(1, tr.Quantity ?? 1),
            formatShamsiDate(tr.IssueDate, lang),
            formatShamsiDate(tr.DueDate, lang),
            tr.ReturnDate ? formatShamsiDate(tr.ReturnDate, lang) : '—',
            getLibraryLoanStatusLabel(eff, lang),
          ];
        }),
      };
    }
    return {
      title: tri('د عمومي کتابتون جامع راپور', 'گزارش جامع کتابخانه عمومی', 'General Library Report'),
      filename: 'general-library-report',
      headers: [
        tri('کټګوري', 'کتگوری', 'Category'),
        tri('د کتابونو شمېر', 'تعداد عناوین', 'Titles'),
        tri('ټولې نسخې', 'کل نسخ', 'Total Copies'),
        tri('موجودې نسخې', 'نسخ موجود', 'Available'),
        tri('ارزښت', 'ارزش', 'Valuation'),
      ],
      rows: categoryBreakdown.map((c) => [
        c.category,
        c.titles,
        c.copies,
        c.available,
        `${c.value.toLocaleString()} ${t.currency}`,
      ]),
    };
  })();

  return (
    <div className="space-y-5" data-testid="general-library-view">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-xl border border-slate-200/80 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{tri('ټول کتابونه / نسخې', 'کل عناوین / نسخ', 'Titles / Copies')}</span>
            <BookOpen className="w-4 h-4 text-teal-700" />
          </div>
          <div className="mt-1.5 text-lg font-bold text-slate-900 font-mono-num tabular-nums">
            {summary.totalTitles} <span className="text-xs font-normal text-slate-500">/ {summary.totalCopies} {tri('نسخې', 'جلد', 'copies')}</span>
          </div>
        </div>

        <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/40 p-4">
          <div className="flex items-center justify-between text-xs text-emerald-800">
            <span>{tri('موجودې نسخې', 'نسخ موجود', 'Available Copies')}</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="mt-1.5 text-lg font-bold text-emerald-900 font-mono-num tabular-nums">
            {summary.totalAvailable}
          </div>
        </div>

        <div className="rounded-xl border border-sky-200/70 bg-sky-50/40 p-4">
          <div className="text-xs text-sky-800">
            {tri('توزیع / امانت شوي', 'امانت / توزیع‌شده', 'Borrowed / Issued')}
          </div>
          <div className="mt-1.5 text-lg font-bold text-sky-900 font-mono-num tabular-nums">
            {summary.activeBorrowed} <span className="text-xs font-normal text-sky-700">· {summary.returnedCount} {tri('راټول شوي', 'برگشت', 'ret')}</span>
          </div>
        </div>

        <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-4">
          <div className="flex items-center justify-between text-xs text-amber-800">
            <span>{tri('وخت تېر / ورک شوي', 'تاریخ‌گذشته / گم‌شده', 'Overdue / Lost')}</span>
            <AlertTriangle className="w-4 h-4 text-amber-700" />
          </div>
          <div className="mt-1.5 text-lg font-bold text-amber-900 font-mono-num tabular-nums">
            {summary.overdueCount} / {summary.lostCount}
          </div>
        </div>

        <div className="col-span-2 lg:col-span-1 rounded-xl border border-teal-200/80 bg-teal-50/50 p-4">
          <div className="text-xs text-teal-800">
            {tri('د کتابتون عمومي ارزښت', 'ارزش عمومی کتابخانه', 'Library Total Value')}
          </div>
          <div className="mt-1.5 text-lg font-bold text-teal-950 font-mono-num tabular-nums">
            {summary.totalValue.toLocaleString()} {t.currency}
          </div>
        </div>
      </div>

      {/* Sub-navigation Tabs & Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
          {(
            [
              { id: 'books', label: tri('د کتابونو ثبت او لیست', 'ثبت و فهرست کتاب‌ها', 'Books Catalog') },
              { id: 'circulation', label: tri('توزیع او بیرته راټولول', 'توزیع و جمع‌آوری (امانت)', 'Distribution & Returns') },
              { id: 'reports', label: tri('راپورونه او احصایه', 'گزارش‌ها و احصائیه', 'Reports & Analytics') },
            ] as const
          )
            .filter((item) => canAccessSubTab(userAccess, 'library', item.id))
            .map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setSearch('');
              }}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                tab === item.id ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExportButtons
            title={exportConfig.title}
            filename={exportConfig.filename}
            headers={exportConfig.headers}
            rows={exportConfig.rows}
          />
          {tab === 'books' && (
            <>
              <ExcelImportButton kind="libraryBooks" />
              <button
                type="button"
                onClick={openAddBook}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{tri('نوی کتاب ثبت', 'ثبت کتاب جدید', 'Add Book')}</span>
              </button>
            </>
          )}
          {tab === 'circulation' && (
            <button
              type="button"
              onClick={openCreateLoan}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{tri('کتاب توزیع / امانت', 'توزیع / امانت کتاب', 'Issue Book')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Search & Filter Toolbar (Books & Circulation) */}
      {tab !== 'reports' && (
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

          {tab === 'books' && (
            <>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label={tri('کټګوري', 'کتگوری', 'Category')}
                className={selectInlineClassName}
              >
                <option value="ALL">{tri('ټولې کټګورۍ', 'همه کتگوری‌ها', 'All Categories')}</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <select
                value={conditionFilter}
                onChange={(e) => setConditionFilter(e.target.value)}
                aria-label={t.status}
                className={selectInlineClassName}
              >
                <option value="ALL">{t.all}</option>
                {BOOK_CONDITIONS.map((c) => (
                  <option key={c} value={c}>
                    {getLibraryBookConditionLabel(c, lang)}
                  </option>
                ))}
              </select>
            </>
          )}

          {tab === 'circulation' && (
            <>
              <select
                value={borrowerTypeFilter}
                onChange={(e) => setBorrowerTypeFilter(e.target.value as 'ALL' | 'Student' | 'Personnel')}
                aria-label={tri('اخیستونکی ډول', 'نوع امانت‌گیرنده', 'Borrower Type')}
                className={selectInlineClassName}
              >
                <option value="ALL">{tri('ټول اخیستونکي', 'همه امانت‌گیرندگان', 'All Borrowers')}</option>
                <option value="Student">{tri('شاګردان', 'شاگردان', 'Students')}</option>
                <option value="Personnel">{tri('کارکوونکي او استادان', 'پرسونل و اساتید', 'Personnel & Teachers')}</option>
              </select>
              <select
                value={loanStatusFilter}
                onChange={(e) => setLoanStatusFilter(e.target.value)}
                aria-label={t.status}
                className={selectInlineClassName}
              >
                <option value="ALL">{t.all}</option>
                <option value="Borrowed">{getLibraryLoanStatusLabel('Borrowed', lang)}</option>
                <option value="Returned">{getLibraryLoanStatusLabel('Returned', lang)}</option>
                <option value="Overdue">{getLibraryLoanStatusLabel('Overdue', lang)}</option>
                <option value="Lost">{getLibraryLoanStatusLabel('Lost', lang)}</option>
              </select>
            </>
          )}
        </div>
      )}

      {/* TAB 1: Books Catalog */}
      {tab === 'books' && (
        filteredBooks.length === 0 ? (
          <EmptyState title={t.noRecords} actionLabel={tri('نوی کتاب ثبت', 'ثبت کتاب جدید', 'Add Book')} onAction={openAddBook} />
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{t.code}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('د کتاب نوم', 'عنوان کتاب', 'Title')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('لیکوال', 'نویسنده', 'Author')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('کټګوري', 'کتگوری', 'Category')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('المارۍ / ځای', 'قفسه / موقعیت', 'Shelf / Location')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('حالت', 'حالت', 'Condition')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('موجود / ټول', 'موجود / کل', 'Available / Copies')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('عمومي ارزښت', 'ارزش کل', 'Total Value')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredBooks.map((b) => {
                  const avail = computeLibraryAvailableCopies(b, db.libraryTransactions);
                  const rowValue = (Number(b.Copies) || 0) * (Number(b.UnitPrice) || 0);
                  const activeCount = Math.max(0, b.Copies - avail);
                  return (
                    <tr key={b.Id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono-num text-slate-600 whitespace-nowrap">{b.Code}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        <div>{b.Title}</div>
                        {(b.Language || b.Source) && (
                          <div className="text-[11px] text-slate-500">
                            {[b.Language, b.Source].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{b.Author || '—'}</td>
                      <td className="px-4 py-3 text-slate-600">{b.Category || '—'}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {[b.Shelf, b.Location].filter(Boolean).join(' · ') || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <StatusText
                          label={getLibraryBookConditionLabel(b.Condition, lang)}
                          tone={
                            b.Condition === 'New' || b.Condition === 'Good'
                              ? 'success'
                              : b.Condition === 'Worn'
                                ? 'warning'
                                : 'danger'
                          }
                        />
                      </td>
                      <td className="px-4 py-3 text-end font-mono-num font-semibold text-slate-900 tabular-nums">
                        <span className={avail === 0 ? 'text-rose-700' : 'text-teal-800'}>{avail}</span> / {b.Copies}
                      </td>
                      <td className="px-4 py-3 text-end font-mono-num text-slate-700 tabular-nums whitespace-nowrap">
                        {rowValue > 0 ? `${rowValue.toLocaleString()} ${t.currency}` : '—'}
                      </td>
                      <td className="px-4 py-3 text-end whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2.5">
                          <button
                            type="button"
                            onClick={() => openEditBook(b)}
                            aria-label={`${t.edit} ${b.Title}`}
                            className="inline-flex items-center gap-1 text-teal-700 hover:underline cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>{t.edit}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({
                                kind: 'book',
                                id: b.Id,
                                label: b.Title,
                                activeLoans: activeCount,
                              })
                            }
                            aria-label={`${t.delete} ${b.Title}`}
                            className="inline-flex items-center gap-1 text-red-600 hover:underline cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{t.delete}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* TAB 2: Circulation (Distribution & Collection) */}
      {tab === 'circulation' && (
        filteredLoans.length === 0 ? (
          <EmptyState
            title={t.noRecords}
            actionLabel={tri('کتاب توزیع / امانت', 'توزیع / امانت کتاب', 'Issue Book')}
            onAction={openCreateLoan}
          />
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{tri('کتاب', 'کتاب', 'Book')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('اخیستونکی', 'امانت‌گیرنده', 'Borrower')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('تعداد', 'تعداد', 'Qty')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('د توزیع نېټه', 'تاریخ توزیع', 'Issue Date')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('د راوړلو نېټه', 'موعد برگشت', 'Due Date')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('د تسلیمۍ نېټه', 'تاریخ تسلیمی', 'Return Date')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.status}</th>
                  <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLoans.map((tr) => {
                  const book = db.libraryBooks.find((b) => b.Id === tr.BookId);
                  const effStatus = computeEffectiveLibraryLoanStatus(tr, todayISO);
                  return (
                    <tr key={tr.Id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900">
                        <div>{book?.Title || tr.BookId}</div>
                        {tr.Notes && <div className="text-[11px] text-slate-500">{tr.Notes}</div>}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{getBorrowerLabel(tr)}</td>
                      <td className="px-4 py-3 text-end font-mono-num">{Math.max(1, tr.Quantity ?? 1)}</td>
                      <td className="px-4 py-3 font-mono-num text-slate-600">{formatShamsiDate(tr.IssueDate, lang)}</td>
                      <td className="px-4 py-3 font-mono-num text-slate-600">{formatShamsiDate(tr.DueDate, lang)}</td>
                      <td className="px-4 py-3 font-mono-num text-slate-600">
                        {tr.ReturnDate ? (
                          <div>
                            <span>{formatShamsiDate(tr.ReturnDate, lang)}</span>
                            {tr.ReturnCondition && (
                              <span className="text-[11px] text-slate-500 ms-1">
                                ({getLibraryBookConditionLabel(tr.ReturnCondition, lang)})
                              </span>
                            )}
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <StatusText
                          label={getLibraryLoanStatusLabel(effStatus, lang)}
                          tone={
                            effStatus === 'Returned'
                              ? 'success'
                              : effStatus === 'Lost' || effStatus === 'Overdue'
                                ? 'danger'
                                : 'warning'
                          }
                        />
                      </td>
                      <td className="px-4 py-3 text-end whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2.5">
                          {effStatus !== 'Returned' && (
                            <button
                              type="button"
                              onClick={() => openReturnModal(tr)}
                              aria-label={`${tri('بیرته راټولول', 'جمع‌آوری / برگشت', 'Collect / Return')} ${book?.Title || ''}`}
                              className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-medium cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>{tri('بیرته راټولول', 'تحویل‌گیری', 'Collect')}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditLoan(tr)}
                            aria-label={`${t.edit} ${book?.Title || ''}`}
                            className="inline-flex items-center gap-1 text-teal-700 hover:underline cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>{t.edit}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({
                                kind: 'loan',
                                id: tr.Id,
                                label: `${book?.Title || ''} — ${getBorrowerNameOnly(tr)}`,
                              })
                            }
                            aria-label={`${t.delete} ${book?.Title || ''}`}
                            className="inline-flex items-center gap-1 text-red-600 hover:underline cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{t.delete}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* TAB 3: Reports & Analytics */}
      {tab === 'reports' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Category Breakdown Infographic */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  {tri('د کټګوریو له مخې د کتابتون وېش او ارزښت', 'توزیع و ارزش کتابخانه بر اساس کتگوری', 'Library Breakdown & Valuation by Category')}
                </h3>
                <span className="text-xs font-mono-num font-bold text-teal-800">
                  {summary.totalValue.toLocaleString()} {t.currency}
                </span>
              </div>
              {categoryBreakdown.length === 0 ? (
                <p className="text-xs text-slate-500">{t.noRecords}</p>
              ) : (
                <div className="space-y-3">
                  {categoryBreakdown.map((c) => {
                    const pct = summary.totalCopies > 0 ? Math.round((c.copies / summary.totalCopies) * 100) : 0;
                    return (
                      <div key={c.category} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-800">
                            {c.category} ({c.titles} {tri('عناوین', 'عنوان', 'titles')})
                          </span>
                          <span className="font-mono-num text-slate-600 tabular-nums">
                            {c.available}/{c.copies} · {c.value.toLocaleString()} {t.currency}
                          </span>
                        </div>
                        <div className="h-2 w-full rounded bg-slate-100 overflow-hidden">
                          <div className="h-full rounded bg-teal-600" style={{ width: `${Math.max(6, pct)}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Most Borrowed Books */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  {tri('تر ټولو ډېر توزیع شوي کتابونه', 'پرمصرف‌ترین / پرامانت‌ترین کتاب‌ها', 'Most Circulated Books')}
                </h3>
                <span className="text-xs text-slate-500">
                  {db.libraryTransactions.length} {tri('ټولې معاملې', 'کل امانات', 'total loans')}
                </span>
              </div>
              {topBorrowedBooks.length === 0 ? (
                <p className="text-xs text-slate-500">{t.noRecords}</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {topBorrowedBooks.map(({ book, count }) => (
                    <div key={book.Id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 truncate">{book.Title}</div>
                        <div className="text-[11px] text-slate-500 truncate">{book.Author}</div>
                      </div>
                      <span className="rounded-md bg-teal-50 px-2.5 py-1 font-mono-num font-semibold text-teal-800 shrink-0">
                        {count} {tri('ځله / نسخې', 'مورد', 'loans')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Overdue & Lost Books Report Table */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">
                {tri('د وخت تېرو او ورک شوو کتابونو راپور', 'گزارش کتاب‌های تاریخ‌گذشته و گم‌شده', 'Overdue & Lost Books Report')}
              </h3>
              <StatusText
                label={`${overdueAndLostLoans.length} ${tri('مورده', 'مورد', 'items')}`}
                tone={overdueAndLostLoans.length > 0 ? 'danger' : 'success'}
              />
            </div>
            {overdueAndLostLoans.length === 0 ? (
              <div className="px-5 py-6 text-xs text-slate-500 text-center">
                {tri('هیڅ وخت تېر یا ورک شوی کتاب نشته.', 'هیچ کتاب تاریخ‌گذشته یا گم‌شده وجود ندارد.', 'No overdue or lost books.')}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-4 py-3 text-start font-semibold">{tri('کتاب', 'کتاب', 'Book')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{tri('اخیستونکی', 'امانت‌گیرنده', 'Borrower')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{tri('د راوړلو موعد', 'موعد برگشت', 'Due Date')}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.status}</th>
                      <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {overdueAndLostLoans.map((tr) => {
                      const book = db.libraryBooks.find((b) => b.Id === tr.BookId);
                      const eff = computeEffectiveLibraryLoanStatus(tr, todayISO);
                      return (
                        <tr key={tr.Id}>
                          <td className="px-4 py-3 font-medium text-slate-900">{book?.Title || tr.BookId}</td>
                          <td className="px-4 py-3 text-slate-700">{getBorrowerLabel(tr)}</td>
                          <td className="px-4 py-3 font-mono-num text-rose-700">{formatShamsiDate(tr.DueDate, lang)}</td>
                          <td className="px-4 py-3">
                            <StatusText label={getLibraryLoanStatusLabel(eff, lang)} tone="danger" />
                          </td>
                          <td className="px-4 py-3 text-end">
                            <button
                              type="button"
                              onClick={() => openReturnModal(tr)}
                              className="text-xs font-medium text-teal-700 hover:underline cursor-pointer"
                            >
                              {tri('بیرته راټولول / تصفیه', 'تحویل‌گیری / تصفیه', 'Collect / Resolve')}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Book Add/Edit Modal */}
      <Modal
        open={bookModalOpen}
        onClose={() => setBookModalOpen(false)}
        title={
          editingBookId
            ? tri('د کتاب معلومات سمول', 'ویرایش مشخصات کتاب', 'Edit Library Book')
            : tri('نوی کتاب ثبتول', 'ثبت کتاب جدید', 'Register Library Book')
        }
        size="lg"
      >
        <form onSubmit={handleSaveBook} className="space-y-3">
          {bookError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {bookError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={t.code} required>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={bookForm.Code}
                  onChange={(e) => setBookForm({ ...bookForm, Code: e.target.value })}
                  required
                />
              )}
            </Field>
            <Field label={tri('د کتاب نوم / سرلیک', 'عنوان کتاب', 'Book Title')} required>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={bookForm.Title}
                  onChange={(e) => setBookForm({ ...bookForm, Title: e.target.value })}
                  required
                />
              )}
            </Field>
            <Field label={tri('لیکوال', 'نویسنده', 'Author')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={bookForm.Author}
                  onChange={(e) => setBookForm({ ...bookForm, Author: e.target.value })}
                />
              )}
            </Field>
            <Field label={tri('کټګوري / موضوع', 'کتگوری / موضوع', 'Category')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={bookForm.Category}
                  onChange={(e) => setBookForm({ ...bookForm, Category: e.target.value })}
                />
              )}
            </Field>
            <Field label={tri('ژبه', 'زبان', 'Language')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={bookForm.Language}
                  onChange={(e) => setBookForm({ ...bookForm, Language: e.target.value })}
                />
              )}
            </Field>
            <Field label={tri('نسخې (ټول تعداد)', 'تعداد نسخ', 'Total Copies')} required>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={1}
                  className={inputClassName}
                  value={bookForm.Copies}
                  onChange={(e) => setBookForm({ ...bookForm, Copies: Number(e.target.value) })}
                  required
                />
              )}
            </Field>
            <Field label={tri('د یوې نسخې ارزښت / قیمت', 'قیمت هر جلد', 'Unit Price')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={0}
                  className={inputClassName}
                  value={bookForm.UnitPrice}
                  onChange={(e) => setBookForm({ ...bookForm, UnitPrice: Number(e.target.value) })}
                />
              )}
            </Field>
            <Field label={tri('حالت', 'حالت', 'Condition')}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={bookForm.Condition}
                  onChange={(e) =>
                    setBookForm({ ...bookForm, Condition: e.target.value as LibraryBook['Condition'] })
                  }
                >
                  {BOOK_CONDITIONS.map((c) => (
                    <option key={c} value={c}>
                      {getLibraryBookConditionLabel(c, lang)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label={tri('سرچینه', 'منبع', 'Source')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={bookForm.Source}
                  onChange={(e) => setBookForm({ ...bookForm, Source: e.target.value })}
                />
              )}
            </Field>
            <Field label={tri('المارۍ شمېره', 'شماره قفسه', 'Shelf')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={bookForm.Shelf}
                  onChange={(e) => setBookForm({ ...bookForm, Shelf: e.target.value })}
                />
              )}
            </Field>
            <Field label={tri('ځای / برخه', 'بخش / موقعیت', 'Location')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={bookForm.Location}
                  onChange={(e) => setBookForm({ ...bookForm, Location: e.target.value })}
                />
              )}
            </Field>
            <Field label={t.notes}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={bookForm.Notes}
                  onChange={(e) => setBookForm({ ...bookForm, Notes: e.target.value })}
                />
              )}
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setBookModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
            >
              {t.save}
            </button>
          </div>
        </form>
      </Modal>

      {/* Loan Create / Edit Modal */}
      <Modal
        open={loanModalOpen}
        onClose={() => setLoanModalOpen(false)}
        title={
          editingLoanId
            ? tri('د امانت / توزیع سمون', 'ویرایش امانت کتاب', 'Edit Book Loan')
            : tri('د کتاب توزیع / امانت ورکول', 'توزیع / امانت دادن کتاب', 'Issue Library Book')
        }
        size="md"
      >
        <form onSubmit={handleSaveLoan} className="space-y-3">
          {loanError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {loanError}
            </div>
          )}
          <Field label={tri('کتاب', 'کتاب', 'Book')} required>
            {(id) => (
              <select
                id={id}
                className={selectClassName}
                value={loanForm.BookId}
                onChange={(e) => setLoanForm({ ...loanForm, BookId: e.target.value })}
                required
              >
                {db.libraryBooks.map((b) => {
                  const avail = computeLibraryAvailableCopies(
                    b,
                    editingLoanId
                      ? db.libraryTransactions.filter((tr) => tr.Id !== editingLoanId)
                      : db.libraryTransactions,
                  );
                  return (
                    <option key={b.Id} value={b.Id}>
                      {b.Title} ({tri('موجود', 'موجود', 'Avail')}: {avail})
                    </option>
                  );
                })}
              </select>
            )}
          </Field>

          <Field label={tri('اخیستونکی ډول', 'نوع امانت‌گیرنده', 'Borrower Type')}>
            {() => (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setLoanForm({ ...loanForm, BorrowerType: 'Student' })}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer ${
                    loanForm.BorrowerType === 'Student'
                      ? 'border-teal-700 bg-teal-50 text-teal-900'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  {tri('شاګرد', 'شاگرد', 'Student')}
                </button>
                <button
                  type="button"
                  onClick={() => setLoanForm({ ...loanForm, BorrowerType: 'Personnel' })}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer ${
                    loanForm.BorrowerType === 'Personnel'
                      ? 'border-teal-700 bg-teal-50 text-teal-900'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  {tri('استاد / کارکوونکی', 'استاد / پرسونل', 'Teacher / Staff')}
                </button>
              </div>
            )}
          </Field>

          {loanForm.BorrowerType === 'Student' ? (
            <Field label={tri('شاګرد', 'شاگرد', 'Student')} required>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={loanForm.StudentId}
                  onChange={(e) => setLoanForm({ ...loanForm, StudentId: e.target.value })}
                  required
                >
                  {db.students.map((s) => (
                    <option key={s.Id} value={s.Id}>
                      {s.FirstName} {s.FatherName} ({s.StudentCode})
                    </option>
                  ))}
                </select>
              )}
            </Field>
          ) : (
            <Field label={tri('استاد / کارکوونکی', 'استاد / پرسونل', 'Personnel')} required>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={loanForm.PersonnelId}
                  onChange={(e) => setLoanForm({ ...loanForm, PersonnelId: e.target.value })}
                  required
                >
                  {db.personnel.map((p) => (
                    <option key={p.Id} value={p.Id}>
                      {p.FirstName} {p.FatherName} ({p.PersonnelCode})
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={tri('تعداد', 'تعداد', 'Quantity')} required>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={1}
                  className={inputClassName}
                  value={loanForm.Quantity}
                  onChange={(e) => setLoanForm({ ...loanForm, Quantity: Number(e.target.value) })}
                  required
                />
              )}
            </Field>
            {editingLoanId && (
              <Field label={t.status}>
                {(id) => (
                  <select
                    id={id}
                    className={selectClassName}
                    value={loanForm.Status}
                    onChange={(e) =>
                      setLoanForm({
                        ...loanForm,
                        Status: e.target.value as LibraryTransaction['Status'],
                      })
                    }
                  >
                    <option value="Borrowed">{getLibraryLoanStatusLabel('Borrowed', lang)}</option>
                    <option value="Returned">{getLibraryLoanStatusLabel('Returned', lang)}</option>
                    <option value="Overdue">{getLibraryLoanStatusLabel('Overdue', lang)}</option>
                    <option value="Lost">{getLibraryLoanStatusLabel('Lost', lang)}</option>
                  </select>
                )}
              </Field>
            )}
          </div>

          <Field label={tri('د توزیع نېټه', 'تاریخ توزیع', 'Issue Date')}>
            {(id) => (
              <ShamsiDateInput
                id={id}
                value={loanForm.IssueDate}
                onChange={(val) => setLoanForm({ ...loanForm, IssueDate: val })}
              />
            )}
          </Field>
          <Field label={tri('د بیرته راوړلو نېټه', 'موعد برگشت', 'Due Date')}>
            {(id) => (
              <ShamsiDateInput
                id={id}
                value={loanForm.DueDate}
                onChange={(val) => setLoanForm({ ...loanForm, DueDate: val })}
              />
            )}
          </Field>
          <Field label={t.notes}>
            {(id) => (
              <input
                id={id}
                className={inputClassName}
                value={loanForm.Notes}
                onChange={(e) => setLoanForm({ ...loanForm, Notes: e.target.value })}
              />
            )}
          </Field>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setLoanModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
            >
              {t.save}
            </button>
          </div>
        </form>
      </Modal>

      {/* Collect / Return Book Modal */}
      <Modal
        open={Boolean(returnTargetLoan)}
        onClose={() => setReturnTargetLoan(null)}
        title={tri('د کتاب بیرته راټولول / تسلیمول', 'تحویل‌گیری و ثبت برگشت کتاب', 'Collect / Return Book')}
        size="md"
      >
        <form onSubmit={handleConfirmReturn} className="space-y-3">
          {returnTargetLoan && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
              <strong>{db.libraryBooks.find((b) => b.Id === returnTargetLoan.BookId)?.Title}</strong> ·{' '}
              {getBorrowerLabel(returnTargetLoan)}
            </div>
          )}
          <Field label={tri('د تسلیمۍ نتیجه', 'نتیجه تسلیمی', 'Return Status')}>
            {(id) => (
              <select
                id={id}
                className={selectClassName}
                value={returnForm.Status}
                onChange={(e) => setReturnForm({ ...returnForm, Status: e.target.value as 'Returned' | 'Lost' })}
              >
                <option value="Returned">{getLibraryLoanStatusLabel('Returned', lang)}</option>
                <option value="Lost">{getLibraryLoanStatusLabel('Lost', lang)}</option>
              </select>
            )}
          </Field>
          <Field label={tri('د کتاب حالت', 'حالت کتاب هنگام برگشت', 'Condition on Return')}>
            {(id) => (
              <select
                id={id}
                className={selectClassName}
                value={returnForm.ReturnCondition}
                onChange={(e) =>
                  setReturnForm({
                    ...returnForm,
                    ReturnCondition: e.target.value as NonNullable<LibraryTransaction['ReturnCondition']>,
                  })
                }
              >
                {RETURN_CONDITIONS.map((c) => (
                  <option key={c} value={c}>
                    {getLibraryBookConditionLabel(c, lang)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={tri('د تسلیمۍ نېټه', 'تاریخ تسلیمی', 'Return Date')}>
            {(id) => (
              <ShamsiDateInput
                id={id}
                value={returnForm.ReturnDate}
                onChange={(val) => setReturnForm({ ...returnForm, ReturnDate: val })}
              />
            )}
          </Field>
          <Field label={t.notes}>
            {(id) => (
              <input
                id={id}
                className={inputClassName}
                value={returnForm.Notes}
                onChange={(e) => setReturnForm({ ...returnForm, Notes: e.target.value })}
              />
            )}
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setReturnTargetLoan(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 cursor-pointer"
            >
              {tri('تایید او ثبت', 'تایید و ثبت', 'Confirm Collection')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title={t.delete}
        tone="danger"
        confirmLabel={t.delete}
        cancelLabel={t.cancel}
        message={
          deleteTarget?.kind === 'book' && deleteTarget.activeLoans > 0
            ? tri(
                `آیا ډاډه یاست چې «${deleteTarget.label}» حذف کړئ؟ اوس مهال ${deleteTarget.activeLoans} نسخې مستعار/فعالې دي او اړوند امانتونه به هم حذف شي.`,
                `آیا مطمئن هستید که «${deleteTarget.label}» را حذف کنید؟ در حال حاضر ${deleteTarget.activeLoans} نسخه امانت فعال دارد و ریکاردهای امانت آن نیز حذف خواهند شد.`,
                `Delete "${deleteTarget.label}"? It has ${deleteTarget.activeLoans} active loaned copies whose records will also be removed.`,
              )
            : `${t.confirmDelete} (${deleteTarget?.label || ''})`
        }
      />
    </div>
  );
};

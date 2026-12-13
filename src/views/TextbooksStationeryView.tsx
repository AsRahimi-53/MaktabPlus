import React, { useMemo, useState } from 'react';
import {
  BookCopy,
  Layers,
  Link2,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Users,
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
import { BulkDeleteModal } from '../components/common/BulkDeleteModal';
import { EmptyState, StatusText } from '../components/common/StatusText';
import { ExportButtons } from '../components/common/ExportButtons';
import { ExcelImportButton } from '../components/common/ExcelImportModal';
import {
  applyDistributionStockDelta,
  applyReturnStockDelta,
  computeSchoolAssetValuation,
  computeStationeryRemaining,
  computeTextbookRemaining,
} from '../logic/inventoryLibrary';
import { formatShamsiDate, todayShamsiISO } from '../utils/date';
import { getDistributionStatusLabel } from '../utils/labels';
import { canAccessSubTab } from '../logic/permissions';
import type {
  InventoryItem,
  StationeryDistribution,
  StationeryItem,
  StationeryReturn,
  Textbook,
  TextbookDistribution,
  TextbookReturn,
} from '../types/schema';

type DomainMode = 'textbooks' | 'stationery';
type SubTab = 'catalog' | 'distribution' | 'returns' | 'reports';

const CONDITION_CHOICES = [
  { value: 'نوی', ps: 'نوی', fa: 'جدید', en: 'New' },
  { value: 'ښه', ps: 'ښه', fa: 'خوب', en: 'Good' },
  { value: 'منځنی / کارول شوی', ps: 'منځنی / کارول شوی', fa: 'متوسط / کارکرده', en: 'Fair / Used' },
  { value: 'خراب شوی', ps: 'خراب شوی', fa: 'خراب‌شده', en: 'Damaged' },
];

export const TextbooksStationeryView: React.FC = () => {
  const { db, activeYearId, updateDb, canMutateNow, userAccess } = useDatabase();
  const canDeleteAssets = canMutateNow('textbooks', 'delete');
  const { lang, t, tri } = useI18n();

  const [domain, setDomain] = useState<DomainMode>('textbooks');
  const [subTab, setSubTab] = useModuleSubTab<SubTab>('textbooks', 'catalog');
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Modals: Textbook Catalog, Distribution, Return
  const [tbModalOpen, setTbModalOpen] = useState(false);
  const [editingTbId, setEditingTbId] = useState<string | null>(null);
  const [tbError, setTbError] = useState('');

  const [tbDistModalOpen, setTbDistModalOpen] = useState(false);
  const [editingTbDistId, setEditingTbDistId] = useState<string | null>(null);
  const [tbDistBulkMode, setTbDistBulkMode] = useState<'single' | 'class'>('single');
  const [tbDistError, setTbDistError] = useState('');

  const [tbReturnModalOpen, setTbReturnModalOpen] = useState(false);
  const [editingTbRetId, setEditingTbRetId] = useState<string | null>(null);
  const [tbReturnError, setTbReturnError] = useState('');

  // Modals: Stationery Catalog, Distribution, Return
  const [stModalOpen, setStModalOpen] = useState(false);
  const [editingStId, setEditingStId] = useState<string | null>(null);
  const [stError, setStError] = useState('');

  const [stDistModalOpen, setStDistModalOpen] = useState(false);
  const [editingStDistId, setEditingStDistId] = useState<string | null>(null);
  const [stDistBulkMode, setStDistBulkMode] = useState<'single' | 'class'>('single');
  const [stDistError, setStDistError] = useState('');

  const [stReturnModalOpen, setStReturnModalOpen] = useState(false);
  const [editingStRetId, setEditingStRetId] = useState<string | null>(null);
  const [stReturnError, setStReturnError] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'tb_item' | 'tb_dist' | 'tb_ret' | 'st_item' | 'st_dist' | 'st_ret'; id: string; label: string }
    | null
  >(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  // Forms
  const [tbForm, setTbForm] = useState({
    ClassId: '',
    SubjectId: '',
    BookName: '',
    ReceivedCount: 50,
    UnitPrice: 100,
    WarehouseSync: 'auto_new' as 'none' | 'auto_new' | string,
    Source: '',
    ReceiptDate: todayShamsiISO(),
    DocumentNumber: '',
    Notes: '',
  });

  const [tbDistForm, setTbDistForm] = useState({
    TextbookId: '',
    StudentId: '',
    ClassSectionId: '',
    Quantity: 1,
    IssueDate: todayShamsiISO(),
    Condition: 'نوی',
    Notes: '',
  });

  const [tbReturnForm, setTbReturnForm] = useState({
    DistributionId: '',
    ReturnDate: todayShamsiISO(),
    ReturnedQuantity: 1,
    LostQuantity: 0,
    DamagedQuantity: 0,
    Condition: 'ښه',
    Notes: '',
  });

  const [stForm, setStForm] = useState({
    Code: '',
    ItemName: '',
    Category: 'کتابچه او قلم',
    Unit: 'عدد',
    ReceivedCount: 50,
    UnitPrice: 50,
    WarehouseSync: 'auto_new' as 'none' | 'auto_new' | string,
    Source: '',
    ReceiptDate: todayShamsiISO(),
    DocumentNumber: '',
    Notes: '',
  });

  const [stDistForm, setStDistForm] = useState({
    StationeryItemId: '',
    StudentId: '',
    ClassSectionId: '',
    Quantity: 1,
    Date: todayShamsiISO(),
    Condition: 'نوی',
    Notes: '',
  });

  const [stReturnForm, setStReturnForm] = useState({
    DistributionId: '',
    ReturnDate: todayShamsiISO(),
    ReturnedQuantity: 1,
    LostDamagedQuantity: 0,
    Condition: 'ښه',
    Notes: '',
  });

  const valuation = useMemo(
    () => (db ? computeSchoolAssetValuation(db, activeYearId) : null),
    [db, activeYearId],
  );

  if (!db || !valuation) return null;

  const stationeryItems = db.stationeryItems || [];
  const stationeryReturns = db.stationeryReturns || [];
  const yearClassSections = db.classSections.filter((cs) => cs.SchoolYearId === activeYearId);

  const getClassName = (classId: string) =>
    db.classes.find((c) => c.Id === classId)?.Name || classId || '—';
  const getSubjectName = (subjectId: string) =>
    db.subjects.find((s) => s.Id === subjectId)?.Name || subjectId || '—';
  const getStudentLabel = (studentId: string) => {
    const stu = db.students.find((s) => s.Id === studentId);
    return stu ? `${stu.FirstName} ${stu.FatherName} (${stu.StudentCode})` : studentId;
  };
  const getStudentClassName = (studentId: string) => {
    const enr = db.studentEnrollments.find(
      (e) => e.StudentId === studentId && e.SchoolYearId === activeYearId && e.Status !== 'Withdrawn',
    );
    if (!enr) return '—';
    const cs = db.classSections.find((x) => x.Id === enr.ClassSectionId);
    if (!cs) return '—';
    const cls = db.classes.find((c) => c.Id === cs.ClassId)?.Name || '';
    const sec = db.sections.find((s) => s.Id === cs.SectionId)?.Name || '';
    return `${cls} (${sec})`;
  };
  const getInventoryName = (invId?: string) =>
    invId ? db.inventoryItems.find((i) => i.Id === invId)?.Name || invId : '';

  const yearTextbooks = db.textbooks.filter(
    (tb) => !tb.SchoolYearId || tb.SchoolYearId === activeYearId,
  );
  const yearStationeryItems = stationeryItems.filter(
    (st) => !st.SchoolYearId || st.SchoolYearId === activeYearId,
  );
  const yearTbIds = new Set(yearTextbooks.map((tb) => tb.Id));
  const yearStIds = new Set(yearStationeryItems.map((st) => st.Id));

  const yearTbDistributions = db.textbookDistribution.filter(
    (d) =>
      (!d.SchoolYearId && yearTbIds.has(d.TextbookId)) || d.SchoolYearId === activeYearId,
  );
  const yearTbReturns = db.textbookReturns.filter((r) =>
    yearTbDistributions.some((d) => d.Id === r.DistributionId),
  );

  const yearStDistributions = db.stationeryDistribution.filter(
    (d) => !d.SchoolYearId || d.SchoolYearId === activeYearId,
  );
  const yearStReturns = stationeryReturns.filter((r) =>
    yearStDistributions.some((d) => d.Id === r.DistributionId),
  );

  const q = search.trim().toLowerCase();

  const filteredTextbooks = yearTextbooks.filter((tb) => {
    const matchCls = classFilter === 'ALL' || tb.ClassId === classFilter;
    const matchQ =
      !q ||
      tb.BookName.toLowerCase().includes(q) ||
      getClassName(tb.ClassId).toLowerCase().includes(q) ||
      getSubjectName(tb.SubjectId).toLowerCase().includes(q) ||
      (tb.DocumentNumber || '').toLowerCase().includes(q);
    return matchCls && matchQ;
  });

  const filteredTbDist = yearTbDistributions.filter((d) => {
    const tb = db.textbooks.find((x) => x.Id === d.TextbookId);
    const stuLabel = getStudentLabel(d.StudentId);
    const matchCls = classFilter === 'ALL' || tb?.ClassId === classFilter;
    const matchStatus = statusFilter === 'ALL' || d.Status === statusFilter;
    const matchQ =
      !q ||
      (tb?.BookName || '').toLowerCase().includes(q) ||
      stuLabel.toLowerCase().includes(q) ||
      (d.Notes || '').toLowerCase().includes(q);
    return matchCls && matchStatus && matchQ;
  });

  const filteredTbRet = yearTbReturns.filter((r) => {
    const dist = db.textbookDistribution.find((d) => d.Id === r.DistributionId);
    const tb = db.textbooks.find((x) => x.Id === (r.TextbookId || dist?.TextbookId));
    const stuLabel = getStudentLabel(r.StudentId || dist?.StudentId || '');
    const matchQ =
      !q ||
      (tb?.BookName || '').toLowerCase().includes(q) ||
      stuLabel.toLowerCase().includes(q) ||
      (r.Notes || '').toLowerCase().includes(q);
    return matchQ;
  });

  const filteredStationery = yearStationeryItems.filter((st) => {
    const matchQ =
      !q ||
      st.Code.toLowerCase().includes(q) ||
      st.ItemName.toLowerCase().includes(q) ||
      st.Category.toLowerCase().includes(q) ||
      (st.DocumentNumber || '').toLowerCase().includes(q);
    return matchQ;
  });

  const filteredStDist = yearStDistributions.filter((d) => {
    const effStatus = d.Status || 'Distributed';
    const stuLabel = getStudentLabel(d.StudentId);
    const matchStatus = statusFilter === 'ALL' || effStatus === statusFilter;
    const matchQ =
      !q ||
      d.ItemName.toLowerCase().includes(q) ||
      stuLabel.toLowerCase().includes(q) ||
      (d.Notes || '').toLowerCase().includes(q);
    return matchStatus && matchQ;
  });

  const filteredStRet = yearStReturns.filter((r) => {
    const dist = db.stationeryDistribution.find((d) => d.Id === r.DistributionId);
    const stuLabel = getStudentLabel(r.StudentId || dist?.StudentId || '');
    const matchQ =
      !q ||
      (dist?.ItemName || '').toLowerCase().includes(q) ||
      stuLabel.toLowerCase().includes(q) ||
      (r.Notes || '').toLowerCase().includes(q);
    return matchQ;
  });

  // KPI metrics per domain
  const tbTotals = useMemo(() => {
    const received = yearTextbooks.reduce((s, tb) => s + tb.ReceivedCount, 0);
    const distributed = yearTextbooks.reduce((s, tb) => s + tb.DistributedCount, 0);
    const returned = yearTextbooks.reduce((s, tb) => s + (tb.ReturnedCount || 0), 0);
    const lostDamaged = yearTextbooks.reduce((s, tb) => s + tb.LostDamagedCount, 0);
    const remaining = yearTextbooks.reduce((s, tb) => s + computeTextbookRemaining(tb), 0);
    return { received, distributed, returned, lostDamaged, remaining };
  }, [yearTextbooks]);

  const stTotals = useMemo(() => {
    const received = yearStationeryItems.reduce((s, st) => s + st.ReceivedCount, 0);
    const distributed = yearStationeryItems.reduce((s, st) => s + st.DistributedCount, 0);
    const returned = yearStationeryItems.reduce((s, st) => s + st.ReturnedCount, 0);
    const lostDamaged = yearStationeryItems.reduce((s, st) => s + st.LostDamagedCount, 0);
    const remaining = yearStationeryItems.reduce((s, st) => s + computeStationeryRemaining(st), 0);
    return { received, distributed, returned, lostDamaged, remaining };
  }, [yearStationeryItems]);

  // Helper to get enrolled students in a ClassSection
  const getStudentsInClassSection = (csId: string) => {
    const ids = new Set(
      db.studentEnrollments
        .filter((e) => e.ClassSectionId === csId && e.SchoolYearId === activeYearId && e.Status !== 'Withdrawn')
        .map((e) => e.StudentId),
    );
    return db.students.filter((s) => ids.has(s.Id));
  };

  // ================= TEXTBOOK HANDLERS =================
  const openAddTextbook = () => {
    setTbError('');
    setEditingTbId(null);
    setTbForm({
      ClassId: db.classes[0]?.Id || '',
      SubjectId: db.subjects[0]?.Id || '',
      BookName: '',
      ReceivedCount: 50,
      UnitPrice: 100,
      WarehouseSync: 'auto_new',
      Source: tri('د معارف وزارت مطبعه', 'مطبعه وزارت معارف', 'Ministry Press'),
      ReceiptDate: todayShamsiISO(),
      DocumentNumber: `TB-${Math.floor(100 + Math.random() * 900)}`,
      Notes: '',
    });
    setTbModalOpen(true);
  };

  const openEditTextbook = (tb: Textbook) => {
    setTbError('');
    setEditingTbId(tb.Id);
    setTbForm({
      ClassId: tb.ClassId,
      SubjectId: tb.SubjectId,
      BookName: tb.BookName,
      ReceivedCount: tb.ReceivedCount,
      UnitPrice: tb.UnitPrice ?? 0,
      WarehouseSync: tb.InventoryItemId || 'none',
      Source: tb.Source,
      ReceiptDate: tb.ReceiptDate,
      DocumentNumber: tb.DocumentNumber,
      Notes: tb.Notes || '',
    });
    setTbModalOpen(true);
  };

  const handleSaveTextbook = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tbForm.BookName.trim() || tbForm.ReceivedCount < 0) return;

    if (editingTbId) {
      const existing = db.textbooks.find((x) => x.Id === editingTbId);
      if (!existing) return;
      const minNeeded = existing.DistributedCount + existing.LostDamagedCount;
      if (tbForm.ReceivedCount < minNeeded) {
        setTbError(
          tri(
            `رسیدلی تعداد تر ویشلي او ضایع شوي تعداد (${minNeeded}) کم نشي کېدای.`,
            `تعداد رسیده نمی‌تواند کمتر از مجموع توزیع و ضایعات (${minNeeded}) باشد.`,
            `Received count cannot be less than distributed + lost/damaged (${minNeeded}).`,
          ),
        );
        return;
      }
      const nextRemaining = Math.max(
        0,
        tbForm.ReceivedCount - existing.DistributedCount - existing.LostDamagedCount,
      );

      updateDb(
        (prev) => {
          let nextInvItems = [...prev.inventoryItems];
          let resolvedInvId = tbForm.WarehouseSync === 'none' ? undefined : tbForm.WarehouseSync;

          if (tbForm.WarehouseSync === 'auto_new') {
            const newInvId = uid('inv');
            resolvedInvId = newInvId;
            const newInv: InventoryItem = {
              Id: newInvId,
              Code: tbForm.DocumentNumber.trim() || `TB-${Math.floor(100 + Math.random() * 900)}`,
              Name: `${tbForm.BookName.trim()} (${tri('درسي کتاب', 'کتاب درسی', 'Textbook')})`,
              Category: tri('درسي کتابونه', 'کتب درسی', 'Textbooks'),
              Unit: tri('جلد', 'جلد', 'copy'),
              CurrentQuantity: nextRemaining,
              UnitPrice: tbForm.UnitPrice,
              Condition: 'New',
              Notes: tri('له درسي کتابونو برخې سره نښلول شوی', 'متصل به بخش کتب درسی', 'Linked with Textbooks'),
            };
            nextInvItems = [newInv, ...nextInvItems];
          } else if (resolvedInvId) {
            const delta = nextRemaining - computeTextbookRemaining(existing);
            nextInvItems = nextInvItems.map((inv) =>
              inv.Id === resolvedInvId
                ? {
                    ...inv,
                    CurrentQuantity:
                      existing.InventoryItemId === resolvedInvId
                        ? Math.max(0, inv.CurrentQuantity + delta)
                        : nextRemaining,
                    UnitPrice: tbForm.UnitPrice || inv.UnitPrice,
                  }
                : inv,
            );
          }

          return {
            ...prev,
            inventoryItems: nextInvItems,
            textbooks: prev.textbooks.map((tb) =>
              tb.Id === editingTbId
                ? {
                    ...tb,
                    ClassId: tbForm.ClassId,
                    SubjectId: tbForm.SubjectId,
                    BookName: tbForm.BookName.trim(),
                    ReceivedCount: tbForm.ReceivedCount,
                    RemainingCount: nextRemaining,
                    UnitPrice: tbForm.UnitPrice,
                    InventoryItemId: resolvedInvId,
                    Source: tbForm.Source.trim(),
                    ReceiptDate: tbForm.ReceiptDate,
                    DocumentNumber: tbForm.DocumentNumber.trim(),
                    Notes: tbForm.Notes.trim(),
                  }
                : tb,
            ),
          };
        },
        {
          action: 'UPDATE',
          module: 'Textbooks',
          recordId: editingTbId,
          details: `Updated textbook ${tbForm.BookName}`,
        },
      );
    } else {
      const tbId = uid('tb');
      updateDb(
        (prev) => {
          let nextInvItems = [...prev.inventoryItems];
          let resolvedInvId = tbForm.WarehouseSync === 'none' ? undefined : tbForm.WarehouseSync;

          if (tbForm.WarehouseSync === 'auto_new') {
            const newInvId = uid('inv');
            resolvedInvId = newInvId;
            const newInv: InventoryItem = {
              Id: newInvId,
              Code: tbForm.DocumentNumber.trim() || `TB-${Math.floor(100 + Math.random() * 900)}`,
              Name: `${tbForm.BookName.trim()} (${tri('درسي کتاب', 'کتاب درسی', 'Textbook')})`,
              Category: tri('درسي کتابونه', 'کتب درسی', 'Textbooks'),
              Unit: tri('جلد', 'جلد', 'copy'),
              CurrentQuantity: tbForm.ReceivedCount,
              UnitPrice: tbForm.UnitPrice,
              Condition: 'New',
              Notes: tri('له درسي کتابونو برخې سره نښلول شوی', 'متصل به بخش کتب درسی', 'Linked with Textbooks'),
            };
            nextInvItems = [newInv, ...nextInvItems];
          } else if (resolvedInvId) {
            nextInvItems = nextInvItems.map((inv) =>
              inv.Id === resolvedInvId
                ? {
                    ...inv,
                    CurrentQuantity: inv.CurrentQuantity + tbForm.ReceivedCount,
                    UnitPrice: tbForm.UnitPrice || inv.UnitPrice,
                  }
                : inv,
            );
          }

          const newTb: Textbook = {
            Id: tbId,
            SchoolYearId: activeYearId,
            ClassId: tbForm.ClassId,
            SubjectId: tbForm.SubjectId,
            BookName: tbForm.BookName.trim(),
            ReceivedCount: tbForm.ReceivedCount,
            DistributedCount: 0,
            ReturnedCount: 0,
            LostDamagedCount: 0,
            RemainingCount: tbForm.ReceivedCount,
            UnitPrice: tbForm.UnitPrice,
            InventoryItemId: resolvedInvId,
            Source: tbForm.Source.trim(),
            ReceiptDate: tbForm.ReceiptDate || todayShamsiISO(),
            DocumentNumber: tbForm.DocumentNumber.trim(),
            Notes: tbForm.Notes.trim(),
          };
          return {
            ...prev,
            inventoryItems: nextInvItems,
            textbooks: [newTb, ...prev.textbooks],
          };
        },
        {
          action: 'CREATE',
          module: 'Textbooks',
          recordId: tbId,
          details: `Registered textbook ${tbForm.BookName}`,
        },
      );
    }

    setTbModalOpen(false);
    setEditingTbId(null);
  };

  const openAddTbDist = () => {
    setTbDistError('');
    setEditingTbDistId(null);
    setTbDistBulkMode('single');
    setTbDistForm({
      TextbookId: yearTextbooks[0]?.Id || '',
      StudentId: db.students[0]?.Id || '',
      ClassSectionId: yearClassSections[0]?.Id || '',
      Quantity: 1,
      IssueDate: todayShamsiISO(),
      Condition: 'نوی',
      Notes: '',
    });
    setTbDistModalOpen(true);
  };

  const openEditTbDist = (d: TextbookDistribution) => {
    setTbDistError('');
    setEditingTbDistId(d.Id);
    setTbDistBulkMode('single');
    setTbDistForm({
      TextbookId: d.TextbookId,
      StudentId: d.StudentId,
      ClassSectionId: '',
      Quantity: d.Quantity,
      IssueDate: d.IssueDate,
      Condition: d.Condition,
      Notes: d.Notes || '',
    });
    setTbDistModalOpen(true);
  };

  const handleSaveTbDist = (e: React.FormEvent) => {
    e.preventDefault();
    const tb = db.textbooks.find((x) => x.Id === tbDistForm.TextbookId);
    if (!tb || tbDistForm.Quantity <= 0) return;

    if (editingTbDistId) {
      const oldDist = db.textbookDistribution.find((x) => x.Id === editingTbDistId);
      if (!oldDist) return;
      const settled = (oldDist.ReturnedQuantity || 0) + (oldDist.LostDamagedQuantity || 0);
      if (tbDistForm.Quantity < settled) {
        setTbDistError(
          tri(
            `تعداد تر مخکې راټول شوي/ضایع شوي تعداد (${settled}) کم نشي کېدای.`,
            `تعداد نمی‌تواند کمتر از مقدار برگشت/ضایع (${settled}) باشد.`,
            `Quantity cannot be less than already returned/lost (${settled}).`,
          ),
        );
        return;
      }

      if (oldDist.TextbookId === tb.Id) {
        const check = applyDistributionStockDelta({
          receivedCount: tb.ReceivedCount,
          distributedCount: tb.DistributedCount,
          lostDamagedCount: tb.LostDamagedCount,
          oldQty: oldDist.Quantity,
          newQty: tbDistForm.Quantity,
        });
        if (!check.ok) {
          setTbDistError(
            tri(
              'په موجودي کې کافي درسي کتابونه نشته.',
              'موجودی کتب درسی کافی نیست.',
              'Insufficient textbook stock.',
            ),
          );
          return;
        }
      } else {
        const remNew = computeTextbookRemaining(tb);
        if (tbDistForm.Quantity > remNew) {
          setTbDistError(
            tri(
              'په انتخاب شوي کتاب کې کافي موجودي نشته.',
              'در کتاب انتخاب‌شده موجودی کافی نیست.',
              'Insufficient stock for selected textbook.',
            ),
          );
          return;
        }
      }

      const nextStatus: TextbookDistribution['Status'] =
        settled === 0 ? 'Distributed' : settled >= tbDistForm.Quantity ? 'Returned' : 'Partial';

      updateDb(
        (prev) => {
          let nextInvItems = [...prev.inventoryItems];
          const oldTb = prev.textbooks.find((x) => x.Id === oldDist.TextbookId);
          const nextTextbooks = prev.textbooks.map((item) => {
            if (oldDist.TextbookId === tb.Id && item.Id === tb.Id) {
              const delta = applyDistributionStockDelta({
                receivedCount: item.ReceivedCount,
                distributedCount: item.DistributedCount,
                lostDamagedCount: item.LostDamagedCount,
                oldQty: oldDist.Quantity,
                newQty: tbDistForm.Quantity,
              });
              if (!delta.ok) return item;
              if (item.InventoryItemId) {
                const qtyDiff = tbDistForm.Quantity - oldDist.Quantity;
                nextInvItems = nextInvItems.map((inv) =>
                  inv.Id === item.InventoryItemId
                    ? { ...inv, CurrentQuantity: Math.max(0, inv.CurrentQuantity - qtyDiff) }
                    : inv,
                );
              }
              return {
                ...item,
                DistributedCount: delta.nextDistributed,
                RemainingCount: delta.nextRemaining,
              };
            }
            if (oldTb && item.Id === oldTb.Id) {
              const restoredDist = Math.max(0, item.DistributedCount - oldDist.Quantity);
              const restoredRem = Math.max(
                0,
                item.ReceivedCount - restoredDist - item.LostDamagedCount,
              );
              if (item.InventoryItemId) {
                nextInvItems = nextInvItems.map((inv) =>
                  inv.Id === item.InventoryItemId
                    ? { ...inv, CurrentQuantity: inv.CurrentQuantity + oldDist.Quantity }
                    : inv,
                );
              }
              return { ...item, DistributedCount: restoredDist, RemainingCount: restoredRem };
            }
            if (item.Id === tb.Id) {
              const addedDist = item.DistributedCount + tbDistForm.Quantity;
              const nextRem = Math.max(0, item.ReceivedCount - addedDist - item.LostDamagedCount);
              if (item.InventoryItemId) {
                nextInvItems = nextInvItems.map((inv) =>
                  inv.Id === item.InventoryItemId
                    ? { ...inv, CurrentQuantity: Math.max(0, inv.CurrentQuantity - tbDistForm.Quantity) }
                    : inv,
                );
              }
              return { ...item, DistributedCount: addedDist, RemainingCount: nextRem };
            }
            return item;
          });

          return {
            ...prev,
            inventoryItems: nextInvItems,
            textbooks: nextTextbooks,
            textbookDistribution: prev.textbookDistribution.map((x) =>
              x.Id === editingTbDistId
                ? {
                    ...x,
                    TextbookId: tb.Id,
                    StudentId: tbDistForm.StudentId,
                    Quantity: tbDistForm.Quantity,
                    UnitPrice: tb.UnitPrice ?? x.UnitPrice,
                    IssueDate: tbDistForm.IssueDate,
                    Condition: tbDistForm.Condition,
                    Status: nextStatus,
                    Notes: tbDistForm.Notes.trim(),
                  }
                : x,
            ),
          };
        },
        {
          action: 'UPDATE',
          module: 'Textbooks',
          recordId: editingTbDistId,
          details: `Updated textbook distribution ${tb.BookName}`,
        },
      );
    } else {
      const targetStudents =
        tbDistBulkMode === 'class'
          ? getStudentsInClassSection(tbDistForm.ClassSectionId)
          : db.students.filter((s) => s.Id === tbDistForm.StudentId);

      if (targetStudents.length === 0) {
        setTbDistError(
          tri(
            'هیڅ شاګرد ونه موندل شو.',
            'هیچ شاگردی یافت نشد.',
            'No students found for distribution.',
          ),
        );
        return;
      }

      const totalQtyNeeded = targetStudents.length * tbDistForm.Quantity;
      const available = computeTextbookRemaining(tb);
      if (totalQtyNeeded > available) {
        setTbDistError(
          tri(
            `د توزیع لپاره ${totalQtyNeeded} جلدونو ته اړتیا ده، خو یوازې ${available} جلده موجود دي.`,
            `برای توزیع ${totalQtyNeeded} جلد نیاز است، اما فقط ${available} جلد موجود است.`,
            `Need ${totalQtyNeeded} copies, but only ${available} remaining.`,
          ),
        );
        return;
      }

      const newDists: TextbookDistribution[] = targetStudents.map((stu) => ({
        Id: uid('tbd'),
        StudentId: stu.Id,
        TextbookId: tb.Id,
        SchoolYearId: activeYearId,
        Quantity: tbDistForm.Quantity,
        ReturnedQuantity: 0,
        LostDamagedQuantity: 0,
        UnitPrice: tb.UnitPrice ?? 0,
        IssueDate: tbDistForm.IssueDate || todayShamsiISO(),
        Condition: tbDistForm.Condition,
        Status: 'Distributed',
        Notes: tbDistForm.Notes.trim(),
      }));

      updateDb(
        (prev) => ({
          ...prev,
          textbookDistribution: [...newDists, ...prev.textbookDistribution],
          textbooks: prev.textbooks.map((item) =>
            item.Id === tb.Id
              ? {
                  ...item,
                  DistributedCount: item.DistributedCount + totalQtyNeeded,
                  RemainingCount: Math.max(0, item.RemainingCount - totalQtyNeeded),
                }
              : item,
          ),
          inventoryItems: tb.InventoryItemId
            ? prev.inventoryItems.map((inv) =>
                inv.Id === tb.InventoryItemId
                  ? { ...inv, CurrentQuantity: Math.max(0, inv.CurrentQuantity - totalQtyNeeded) }
                  : inv,
              )
            : prev.inventoryItems,
        }),
        {
          action: 'DISTRIBUTE_TEXTBOOK',
          module: 'Textbooks',
          recordId: newDists[0].Id,
          details: `Distributed ${totalQtyNeeded} × ${tb.BookName}`,
        },
      );
    }

    setTbDistModalOpen(false);
    setEditingTbDistId(null);
  };

  const openTbReturnForDist = (d: TextbookDistribution) => {
    const alreadySettled = (d.ReturnedQuantity || 0) + (d.LostDamagedQuantity || 0);
    const outstanding = Math.max(1, d.Quantity - alreadySettled);
    setTbReturnError('');
    setEditingTbRetId(null);
    setTbReturnForm({
      DistributionId: d.Id,
      ReturnDate: todayShamsiISO(),
      ReturnedQuantity: outstanding,
      LostQuantity: 0,
      DamagedQuantity: 0,
      Condition: 'ښه',
      Notes: '',
    });
    setTbReturnModalOpen(true);
  };

  const openAddTbReturn = () => {
    const firstPending = yearTbDistributions.find((d) => d.Status !== 'Returned') || yearTbDistributions[0];
    if (firstPending) {
      openTbReturnForDist(firstPending);
    } else {
      setTbReturnError('');
      setEditingTbRetId(null);
      setTbReturnForm({
        DistributionId: '',
        ReturnDate: todayShamsiISO(),
        ReturnedQuantity: 1,
        LostQuantity: 0,
        DamagedQuantity: 0,
        Condition: 'ښه',
        Notes: '',
      });
      setTbReturnModalOpen(true);
    }
  };

  const openEditTbReturn = (r: TextbookReturn) => {
    setTbReturnError('');
    setEditingTbRetId(r.Id);
    setTbReturnForm({
      DistributionId: r.DistributionId,
      ReturnDate: r.ReturnDate,
      ReturnedQuantity: r.ReturnedQuantity,
      LostQuantity: r.LostQuantity,
      DamagedQuantity: r.DamagedQuantity,
      Condition: r.Condition || 'ښه',
      Notes: r.Notes || '',
    });
    setTbReturnModalOpen(true);
  };

  const handleSaveTbReturn = (e: React.FormEvent) => {
    e.preventDefault();
    const dist = db.textbookDistribution.find((d) => d.Id === tbReturnForm.DistributionId);
    if (!dist) return;
    const tb = db.textbooks.find((x) => x.Id === dist.TextbookId);
    if (!tb) return;

    const newGood = Math.max(0, Number(tbReturnForm.ReturnedQuantity) || 0);
    const newLost = Math.max(0, Number(tbReturnForm.LostQuantity) || 0);
    const newDamaged = Math.max(0, Number(tbReturnForm.DamagedQuantity) || 0);
    const newLostDamaged = newLost + newDamaged;

    if (newGood + newLostDamaged <= 0) {
      setTbReturnError(
        tri(
          'لږ تر لږه یو روغ، ورک یا خراب شوی تعداد ولیکئ.',
          'حداقل یک تعداد سالم، گم‌شده یا خراب‌شده را وارد کنید.',
          'Enter at least 1 returned, lost, or damaged copy.',
        ),
      );
      return;
    }

    const oldRet = editingTbRetId ? db.textbookReturns.find((r) => r.Id === editingTbRetId) : undefined;
    const oldGood = oldRet ? oldRet.ReturnedQuantity : 0;
    const oldLostDamaged = oldRet ? oldRet.LostQuantity + oldRet.DamagedQuantity : 0;

    // Validate against distribution quantity
    const nextDistReturned = (dist.ReturnedQuantity || 0) - oldGood + newGood;
    const nextDistLostDamaged = (dist.LostDamagedQuantity || 0) - oldLostDamaged + newLostDamaged;
    if (nextDistReturned + nextDistLostDamaged > dist.Quantity) {
      setTbReturnError(
        tri(
          `مجموعي راټول او ضایع شوي کتابونه تر ورکړل شوي تعداد (${dist.Quantity}) زیات نشي کېدای.`,
          `مجموع برگشت و ضایعات نمی‌تواند از تعداد توزیع‌شده (${dist.Quantity}) بیشتر شود.`,
          `Total returned + lost/damaged cannot exceed issued quantity (${dist.Quantity}).`,
        ),
      );
      return;
    }

    const stockDelta = applyReturnStockDelta({
      receivedCount: tb.ReceivedCount,
      distributedCount: tb.DistributedCount,
      returnedCount: tb.ReturnedCount || 0,
      lostDamagedCount: tb.LostDamagedCount,
      oldGood,
      oldLostDamaged,
      newGood,
      newLostDamaged,
    });

    if (!stockDelta.ok) {
      setTbReturnError(
        tri(
          'د راټول شوو کتابونو شمېر له موجودي سره سمون نه لري.',
          'تعداد برگشت با موجودی همخوانی ندارد.',
          'Invalid return quantity for current stock.',
        ),
      );
      return;
    }

    const retId = editingTbRetId || uid('tbr');
    const nextRetRow: TextbookReturn = {
      Id: retId,
      DistributionId: dist.Id,
      TextbookId: tb.Id,
      StudentId: dist.StudentId,
      ReturnDate: tbReturnForm.ReturnDate || todayShamsiISO(),
      ReturnedQuantity: newGood,
      LostQuantity: newLost,
      DamagedQuantity: newDamaged,
      Condition: tbReturnForm.Condition,
      Notes: tbReturnForm.Notes.trim(),
    };

    const nextDistStatus: TextbookDistribution['Status'] =
      nextDistReturned + nextDistLostDamaged >= dist.Quantity
        ? 'Returned'
        : nextDistReturned + nextDistLostDamaged > 0
          ? 'Partial'
          : 'Distributed';

    updateDb(
      (prev) => ({
        ...prev,
        textbookReturns: editingTbRetId
          ? prev.textbookReturns.map((r) => (r.Id === editingTbRetId ? nextRetRow : r))
          : [nextRetRow, ...prev.textbookReturns],
        textbookDistribution: prev.textbookDistribution.map((d) =>
          d.Id === dist.Id
            ? {
                ...d,
                ReturnedQuantity: nextDistReturned,
                LostDamagedQuantity: nextDistLostDamaged,
                Status: nextDistStatus,
              }
            : d,
        ),
        textbooks: prev.textbooks.map((item) =>
          item.Id === tb.Id
            ? {
                ...item,
                DistributedCount: stockDelta.nextDistributed,
                ReturnedCount: stockDelta.nextReturned,
                LostDamagedCount: stockDelta.nextLostDamaged,
                RemainingCount: stockDelta.nextRemaining,
              }
            : item,
        ),
        inventoryItems: tb.InventoryItemId
          ? prev.inventoryItems.map((inv) =>
              inv.Id === tb.InventoryItemId
                ? {
                    ...inv,
                    CurrentQuantity: Math.max(0, inv.CurrentQuantity + stockDelta.inventoryDelta),
                  }
                : inv,
            )
          : prev.inventoryItems,
      }),
      {
        action: editingTbRetId ? 'UPDATE_TEXTBOOK_RETURN' : 'COLLECT_TEXTBOOK',
        module: 'Textbooks',
        recordId: retId,
        details: `Collected ${newGood} good / ${newLostDamaged} lost-damaged of ${tb.BookName}`,
      },
    );

    setTbReturnModalOpen(false);
    setEditingTbRetId(null);
  };

  // ================= STATIONERY HANDLERS =================
  const openAddStationeryItem = () => {
    setStError('');
    setEditingStId(null);
    setStForm({
      Code: `STN-${Math.floor(100 + Math.random() * 900)}`,
      ItemName: '',
      Category: tri('کتابچه او قلم', 'کتابچه و قلم', 'Notebooks & Pens'),
      Unit: tri('عدد', 'عدد', 'pcs'),
      ReceivedCount: 50,
      UnitPrice: 50,
      WarehouseSync: 'auto_new',
      Source: tri('مرکزي ګدام', 'تحویلخانه مرکزی', 'Central Warehouse'),
      ReceiptDate: todayShamsiISO(),
      DocumentNumber: `STN-${Math.floor(100 + Math.random() * 900)}`,
      Notes: '',
    });
    setStModalOpen(true);
  };

  const openEditStationeryItem = (st: StationeryItem) => {
    setStError('');
    setEditingStId(st.Id);
    setStForm({
      Code: st.Code,
      ItemName: st.ItemName,
      Category: st.Category,
      Unit: st.Unit,
      ReceivedCount: st.ReceivedCount,
      UnitPrice: st.UnitPrice,
      WarehouseSync: st.InventoryItemId || 'none',
      Source: st.Source,
      ReceiptDate: st.ReceiptDate,
      DocumentNumber: st.DocumentNumber,
      Notes: st.Notes || '',
    });
    setStModalOpen(true);
  };

  const handleSaveStationeryItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!stForm.ItemName.trim() || stForm.ReceivedCount < 0) return;

    if (editingStId) {
      const existing = stationeryItems.find((x) => x.Id === editingStId);
      if (!existing) return;
      const minNeeded = existing.DistributedCount + existing.LostDamagedCount;
      if (stForm.ReceivedCount < minNeeded) {
        setStError(
          tri(
            `رسیدلی تعداد تر ویشلي او ضایع شوي تعداد (${minNeeded}) کم نشي کېدای.`,
            `تعداد رسیده نمی‌تواند کمتر از مجموع توزیع و ضایعات (${minNeeded}) باشد.`,
            `Received count cannot be less than distributed + lost/damaged (${minNeeded}).`,
          ),
        );
        return;
      }
      const nextRemaining = Math.max(
        0,
        stForm.ReceivedCount - existing.DistributedCount - existing.LostDamagedCount,
      );

      updateDb(
        (prev) => {
          let nextInvItems = [...prev.inventoryItems];
          let resolvedInvId = stForm.WarehouseSync === 'none' ? undefined : stForm.WarehouseSync;

          if (stForm.WarehouseSync === 'auto_new') {
            const newInvId = uid('inv');
            resolvedInvId = newInvId;
            const newInv: InventoryItem = {
              Id: newInvId,
              Code: stForm.Code.trim() || `STN-${Math.floor(100 + Math.random() * 900)}`,
              Name: stForm.ItemName.trim(),
              Category: tri('قرطاسیه', 'قرطاسیه', 'Stationery'),
              Unit: stForm.Unit.trim() || 'عدد',
              CurrentQuantity: nextRemaining,
              UnitPrice: stForm.UnitPrice,
              Condition: 'New',
              Notes: tri('له قرطاسیې برخې سره نښلول شوی', 'متصل به بخش قرطاسیه', 'Linked with Stationery'),
            };
            nextInvItems = [newInv, ...nextInvItems];
          } else if (resolvedInvId) {
            const delta = nextRemaining - computeStationeryRemaining(existing);
            nextInvItems = nextInvItems.map((inv) =>
              inv.Id === resolvedInvId
                ? {
                    ...inv,
                    CurrentQuantity:
                      existing.InventoryItemId === resolvedInvId
                        ? Math.max(0, inv.CurrentQuantity + delta)
                        : nextRemaining,
                    UnitPrice: stForm.UnitPrice || inv.UnitPrice,
                  }
                : inv,
            );
          }

          return {
            ...prev,
            inventoryItems: nextInvItems,
            stationeryItems: (prev.stationeryItems || []).map((st) =>
              st.Id === editingStId
                ? {
                    ...st,
                    Code: stForm.Code.trim(),
                    ItemName: stForm.ItemName.trim(),
                    Category: stForm.Category.trim(),
                    Unit: stForm.Unit.trim(),
                    ReceivedCount: stForm.ReceivedCount,
                    RemainingCount: nextRemaining,
                    UnitPrice: stForm.UnitPrice,
                    InventoryItemId: resolvedInvId,
                    Source: stForm.Source.trim(),
                    ReceiptDate: stForm.ReceiptDate,
                    DocumentNumber: stForm.DocumentNumber.trim(),
                    Notes: stForm.Notes.trim(),
                  }
                : st,
            ),
          };
        },
        {
          action: 'UPDATE',
          module: 'Stationery',
          recordId: editingStId,
          details: `Updated stationery item ${stForm.ItemName}`,
        },
      );
    } else {
      const stId = uid('sti');
      updateDb(
        (prev) => {
          let nextInvItems = [...prev.inventoryItems];
          let resolvedInvId = stForm.WarehouseSync === 'none' ? undefined : stForm.WarehouseSync;

          if (stForm.WarehouseSync === 'auto_new') {
            const newInvId = uid('inv');
            resolvedInvId = newInvId;
            const newInv: InventoryItem = {
              Id: newInvId,
              Code: stForm.Code.trim() || `STN-${Math.floor(100 + Math.random() * 900)}`,
              Name: stForm.ItemName.trim(),
              Category: tri('قرطاسیه', 'قرطاسیه', 'Stationery'),
              Unit: stForm.Unit.trim() || 'عدد',
              CurrentQuantity: stForm.ReceivedCount,
              UnitPrice: stForm.UnitPrice,
              Condition: 'New',
              Notes: tri('له قرطاسیې برخې سره نښلول شوی', 'متصل به بخش قرطاسیه', 'Linked with Stationery'),
            };
            nextInvItems = [newInv, ...nextInvItems];
          } else if (resolvedInvId) {
            nextInvItems = nextInvItems.map((inv) =>
              inv.Id === resolvedInvId
                ? {
                    ...inv,
                    CurrentQuantity: inv.CurrentQuantity + stForm.ReceivedCount,
                    UnitPrice: stForm.UnitPrice || inv.UnitPrice,
                  }
                : inv,
            );
          }

          const newItem: StationeryItem = {
            Id: stId,
            Code: stForm.Code.trim() || `STN-${Math.floor(100 + Math.random() * 900)}`,
            SchoolYearId: activeYearId,
            ItemName: stForm.ItemName.trim(),
            Category: stForm.Category.trim(),
            Unit: stForm.Unit.trim(),
            ReceivedCount: stForm.ReceivedCount,
            DistributedCount: 0,
            ReturnedCount: 0,
            LostDamagedCount: 0,
            RemainingCount: stForm.ReceivedCount,
            UnitPrice: stForm.UnitPrice,
            InventoryItemId: resolvedInvId,
            Source: stForm.Source.trim(),
            ReceiptDate: stForm.ReceiptDate || todayShamsiISO(),
            DocumentNumber: stForm.DocumentNumber.trim(),
            Notes: stForm.Notes.trim(),
          };
          return {
            ...prev,
            inventoryItems: nextInvItems,
            stationeryItems: [newItem, ...(prev.stationeryItems || [])],
          };
        },
        {
          action: 'CREATE',
          module: 'Stationery',
          recordId: stId,
          details: `Registered stationery item ${stForm.ItemName}`,
        },
      );
    }

    setStModalOpen(false);
    setEditingStId(null);
  };

  const openAddStDist = () => {
    setStDistError('');
    setEditingStDistId(null);
    setStDistBulkMode('single');
    setStDistForm({
      StationeryItemId: yearStationeryItems[0]?.Id || '',
      StudentId: db.students[0]?.Id || '',
      ClassSectionId: yearClassSections[0]?.Id || '',
      Quantity: 1,
      Date: todayShamsiISO(),
      Condition: 'نوی',
      Notes: '',
    });
    setStDistModalOpen(true);
  };

  const openEditStDist = (d: StationeryDistribution) => {
    setStDistError('');
    setEditingStDistId(d.Id);
    setStDistBulkMode('single');
    setStDistForm({
      StationeryItemId: d.StationeryItemId || yearStationeryItems.find((s) => s.ItemName === d.ItemName)?.Id || '',
      StudentId: d.StudentId,
      ClassSectionId: '',
      Quantity: d.Quantity,
      Date: d.Date,
      Condition: d.Condition || 'نوی',
      Notes: d.Notes || '',
    });
    setStDistModalOpen(true);
  };

  const handleSaveStDist = (e: React.FormEvent) => {
    e.preventDefault();
    const stItem = stationeryItems.find((x) => x.Id === stDistForm.StationeryItemId);
    if (!stItem || stDistForm.Quantity <= 0) return;

    if (editingStDistId) {
      const oldDist = db.stationeryDistribution.find((x) => x.Id === editingStDistId);
      if (!oldDist) return;
      const settled = (oldDist.ReturnedQuantity || 0) + (oldDist.LostDamagedQuantity || 0);
      if (stDistForm.Quantity < settled) {
        setStDistError(
          tri(
            `تعداد تر مخکې راټول شوي/ضایع شوي تعداد (${settled}) کم نشي کېدای.`,
            `تعداد نمی‌تواند کمتر از مقدار برگشت/ضایع (${settled}) باشد.`,
            `Quantity cannot be less than already returned/lost (${settled}).`,
          ),
        );
        return;
      }

      if (oldDist.StationeryItemId === stItem.Id) {
        const check = applyDistributionStockDelta({
          receivedCount: stItem.ReceivedCount,
          distributedCount: stItem.DistributedCount,
          lostDamagedCount: stItem.LostDamagedCount,
          oldQty: oldDist.Quantity,
          newQty: stDistForm.Quantity,
        });
        if (!check.ok) {
          setStDistError(
            tri('د قرطاسیې موجودي کافي نه ده.', 'موجودی قرطاسیه کافی نیست.', 'Insufficient stationery stock.'),
          );
          return;
        }
      } else if (stDistForm.Quantity > computeStationeryRemaining(stItem)) {
        setStDistError(
          tri('په ټاکل شوي قرطاسیه کې کافي موجودي نشته.', 'در قلم انتخاب‌شده موجودی کافی نیست.', 'Insufficient stock.'),
        );
        return;
      }

      const nextStatus: StationeryDistribution['Status'] =
        settled === 0 ? 'Distributed' : settled >= stDistForm.Quantity ? 'Returned' : 'Partial';

      updateDb(
        (prev) => {
          let nextInvItems = [...prev.inventoryItems];
          const oldSt = oldDist.StationeryItemId
            ? (prev.stationeryItems || []).find((x) => x.Id === oldDist.StationeryItemId)
            : undefined;

          const nextStationeryItems = (prev.stationeryItems || []).map((item) => {
            if (oldDist.StationeryItemId === stItem.Id && item.Id === stItem.Id) {
              const delta = applyDistributionStockDelta({
                receivedCount: item.ReceivedCount,
                distributedCount: item.DistributedCount,
                lostDamagedCount: item.LostDamagedCount,
                oldQty: oldDist.Quantity,
                newQty: stDistForm.Quantity,
              });
              if (!delta.ok) return item;
              if (item.InventoryItemId) {
                const qtyDiff = stDistForm.Quantity - oldDist.Quantity;
                nextInvItems = nextInvItems.map((inv) =>
                  inv.Id === item.InventoryItemId
                    ? { ...inv, CurrentQuantity: Math.max(0, inv.CurrentQuantity - qtyDiff) }
                    : inv,
                );
              }
              return {
                ...item,
                DistributedCount: delta.nextDistributed,
                RemainingCount: delta.nextRemaining,
              };
            }
            if (oldSt && item.Id === oldSt.Id) {
              const restoredDist = Math.max(0, item.DistributedCount - oldDist.Quantity);
              const restoredRem = Math.max(
                0,
                item.ReceivedCount - restoredDist - item.LostDamagedCount,
              );
              if (item.InventoryItemId) {
                nextInvItems = nextInvItems.map((inv) =>
                  inv.Id === item.InventoryItemId
                    ? { ...inv, CurrentQuantity: inv.CurrentQuantity + oldDist.Quantity }
                    : inv,
                );
              }
              return { ...item, DistributedCount: restoredDist, RemainingCount: restoredRem };
            }
            if (item.Id === stItem.Id) {
              const addedDist = item.DistributedCount + stDistForm.Quantity;
              const nextRem = Math.max(0, item.ReceivedCount - addedDist - item.LostDamagedCount);
              if (item.InventoryItemId) {
                nextInvItems = nextInvItems.map((inv) =>
                  inv.Id === item.InventoryItemId
                    ? { ...inv, CurrentQuantity: Math.max(0, inv.CurrentQuantity - stDistForm.Quantity) }
                    : inv,
                );
              }
              return { ...item, DistributedCount: addedDist, RemainingCount: nextRem };
            }
            return item;
          });

          return {
            ...prev,
            inventoryItems: nextInvItems,
            stationeryItems: nextStationeryItems,
            stationeryDistribution: prev.stationeryDistribution.map((x) =>
              x.Id === editingStDistId
                ? {
                    ...x,
                    StationeryItemId: stItem.Id,
                    ItemName: stItem.ItemName,
                    StudentId: stDistForm.StudentId,
                    Quantity: stDistForm.Quantity,
                    UnitPrice: stItem.UnitPrice,
                    Date: stDistForm.Date,
                    Condition: stDistForm.Condition,
                    Status: nextStatus,
                    Notes: stDistForm.Notes.trim(),
                  }
                : x,
            ),
          };
        },
        {
          action: 'UPDATE',
          module: 'Stationery',
          recordId: editingStDistId,
          details: `Updated stationery distribution ${stItem.ItemName}`,
        },
      );
    } else {
      const targetStudents =
        stDistBulkMode === 'class'
          ? getStudentsInClassSection(stDistForm.ClassSectionId)
          : db.students.filter((s) => s.Id === stDistForm.StudentId);

      if (targetStudents.length === 0) {
        setStDistError(tri('هیڅ شاګرد ونه موندل شو.', 'هیچ شاگردی یافت نشد.', 'No students found.'));
        return;
      }

      const totalQtyNeeded = targetStudents.length * stDistForm.Quantity;
      const available = computeStationeryRemaining(stItem);
      if (totalQtyNeeded > available) {
        setStDistError(
          tri(
            `د توزیع لپاره ${totalQtyNeeded} ته اړتیا ده، خو یوازې ${available} موجود دي.`,
            `برای توزیع ${totalQtyNeeded} نیاز است، اما فقط ${available} موجود است.`,
            `Need ${totalQtyNeeded}, but only ${available} remaining.`,
          ),
        );
        return;
      }

      const newDists: StationeryDistribution[] = targetStudents.map((stu) => ({
        Id: uid('sd'),
        StudentId: stu.Id,
        StationeryItemId: stItem.Id,
        ItemName: stItem.ItemName,
        Quantity: stDistForm.Quantity,
        ReturnedQuantity: 0,
        LostDamagedQuantity: 0,
        UnitPrice: stItem.UnitPrice,
        Date: stDistForm.Date || todayShamsiISO(),
        Condition: stDistForm.Condition,
        Status: 'Distributed',
        SchoolYearId: activeYearId,
        Notes: stDistForm.Notes.trim(),
      }));

      updateDb(
        (prev) => ({
          ...prev,
          stationeryDistribution: [...newDists, ...prev.stationeryDistribution],
          stationeryItems: (prev.stationeryItems || []).map((item) =>
            item.Id === stItem.Id
              ? {
                  ...item,
                  DistributedCount: item.DistributedCount + totalQtyNeeded,
                  RemainingCount: Math.max(0, item.RemainingCount - totalQtyNeeded),
                }
              : item,
          ),
          inventoryItems: stItem.InventoryItemId
            ? prev.inventoryItems.map((inv) =>
                inv.Id === stItem.InventoryItemId
                  ? { ...inv, CurrentQuantity: Math.max(0, inv.CurrentQuantity - totalQtyNeeded) }
                  : inv,
              )
            : prev.inventoryItems,
        }),
        {
          action: 'ISSUE_STATIONERY',
          module: 'Stationery',
          recordId: newDists[0].Id,
          details: `Distributed ${totalQtyNeeded} × ${stItem.ItemName}`,
        },
      );
    }

    setStDistModalOpen(false);
    setEditingStDistId(null);
  };

  const openStReturnForDist = (d: StationeryDistribution) => {
    const settled = (d.ReturnedQuantity || 0) + (d.LostDamagedQuantity || 0);
    const outstanding = Math.max(1, d.Quantity - settled);
    setStReturnError('');
    setEditingStRetId(null);
    setStReturnForm({
      DistributionId: d.Id,
      ReturnDate: todayShamsiISO(),
      ReturnedQuantity: outstanding,
      LostDamagedQuantity: 0,
      Condition: 'ښه',
      Notes: '',
    });
    setStReturnModalOpen(true);
  };

  const openAddStReturn = () => {
    const firstPending =
      yearStDistributions.find((d) => (d.Status || 'Distributed') !== 'Returned') ||
      yearStDistributions[0];
    if (firstPending) {
      openStReturnForDist(firstPending);
    } else {
      setStReturnError('');
      setEditingStRetId(null);
      setStReturnForm({
        DistributionId: '',
        ReturnDate: todayShamsiISO(),
        ReturnedQuantity: 1,
        LostDamagedQuantity: 0,
        Condition: 'ښه',
        Notes: '',
      });
      setStReturnModalOpen(true);
    }
  };

  const openEditStReturn = (r: StationeryReturn) => {
    setStReturnError('');
    setEditingStRetId(r.Id);
    setStReturnForm({
      DistributionId: r.DistributionId,
      ReturnDate: r.ReturnDate,
      ReturnedQuantity: r.ReturnedQuantity,
      LostDamagedQuantity: r.LostDamagedQuantity,
      Condition: r.Condition || 'ښه',
      Notes: r.Notes || '',
    });
    setStReturnModalOpen(true);
  };

  const handleSaveStReturn = (e: React.FormEvent) => {
    e.preventDefault();
    const dist = db.stationeryDistribution.find((d) => d.Id === stReturnForm.DistributionId);
    if (!dist) return;
    const stItem = dist.StationeryItemId
      ? stationeryItems.find((x) => x.Id === dist.StationeryItemId)
      : stationeryItems.find((x) => x.ItemName === dist.ItemName);

    const newGood = Math.max(0, Number(stReturnForm.ReturnedQuantity) || 0);
    const newLostDamaged = Math.max(0, Number(stReturnForm.LostDamagedQuantity) || 0);

    if (newGood + newLostDamaged <= 0) {
      setStReturnError(
        tri(
          'لږ تر لږه یو روغ یا ضایع شوی تعداد ولیکئ.',
          'حداقل یک تعداد برگشت یا ضایع‌شده را وارد کنید.',
          'Enter at least 1 returned or lost/damaged item.',
        ),
      );
      return;
    }

    const oldRet = editingStRetId ? stationeryReturns.find((r) => r.Id === editingStRetId) : undefined;
    const oldGood = oldRet ? oldRet.ReturnedQuantity : 0;
    const oldLostDamaged = oldRet ? oldRet.LostDamagedQuantity : 0;

    const nextDistReturned = (dist.ReturnedQuantity || 0) - oldGood + newGood;
    const nextDistLostDamaged = (dist.LostDamagedQuantity || 0) - oldLostDamaged + newLostDamaged;
    if (nextDistReturned + nextDistLostDamaged > dist.Quantity) {
      setStReturnError(
        tri(
          `مجموعي راټول او ضایع شوې قرطاسیه تر ورکړل شوي تعداد (${dist.Quantity}) زیات نشي کېدای.`,
          `مجموع برگشت و ضایعات نمی‌تواند از تعداد توزیع‌شده (${dist.Quantity}) بیشتر شود.`,
          `Returned + lost/damaged cannot exceed issued quantity (${dist.Quantity}).`,
        ),
      );
      return;
    }

    if (stItem) {
      const check = applyReturnStockDelta({
        receivedCount: stItem.ReceivedCount,
        distributedCount: stItem.DistributedCount,
        returnedCount: stItem.ReturnedCount,
        lostDamagedCount: stItem.LostDamagedCount,
        oldGood,
        oldLostDamaged,
        newGood,
        newLostDamaged,
      });
      if (!check.ok) {
        setStReturnError(
          tri('د قرطاسیې موجودي همغږي ناکامه شوه.', 'تعداد با موجودی همخوانی ندارد.', 'Invalid stock balance.'),
        );
        return;
      }
    }

    const retId = editingStRetId || uid('str');
    const nextRetRow: StationeryReturn = {
      Id: retId,
      DistributionId: dist.Id,
      StationeryItemId: stItem?.Id,
      StudentId: dist.StudentId,
      ReturnDate: stReturnForm.ReturnDate || todayShamsiISO(),
      ReturnedQuantity: newGood,
      LostDamagedQuantity: newLostDamaged,
      Condition: stReturnForm.Condition,
      Notes: stReturnForm.Notes.trim(),
    };

    const nextDistStatus: StationeryDistribution['Status'] =
      nextDistReturned + nextDistLostDamaged >= dist.Quantity
        ? 'Returned'
        : nextDistReturned + nextDistLostDamaged > 0
          ? 'Partial'
          : 'Distributed';

    updateDb(
      (prev) => {
        const deltaResult = stItem
          ? applyReturnStockDelta({
              receivedCount: stItem.ReceivedCount,
              distributedCount: stItem.DistributedCount,
              returnedCount: stItem.ReturnedCount,
              lostDamagedCount: stItem.LostDamagedCount,
              oldGood,
              oldLostDamaged,
              newGood,
              newLostDamaged,
            })
          : null;

        return {
          ...prev,
          stationeryReturns: editingStRetId
            ? (prev.stationeryReturns || []).map((r) => (r.Id === editingStRetId ? nextRetRow : r))
            : [nextRetRow, ...(prev.stationeryReturns || [])],
          stationeryDistribution: prev.stationeryDistribution.map((d) =>
            d.Id === dist.Id
              ? {
                  ...d,
                  ReturnedQuantity: nextDistReturned,
                  LostDamagedQuantity: nextDistLostDamaged,
                  Status: nextDistStatus,
                }
              : d,
          ),
          stationeryItems:
            stItem && deltaResult && deltaResult.ok
              ? (prev.stationeryItems || []).map((item) =>
                  item.Id === stItem.Id
                    ? {
                        ...item,
                        DistributedCount: deltaResult.nextDistributed,
                        ReturnedCount: deltaResult.nextReturned,
                        LostDamagedCount: deltaResult.nextLostDamaged,
                        RemainingCount: deltaResult.nextRemaining,
                      }
                    : item,
                )
              : prev.stationeryItems,
          inventoryItems:
            stItem?.InventoryItemId && deltaResult && deltaResult.ok
              ? prev.inventoryItems.map((inv) =>
                  inv.Id === stItem.InventoryItemId
                    ? {
                        ...inv,
                        CurrentQuantity: Math.max(0, inv.CurrentQuantity + deltaResult.inventoryDelta),
                      }
                    : inv,
                )
              : prev.inventoryItems,
        };
      },
      {
        action: editingStRetId ? 'UPDATE_STATIONERY_RETURN' : 'COLLECT_STATIONERY',
        module: 'Stationery',
        recordId: retId,
        details: `Collected ${newGood} good / ${newLostDamaged} damaged of ${dist.ItemName}`,
      },
    );

    setStReturnModalOpen(false);
    setEditingStRetId(null);
  };

  // ================= UNIFIED DELETE HANDLER =================
  const handleConfirmDelete = () => {
    if (!deleteTarget) return;

    if (deleteTarget.kind === 'tb_item') {
      const tb = db.textbooks.find((x) => x.Id === deleteTarget.id);
      const removedDistIds = new Set(
        db.textbookDistribution.filter((d) => d.TextbookId === deleteTarget.id).map((d) => d.Id),
      );
      updateDb(
        (prev) => ({
          ...prev,
          textbooks: prev.textbooks.filter((x) => x.Id !== deleteTarget.id),
          textbookDistribution: prev.textbookDistribution.filter((d) => d.TextbookId !== deleteTarget.id),
          textbookReturns: prev.textbookReturns.filter((r) => !removedDistIds.has(r.DistributionId)),
          inventoryItems: tb?.InventoryItemId
            ? prev.inventoryItems.map((inv) =>
                inv.Id === tb.InventoryItemId
                  ? { ...inv, CurrentQuantity: Math.max(0, inv.CurrentQuantity - computeTextbookRemaining(tb)) }
                  : inv,
              )
            : prev.inventoryItems,
        }),
        {
          action: 'DELETE',
          module: 'Textbooks',
          recordId: deleteTarget.id,
          details: `Deleted textbook ${deleteTarget.label}`,
        },
      );
    } else if (deleteTarget.kind === 'tb_dist') {
      const dist = db.textbookDistribution.find((d) => d.Id === deleteTarget.id);
      if (dist) {
        const tb = db.textbooks.find((x) => x.Id === dist.TextbookId);
        const outstanding = Math.max(
          0,
          dist.Quantity - (dist.ReturnedQuantity || 0) - (dist.LostDamagedQuantity || 0),
        );
        updateDb(
          (prev) => ({
            ...prev,
            textbookDistribution: prev.textbookDistribution.filter((d) => d.Id !== dist.Id),
            textbookReturns: prev.textbookReturns.filter((r) => r.DistributionId !== dist.Id),
            textbooks: prev.textbooks.map((item) => {
              if (item.Id !== dist.TextbookId) return item;
              const nextDist = Math.max(0, item.DistributedCount - outstanding);
              const nextRet = Math.max(0, (item.ReturnedCount || 0) - (dist.ReturnedQuantity || 0));
              const nextLost = Math.max(0, item.LostDamagedCount - (dist.LostDamagedQuantity || 0));
              return {
                ...item,
                DistributedCount: nextDist,
                ReturnedCount: nextRet,
                LostDamagedCount: nextLost,
                RemainingCount: Math.max(0, item.ReceivedCount - nextDist - nextLost),
              };
            }),
            inventoryItems:
              tb?.InventoryItemId && outstanding > 0
                ? prev.inventoryItems.map((inv) =>
                    inv.Id === tb.InventoryItemId
                      ? { ...inv, CurrentQuantity: inv.CurrentQuantity + outstanding }
                      : inv,
                  )
                : prev.inventoryItems,
          }),
          {
            action: 'DELETE',
            module: 'Textbooks',
            recordId: dist.Id,
            details: `Deleted textbook distribution ${deleteTarget.label}`,
          },
        );
      }
    } else if (deleteTarget.kind === 'tb_ret') {
      const ret = db.textbookReturns.find((r) => r.Id === deleteTarget.id);
      if (ret) {
        const dist = db.textbookDistribution.find((d) => d.Id === ret.DistributionId);
        const tb = dist ? db.textbooks.find((x) => x.Id === dist.TextbookId) : undefined;
        const retLostDamaged = ret.LostQuantity + ret.DamagedQuantity;
        updateDb(
          (prev) => ({
            ...prev,
            textbookReturns: prev.textbookReturns.filter((r) => r.Id !== ret.Id),
            textbookDistribution: prev.textbookDistribution.map((d) => {
              if (d.Id !== ret.DistributionId) return d;
              const nextRet = Math.max(0, (d.ReturnedQuantity || 0) - ret.ReturnedQuantity);
              const nextLost = Math.max(0, (d.LostDamagedQuantity || 0) - retLostDamaged);
              const nextStatus: TextbookDistribution['Status'] =
                nextRet + nextLost >= d.Quantity
                  ? 'Returned'
                  : nextRet + nextLost > 0
                    ? 'Partial'
                    : 'Distributed';
              return {
                ...d,
                ReturnedQuantity: nextRet,
                LostDamagedQuantity: nextLost,
                Status: nextStatus,
              };
            }),
            textbooks: tb
              ? prev.textbooks.map((item) => {
                  if (item.Id !== tb.Id) return item;
                  const delta = applyReturnStockDelta({
                    receivedCount: item.ReceivedCount,
                    distributedCount: item.DistributedCount,
                    returnedCount: item.ReturnedCount || 0,
                    lostDamagedCount: item.LostDamagedCount,
                    oldGood: ret.ReturnedQuantity,
                    oldLostDamaged: retLostDamaged,
                    newGood: 0,
                    newLostDamaged: 0,
                  });
                  if (!delta.ok) return item;
                  return {
                    ...item,
                    DistributedCount: delta.nextDistributed,
                    ReturnedCount: delta.nextReturned,
                    LostDamagedCount: delta.nextLostDamaged,
                    RemainingCount: delta.nextRemaining,
                  };
                })
              : prev.textbooks,
            inventoryItems:
              tb?.InventoryItemId && ret.ReturnedQuantity > 0
                ? prev.inventoryItems.map((inv) =>
                    inv.Id === tb.InventoryItemId
                      ? { ...inv, CurrentQuantity: Math.max(0, inv.CurrentQuantity - ret.ReturnedQuantity) }
                      : inv,
                  )
                : prev.inventoryItems,
          }),
          {
            action: 'DELETE',
            module: 'Textbooks',
            recordId: ret.Id,
            details: `Deleted textbook return ${deleteTarget.label}`,
          },
        );
      }
    } else if (deleteTarget.kind === 'st_item') {
      const st = stationeryItems.find((x) => x.Id === deleteTarget.id);
      const removedDistIds = new Set(
        db.stationeryDistribution.filter((d) => d.StationeryItemId === deleteTarget.id).map((d) => d.Id),
      );
      updateDb(
        (prev) => ({
          ...prev,
          stationeryItems: (prev.stationeryItems || []).filter((x) => x.Id !== deleteTarget.id),
          stationeryDistribution: prev.stationeryDistribution.filter(
            (d) => d.StationeryItemId !== deleteTarget.id,
          ),
          stationeryReturns: (prev.stationeryReturns || []).filter(
            (r) => !removedDistIds.has(r.DistributionId),
          ),
          inventoryItems: st?.InventoryItemId
            ? prev.inventoryItems.map((inv) =>
                inv.Id === st.InventoryItemId
                  ? {
                      ...inv,
                      CurrentQuantity: Math.max(0, inv.CurrentQuantity - computeStationeryRemaining(st)),
                    }
                  : inv,
              )
            : prev.inventoryItems,
        }),
        {
          action: 'DELETE',
          module: 'Stationery',
          recordId: deleteTarget.id,
          details: `Deleted stationery item ${deleteTarget.label}`,
        },
      );
    } else if (deleteTarget.kind === 'st_dist') {
      const dist = db.stationeryDistribution.find((d) => d.Id === deleteTarget.id);
      if (dist) {
        const st = dist.StationeryItemId
          ? stationeryItems.find((x) => x.Id === dist.StationeryItemId)
          : undefined;
        const outstanding = Math.max(
          0,
          dist.Quantity - (dist.ReturnedQuantity || 0) - (dist.LostDamagedQuantity || 0),
        );
        updateDb(
          (prev) => ({
            ...prev,
            stationeryDistribution: prev.stationeryDistribution.filter((d) => d.Id !== dist.Id),
            stationeryReturns: (prev.stationeryReturns || []).filter(
              (r) => r.DistributionId !== dist.Id,
            ),
            stationeryItems: st
              ? (prev.stationeryItems || []).map((item) => {
                  if (item.Id !== st.Id) return item;
                  const nextDist = Math.max(0, item.DistributedCount - outstanding);
                  const nextRet = Math.max(0, item.ReturnedCount - (dist.ReturnedQuantity || 0));
                  const nextLost = Math.max(
                    0,
                    item.LostDamagedCount - (dist.LostDamagedQuantity || 0),
                  );
                  return {
                    ...item,
                    DistributedCount: nextDist,
                    ReturnedCount: nextRet,
                    LostDamagedCount: nextLost,
                    RemainingCount: Math.max(0, item.ReceivedCount - nextDist - nextLost),
                  };
                })
              : prev.stationeryItems,
            inventoryItems:
              st?.InventoryItemId && outstanding > 0
                ? prev.inventoryItems.map((inv) =>
                    inv.Id === st.InventoryItemId
                      ? { ...inv, CurrentQuantity: inv.CurrentQuantity + outstanding }
                      : inv,
                  )
                : prev.inventoryItems,
          }),
          {
            action: 'DELETE',
            module: 'Stationery',
            recordId: dist.Id,
            details: `Deleted stationery distribution ${deleteTarget.label}`,
          },
        );
      }
    } else if (deleteTarget.kind === 'st_ret') {
      const ret = stationeryReturns.find((r) => r.Id === deleteTarget.id);
      if (ret) {
        const dist = db.stationeryDistribution.find((d) => d.Id === ret.DistributionId);
        const st = dist?.StationeryItemId
          ? stationeryItems.find((x) => x.Id === dist.StationeryItemId)
          : undefined;
        updateDb(
          (prev) => ({
            ...prev,
            stationeryReturns: (prev.stationeryReturns || []).filter((r) => r.Id !== ret.Id),
            stationeryDistribution: prev.stationeryDistribution.map((d) => {
              if (d.Id !== ret.DistributionId) return d;
              const nextRet = Math.max(0, (d.ReturnedQuantity || 0) - ret.ReturnedQuantity);
              const nextLost = Math.max(0, (d.LostDamagedQuantity || 0) - ret.LostDamagedQuantity);
              const nextStatus: StationeryDistribution['Status'] =
                nextRet + nextLost >= d.Quantity
                  ? 'Returned'
                  : nextRet + nextLost > 0
                    ? 'Partial'
                    : 'Distributed';
              return {
                ...d,
                ReturnedQuantity: nextRet,
                LostDamagedQuantity: nextLost,
                Status: nextStatus,
              };
            }),
            stationeryItems: st
              ? (prev.stationeryItems || []).map((item) => {
                  if (item.Id !== st.Id) return item;
                  const delta = applyReturnStockDelta({
                    receivedCount: item.ReceivedCount,
                    distributedCount: item.DistributedCount,
                    returnedCount: item.ReturnedCount,
                    lostDamagedCount: item.LostDamagedCount,
                    oldGood: ret.ReturnedQuantity,
                    oldLostDamaged: ret.LostDamagedQuantity,
                    newGood: 0,
                    newLostDamaged: 0,
                  });
                  if (!delta.ok) return item;
                  return {
                    ...item,
                    DistributedCount: delta.nextDistributed,
                    ReturnedCount: delta.nextReturned,
                    LostDamagedCount: delta.nextLostDamaged,
                    RemainingCount: delta.nextRemaining,
                  };
                })
              : prev.stationeryItems,
            inventoryItems:
              st?.InventoryItemId && ret.ReturnedQuantity > 0
                ? prev.inventoryItems.map((inv) =>
                    inv.Id === st.InventoryItemId
                      ? { ...inv, CurrentQuantity: Math.max(0, inv.CurrentQuantity - ret.ReturnedQuantity) }
                      : inv,
                  )
                : prev.inventoryItems,
          }),
          {
            action: 'DELETE',
            module: 'Stationery',
            recordId: ret.Id,
            details: `Deleted stationery return ${deleteTarget.label}`,
          },
        );
      }
    }

    setDeleteTarget(null);
  };

  // Export configuration
  const exportConfig = (() => {
    if (domain === 'textbooks') {
      if (subTab === 'catalog' || subTab === 'reports') {
        return {
          title: tri('د درسي کتابونو ثبت او موجودي', 'ثبت و موجودی کتب درسی', 'Textbooks Inventory & Valuation'),
          filename: `textbooks-${subTab}`,
          headers: [
            tri('د کتاب نوم', 'نام کتاب', 'Book Name'),
            tri('ټولګی', 'صنف', 'Class'),
            tri('مضمون', 'مضمون', 'Subject'),
            tri('رسید', 'رسیده', 'Received'),
            tri('توزیع شوي', 'توزیع‌شده', 'Distributed'),
            tri('راټول شوي', 'برگشت‌شده', 'Returned'),
            tri('ضایع/خراب', 'ضایع/خراب', 'Lost/Damaged'),
            tri('پاتې', 'باقی‌مانده', 'Remaining'),
            tri('فی قیمت', 'قیمت فی جلد', 'Unit Price'),
            tri('عمومي ارزښت', 'ارزش کل', 'Total Value'),
          ],
          rows: filteredTextbooks.map((tb) => {
            const rem = computeTextbookRemaining(tb);
            return [
              tb.BookName,
              getClassName(tb.ClassId),
              getSubjectName(tb.SubjectId),
              tb.ReceivedCount,
              tb.DistributedCount,
              tb.ReturnedCount || 0,
              tb.LostDamagedCount,
              rem,
              tb.UnitPrice || 0,
              tb.ReceivedCount * (tb.UnitPrice || 0),
            ];
          }),
        };
      }
      if (subTab === 'distribution') {
        return {
          title: tri('د درسي کتابونو توزیع شاګردانو ته', 'توزیع کتب درسی به شاگردان', 'Textbook Distributions'),
          filename: 'textbooks-distribution',
          headers: [
            tri('شاګرد', 'شاگرد', 'Student'),
            tri('درسي کتاب', 'کتاب درسی', 'Textbook'),
            tri('تعداد', 'تعداد', 'Qty'),
            tri('راټول/ضایع', 'برگشت/ضایع', 'Returned/Lost'),
            tri('ارزښت', 'ارزش', 'Value'),
            t.date,
            t.status,
          ],
          rows: filteredTbDist.map((d) => {
            const tb = db.textbooks.find((x) => x.Id === d.TextbookId);
            const price = d.UnitPrice ?? tb?.UnitPrice ?? 0;
            return [
              getStudentLabel(d.StudentId),
              tb?.BookName || d.TextbookId,
              d.Quantity,
              `${d.ReturnedQuantity || 0} / ${d.LostDamagedQuantity || 0}`,
              d.Quantity * price,
              formatShamsiDate(d.IssueDate, lang),
              getDistributionStatusLabel(d.Status, lang),
            ];
          }),
        };
      }
      return {
        title: tri('د درسي کتابونو بیرته راټولول', 'جمع‌آوری و برگشت کتب درسی', 'Textbook Returns'),
        filename: 'textbooks-returns',
        headers: [
          tri('شاګرد', 'شاگرد', 'Student'),
          tri('درسي کتاب', 'کتاب درسی', 'Textbook'),
          tri('روغ راټول شوي', 'برگشت سالم', 'Returned Good'),
          tri('ورک شوي', 'گم‌شده', 'Lost'),
          tri('خراب شوي', 'خراب‌شده', 'Damaged'),
          t.date,
        ],
        rows: filteredTbRet.map((r) => {
          const dist = db.textbookDistribution.find((d) => d.Id === r.DistributionId);
          const tb = db.textbooks.find((x) => x.Id === (r.TextbookId || dist?.TextbookId));
          return [
            getStudentLabel(r.StudentId || dist?.StudentId || ''),
            tb?.BookName || '—',
            r.ReturnedQuantity,
            r.LostQuantity,
            r.DamagedQuantity,
            formatShamsiDate(r.ReturnDate, lang),
          ];
        }),
      };
    }

    if (subTab === 'catalog' || subTab === 'reports') {
      return {
        title: tri('د قرطاسیې ثبت او موجودي', 'ثبت و موجودی قرطاسیه', 'Stationery Inventory & Valuation'),
        filename: `stationery-${subTab}`,
        headers: [
          t.code,
          tri('د قرطاسیې نوم', 'نام قرطاسیه', 'Item Name'),
          tri('کټګوري', 'کتگوری', 'Category'),
          tri('واحد', 'واحد', 'Unit'),
          tri('رسید', 'رسیده', 'Received'),
          tri('توزیع شوي', 'توزیع‌شده', 'Distributed'),
          tri('راټول شوي', 'برگشت‌شده', 'Returned'),
          tri('ضایع/خراب', 'ضایع/خراب', 'Lost/Damaged'),
          tri('پاتې', 'باقی‌مانده', 'Remaining'),
          tri('عمومي ارزښت', 'ارزش کل', 'Total Value'),
        ],
        rows: filteredStationery.map((st) => [
          st.Code,
          st.ItemName,
          st.Category,
          st.Unit,
          st.ReceivedCount,
          st.DistributedCount,
          st.ReturnedCount,
          st.LostDamagedCount,
          computeStationeryRemaining(st),
          st.ReceivedCount * st.UnitPrice,
        ]),
      };
    }
    if (subTab === 'distribution') {
      return {
        title: tri('د قرطاسیې توزیع شاګردانو ته', 'توزیع قرطاسیه به شاگردان', 'Stationery Distributions'),
        filename: 'stationery-distribution',
        headers: [
          tri('شاګرد', 'شاگرد', 'Student'),
          tri('توکی', 'قلم قرطاسیه', 'Item'),
          tri('تعداد', 'تعداد', 'Qty'),
          tri('ارزښت', 'ارزش', 'Value'),
          t.date,
          t.status,
        ],
        rows: filteredStDist.map((d) => [
          getStudentLabel(d.StudentId),
          d.ItemName,
          d.Quantity,
          d.Quantity * (d.UnitPrice ?? 0),
          formatShamsiDate(d.Date, lang),
          getDistributionStatusLabel(d.Status || 'Distributed', lang),
        ]),
      };
    }
    return {
      title: tri('د قرطاسیې بیرته راټولول', 'جمع‌آوری و برگشت قرطاسیه', 'Stationery Returns'),
      filename: 'stationery-returns',
      headers: [
        tri('شاګرد', 'شاگرد', 'Student'),
        tri('توکی', 'قلم قرطاسیه', 'Item'),
        tri('روغ راټول شوي', 'برگشت سالم', 'Returned'),
        tri('ضایع/خراب', 'ضایع/خراب', 'Lost/Damaged'),
        t.date,
      ],
      rows: filteredStRet.map((r) => {
        const dist = db.stationeryDistribution.find((d) => d.Id === r.DistributionId);
        return [
          getStudentLabel(r.StudentId || dist?.StudentId || ''),
          dist?.ItemName || '—',
          r.ReturnedQuantity,
          r.LostDamagedQuantity,
          formatShamsiDate(r.ReturnDate, lang),
        ];
      }),
    };
  })();

  const warehouseCandidates = db.inventoryItems;

  return (
    <div className="space-y-5" data-testid="textbooks-stationery-view">
      {/* Unified Valuation & Warehouse/Profile Linkage Banner */}
      <div
        className="rounded-xl border border-teal-200/80 bg-gradient-to-br from-teal-50/70 via-white to-sky-50/50 p-4 space-y-3"
        data-testid="school-asset-valuation-banner"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-teal-700" />
            <h2 className="text-xs sm:text-sm font-semibold text-slate-900">
              {tri(
                'د درسي کتابونو، قرطاسیې، ګدام او عمومي ارزښت همغږي',
                'هماهنگی و ارزش عمومی کتب درسی، قرطاسیه و تحویلخانه',
                'Textbooks, Stationery, Warehouse & Total Asset Valuation',
              )}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-teal-900">
            <span className="inline-flex items-center gap-1 rounded-md border border-teal-200 bg-white px-2.5 py-1">
              <Users className="w-3.5 h-3.5 text-teal-700" />
              {tri('د شاګرد پروفایل سره وصل', 'متصل به پروفایل شاگرد', 'Linked to Student Profile')}
            </span>
            <span className="inline-flex items-center gap-1 rounded-md border border-teal-200 bg-white px-2.5 py-1">
              <Package className="w-3.5 h-3.5 text-teal-700" />
              {tri('د ګدام موجودي سره همغږی', 'متصل به تحویلخانه', 'Synced with Warehouse')}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div className="rounded-lg border border-slate-200/80 bg-white p-3">
            <div className="text-[11px] text-slate-500">
              {tri('د درسي کتابونو عمومي ارزښت', 'ارزش کل کتب درسی', 'Textbooks Value')}
            </div>
            <div className="mt-1 text-sm font-bold font-mono-num text-slate-900 tabular-nums">
              {valuation.textbooksTotalValue.toLocaleString()} {t.currency}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500 font-mono-num">
              {tri('پاتې', 'باقی', 'Rem')}: {valuation.textbooksRemainingValue.toLocaleString()} · {tri('ویشلي', 'توزیع', 'Dist')}: {valuation.textbooksDistributedValue.toLocaleString()}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200/80 bg-white p-3">
            <div className="text-[11px] text-slate-500">
              {tri('د قرطاسیې عمومي ارزښت', 'ارزش کل قرطاسیه', 'Stationery Value')}
            </div>
            <div className="mt-1 text-sm font-bold font-mono-num text-slate-900 tabular-nums">
              {valuation.stationeryTotalValue.toLocaleString()} {t.currency}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500 font-mono-num">
              {tri('پاتې', 'باقی', 'Rem')}: {valuation.stationeryRemainingValue.toLocaleString()} · {tri('ویشلي', 'توزیع', 'Dist')}: {valuation.stationeryDistributedValue.toLocaleString()}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200/80 bg-white p-3">
            <div className="text-[11px] text-slate-500">
              {tri('د ګدام موجودي ارزښت', 'ارزش تحویلخانه (گدام)', 'Warehouse Value')}
            </div>
            <div className="mt-1 text-sm font-bold font-mono-num text-sky-900 tabular-nums">
              {valuation.inventoryTotalValue.toLocaleString()} {t.currency}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500">
              {db.inventoryItems.length} {tri('اقلام په ګدام کې', 'قلم در تحویلخانه', 'warehouse items')}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200/80 bg-white p-3">
            <div className="text-[11px] text-slate-500">
              {tri('د عمومي کتابتون ارزښت', 'ارزش کتابخانه عمومی', 'General Library Value')}
            </div>
            <div className="mt-1 text-sm font-bold font-mono-num text-indigo-900 tabular-nums">
              {valuation.generalLibraryValue.toLocaleString()} {t.currency}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500">
              {db.libraryBooks.length} {tri('کتابونه', 'عنوان', 'books')}
            </div>
          </div>

          <div className="col-span-2 md:col-span-1 rounded-lg border border-teal-300 bg-teal-700 text-white p-3">
            <div className="text-[11px] text-teal-100">
              {tri('مجموعي عمومي ارزښت', 'ارزش عمومی مجموعی', 'Grand Total Valuation')}
            </div>
            <div className="mt-1 text-base font-bold font-mono-num tabular-nums">
              {valuation.grandTotalValuation.toLocaleString()} {t.currency}
            </div>
            <div className="mt-0.5 text-[10px] text-teal-100">
              {tri('بې له دوه‌ګوني حسابه', 'بدون محاسبه مضاعف', 'Net consolidated assets')}
            </div>
          </div>
        </div>
      </div>

      {/* Primary Domain Switcher (Textbooks vs Stationery) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-1.5">
          <button
            type="button"
            data-testid="domain-textbooks-btn"
            onClick={() => {
              setDomain('textbooks');
              setSubTab('catalog');
              setSearch('');
              setStatusFilter('ALL');
            }}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              domain === 'textbooks'
                ? 'bg-teal-700 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <BookCopy className="w-4 h-4" />
            <span>{tri('درسي کتابونه', 'کتب درسی', 'Textbooks')}</span>
          </button>
          <button
            type="button"
            data-testid="domain-stationery-btn"
            onClick={() => {
              setDomain('stationery');
              setSubTab('catalog');
              setSearch('');
              setStatusFilter('ALL');
            }}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              domain === 'stationery'
                ? 'bg-teal-700 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <Package className="w-4 h-4" />
            <span>{tri('قرطاسیه', 'قرطاسیه', 'Stationery')}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExportButtons
            title={exportConfig.title}
            filename={exportConfig.filename}
            headers={exportConfig.headers}
            rows={exportConfig.rows}
          />
          {domain === 'textbooks' && subTab === 'catalog' && (
            <>
              <ExcelImportButton kind="textbooks" />
              <button
                type="button"
                onClick={openAddTextbook}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{tri('نوی درسي کتاب ثبت', 'ثبت کتاب درسی جدید', 'Register Textbook')}</span>
              </button>
            </>
          )}
          {domain === 'textbooks' && subTab === 'distribution' && (
            <button
              type="button"
              onClick={openAddTbDist}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{tri('درسي کتاب توزیع', 'توزیع کتاب درسی', 'Distribute Textbook')}</span>
            </button>
          )}
          {domain === 'textbooks' && subTab === 'returns' && (
            <button
              type="button"
              onClick={openAddTbReturn}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{tri('کتاب بیرته راټولول', 'جمع‌آوری کتاب درسی', 'Collect Textbook')}</span>
            </button>
          )}

          {domain === 'stationery' && subTab === 'catalog' && (
            <>
              <ExcelImportButton kind="stationery" />
              <button
                type="button"
                onClick={openAddStationeryItem}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{tri('نوې قرطاسیه ثبت', 'ثبت قرطاسیه جدید', 'Register Stationery')}</span>
              </button>
            </>
          )}
          {domain === 'stationery' && subTab === 'distribution' && (
            <button
              type="button"
              onClick={openAddStDist}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{tri('قرطاسیه توزیع', 'توزیع قرطاسیه', 'Distribute Stationery')}</span>
            </button>
          )}
          {domain === 'stationery' && subTab === 'returns' && (
            <button
              type="button"
              onClick={openAddStReturn}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{tri('قرطاسیه بیرته راټولول', 'جمع‌آوری قرطاسیه', 'Collect Stationery')}</span>
            </button>
          )}
          {canDeleteAssets && (
            <button
              type="button"
              data-testid="textbooks-stationery-bulk-delete-btn"
              onClick={() => setBulkDeleteOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 hover:bg-rose-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{tri('ډله‌ییز حذف', 'حذف گروهی', 'Bulk Delete')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Sub-tabs inside Active Domain */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
          {(
            [
              {
                id: 'catalog',
                label:
                  domain === 'textbooks'
                    ? tri('د درسي کتابونو ثبت او موجودي', 'ثبت و موجودی کتب درسی', 'Textbook Stock')
                    : tri('د قرطاسیې ثبت او موجودي', 'ثبت و موجودی قرطاسیه', 'Stationery Stock'),
              },
              {
                id: 'distribution',
                label: tri('توزیع (شاګردانو او ټولګیو ته)', 'توزیع (شاگردان و صنوف)', 'Distribution'),
              },
              {
                id: 'returns',
                label: tri('بیرته راټولول', 'جمع‌آوری و برگشت', 'Collection / Returns'),
              },
              {
                id: 'reports',
                label: tri('راپور او احصایه', 'گزارش و احصائیه', 'Reports & Valuation'),
              },
            ] as const
          )
            .filter((item) => canAccessSubTab(userAccess, 'textbooks', item.id))
            .map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSubTab(item.id);
                setSearch('');
              }}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                subTab === item.id ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Mini live counter for active domain */}
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 font-mono-num">
          {domain === 'textbooks' ? (
            <>
              <span>{tri('رسید', 'رسیده', 'Rec')}: <strong className="text-slate-900">{tbTotals.received}</strong></span>
              <span>{tri('توزیع', 'توزیع', 'Dist')}: <strong className="text-teal-700">{tbTotals.distributed}</strong></span>
              <span>{tri('راټول', 'برگشت', 'Ret')}: <strong className="text-emerald-700">{tbTotals.returned}</strong></span>
              <span>{tri('ضایع', 'ضایع', 'Lost')}: <strong className="text-rose-700">{tbTotals.lostDamaged}</strong></span>
              <span>{tri('پاتې', 'باقی', 'Rem')}: <strong className="text-slate-900">{tbTotals.remaining}</strong></span>
            </>
          ) : (
            <>
              <span>{tri('رسید', 'رسیده', 'Rec')}: <strong className="text-slate-900">{stTotals.received}</strong></span>
              <span>{tri('توزیع', 'توزیع', 'Dist')}: <strong className="text-teal-700">{stTotals.distributed}</strong></span>
              <span>{tri('راټول', 'برگشت', 'Ret')}: <strong className="text-emerald-700">{stTotals.returned}</strong></span>
              <span>{tri('ضایع', 'ضایع', 'Lost')}: <strong className="text-rose-700">{stTotals.lostDamaged}</strong></span>
              <span>{tri('پاتې', 'باقی', 'Rem')}: <strong className="text-slate-900">{stTotals.remaining}</strong></span>
            </>
          )}
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      {subTab !== 'reports' && (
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
          {domain === 'textbooks' && (subTab === 'catalog' || subTab === 'distribution') && (
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              aria-label={tri('ټولګی', 'صنف', 'Class')}
              className={selectInlineClassName}
            >
              <option value="ALL">{tri('ټول ټولګي', 'همه صنوف', 'All Classes')}</option>
              {db.classes.map((c) => (
                <option key={c.Id} value={c.Id}>
                  {c.Name}
                </option>
              ))}
            </select>
          )}
          {subTab === 'distribution' && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label={t.status}
              className={selectInlineClassName}
            >
              <option value="ALL">{t.all}</option>
              <option value="Distributed">{getDistributionStatusLabel('Distributed', lang)}</option>
              <option value="Partial">{getDistributionStatusLabel('Partial', lang)}</option>
              <option value="Returned">{getDistributionStatusLabel('Returned', lang)}</option>
            </select>
          )}
        </div>
      )}

      {/* ==================== TEXTBOOKS CONTENT ==================== */}
      {domain === 'textbooks' && subTab === 'catalog' && (
        filteredTextbooks.length === 0 ? (
          <EmptyState title={t.noRecords} actionLabel={tri('نوی درسي کتاب ثبت', 'ثبت کتاب درسی جدید', 'Register Textbook')} onAction={openAddTextbook} />
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{tri('د کتاب نوم', 'نام کتاب', 'Book Name')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('ټولګی / مضمون', 'صنف / مضمون', 'Class / Subject')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('ګدام تړاو', 'ارتباط تحویلخانه', 'Warehouse Link')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('رسید', 'رسیده', 'Received')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('توزیع', 'توزیع', 'Dist.')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('راټول', 'برگشت', 'Ret.')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('ضایع/خراب', 'ضایع', 'Lost')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('پاتې', 'باقی', 'Rem.')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('ارزښت', 'ارزش', 'Value')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTextbooks.map((tb) => {
                  const rem = computeTextbookRemaining(tb);
                  const totalVal = tb.ReceivedCount * (tb.UnitPrice || 0);
                  const invName = getInventoryName(tb.InventoryItemId);
                  return (
                    <tr key={tb.Id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900">
                        <div>{tb.BookName}</div>
                        <div className="text-[11px] text-slate-500">
                          {[tb.DocumentNumber, tb.Source].filter(Boolean).join(' · ')}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {getClassName(tb.ClassId)} · {getSubjectName(tb.SubjectId)}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {invName ? (
                          <span className="inline-flex items-center gap-1 text-teal-800">
                            <Link2 className="w-3 h-3 shrink-0" />
                            <span>{invName}</span>
                          </span>
                        ) : (
                          <span className="text-slate-400">{tri('مستقل', 'مستقل', 'Standalone')}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-end font-mono-num">{tb.ReceivedCount}</td>
                      <td className="px-4 py-3 text-end font-mono-num text-teal-700 font-medium">{tb.DistributedCount}</td>
                      <td className="px-4 py-3 text-end font-mono-num text-emerald-700">{tb.ReturnedCount || 0}</td>
                      <td className="px-4 py-3 text-end font-mono-num text-rose-600">{tb.LostDamagedCount}</td>
                      <td className="px-4 py-3 text-end font-mono-num font-bold text-slate-900">{rem}</td>
                      <td className="px-4 py-3 text-end font-mono-num text-slate-700 whitespace-nowrap">
                        {totalVal > 0 ? `${totalVal.toLocaleString()} ${t.currency}` : '—'}
                      </td>
                      <td className="px-4 py-3 text-end whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2.5">
                          <button
                            type="button"
                            onClick={() => openEditTextbook(tb)}
                            aria-label={`${t.edit} ${tb.BookName}`}
                            className="inline-flex items-center gap-1 text-teal-700 hover:underline cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>{t.edit}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({ kind: 'tb_item', id: tb.Id, label: tb.BookName })
                            }
                            aria-label={`${t.delete} ${tb.BookName}`}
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

      {domain === 'textbooks' && subTab === 'distribution' && (
        filteredTbDist.length === 0 ? (
          <EmptyState title={t.noRecords} actionLabel={tri('درسي کتاب توزیع', 'توزیع کتاب درسی', 'Distribute Textbook')} onAction={openAddTbDist} />
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{tri('شاګرد (پروفایل)', 'شاگرد (پروفایل)', 'Student')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('ټولګی', 'صنف', 'Class')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('درسي کتاب', 'کتاب درسی', 'Textbook')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('تعداد', 'تعداد', 'Qty')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('راټول / ضایع', 'برگشت / ضایع', 'Ret / Lost')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('ارزښت', 'ارزش', 'Value')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.date}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.status}</th>
                  <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTbDist.map((d) => {
                  const tb = db.textbooks.find((x) => x.Id === d.TextbookId);
                  const price = d.UnitPrice ?? tb?.UnitPrice ?? 0;
                  return (
                    <tr key={d.Id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900">{getStudentLabel(d.StudentId)}</td>
                      <td className="px-4 py-3 text-slate-600">{getStudentClassName(d.StudentId)}</td>
                      <td className="px-4 py-3 text-slate-800">{tb?.BookName || d.TextbookId}</td>
                      <td className="px-4 py-3 text-end font-mono-num font-semibold">{d.Quantity}</td>
                      <td className="px-4 py-3 text-end font-mono-num text-slate-600">
                        {d.ReturnedQuantity || 0} / {d.LostDamagedQuantity || 0}
                      </td>
                      <td className="px-4 py-3 text-end font-mono-num text-slate-700 whitespace-nowrap">
                        {price > 0 ? `${(d.Quantity * price).toLocaleString()} ${t.currency}` : '—'}
                      </td>
                      <td className="px-4 py-3 font-mono-num text-slate-600">{formatShamsiDate(d.IssueDate, lang)}</td>
                      <td className="px-4 py-3">
                        <StatusText
                          label={getDistributionStatusLabel(d.Status, lang)}
                          tone={d.Status === 'Returned' ? 'success' : d.Status === 'Partial' ? 'warning' : 'neutral'}
                        />
                      </td>
                      <td className="px-4 py-3 text-end whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2.5">
                          {d.Status !== 'Returned' && (
                            <button
                              type="button"
                              onClick={() => openTbReturnForDist(d)}
                              className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-medium cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>{tri('بیرته راټول', 'جمع‌آوری', 'Collect')}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditTbDist(d)}
                            aria-label={`${t.edit} ${tb?.BookName || ''}`}
                            className="inline-flex items-center gap-1 text-teal-700 hover:underline cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>{t.edit}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({
                                kind: 'tb_dist',
                                id: d.Id,
                                label: `${tb?.BookName || ''} — ${getStudentLabel(d.StudentId)}`,
                              })
                            }
                            aria-label={`${t.delete} ${tb?.BookName || ''}`}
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

      {domain === 'textbooks' && subTab === 'returns' && (
        filteredTbRet.length === 0 ? (
          <EmptyState title={t.noRecords} actionLabel={tri('کتاب بیرته راټولول', 'جمع‌آوری کتاب درسی', 'Collect Textbook')} onAction={openAddTbReturn} />
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{tri('شاګرد', 'شاگرد', 'Student')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('درسي کتاب', 'کتاب درسی', 'Textbook')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('روغ راټول شوي', 'برگشت سالم', 'Returned Good')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('ورک شوي', 'گم‌شده', 'Lost')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('خراب شوي', 'خراب‌شده', 'Damaged')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('حالت', 'حالت', 'Condition')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.date}</th>
                  <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTbRet.map((r) => {
                  const dist = db.textbookDistribution.find((d) => d.Id === r.DistributionId);
                  const tb = db.textbooks.find((x) => x.Id === (r.TextbookId || dist?.TextbookId));
                  return (
                    <tr key={r.Id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {getStudentLabel(r.StudentId || dist?.StudentId || '')}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{tb?.BookName || '—'}</td>
                      <td className="px-4 py-3 text-end font-mono-num text-emerald-700 font-semibold">{r.ReturnedQuantity}</td>
                      <td className="px-4 py-3 text-end font-mono-num text-rose-700">{r.LostQuantity}</td>
                      <td className="px-4 py-3 text-end font-mono-num text-amber-700">{r.DamagedQuantity}</td>
                      <td className="px-4 py-3 text-slate-600">{r.Condition || '—'}</td>
                      <td className="px-4 py-3 font-mono-num text-slate-600">{formatShamsiDate(r.ReturnDate, lang)}</td>
                      <td className="px-4 py-3 text-end whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2.5">
                          <button
                            type="button"
                            onClick={() => openEditTbReturn(r)}
                            className="inline-flex items-center gap-1 text-teal-700 hover:underline cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>{t.edit}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({
                                kind: 'tb_ret',
                                id: r.Id,
                                label: tb?.BookName || r.Id,
                              })
                            }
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

      {domain === 'textbooks' && subTab === 'reports' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                {tri('د درسي کتابونو، ګدام او عمومي ارزښت راپور', 'گزارش کتب درسی، تحویلخانه و ارزش عمومی', 'Textbooks Valuation & Warehouse Report')}
              </h3>
              <p className="text-[11px] text-slate-500">
                {tri('عمومي ارزښت', 'ارزش کل', 'Total Value')}: {valuation.textbooksTotalValue.toLocaleString()} {t.currency} ·{' '}
                {tri('پاتې ارزښت', 'ارزش باقی‌مانده', 'Remaining Value')}: {valuation.textbooksRemainingValue.toLocaleString()} {t.currency}
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{tri('درسي کتاب', 'کتاب درسی', 'Textbook')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('ټولګی', 'صنف', 'Class')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('رسید', 'رسیده', 'Received')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('ویشلي', 'توزیع', 'Distributed')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('راټول', 'برگشت', 'Returned')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('ضایع', 'ضایع', 'Lost/Dmg')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('پاتې', 'باقی', 'Remaining')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('پاتې ارزښت', 'ارزش باقی‌مانده', 'Remaining Value')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('ټول ارزښت', 'ارزش کل', 'Total Value')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {yearTextbooks.map((tb) => {
                  const rem = computeTextbookRemaining(tb);
                  const up = tb.UnitPrice || 0;
                  return (
                    <tr key={tb.Id}>
                      <td className="px-4 py-3 font-medium text-slate-900">{tb.BookName}</td>
                      <td className="px-4 py-3 text-slate-600">{getClassName(tb.ClassId)}</td>
                      <td className="px-4 py-3 text-end font-mono-num">{tb.ReceivedCount}</td>
                      <td className="px-4 py-3 text-end font-mono-num text-teal-700">{tb.DistributedCount}</td>
                      <td className="px-4 py-3 text-end font-mono-num text-emerald-700">{tb.ReturnedCount || 0}</td>
                      <td className="px-4 py-3 text-end font-mono-num text-rose-600">{tb.LostDamagedCount}</td>
                      <td className="px-4 py-3 text-end font-mono-num font-bold">{rem}</td>
                      <td className="px-4 py-3 text-end font-mono-num">{(rem * up).toLocaleString()} {t.currency}</td>
                      <td className="px-4 py-3 text-end font-mono-num font-semibold">{(tb.ReceivedCount * up).toLocaleString()} {t.currency}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== STATIONERY CONTENT ==================== */}
      {domain === 'stationery' && subTab === 'catalog' && (
        filteredStationery.length === 0 ? (
          <EmptyState title={t.noRecords} actionLabel={tri('نوې قرطاسیه ثبت', 'ثبت قرطاسیه جدید', 'Register Stationery')} onAction={openAddStationeryItem} />
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{t.code}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('د قرطاسیې نوم', 'نام قرطاسیه', 'Item Name')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('کټګوري / واحد', 'کتگوری / واحد', 'Category / Unit')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('ګدام تړاو', 'ارتباط تحویلخانه', 'Warehouse Link')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('رسید', 'رسیده', 'Received')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('توزیع', 'توزیع', 'Dist.')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('راټول', 'برگشت', 'Ret.')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('پاتې', 'باقی', 'Rem.')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('عمومي ارزښت', 'ارزش کل', 'Total Value')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStationery.map((st) => {
                  const rem = computeStationeryRemaining(st);
                  const totalVal = st.ReceivedCount * st.UnitPrice;
                  const invName = getInventoryName(st.InventoryItemId);
                  return (
                    <tr key={st.Id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono-num text-slate-600">{st.Code}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        <div>{st.ItemName}</div>
                        {st.Source && <div className="text-[11px] text-slate-500">{st.Source}</div>}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{st.Category} · {st.Unit}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {invName ? (
                          <span className="inline-flex items-center gap-1 text-teal-800">
                            <Link2 className="w-3 h-3 shrink-0" />
                            <span>{invName}</span>
                          </span>
                        ) : (
                          <span className="text-slate-400">{tri('مستقل', 'مستقل', 'Standalone')}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-end font-mono-num">{st.ReceivedCount}</td>
                      <td className="px-4 py-3 text-end font-mono-num text-teal-700 font-medium">{st.DistributedCount}</td>
                      <td className="px-4 py-3 text-end font-mono-num text-emerald-700">{st.ReturnedCount}</td>
                      <td className="px-4 py-3 text-end font-mono-num font-bold text-slate-900">{rem}</td>
                      <td className="px-4 py-3 text-end font-mono-num text-slate-700 whitespace-nowrap">
                        {totalVal > 0 ? `${totalVal.toLocaleString()} ${t.currency}` : '—'}
                      </td>
                      <td className="px-4 py-3 text-end whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2.5">
                          <button
                            type="button"
                            onClick={() => openEditStationeryItem(st)}
                            aria-label={`${t.edit} ${st.ItemName}`}
                            className="inline-flex items-center gap-1 text-teal-700 hover:underline cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>{t.edit}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({ kind: 'st_item', id: st.Id, label: st.ItemName })
                            }
                            aria-label={`${t.delete} ${st.ItemName}`}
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

      {domain === 'stationery' && subTab === 'distribution' && (
        filteredStDist.length === 0 ? (
          <EmptyState title={t.noRecords} actionLabel={tri('قرطاسیه توزیع', 'توزیع قرطاسیه', 'Distribute Stationery')} onAction={openAddStDist} />
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{tri('شاګرد (پروفایل)', 'شاگرد (پروفایل)', 'Student')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('ټولګی', 'صنف', 'Class')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('قرطاسیه', 'قلم قرطاسیه', 'Item')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('تعداد', 'تعداد', 'Qty')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('راټول / ضایع', 'برگشت / ضایع', 'Ret / Lost')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('ارزښت', 'ارزش', 'Value')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.date}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.status}</th>
                  <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStDist.map((d) => {
                  const stItem = d.StationeryItemId
                    ? stationeryItems.find((x) => x.Id === d.StationeryItemId)
                    : undefined;
                  const price = d.UnitPrice ?? stItem?.UnitPrice ?? 0;
                  const status = d.Status || 'Distributed';
                  return (
                    <tr key={d.Id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900">{getStudentLabel(d.StudentId)}</td>
                      <td className="px-4 py-3 text-slate-600">{getStudentClassName(d.StudentId)}</td>
                      <td className="px-4 py-3 text-slate-800">{d.ItemName}</td>
                      <td className="px-4 py-3 text-end font-mono-num font-semibold">{d.Quantity}</td>
                      <td className="px-4 py-3 text-end font-mono-num text-slate-600">
                        {d.ReturnedQuantity || 0} / {d.LostDamagedQuantity || 0}
                      </td>
                      <td className="px-4 py-3 text-end font-mono-num text-slate-700 whitespace-nowrap">
                        {price > 0 ? `${(d.Quantity * price).toLocaleString()} ${t.currency}` : '—'}
                      </td>
                      <td className="px-4 py-3 font-mono-num text-slate-600">{formatShamsiDate(d.Date, lang)}</td>
                      <td className="px-4 py-3">
                        <StatusText
                          label={getDistributionStatusLabel(status, lang)}
                          tone={status === 'Returned' ? 'success' : status === 'Partial' ? 'warning' : 'neutral'}
                        />
                      </td>
                      <td className="px-4 py-3 text-end whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2.5">
                          {status !== 'Returned' && (
                            <button
                              type="button"
                              onClick={() => openStReturnForDist(d)}
                              className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-medium cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>{tri('بیرته راټول', 'جمع‌آوری', 'Collect')}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditStDist(d)}
                            aria-label={`${t.edit} ${d.ItemName}`}
                            className="inline-flex items-center gap-1 text-teal-700 hover:underline cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>{t.edit}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({
                                kind: 'st_dist',
                                id: d.Id,
                                label: `${d.ItemName} — ${getStudentLabel(d.StudentId)}`,
                              })
                            }
                            aria-label={`${t.delete} ${d.ItemName}`}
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

      {domain === 'stationery' && subTab === 'returns' && (
        filteredStRet.length === 0 ? (
          <EmptyState title={t.noRecords} actionLabel={tri('قرطاسیه بیرته راټولول', 'جمع‌آوری قرطاسیه', 'Collect Stationery')} onAction={openAddStReturn} />
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{tri('شاګرد', 'شاگرد', 'Student')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('قرطاسیه', 'قلم قرطاسیه', 'Item')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('روغ راټول شوي', 'برگشت سالم', 'Returned Good')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('ضایع/خراب', 'ضایع/خراب', 'Lost/Damaged')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('حالت', 'حالت', 'Condition')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.date}</th>
                  <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStRet.map((r) => {
                  const dist = db.stationeryDistribution.find((d) => d.Id === r.DistributionId);
                  return (
                    <tr key={r.Id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {getStudentLabel(r.StudentId || dist?.StudentId || '')}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{dist?.ItemName || '—'}</td>
                      <td className="px-4 py-3 text-end font-mono-num text-emerald-700 font-semibold">{r.ReturnedQuantity}</td>
                      <td className="px-4 py-3 text-end font-mono-num text-rose-700">{r.LostDamagedQuantity}</td>
                      <td className="px-4 py-3 text-slate-600">{r.Condition || '—'}</td>
                      <td className="px-4 py-3 font-mono-num text-slate-600">{formatShamsiDate(r.ReturnDate, lang)}</td>
                      <td className="px-4 py-3 text-end whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2.5">
                          <button
                            type="button"
                            onClick={() => openEditStReturn(r)}
                            className="inline-flex items-center gap-1 text-teal-700 hover:underline cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>{t.edit}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({
                                kind: 'st_ret',
                                id: r.Id,
                                label: dist?.ItemName || r.Id,
                              })
                            }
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

      {domain === 'stationery' && subTab === 'reports' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                {tri('د قرطاسیې، ګدام او عمومي ارزښت راپور', 'گزارش قرطاسیه، تحویلخانه و ارزش عمومی', 'Stationery Valuation & Warehouse Report')}
              </h3>
              <p className="text-[11px] text-slate-500">
                {tri('عمومي ارزښت', 'ارزش کل', 'Total Value')}: {valuation.stationeryTotalValue.toLocaleString()} {t.currency} ·{' '}
                {tri('پاتې ارزښت', 'ارزش باقی‌مانده', 'Remaining Value')}: {valuation.stationeryRemainingValue.toLocaleString()} {t.currency}
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{t.code}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('د قرطاسیې نوم', 'نام قلم', 'Item')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('رسید', 'رسیده', 'Received')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('ویشلي', 'توزیع', 'Distributed')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('راټول', 'برگشت', 'Returned')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('ضایع', 'ضایع', 'Lost/Dmg')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('پاتې', 'باقی', 'Remaining')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('پاتې ارزښت', 'ارزش باقی‌مانده', 'Remaining Value')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{tri('ټول ارزښت', 'ارزش کل', 'Total Value')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {yearStationeryItems.map((st) => {
                  const rem = computeStationeryRemaining(st);
                  return (
                    <tr key={st.Id}>
                      <td className="px-4 py-3 font-mono-num text-slate-600">{st.Code}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">{st.ItemName}</td>
                      <td className="px-4 py-3 text-end font-mono-num">{st.ReceivedCount}</td>
                      <td className="px-4 py-3 text-end font-mono-num text-teal-700">{st.DistributedCount}</td>
                      <td className="px-4 py-3 text-end font-mono-num text-emerald-700">{st.ReturnedCount}</td>
                      <td className="px-4 py-3 text-end font-mono-num text-rose-600">{st.LostDamagedCount}</td>
                      <td className="px-4 py-3 text-end font-mono-num font-bold">{rem}</td>
                      <td className="px-4 py-3 text-end font-mono-num">{(rem * st.UnitPrice).toLocaleString()} {t.currency}</td>
                      <td className="px-4 py-3 text-end font-mono-num font-semibold">{(st.ReceivedCount * st.UnitPrice).toLocaleString()} {t.currency}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== MODALS: TEXTBOOK ==================== */}
      <Modal
        open={tbModalOpen}
        onClose={() => setTbModalOpen(false)}
        title={
          editingTbId
            ? tri('د درسي کتاب معلومات سمول', 'ویرایش مشخصات کتاب درسی', 'Edit Textbook')
            : tri('نوی درسي کتاب ثبتول', 'ثبت کتاب درسی جدید', 'Register Textbook')
        }
        size="lg"
      >
        <form onSubmit={handleSaveTextbook} className="space-y-3">
          {tbError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{tbError}</div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={tri('د کتاب نوم', 'نام کتاب', 'Book Name')} required>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={tbForm.BookName}
                  onChange={(e) => setTbForm({ ...tbForm, BookName: e.target.value })}
                  required
                />
              )}
            </Field>
            <Field label={tri('ټولګی', 'صنف', 'Class')} required>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={tbForm.ClassId}
                  onChange={(e) => setTbForm({ ...tbForm, ClassId: e.target.value })}
                >
                  {db.classes.map((c) => (
                    <option key={c.Id} value={c.Id}>
                      {c.Name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label={tri('مضمون', 'مضمون', 'Subject')}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={tbForm.SubjectId}
                  onChange={(e) => setTbForm({ ...tbForm, SubjectId: e.target.value })}
                >
                  {db.subjects.map((s) => (
                    <option key={s.Id} value={s.Id}>
                      {s.Name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label={tri('رسیدلی تعداد', 'تعداد رسیده', 'Received Quantity')} required>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={0}
                  className={inputClassName}
                  value={tbForm.ReceivedCount}
                  onChange={(e) => setTbForm({ ...tbForm, ReceivedCount: Number(e.target.value) })}
                  required
                />
              )}
            </Field>
            <Field label={tri('فی قیمت / ارزښت', 'قیمت فی جلد', 'Unit Price')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={0}
                  className={inputClassName}
                  value={tbForm.UnitPrice}
                  onChange={(e) => setTbForm({ ...tbForm, UnitPrice: Number(e.target.value) })}
                />
              )}
            </Field>
            <Field label={tri('د ګدام سره تړاو', 'اتصال به تحویلخانه (گدام)', 'Warehouse Sync')}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={tbForm.WarehouseSync}
                  onChange={(e) => setTbForm({ ...tbForm, WarehouseSync: e.target.value })}
                >
                  <option value="auto_new">
                    {tri('په ګدام کې نوی جنس جوړ او وصل کړه', 'ایجاد جنس جدید در تحویلخانه و اتصال خودکار', 'Auto-create & link in Warehouse')}
                  </option>
                  <option value="none">
                    {tri('مستقل (بې له ګدام تړاوه)', 'مستقل (بدون اتصال تحویلخانه)', 'Standalone (No Warehouse Link)')}
                  </option>
                  {warehouseCandidates.map((inv) => (
                    <option key={inv.Id} value={inv.Id}>
                      {tri('وصل کول:', 'اتصال:', 'Link:')} {inv.Name} ({inv.CurrentQuantity})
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
                  value={tbForm.Source}
                  onChange={(e) => setTbForm({ ...tbForm, Source: e.target.value })}
                />
              )}
            </Field>
            <Field label={tri('د سند شمېره', 'شماره سند', 'Doc No.')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={tbForm.DocumentNumber}
                  onChange={(e) => setTbForm({ ...tbForm, DocumentNumber: e.target.value })}
                />
              )}
            </Field>
            <Field label={t.date}>
              {(id) => (
                <ShamsiDateInput
                  id={id}
                  value={tbForm.ReceiptDate}
                  onChange={(val) => setTbForm({ ...tbForm, ReceiptDate: val })}
                />
              )}
            </Field>
            <Field label={t.notes}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={tbForm.Notes}
                  onChange={(e) => setTbForm({ ...tbForm, Notes: e.target.value })}
                />
              )}
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setTbModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              {t.cancel}
            </button>
            <button type="submit" className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white cursor-pointer">
              {t.save}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={tbDistModalOpen}
        onClose={() => setTbDistModalOpen(false)}
        title={
          editingTbDistId
            ? tri('د درسي کتاب توزیع سمون', 'ویرایش توزیع کتاب درسی', 'Edit Textbook Distribution')
            : tri('درسي کتاب توزیع کول', 'توزیع کتاب درسی', 'Distribute Textbook')
        }
        size="md"
      >
        <form onSubmit={handleSaveTbDist} className="space-y-3">
          {tbDistError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{tbDistError}</div>
          )}
          <Field label={tri('درسي کتاب', 'کتاب درسی', 'Textbook')} required>
            {(id) => (
              <select
                id={id}
                className={selectClassName}
                value={tbDistForm.TextbookId}
                onChange={(e) => setTbDistForm({ ...tbDistForm, TextbookId: e.target.value })}
                required
              >
                {yearTextbooks.map((tb) => (
                  <option key={tb.Id} value={tb.Id}>
                    {tb.BookName} ({tri('پاتې', 'باقی', 'Rem')}: {computeTextbookRemaining(tb)})
                  </option>
                ))}
              </select>
            )}
          </Field>

          {!editingTbDistId && (
            <Field label={tri('د توزیع ډول', 'نوع توزیع', 'Distribution Mode')}>
              {() => (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTbDistBulkMode('single')}
                    className={`rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer ${
                      tbDistBulkMode === 'single' ? 'border-teal-700 bg-teal-50 text-teal-900' : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    {tri('یو شاګرد ته', 'به یک شاگرد', 'Single Student')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTbDistBulkMode('class')}
                    className={`rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer ${
                      tbDistBulkMode === 'class' ? 'border-teal-700 bg-teal-50 text-teal-900' : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    {tri('ټول ټولګي ته', 'به تمام صنف', 'Entire Class')}
                  </button>
                </div>
              )}
            </Field>
          )}

          {tbDistBulkMode === 'single' || editingTbDistId ? (
            <Field label={tri('شاګرد', 'شاگرد', 'Student')} required>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={tbDistForm.StudentId}
                  onChange={(e) => setTbDistForm({ ...tbDistForm, StudentId: e.target.value })}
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
            <Field label={tri('ټولګی / شعبه', 'صنف / شعبه', 'Class Section')} required>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={tbDistForm.ClassSectionId}
                  onChange={(e) => setTbDistForm({ ...tbDistForm, ClassSectionId: e.target.value })}
                  required
                >
                  {yearClassSections.map((cs) => {
                    const cls = db.classes.find((c) => c.Id === cs.ClassId)?.Name || '';
                    const sec = db.sections.find((s) => s.Id === cs.SectionId)?.Name || '';
                    const cnt = getStudentsInClassSection(cs.Id).length;
                    return (
                      <option key={cs.Id} value={cs.Id}>
                        {cls} ({sec}) — {cnt} {tri('شاګردان', 'شاگرد', 'students')}
                      </option>
                    );
                  })}
                </select>
              )}
            </Field>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={tri('تعداد (فی شاګرد)', 'تعداد (فی شاگرد)', 'Qty per Student')} required>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={1}
                  className={inputClassName}
                  value={tbDistForm.Quantity}
                  onChange={(e) => setTbDistForm({ ...tbDistForm, Quantity: Number(e.target.value) })}
                  required
                />
              )}
            </Field>
            <Field label={tri('حالت', 'حالت', 'Condition')}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={tbDistForm.Condition}
                  onChange={(e) => setTbDistForm({ ...tbDistForm, Condition: e.target.value })}
                >
                  {CONDITION_CHOICES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c[lang] || c.ps}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>
          <Field label={t.date}>
            {(id) => (
              <ShamsiDateInput
                id={id}
                value={tbDistForm.IssueDate}
                onChange={(val) => setTbDistForm({ ...tbDistForm, IssueDate: val })}
              />
            )}
          </Field>
          <Field label={t.notes}>
            {(id) => (
              <input
                id={id}
                className={inputClassName}
                value={tbDistForm.Notes}
                onChange={(e) => setTbDistForm({ ...tbDistForm, Notes: e.target.value })}
              />
            )}
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTbDistModalOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer">
              {t.cancel}
            </button>
            <button type="submit" className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white cursor-pointer">
              {t.save}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={tbReturnModalOpen}
        onClose={() => setTbReturnModalOpen(false)}
        title={
          editingTbRetId
            ? tri('د بیرته راټولولو سمون', 'ویرایش جمع‌آوری کتاب درسی', 'Edit Textbook Collection')
            : tri('د درسي کتابونو بیرته راټولول', 'جمع‌آوری و برگشت کتب درسی', 'Collect Textbooks')
        }
        size="md"
      >
        <form onSubmit={handleSaveTbReturn} className="space-y-3">
          {tbReturnError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{tbReturnError}</div>
          )}
          <Field label={tri('توزیع ریکارډ', 'ریکارد توزیع', 'Distribution Record')} required>
            {(id) => (
              <select
                id={id}
                className={selectClassName}
                value={tbReturnForm.DistributionId}
                disabled={Boolean(editingTbRetId)}
                onChange={(e) => setTbReturnForm({ ...tbReturnForm, DistributionId: e.target.value })}
                required
              >
                {yearTbDistributions.map((d) => {
                  const tb = db.textbooks.find((x) => x.Id === d.TextbookId);
                  return (
                    <option key={d.Id} value={d.Id}>
                      {getStudentLabel(d.StudentId)} — {tb?.BookName} ({d.Quantity})
                    </option>
                  );
                })}
              </select>
            )}
          </Field>
          <div className="grid grid-cols-3 gap-2.5">
            <Field label={tri('روغ راټول', 'برگشت سالم', 'Returned Good')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={0}
                  className={inputClassName}
                  value={tbReturnForm.ReturnedQuantity}
                  onChange={(e) => setTbReturnForm({ ...tbReturnForm, ReturnedQuantity: Number(e.target.value) })}
                />
              )}
            </Field>
            <Field label={tri('ورک شوي', 'گم‌شده', 'Lost')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={0}
                  className={inputClassName}
                  value={tbReturnForm.LostQuantity}
                  onChange={(e) => setTbReturnForm({ ...tbReturnForm, LostQuantity: Number(e.target.value) })}
                />
              )}
            </Field>
            <Field label={tri('خراب شوي', 'خراب‌شده', 'Damaged')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={0}
                  className={inputClassName}
                  value={tbReturnForm.DamagedQuantity}
                  onChange={(e) => setTbReturnForm({ ...tbReturnForm, DamagedQuantity: Number(e.target.value) })}
                />
              )}
            </Field>
          </div>
          <Field label={tri('د کتاب حالت', 'حالت کتاب', 'Condition')}>
            {(id) => (
              <select
                id={id}
                className={selectClassName}
                value={tbReturnForm.Condition}
                onChange={(e) => setTbReturnForm({ ...tbReturnForm, Condition: e.target.value })}
              >
                {CONDITION_CHOICES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c[lang] || c.ps}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={tri('د راټولولو نېټه', 'تاریخ جمع‌آوری', 'Return Date')}>
            {(id) => (
              <ShamsiDateInput
                id={id}
                value={tbReturnForm.ReturnDate}
                onChange={(val) => setTbReturnForm({ ...tbReturnForm, ReturnDate: val })}
              />
            )}
          </Field>
          <Field label={t.notes}>
            {(id) => (
              <input
                id={id}
                className={inputClassName}
                value={tbReturnForm.Notes}
                onChange={(e) => setTbReturnForm({ ...tbReturnForm, Notes: e.target.value })}
              />
            )}
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTbReturnModalOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer">
              {t.cancel}
            </button>
            <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white cursor-pointer">
              {t.save}
            </button>
          </div>
        </form>
      </Modal>

      {/* ==================== MODALS: STATIONERY ==================== */}
      <Modal
        open={stModalOpen}
        onClose={() => setStModalOpen(false)}
        title={
          editingStId
            ? tri('د قرطاسیې سمون', 'ویرایش قلم قرطاسیه', 'Edit Stationery Item')
            : tri('نوې قرطاسیه ثبتول', 'ثبت قرطاسیه جدید', 'Register Stationery Item')
        }
        size="lg"
      >
        <form onSubmit={handleSaveStationeryItem} className="space-y-3">
          {stError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{stError}</div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={t.code} required>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={stForm.Code}
                  onChange={(e) => setStForm({ ...stForm, Code: e.target.value })}
                  required
                />
              )}
            </Field>
            <Field label={tri('د قرطاسیې نوم', 'نام قلم قرطاسیه', 'Item Name')} required>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={stForm.ItemName}
                  onChange={(e) => setStForm({ ...stForm, ItemName: e.target.value })}
                  required
                />
              )}
            </Field>
            <Field label={tri('کټګوري', 'کتگوری', 'Category')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={stForm.Category}
                  onChange={(e) => setStForm({ ...stForm, Category: e.target.value })}
                />
              )}
            </Field>
            <Field label={tri('واحد', 'واحد', 'Unit')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={stForm.Unit}
                  onChange={(e) => setStForm({ ...stForm, Unit: e.target.value })}
                />
              )}
            </Field>
            <Field label={tri('رسیدلی تعداد', 'تعداد رسیده', 'Received Quantity')} required>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={0}
                  className={inputClassName}
                  value={stForm.ReceivedCount}
                  onChange={(e) => setStForm({ ...stForm, ReceivedCount: Number(e.target.value) })}
                  required
                />
              )}
            </Field>
            <Field label={tri('فی قیمت / ارزښت', 'قیمت فی واحد', 'Unit Price')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={0}
                  className={inputClassName}
                  value={stForm.UnitPrice}
                  onChange={(e) => setStForm({ ...stForm, UnitPrice: Number(e.target.value) })}
                />
              )}
            </Field>
            <Field label={tri('د ګدام سره تړاو', 'اتصال به تحویلخانه (گدام)', 'Warehouse Sync')}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={stForm.WarehouseSync}
                  onChange={(e) => setStForm({ ...stForm, WarehouseSync: e.target.value })}
                >
                  <option value="auto_new">
                    {tri('په ګدام کې نوی جنس جوړ او وصل کړه', 'ایجاد جنس جدید در تحویلخانه و اتصال خودکار', 'Auto-create & link in Warehouse')}
                  </option>
                  <option value="none">
                    {tri('مستقل (بې له ګدام تړاوه)', 'مستقل (بدون اتصال تحویلخانه)', 'Standalone (No Warehouse Link)')}
                  </option>
                  {warehouseCandidates.map((inv) => (
                    <option key={inv.Id} value={inv.Id}>
                      {tri('وصل کول:', 'اتصال:', 'Link:')} {inv.Name} ({inv.CurrentQuantity})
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
                  value={stForm.Source}
                  onChange={(e) => setStForm({ ...stForm, Source: e.target.value })}
                />
              )}
            </Field>
            <Field label={tri('د سند شمېره', 'شماره سند', 'Doc No.')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={stForm.DocumentNumber}
                  onChange={(e) => setStForm({ ...stForm, DocumentNumber: e.target.value })}
                />
              )}
            </Field>
            <Field label={t.date}>
              {(id) => (
                <ShamsiDateInput
                  id={id}
                  value={stForm.ReceiptDate}
                  onChange={(val) => setStForm({ ...stForm, ReceiptDate: val })}
                />
              )}
            </Field>
          </div>
          <Field label={t.notes}>
            {(id) => (
              <input
                id={id}
                className={inputClassName}
                value={stForm.Notes}
                onChange={(e) => setStForm({ ...stForm, Notes: e.target.value })}
              />
            )}
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setStModalOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer">
              {t.cancel}
            </button>
            <button type="submit" className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white cursor-pointer">
              {t.save}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={stDistModalOpen}
        onClose={() => setStDistModalOpen(false)}
        title={
          editingStDistId
            ? tri('د قرطاسیې توزیع سمون', 'ویرایش توزیع قرطاسیه', 'Edit Stationery Distribution')
            : tri('قرطاسیه توزیع کول', 'توزیع قرطاسیه', 'Distribute Stationery')
        }
        size="md"
      >
        <form onSubmit={handleSaveStDist} className="space-y-3">
          {stDistError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{stDistError}</div>
          )}
          <Field label={tri('قرطاسیه', 'قلم قرطاسیه', 'Stationery Item')} required>
            {(id) => (
              <select
                id={id}
                className={selectClassName}
                value={stDistForm.StationeryItemId}
                onChange={(e) => setStDistForm({ ...stDistForm, StationeryItemId: e.target.value })}
                required
              >
                {yearStationeryItems.map((st) => (
                  <option key={st.Id} value={st.Id}>
                    {st.ItemName} ({tri('پاتې', 'باقی', 'Rem')}: {computeStationeryRemaining(st)})
                  </option>
                ))}
              </select>
            )}
          </Field>

          {!editingStDistId && (
            <Field label={tri('د توزیع ډول', 'نوع توزیع', 'Distribution Mode')}>
              {() => (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setStDistBulkMode('single')}
                    className={`rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer ${
                      stDistBulkMode === 'single' ? 'border-teal-700 bg-teal-50 text-teal-900' : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    {tri('یو شاګرد ته', 'به یک شاگرد', 'Single Student')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setStDistBulkMode('class')}
                    className={`rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer ${
                      stDistBulkMode === 'class' ? 'border-teal-700 bg-teal-50 text-teal-900' : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    {tri('ټول ټولګي ته', 'به تمام صنف', 'Entire Class')}
                  </button>
                </div>
              )}
            </Field>
          )}

          {stDistBulkMode === 'single' || editingStDistId ? (
            <Field label={tri('شاګرد', 'شاگرد', 'Student')} required>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={stDistForm.StudentId}
                  onChange={(e) => setStDistForm({ ...stDistForm, StudentId: e.target.value })}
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
            <Field label={tri('ټولګی / شعبه', 'صنف / شعبه', 'Class Section')} required>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={stDistForm.ClassSectionId}
                  onChange={(e) => setStDistForm({ ...stDistForm, ClassSectionId: e.target.value })}
                  required
                >
                  {yearClassSections.map((cs) => {
                    const cls = db.classes.find((c) => c.Id === cs.ClassId)?.Name || '';
                    const sec = db.sections.find((s) => s.Id === cs.SectionId)?.Name || '';
                    const cnt = getStudentsInClassSection(cs.Id).length;
                    return (
                      <option key={cs.Id} value={cs.Id}>
                        {cls} ({sec}) — {cnt} {tri('شاګردان', 'شاگرد', 'students')}
                      </option>
                    );
                  })}
                </select>
              )}
            </Field>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={tri('تعداد (فی شاګرد)', 'تعداد (فی شاگرد)', 'Quantity')} required>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={1}
                  className={inputClassName}
                  value={stDistForm.Quantity}
                  onChange={(e) => setStDistForm({ ...stDistForm, Quantity: Number(e.target.value) })}
                  required
                />
              )}
            </Field>
            <Field label={tri('حالت', 'حالت', 'Condition')}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={stDistForm.Condition}
                  onChange={(e) => setStDistForm({ ...stDistForm, Condition: e.target.value })}
                >
                  {CONDITION_CHOICES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c[lang] || c.ps}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>
          <Field label={t.date}>
            {(id) => (
              <ShamsiDateInput
                id={id}
                value={stDistForm.Date}
                onChange={(val) => setStDistForm({ ...stDistForm, Date: val })}
              />
            )}
          </Field>
          <Field label={t.notes}>
            {(id) => (
              <input
                id={id}
                className={inputClassName}
                value={stDistForm.Notes}
                onChange={(e) => setStDistForm({ ...stDistForm, Notes: e.target.value })}
              />
            )}
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setStDistModalOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer">
              {t.cancel}
            </button>
            <button type="submit" className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white cursor-pointer">
              {t.save}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={stReturnModalOpen}
        onClose={() => setStReturnModalOpen(false)}
        title={
          editingStRetId
            ? tri('د قرطاسیې بیرته راټولولو سمون', 'ویرایش جمع‌آوری قرطاسیه', 'Edit Stationery Collection')
            : tri('د قرطاسیې بیرته راټولول', 'جمع‌آوری و برگشت قرطاسیه', 'Collect Stationery')
        }
        size="md"
      >
        <form onSubmit={handleSaveStReturn} className="space-y-3">
          {stReturnError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{stReturnError}</div>
          )}
          <Field label={tri('توزیع ریکارډ', 'ریکارد توزیع', 'Distribution Record')} required>
            {(id) => (
              <select
                id={id}
                className={selectClassName}
                value={stReturnForm.DistributionId}
                disabled={Boolean(editingStRetId)}
                onChange={(e) => setStReturnForm({ ...stReturnForm, DistributionId: e.target.value })}
                required
              >
                {yearStDistributions.map((d) => (
                  <option key={d.Id} value={d.Id}>
                    {getStudentLabel(d.StudentId)} — {d.ItemName} ({d.Quantity})
                  </option>
                ))}
              </select>
            )}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={tri('روغ راټول شوي', 'برگشت سالم', 'Returned Good')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={0}
                  className={inputClassName}
                  value={stReturnForm.ReturnedQuantity}
                  onChange={(e) => setStReturnForm({ ...stReturnForm, ReturnedQuantity: Number(e.target.value) })}
                />
              )}
            </Field>
            <Field label={tri('ضایع / خراب شوي', 'ضایع / خراب', 'Lost / Damaged')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={0}
                  className={inputClassName}
                  value={stReturnForm.LostDamagedQuantity}
                  onChange={(e) => setStReturnForm({ ...stReturnForm, LostDamagedQuantity: Number(e.target.value) })}
                />
              )}
            </Field>
          </div>
          <Field label={tri('حالت', 'حالت', 'Condition')}>
            {(id) => (
              <select
                id={id}
                className={selectClassName}
                value={stReturnForm.Condition}
                onChange={(e) => setStReturnForm({ ...stReturnForm, Condition: e.target.value })}
              >
                {CONDITION_CHOICES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c[lang] || c.ps}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={tri('د راټولولو نېټه', 'تاریخ جمع‌آوری', 'Return Date')}>
            {(id) => (
              <ShamsiDateInput
                id={id}
                value={stReturnForm.ReturnDate}
                onChange={(val) => setStReturnForm({ ...stReturnForm, ReturnDate: val })}
              />
            )}
          </Field>
          <Field label={t.notes}>
            {(id) => (
              <input
                id={id}
                className={inputClassName}
                value={stReturnForm.Notes}
                onChange={(e) => setStReturnForm({ ...stReturnForm, Notes: e.target.value })}
              />
            )}
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setStReturnModalOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer">
              {t.cancel}
            </button>
            <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white cursor-pointer">
              {t.save}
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
        message={`${t.confirmDelete} (${deleteTarget?.label || ''})`}
      />

      <BulkDeleteModal
        open={bulkDeleteOpen}
        onClose={() => setBulkDeleteOpen(false)}
        lockedDomain={domain}
        title={
          domain === 'stationery'
            ? tri('د قرطاسیې ډله‌ییز حذف (د کټګورۍ يا ټولو په اساس)', 'حذف گروهی قرطاسیه (بر اساس کتگوری یا همه)', 'Bulk Delete Stationery')
            : tri('د درسي کتابونو ډله‌ییز حذف (د ټولګي يا ټولو په اساس)', 'حذف گروهی کتب درسی (بر اساس صنف یا همه)', 'Bulk Delete Textbooks')
        }
      />
    </div>
  );
};

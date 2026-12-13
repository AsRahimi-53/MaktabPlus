import React, { useMemo, useState } from 'react';
import { Link2, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { uid, useDatabase, useModuleSubTab } from '../context/DatabaseContext';
import { useI18n } from '../context/I18nContext';
import {
  Field,
  inputClassName,
  selectClassName,
  selectInlineClassName,
} from '../components/common/FormField';
import { ShamsiDateInput } from '../components/common/ShamsiDateInput';
import { Modal } from '../components/common/Modal';
import { BulkDeleteModal } from '../components/common/BulkDeleteModal';
import { StatusText } from '../components/common/StatusText';
import { ExportButtons } from '../components/common/ExportButtons';
import { ExcelImportButton } from '../components/common/ExcelImportModal';
import {
  computeSchoolAssetValuation,
  reconcileInventoryTxStock,
  type InventoryTxKind,
} from '../logic/inventoryLibrary';
import { formatShamsiDate, todayShamsiISO } from '../utils/date';
import { getInventoryConditionLabel } from '../utils/labels';
import { canAccessSubTab } from '../logic/permissions';
import type {
  InventoryConsumption,
  InventoryDepreciation,
  InventoryIssue,
  InventoryItem,
  InventoryReceipt,
} from '../types/schema';

type InventoryTab = 'items' | 'receipts' | 'issues' | 'consumption' | 'depreciation';

type DeleteTarget =
  | { kind: 'item'; id: string; label: string }
  | { kind: InventoryTxKind; id: string; itemId: string; quantity: number; label: string };

const CONDITION_OPTIONS: InventoryItem['Condition'][] = ['New', 'Good', 'Fair', 'Damaged'];

export const InventoryView: React.FC = () => {
  const { db, activeYearId, updateDb, canMutateNow, userAccess } = useDatabase();
  const canDeleteInventory = canMutateNow('inventory', 'delete');
  const { lang, t, tri } = useI18n();
  const [tab, setTab] = useModuleSubTab<InventoryTab>('inventory', 'items');
  const [search, setSearch] = useState('');
  const [conditionFilter, setConditionFilter] = useState('ALL');

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);

  const [txModalKind, setTxModalKind] = useState<InventoryTxKind | null>(null);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [txError, setTxError] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  const [itemForm, setItemForm] = useState({
    Code: '',
    Name: '',
    Category: '',
    Unit: 'عدد',
    CurrentQuantity: 0,
    UnitPrice: 0,
    Condition: 'New' as InventoryItem['Condition'],
    Notes: '',
  });

  const [txForm, setTxForm] = useState({
    ItemId: '',
    Quantity: 1,
    UnitPrice: 0,
    Date: todayShamsiISO(),
    SourceOrReason: '',
    DocumentNumber: '',
    PersonnelId: '',
  });

  const valuation = useMemo(
    () => (db ? computeSchoolAssetValuation(db, activeYearId) : null),
    [db, activeYearId],
  );

  if (!db || !valuation) return null;

  const linkedTextbookInvIds = new Set(
    db.textbooks.map((tb) => tb.InventoryItemId).filter((x): x is string => Boolean(x)),
  );
  const linkedStationeryInvIds = new Set(
    (db.stationeryItems || []).map((st) => st.InventoryItemId).filter((x): x is string => Boolean(x)),
  );

  const getItemName = (itemId: string) =>
    db.inventoryItems.find((i) => i.Id === itemId)?.Name || itemId;

  const getPersonnelName = (personnelId: string) => {
    const p = db.personnel.find((x) => x.Id === personnelId);
    return p ? `${p.FirstName} ${p.FatherName}` : personnelId || '—';
  };

  const getTxModalTitle = (kind: InventoryTxKind | null, isEdit: boolean) => {
    if (!kind) return '';
    if (kind === 'receipt') {
      return isEdit
        ? tri('د رسید سمون', 'ویرایش رسید', 'Edit Receipt')
        : tri('د نوي رسید ثبتول', 'ثبت رسید جدید', 'Record Receipt');
    }
    if (kind === 'issue') {
      return isEdit
        ? tri('د توزیع سمون', 'ویرایش توزیع', 'Edit Issue')
        : tri('د توزیع ثبتول', 'ثبت توزیع', 'Record Issue');
    }
    if (kind === 'consumption') {
      return isEdit
        ? tri('د مصرف سمون', 'ویرایش مصرف', 'Edit Consumption')
        : tri('د مصرف ثبتول', 'ثبت مصرف', 'Record Consumption');
    }
    return isEdit
      ? tri('د استهلاک سمون', 'ویرایش استهلاک', 'Edit Depreciation')
      : tri('د استهلاک ثبتول', 'ثبت استهلاک', 'Record Depreciation');
  };

  const openAddItem = () => {
    setEditingItemId(null);
    setItemForm({
      Code: `AST-${Math.floor(100 + Math.random() * 900)}`,
      Name: '',
      Category: '',
      Unit: 'عدد',
      CurrentQuantity: 0,
      UnitPrice: 0,
      Condition: 'New',
      Notes: '',
    });
    setItemModalOpen(true);
  };

  const openEditItem = (item: InventoryItem) => {
    setEditingItemId(item.Id);
    setItemForm({
      Code: item.Code,
      Name: item.Name,
      Category: item.Category,
      Unit: item.Unit,
      CurrentQuantity: item.CurrentQuantity,
      UnitPrice: item.UnitPrice,
      Condition: item.Condition,
      Notes: item.Notes || '',
    });
    setItemModalOpen(true);
  };

  const openCreateTx = (kind: InventoryTxKind) => {
    setTxError('');
    setEditingTxId(null);
    setTxForm({
      ItemId: db.inventoryItems[0]?.Id || '',
      Quantity: 1,
      UnitPrice: db.inventoryItems[0]?.UnitPrice || 0,
      Date: todayShamsiISO(),
      SourceOrReason: '',
      DocumentNumber: '',
      PersonnelId: db.personnel[0]?.Id || '',
    });
    setTxModalKind(kind);
  };

  const openEditReceipt = (r: InventoryReceipt) => {
    setTxError('');
    setEditingTxId(r.Id);
    setTxForm({
      ItemId: r.ItemId,
      Quantity: r.Quantity,
      UnitPrice: r.UnitPrice,
      Date: r.Date,
      SourceOrReason: r.Source,
      DocumentNumber: r.DocumentNumber,
      PersonnelId: r.ReceiverId,
    });
    setTxModalKind('receipt');
  };

  const openEditIssue = (iss: InventoryIssue) => {
    setTxError('');
    setEditingTxId(iss.Id);
    setTxForm({
      ItemId: iss.ItemId,
      Quantity: iss.Quantity,
      UnitPrice: db.inventoryItems.find((i) => i.Id === iss.ItemId)?.UnitPrice || 0,
      Date: iss.Date,
      SourceOrReason: iss.Notes,
      DocumentNumber: iss.DocumentNumber,
      PersonnelId: iss.RecipientPersonnelId,
    });
    setTxModalKind('issue');
  };

  const openEditConsumption = (c: InventoryConsumption) => {
    setTxError('');
    setEditingTxId(c.Id);
    setTxForm({
      ItemId: c.ItemId,
      Quantity: c.Quantity,
      UnitPrice: db.inventoryItems.find((i) => i.Id === c.ItemId)?.UnitPrice || 0,
      Date: c.Date,
      SourceOrReason: c.Reason,
      DocumentNumber: '',
      PersonnelId: db.personnel[0]?.Id || '',
    });
    setTxModalKind('consumption');
  };

  const openEditDepreciation = (d: InventoryDepreciation) => {
    setTxError('');
    setEditingTxId(d.Id);
    setTxForm({
      ItemId: d.ItemId,
      Quantity: d.Quantity,
      UnitPrice: db.inventoryItems.find((i) => i.Id === d.ItemId)?.UnitPrice || 0,
      Date: d.Date,
      SourceOrReason: d.Reason,
      DocumentNumber: d.DocumentNumber,
      PersonnelId: db.personnel[0]?.Id || '',
    });
    setTxModalKind('depreciation');
  };

  const handleItemSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemForm.Code.trim() || !itemForm.Name.trim()) return;
    if (editingItemId) {
      updateDb(
        (prev) => ({
          ...prev,
          inventoryItems: prev.inventoryItems.map((item) =>
            item.Id === editingItemId ? { ...item, ...itemForm } : item,
          ),
        }),
        {
          action: 'UPDATE',
          module: 'Inventory',
          recordId: editingItemId,
          details: `Updated item ${itemForm.Name}`,
        },
      );
    } else {
      const id = uid('inv');
      updateDb(
        (prev) => ({
          ...prev,
          inventoryItems: [{ Id: id, ...itemForm }, ...prev.inventoryItems],
        }),
        {
          action: 'CREATE',
          module: 'Inventory',
          recordId: id,
          details: `Added item ${itemForm.Name}`,
        },
      );
    }
    setItemModalOpen(false);
    setEditingItemId(null);
  };

  const handleTxSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!txModalKind) return;
    const item = db.inventoryItems.find((i) => i.Id === txForm.ItemId);
    if (!item || txForm.Quantity <= 0) return;

    let oldItemId: string | undefined;
    let oldQuantity: number | undefined;
    if (editingTxId) {
      if (txModalKind === 'receipt') {
        const existing = db.inventoryReceipts.find((r) => r.Id === editingTxId);
        oldItemId = existing?.ItemId;
        oldQuantity = existing?.Quantity;
      } else if (txModalKind === 'issue') {
        const existing = db.inventoryIssues.find((r) => r.Id === editingTxId);
        oldItemId = existing?.ItemId;
        oldQuantity = existing?.Quantity;
      } else if (txModalKind === 'consumption') {
        const existing = db.inventoryConsumption.find((r) => r.Id === editingTxId);
        oldItemId = existing?.ItemId;
        oldQuantity = existing?.Quantity;
      } else {
        const existing = db.inventoryDepreciation.find((r) => r.Id === editingTxId);
        oldItemId = existing?.ItemId;
        oldQuantity = existing?.Quantity;
      }
    }

    const stockCheck = reconcileInventoryTxStock(db.inventoryItems, {
      kind: txModalKind,
      oldItemId,
      oldQuantity,
      newItemId: item.Id,
      newQuantity: txForm.Quantity,
    });

    if (!stockCheck.ok) {
      setTxError(
        tri(
          'په ګدام کې موجودي کافي نه ده!',
          'موجودی در تحویلخانه کافی نیست!',
          'Insufficient stock quantity.',
        ),
      );
      return;
    }

    const recordId = editingTxId || uid(
      txModalKind === 'receipt'
        ? 'ir'
        : txModalKind === 'issue'
          ? 'ii'
          : txModalKind === 'consumption'
            ? 'ic'
            : 'id',
    );

    updateDb(
      (prev) => {
        const synced = reconcileInventoryTxStock(prev.inventoryItems, {
          kind: txModalKind,
          oldItemId,
          oldQuantity,
          newItemId: item.Id,
          newQuantity: txForm.Quantity,
        });
        const nextItems = synced.ok ? synced.nextItems : prev.inventoryItems;

        if (txModalKind === 'receipt') {
          const nextRow: InventoryReceipt = {
            Id: recordId,
            ItemId: item.Id,
            Quantity: txForm.Quantity,
            UnitPrice: txForm.UnitPrice,
            Date: txForm.Date,
            Source: txForm.SourceOrReason,
            DocumentNumber: txForm.DocumentNumber,
            ReceiverId: txForm.PersonnelId,
          };
          return {
            ...prev,
            inventoryItems: nextItems,
            inventoryReceipts: editingTxId
              ? prev.inventoryReceipts.map((r) => (r.Id === editingTxId ? nextRow : r))
              : [nextRow, ...prev.inventoryReceipts],
          };
        }

        if (txModalKind === 'issue') {
          const nextRow: InventoryIssue = {
            Id: recordId,
            ItemId: item.Id,
            Quantity: txForm.Quantity,
            RecipientPersonnelId: txForm.PersonnelId,
            Date: txForm.Date,
            DocumentNumber: txForm.DocumentNumber,
            Condition: item.Condition,
            Notes: txForm.SourceOrReason,
          };
          return {
            ...prev,
            inventoryItems: nextItems,
            inventoryIssues: editingTxId
              ? prev.inventoryIssues.map((r) => (r.Id === editingTxId ? nextRow : r))
              : [nextRow, ...prev.inventoryIssues],
          };
        }

        if (txModalKind === 'consumption') {
          const nextRow: InventoryConsumption = {
            Id: recordId,
            ItemId: item.Id,
            Quantity: txForm.Quantity,
            Date: txForm.Date,
            Reason: txForm.SourceOrReason,
            Notes: '',
          };
          return {
            ...prev,
            inventoryItems: nextItems,
            inventoryConsumption: editingTxId
              ? prev.inventoryConsumption.map((r) => (r.Id === editingTxId ? nextRow : r))
              : [nextRow, ...prev.inventoryConsumption],
          };
        }

        const nextRow: InventoryDepreciation = {
          Id: recordId,
          ItemId: item.Id,
          Quantity: txForm.Quantity,
          Date: txForm.Date,
          Reason: txForm.SourceOrReason,
          Condition: 'Damaged',
          DocumentNumber: txForm.DocumentNumber,
          Notes: '',
        };
        return {
          ...prev,
          inventoryItems: nextItems,
          inventoryDepreciation: editingTxId
            ? prev.inventoryDepreciation.map((r) => (r.Id === editingTxId ? nextRow : r))
            : [nextRow, ...prev.inventoryDepreciation],
        };
      },
      {
        action: editingTxId ? `INVENTORY_${txModalKind.toUpperCase()}_UPDATE` : `INVENTORY_${txModalKind.toUpperCase()}`,
        module: 'Inventory',
        recordId,
        details: `${editingTxId ? 'Updated' : 'Created'} ${txModalKind} ${txForm.Quantity} x ${item.Name}`,
      },
    );

    setTxModalKind(null);
    setEditingTxId(null);
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;

    if (deleteTarget.kind === 'item') {
      updateDb(
        (prev) => ({
          ...prev,
          inventoryItems: prev.inventoryItems.filter((i) => i.Id !== deleteTarget.id),
        }),
        {
          action: 'DELETE',
          module: 'Inventory',
          recordId: deleteTarget.id,
          details: `Deleted item ${deleteTarget.label}`,
        },
      );
      setDeleteTarget(null);
      setDeleteError('');
      return;
    }

    const txKind = deleteTarget.kind;
    const stockCheck = reconcileInventoryTxStock(db.inventoryItems, {
      kind: txKind,
      oldItemId: deleteTarget.itemId,
      oldQuantity: deleteTarget.quantity,
    });

    if (!stockCheck.ok) {
      setDeleteError(
        tri(
          'دا رسید نشي حذف کیدای ځکه موجودي به منفي شي.',
          'این رسید قابل حذف نیست زیرا موجودی منفی می‌شود.',
          'Cannot delete this receipt because current stock would become negative.',
        ),
      );
      return;
    }

    updateDb(
      (prev) => {
        const synced = reconcileInventoryTxStock(prev.inventoryItems, {
          kind: txKind,
          oldItemId: deleteTarget.itemId,
          oldQuantity: deleteTarget.quantity,
        });
        const nextItems = synced.ok ? synced.nextItems : prev.inventoryItems;
        return {
          ...prev,
          inventoryItems: nextItems,
          inventoryReceipts:
            txKind === 'receipt'
              ? prev.inventoryReceipts.filter((r) => r.Id !== deleteTarget.id)
              : prev.inventoryReceipts,
          inventoryIssues:
            txKind === 'issue'
              ? prev.inventoryIssues.filter((r) => r.Id !== deleteTarget.id)
              : prev.inventoryIssues,
          inventoryConsumption:
            txKind === 'consumption'
              ? prev.inventoryConsumption.filter((r) => r.Id !== deleteTarget.id)
              : prev.inventoryConsumption,
          inventoryDepreciation:
            txKind === 'depreciation'
              ? prev.inventoryDepreciation.filter((r) => r.Id !== deleteTarget.id)
              : prev.inventoryDepreciation,
        };
      },
      {
        action: `INVENTORY_${txKind.toUpperCase()}_DELETE`,
        module: 'Inventory',
        recordId: deleteTarget.id,
        details: `Deleted ${txKind} ${deleteTarget.label}`,
      },
    );
    setDeleteTarget(null);
    setDeleteError('');
  };

  const q = search.trim().toLowerCase();

  const filteredItems = db.inventoryItems.filter((item) => {
    const matchCond = conditionFilter === 'ALL' || item.Condition === conditionFilter;
    const matchQ =
      !q ||
      item.Code.toLowerCase().includes(q) ||
      item.Name.toLowerCase().includes(q) ||
      item.Category.toLowerCase().includes(q);
    return matchCond && matchQ;
  });

  const filteredReceipts = db.inventoryReceipts.filter((r) => {
    if (!q) return true;
    const itemName = getItemName(r.ItemId).toLowerCase();
    return (
      itemName.includes(q) ||
      r.Source.toLowerCase().includes(q) ||
      r.DocumentNumber.toLowerCase().includes(q)
    );
  });

  const filteredIssues = db.inventoryIssues.filter((iss) => {
    if (!q) return true;
    const itemName = getItemName(iss.ItemId).toLowerCase();
    const personName = getPersonnelName(iss.RecipientPersonnelId).toLowerCase();
    return (
      itemName.includes(q) ||
      personName.includes(q) ||
      iss.DocumentNumber.toLowerCase().includes(q) ||
      iss.Notes.toLowerCase().includes(q)
    );
  });

  const filteredConsumption = db.inventoryConsumption.filter((c) => {
    if (!q) return true;
    const itemName = getItemName(c.ItemId).toLowerCase();
    return itemName.includes(q) || c.Reason.toLowerCase().includes(q);
  });

  const filteredDepreciation = db.inventoryDepreciation.filter((d) => {
    if (!q) return true;
    const itemName = getItemName(d.ItemId).toLowerCase();
    return (
      itemName.includes(q) ||
      d.Reason.toLowerCase().includes(q) ||
      d.DocumentNumber.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      {/* Consolidated School Asset Valuation Strip */}
      <div
        data-testid="inventory-valuation-summary"
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3"
      >
        <div className="rounded-xl border border-teal-200/80 bg-teal-50/50 p-3.5">
          <div className="text-[11px] text-teal-800">{tri('د ګدام موجوده ارزښت', 'ارزش تحویلخانه', 'Warehouse Stock Value')}</div>
          <div className="mt-1 text-base font-bold text-teal-950 font-mono-num tabular-nums">
            {valuation.inventoryTotalValue.toLocaleString()} {t.currency}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] text-slate-500">{tri('درسي کتابونه (پاتې)', 'کتب درسی (موجود)', 'Textbooks Remaining')}</div>
          <div className="mt-1 text-base font-bold text-slate-900 font-mono-num tabular-nums">
            {valuation.textbooksRemainingValue.toLocaleString()} {t.currency}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] text-slate-500">{tri('قرطاسیه (پاتې)', 'قرطاسیه (موجود)', 'Stationery Remaining')}</div>
          <div className="mt-1 text-base font-bold text-slate-900 font-mono-num tabular-nums">
            {valuation.stationeryRemainingValue.toLocaleString()} {t.currency}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] text-slate-500">{tri('عمومي کتابتون', 'کتابخانه عمومی', 'General Library')}</div>
          <div className="mt-1 text-base font-bold text-slate-900 font-mono-num tabular-nums">
            {valuation.generalLibraryValue.toLocaleString()} {t.currency}
          </div>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 col-span-2 sm:col-span-1">
          <div className="text-[11px] font-medium text-emerald-800">{tri('عمومي شتمني / ارزښت', 'ارزش عمومی دارایی‌ها', 'Grand Total Valuation')}</div>
          <div className="mt-1 text-base font-bold text-emerald-950 font-mono-num tabular-nums">
            {valuation.grandTotalValuation.toLocaleString()} {t.currency}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label={tri('د ګدام برخې', 'بخش‌های تحویلخانه', 'Inventory Sections')}
          className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-1"
        >
          {(
            [
              { id: 'items', label: tri('موجودي اجناس', 'اجناس تحویلخانه', 'Items') },
              { id: 'receipts', label: tri('رسیدات', 'رسیدات', 'Receipts') },
              { id: 'issues', label: tri('توزیع', 'توزیع', 'Issues') },
              { id: 'consumption', label: tri('مصرف', 'مصرف', 'Consumption') },
              { id: 'depreciation', label: tri('استهلاک', 'استهلاک', 'Depreciation') },
            ] as const
          )
            .filter((item) => canAccessSubTab(userAccess, 'inventory', item.id))
            .map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                tab === item.id ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExportButtons
            title={
              tab === 'items'
                ? tri('موجودي اجناس', 'اجناس تحویلخانه', 'Inventory Items')
                : tab === 'receipts'
                  ? tri('رسیدات', 'رسیدات', 'Inventory Receipts')
                  : tab === 'issues'
                    ? tri('توزیع', 'توزیع', 'Inventory Issues')
                    : tab === 'consumption'
                      ? tri('مصرف', 'مصرف', 'Inventory Consumption')
                      : tri('استهلاک', 'استهلاک', 'Inventory Depreciation')
            }
            filename={`inventory-${tab}`}
            headers={
              tab === 'items'
                ? [
                    t.code,
                    t.name,
                    tri('کټګوري', 'کتگوری', 'Category'),
                    tri('واحد', 'واحد', 'Unit'),
                    tri('تعداد', 'تعداد', 'Quantity'),
                    tri('قیمت', 'قیمت', 'Unit Price'),
                    t.status,
                  ]
                : tab === 'receipts'
                  ? [
                      tri('جنس', 'جنس', 'Item'),
                      tri('تعداد', 'تعداد', 'Quantity'),
                      tri('قیمت', 'قیمت', 'Unit Price'),
                      tri('سرچینه', 'منبع', 'Source'),
                      tri('د سند شمېره', 'شماره سند', 'Doc No.'),
                      tri('تحویلوونکی', 'تحویل‌گیرنده', 'Receiver'),
                      t.date,
                    ]
                  : tab === 'issues'
                    ? [
                        tri('جنس', 'جنس', 'Item'),
                        tri('تعداد', 'تعداد', 'Quantity'),
                        tri('ترلاسه کوونکی', 'تحویل‌گیرنده', 'Recipient'),
                        tri('د سند شمېره', 'شماره سند', 'Doc No.'),
                        t.notes,
                        t.date,
                      ]
                    : tab === 'consumption'
                      ? [
                          tri('جنس', 'جنس', 'Item'),
                          tri('تعداد', 'تعداد', 'Quantity'),
                          tri('علت', 'دلیل', 'Reason'),
                          t.date,
                        ]
                      : [
                          tri('جنس', 'جنس', 'Item'),
                          tri('تعداد', 'تعداد', 'Quantity'),
                          tri('علت', 'دلیل', 'Reason'),
                          tri('د سند شمېره', 'شماره سند', 'Doc No.'),
                          t.date,
                        ]
            }
            rows={
              tab === 'items'
                ? filteredItems.map((item) => [
                    item.Code,
                    item.Name,
                    item.Category,
                    item.Unit,
                    item.CurrentQuantity,
                    item.UnitPrice,
                    getInventoryConditionLabel(item.Condition, lang),
                  ])
                : tab === 'receipts'
                  ? filteredReceipts.map((r) => [
                      getItemName(r.ItemId),
                      r.Quantity,
                      r.UnitPrice,
                      r.Source,
                      r.DocumentNumber,
                      getPersonnelName(r.ReceiverId),
                      formatShamsiDate(r.Date, lang),
                    ])
                  : tab === 'issues'
                    ? filteredIssues.map((iss) => [
                        getItemName(iss.ItemId),
                        iss.Quantity,
                        getPersonnelName(iss.RecipientPersonnelId),
                        iss.DocumentNumber,
                        iss.Notes,
                        formatShamsiDate(iss.Date, lang),
                      ])
                    : tab === 'consumption'
                      ? filteredConsumption.map((c) => [
                          getItemName(c.ItemId),
                          c.Quantity,
                          c.Reason,
                          formatShamsiDate(c.Date, lang),
                        ])
                      : filteredDepreciation.map((d) => [
                          getItemName(d.ItemId),
                          d.Quantity,
                          d.Reason,
                          d.DocumentNumber,
                          formatShamsiDate(d.Date, lang),
                        ])
            }
          />
          {tab === 'items' && <ExcelImportButton kind="inventory" />}
          <button
            type="button"
            onClick={() => openCreateTx('receipt')}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            + {tri('رسید', 'رسید', 'Receipt')}
          </button>
          <button
            type="button"
            onClick={() => openCreateTx('issue')}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            - {tri('توزیع', 'توزیع', 'Issue')}
          </button>
          <button
            type="button"
            onClick={() => openCreateTx('consumption')}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            - {tri('مصرف', 'مصرف', 'Consume')}
          </button>
          <button
            type="button"
            onClick={() => openCreateTx('depreciation')}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            - {tri('استهلاک', 'استهلاک', 'Depreciation')}
          </button>
          {canDeleteInventory && (
            <button
              type="button"
              data-testid="inventory-bulk-delete-btn"
              onClick={() => setBulkDeleteOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 hover:bg-rose-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{tri('ډله‌ییز حذف', 'حذف گروهی', 'Bulk Delete')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={openAddItem}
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
        {tab === 'items' && (
          <select
            value={conditionFilter}
            onChange={(e) => setConditionFilter(e.target.value)}
            aria-label={t.status}
            className={selectInlineClassName}
          >
            <option value="ALL">{t.all}</option>
            {CONDITION_OPTIONS.map((cond) => (
              <option key={cond} value={cond}>
                {getInventoryConditionLabel(cond, lang)}
              </option>
            ))}
          </select>
        )}
      </div>

      {tab === 'items' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 text-start font-semibold">{t.code}</th>
                <th className="px-4 py-3 text-start font-semibold">{t.name}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('کټګوري', 'کتگوری', 'Category')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('واحد', 'واحد', 'Unit')}</th>
                <th className="px-4 py-3 text-end font-semibold">{tri('تعداد', 'تعداد', 'Quantity')}</th>
                <th className="px-4 py-3 text-end font-semibold">{tri('قیمت', 'قیمت', 'Unit Price')}</th>
                <th className="px-4 py-3 text-start font-semibold">{t.status}</th>
                <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-slate-500">
                    {t.noRecords}
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => (
                  <tr key={item.Id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono-num text-slate-600">{item.Code}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>{item.Name}</span>
                        {linkedTextbookInvIds.has(item.Id) && (
                          <span className="inline-flex items-center gap-1 rounded bg-sky-50 border border-sky-200 px-1.5 py-0.5 text-[10px] text-sky-800">
                            <Link2 className="w-2.5 h-2.5" />
                            {tri('درسي کتاب', 'کتاب درسی', 'Textbook')}
                          </span>
                        )}
                        {linkedStationeryInvIds.has(item.Id) && (
                          <span className="inline-flex items-center gap-1 rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] text-amber-800">
                            <Link2 className="w-2.5 h-2.5" />
                            {tri('قرطاسیه', 'قرطاسیه', 'Stationery')}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{item.Category}</td>
                    <td className="px-4 py-3 text-slate-600">{item.Unit}</td>
                    <td className="px-4 py-3 text-end font-mono-num font-bold text-slate-900 tabular-nums">
                      {item.CurrentQuantity}
                    </td>
                    <td className="px-4 py-3 text-end font-mono-num text-slate-700 tabular-nums">
                      {item.UnitPrice.toLocaleString()} {t.currency}
                    </td>
                    <td className="px-4 py-3">
                      <StatusText
                        label={getInventoryConditionLabel(item.Condition, lang)}
                        tone={item.Condition === 'Damaged' ? 'danger' : item.Condition === 'Fair' ? 'warning' : 'success'}
                      />
                    </td>
                    <td className="px-4 py-3 text-end whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-2.5">
                        <button
                          type="button"
                          aria-label={`${t.edit} ${item.Name}`}
                          onClick={() => openEditItem(item)}
                          className="inline-flex items-center gap-1 text-teal-700 hover:underline cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>{t.edit}</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`${t.delete} ${item.Name}`}
                          onClick={() => {
                            setDeleteError('');
                            setDeleteTarget({ kind: 'item', id: item.Id, label: item.Name });
                          }}
                          className="inline-flex items-center gap-1 text-red-600 hover:underline cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{t.delete}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'receipts' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 text-start font-semibold">{tri('د جنس نوم', 'نام جنس', 'Item')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('تعداد', 'تعداد', 'Quantity')}</th>
                <th className="px-4 py-3 text-end font-semibold">{tri('قیمت', 'قیمت', 'Unit Price')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('سرچینه', 'منبع', 'Source')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('د سند شمېره', 'شماره سند', 'Doc No.')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('تحویلوونکی', 'تحویل‌گیرنده', 'Receiver')}</th>
                <th className="px-4 py-3 text-start font-semibold">{t.date}</th>
                <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredReceipts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-slate-500">
                    {t.noRecords}
                  </td>
                </tr>
              ) : (
                filteredReceipts.map((r) => {
                  const itemName = getItemName(r.ItemId);
                  return (
                    <tr key={r.Id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900">{itemName}</td>
                      <td className="px-4 py-3 font-mono-num text-emerald-700 font-semibold tabular-nums">+{r.Quantity}</td>
                      <td className="px-4 py-3 text-end font-mono-num text-slate-700 tabular-nums">
                        {r.UnitPrice.toLocaleString()} {t.currency}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{r.Source || '—'}</td>
                      <td className="px-4 py-3 font-mono-num text-slate-600">{r.DocumentNumber || '—'}</td>
                      <td className="px-4 py-3 text-slate-700">{getPersonnelName(r.ReceiverId)}</td>
                      <td className="px-4 py-3 font-mono-num text-slate-600">{formatShamsiDate(r.Date, lang)}</td>
                      <td className="px-4 py-3 text-end whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2.5">
                          <button
                            type="button"
                            aria-label={`${t.edit} ${itemName}`}
                            onClick={() => openEditReceipt(r)}
                            className="inline-flex items-center gap-1 text-teal-700 hover:underline cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>{t.edit}</span>
                          </button>
                          <button
                            type="button"
                            aria-label={`${t.delete} ${itemName}`}
                            onClick={() => {
                              setDeleteError('');
                              setDeleteTarget({
                                kind: 'receipt',
                                id: r.Id,
                                itemId: r.ItemId,
                                quantity: r.Quantity,
                                label: `${itemName} (+${r.Quantity})`,
                              });
                            }}
                            className="inline-flex items-center gap-1 text-red-600 hover:underline cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{t.delete}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'issues' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 text-start font-semibold">{tri('د جنس نوم', 'نام جنس', 'Item')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('تعداد', 'تعداد', 'Quantity')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('ترلاسه کوونکی', 'تحویل‌گیرنده', 'Recipient')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('د سند شمېره', 'شماره سند', 'Doc No.')}</th>
                <th className="px-4 py-3 text-start font-semibold">{t.notes}</th>
                <th className="px-4 py-3 text-start font-semibold">{t.date}</th>
                <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredIssues.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                    {t.noRecords}
                  </td>
                </tr>
              ) : (
                filteredIssues.map((iss) => {
                  const itemName = getItemName(iss.ItemId);
                  return (
                    <tr key={iss.Id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900">{itemName}</td>
                      <td className="px-4 py-3 font-mono-num text-amber-700 font-semibold tabular-nums">-{iss.Quantity}</td>
                      <td className="px-4 py-3 text-slate-700">{getPersonnelName(iss.RecipientPersonnelId)}</td>
                      <td className="px-4 py-3 font-mono-num text-slate-600">{iss.DocumentNumber || '—'}</td>
                      <td className="px-4 py-3 text-slate-600">{iss.Notes || '—'}</td>
                      <td className="px-4 py-3 font-mono-num text-slate-600">{formatShamsiDate(iss.Date, lang)}</td>
                      <td className="px-4 py-3 text-end whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2.5">
                          <button
                            type="button"
                            aria-label={`${t.edit} ${itemName}`}
                            onClick={() => openEditIssue(iss)}
                            className="inline-flex items-center gap-1 text-teal-700 hover:underline cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>{t.edit}</span>
                          </button>
                          <button
                            type="button"
                            aria-label={`${t.delete} ${itemName}`}
                            onClick={() => {
                              setDeleteError('');
                              setDeleteTarget({
                                kind: 'issue',
                                id: iss.Id,
                                itemId: iss.ItemId,
                                quantity: iss.Quantity,
                                label: `${itemName} (-${iss.Quantity})`,
                              });
                            }}
                            className="inline-flex items-center gap-1 text-red-600 hover:underline cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{t.delete}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'consumption' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 text-start font-semibold">{tri('د جنس نوم', 'نام جنس', 'Item')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('تعداد', 'تعداد', 'Quantity')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('علت', 'دلیل', 'Reason')}</th>
                <th className="px-4 py-3 text-start font-semibold">{t.date}</th>
                <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredConsumption.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                    {t.noRecords}
                  </td>
                </tr>
              ) : (
                filteredConsumption.map((c) => {
                  const itemName = getItemName(c.ItemId);
                  return (
                    <tr key={c.Id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900">{itemName}</td>
                      <td className="px-4 py-3 font-mono-num text-red-700 font-semibold tabular-nums">-{c.Quantity}</td>
                      <td className="px-4 py-3 text-slate-700">{c.Reason || '—'}</td>
                      <td className="px-4 py-3 font-mono-num text-slate-600">{formatShamsiDate(c.Date, lang)}</td>
                      <td className="px-4 py-3 text-end whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2.5">
                          <button
                            type="button"
                            aria-label={`${t.edit} ${itemName}`}
                            onClick={() => openEditConsumption(c)}
                            className="inline-flex items-center gap-1 text-teal-700 hover:underline cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>{t.edit}</span>
                          </button>
                          <button
                            type="button"
                            aria-label={`${t.delete} ${itemName}`}
                            onClick={() => {
                              setDeleteError('');
                              setDeleteTarget({
                                kind: 'consumption',
                                id: c.Id,
                                itemId: c.ItemId,
                                quantity: c.Quantity,
                                label: `${itemName} (-${c.Quantity})`,
                              });
                            }}
                            className="inline-flex items-center gap-1 text-red-600 hover:underline cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{t.delete}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'depreciation' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 text-start font-semibold">{tri('د جنس نوم', 'نام جنس', 'Item')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('تعداد', 'تعداد', 'Quantity')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('علت', 'دلیل', 'Reason')}</th>
                <th className="px-4 py-3 text-start font-semibold">{tri('د سند شمېره', 'شماره سند', 'Doc No.')}</th>
                <th className="px-4 py-3 text-start font-semibold">{t.date}</th>
                <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredDepreciation.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    {t.noRecords}
                  </td>
                </tr>
              ) : (
                filteredDepreciation.map((d) => {
                  const itemName = getItemName(d.ItemId);
                  return (
                    <tr key={d.Id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900">{itemName}</td>
                      <td className="px-4 py-3 font-mono-num text-red-700 font-semibold tabular-nums">-{d.Quantity}</td>
                      <td className="px-4 py-3 text-slate-700">{d.Reason || '—'}</td>
                      <td className="px-4 py-3 font-mono-num text-slate-600">{d.DocumentNumber || '—'}</td>
                      <td className="px-4 py-3 font-mono-num text-slate-600">{formatShamsiDate(d.Date, lang)}</td>
                      <td className="px-4 py-3 text-end whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2.5">
                          <button
                            type="button"
                            aria-label={`${t.edit} ${itemName}`}
                            onClick={() => openEditDepreciation(d)}
                            className="inline-flex items-center gap-1 text-teal-700 hover:underline cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>{t.edit}</span>
                          </button>
                          <button
                            type="button"
                            aria-label={`${t.delete} ${itemName}`}
                            onClick={() => {
                              setDeleteError('');
                              setDeleteTarget({
                                kind: 'depreciation',
                                id: d.Id,
                                itemId: d.ItemId,
                                quantity: d.Quantity,
                                label: `${itemName} (-${d.Quantity})`,
                              });
                            }}
                            className="inline-flex items-center gap-1 text-red-600 hover:underline cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{t.delete}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Add / Edit Item Modal */}
      <Modal
        open={itemModalOpen}
        onClose={() => {
          setItemModalOpen(false);
          setEditingItemId(null);
        }}
        title={
          editingItemId
            ? tri('د جنس سمون', 'ویرایش جنس', 'Edit Item')
            : tri('د نوي جنس ثبتول', 'ثبت جنس جدید', 'Add New Item')
        }
        size="md"
      >
        <form onSubmit={handleItemSubmit} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={t.code} required>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={itemForm.Code}
                  onChange={(e) => setItemForm({ ...itemForm, Code: e.target.value })}
                  required
                />
              )}
            </Field>
            <Field label={t.name} required>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={itemForm.Name}
                  onChange={(e) => setItemForm({ ...itemForm, Name: e.target.value })}
                  required
                />
              )}
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={tri('کټګوري', 'کتگوری', 'Category')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={itemForm.Category}
                  onChange={(e) => setItemForm({ ...itemForm, Category: e.target.value })}
                />
              )}
            </Field>
            <Field label={tri('واحد', 'واحد', 'Unit')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={itemForm.Unit}
                  onChange={(e) => setItemForm({ ...itemForm, Unit: e.target.value })}
                />
              )}
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label={tri('تعداد', 'تعداد', 'Quantity')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={0}
                  className={inputClassName}
                  value={itemForm.CurrentQuantity}
                  onChange={(e) =>
                    setItemForm({ ...itemForm, CurrentQuantity: Number(e.target.value) })
                  }
                />
              )}
            </Field>
            <Field label={tri('قیمت', 'قیمت', 'Unit Price')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={0}
                  className={inputClassName}
                  value={itemForm.UnitPrice}
                  onChange={(e) => setItemForm({ ...itemForm, UnitPrice: Number(e.target.value) })}
                />
              )}
            </Field>
            <Field label={t.status}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={itemForm.Condition}
                  onChange={(e) =>
                    setItemForm({
                      ...itemForm,
                      Condition: e.target.value as InventoryItem['Condition'],
                    })
                  }
                >
                  {CONDITION_OPTIONS.map((cond) => (
                    <option key={cond} value={cond}>
                      {getInventoryConditionLabel(cond, lang)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>
          <Field label={t.notes}>
            {(id) => (
              <input
                id={id}
                className={inputClassName}
                value={itemForm.Notes}
                onChange={(e) => setItemForm({ ...itemForm, Notes: e.target.value })}
              />
            )}
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setItemModalOpen(false);
                setEditingItemId(null);
              }}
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

      {/* Add / Edit Transaction Modal (Receipt, Issue, Consumption, Depreciation) */}
      <Modal
        open={!!txModalKind}
        onClose={() => {
          setTxModalKind(null);
          setEditingTxId(null);
        }}
        title={getTxModalTitle(txModalKind, Boolean(editingTxId))}
        size="md"
      >
        <form onSubmit={handleTxSubmit} className="space-y-3">
          {txError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
              {txError}
            </div>
          )}
          <Field label={tri('جنس', 'جنس', 'Item')}>
            {(id) => (
              <select
                id={id}
                className={selectClassName}
                value={txForm.ItemId}
                onChange={(e) => setTxForm({ ...txForm, ItemId: e.target.value })}
              >
                {db.inventoryItems.map((i) => (
                  <option key={i.Id} value={i.Id}>
                    {i.Name} ({i.CurrentQuantity} {i.Unit})
                  </option>
                ))}
              </select>
            )}
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={tri('تعداد', 'تعداد', 'Quantity')} required>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={1}
                  className={inputClassName}
                  value={txForm.Quantity}
                  onChange={(e) => setTxForm({ ...txForm, Quantity: Number(e.target.value) })}
                  required
                />
              )}
            </Field>
            <Field label={t.date}>
              {(id) => (
                <ShamsiDateInput
                  id={id}
                  value={txForm.Date}
                  onChange={(val) => setTxForm({ ...txForm, Date: val })}
                />
              )}
            </Field>
          </div>
          {txModalKind === 'receipt' && (
            <Field label={tri('فی قیمت', 'قیمت فی واحد', 'Unit Price')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={0}
                  className={inputClassName}
                  value={txForm.UnitPrice}
                  onChange={(e) => setTxForm({ ...txForm, UnitPrice: Number(e.target.value) })}
                />
              )}
            </Field>
          )}
          {(txModalKind === 'issue' || txModalKind === 'receipt') && (
            <Field
              label={
                txModalKind === 'receipt'
                  ? tri('تحویلوونکی کارکوونکی', 'کارمند تحویل‌گیرنده', 'Receiver Personnel')
                  : tri('ترلاسه کوونکی کارکوونکی', 'کارمند گیرنده', 'Recipient Personnel')
              }
            >
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={txForm.PersonnelId}
                  onChange={(e) => setTxForm({ ...txForm, PersonnelId: e.target.value })}
                >
                  {db.personnel.map((p) => (
                    <option key={p.Id} value={p.Id}>
                      {p.FirstName} {p.FatherName}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
          {txModalKind !== 'consumption' && (
            <Field label={tri('د سند شمېره', 'شماره سند', 'Document Number')}>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={txForm.DocumentNumber}
                  onChange={(e) => setTxForm({ ...txForm, DocumentNumber: e.target.value })}
                />
              )}
            </Field>
          )}
          <Field
            label={
              txModalKind === 'receipt'
                ? tri('سرچینه', 'منبع', 'Source')
                : txModalKind === 'issue'
                  ? tri('ملاحظات / علت', 'ملاحظات / دلیل', 'Notes / Reason')
                  : tri('علت', 'دلیل', 'Reason')
            }
          >
            {(id) => (
              <input
                id={id}
                className={inputClassName}
                value={txForm.SourceOrReason}
                onChange={(e) => setTxForm({ ...txForm, SourceOrReason: e.target.value })}
              />
            )}
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setTxModalKind(null);
                setEditingTxId(null);
              }}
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

      {/* Delete Confirmation Modal */}
      <Modal
        open={!!deleteTarget}
        onClose={() => {
          setDeleteTarget(null);
          setDeleteError('');
        }}
        title={tri('د ریکارډ حذف تایید', 'تأیید حذف ریکارد', 'Confirm Deletion')}
        size="md"
      >
        <div className="space-y-4">
          {deleteError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
              {deleteError}
            </div>
          )}
          <p className="text-xs text-slate-700">{t.confirmDelete}</p>
          {deleteTarget && (
            <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs font-medium text-slate-900">
              {deleteTarget.label}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setDeleteTarget(null);
                setDeleteError('');
              }}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="button"
              onClick={handleConfirmDelete}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700 cursor-pointer"
            >
              {t.delete}
            </button>
          </div>
        </div>
      </Modal>

      <BulkDeleteModal
        open={bulkDeleteOpen}
        onClose={() => setBulkDeleteOpen(false)}
        lockedDomain="inventory"
        title={tri('د اجناسو ډله‌ییز حذف (د کټګورۍ يا ټولو په اساس)', 'حذف گروهی اجناس (بر اساس کتگوری یا همه)', 'Bulk Delete Inventory')}
      />
    </div>
  );
};

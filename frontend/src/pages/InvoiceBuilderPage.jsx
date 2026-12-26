import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Plus,
  Trash2,
  Save,
  CheckCircle2,
  Printer,
  Lock,
  AlertTriangle,
  RotateCcw,
  Ban,
} from 'lucide-react';
import { catalogApi } from '../services/catalogApi';
import { partiesApi } from '../services/partiesApi';
import { invoicesApi } from '../services/invoicesApi';
import { extractApiError, formatFaNumber, formatToman } from '../utils/formatters';
import SplitPrintModal from '../components/SplitPrintModal';
import ConfirmDeleteModal from '../components/ConfirmDeleteModal';
import LoadingSpinner from '../components/LoadingSpinner';
import { useNotification } from '../context/NotificationContext';

const emptyRow = () => ({
  key: `${Date.now()}-${Math.random()}`,
  product: '',
  quantity: '1',
  unit_price: '0',
  row_discount_pct: '0',
});

export default function InvoiceBuilderPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const isNew = !id;

  const [products, setProducts] = useState([]);
  const [parties, setParties] = useState([]);
  const [invoice, setInvoice] = useState(null);

  const initialDocType = searchParams.get('doc_type') === 'PURCHASE' ? 'PURCHASE' : 'SALE';
  const [docType, setDocType] = useState(initialDocType);
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [isWalkIn, setIsWalkIn] = useState(false);
  const [partyId, setPartyId] = useState('');
  const [globalDiscountPct, setGlobalDiscountPct] = useState('0');
  const [rows, setRows] = useState([emptyRow()]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [conflictError, setConflictError] = useState(null);
  const [formError, setFormError] = useState('');
  const [printOpen, setPrintOpen] = useState(false);
  const notify = useNotification();

  const showMessage = (message, type = 'success') => {
    if (type === 'error') notify.error(message);
    else if (type === 'warning') notify.warning(message);
    else if (type === 'info') notify.info(message);
    else notify.success(message);
  };

  useEffect(() => {
    const loadAll = async () => {
      setLoading(true);
      try {
        const [prodData, partyData] = await Promise.all([
          catalogApi.getProducts(),
          partiesApi.getParties(),
        ]);
        setProducts(prodData);
        setParties(partyData);

        if (id) {
          const invData = await invoicesApi.getInvoice(id);
          setInvoice(invData);
          setDocType(invData.doc_type);
          setPaymentMethod(invData.payment_method);
          setIsWalkIn(!invData.party && invData.doc_type === 'SALE');
          setPartyId(invData.party ? String(invData.party) : '');
          setGlobalDiscountPct(String(Number(invData.global_discount_pct || 0)));
          setRows(
            invData.items?.length
              ? invData.items.map((it) => ({
                  key: String(it.id),
                  product: String(it.product),
                  quantity: String(it.quantity),
                  unit_price: String(Math.round(Number(it.unit_price))),
                  row_discount_pct: String(Number(it.row_discount_pct || 0)),
                  // snapshot fields for read-only final view
                  _detail: it,
                }))
              : [emptyRow()]
          );
        }
      } catch (err) {
        showMessage(extractApiError(err, 'خطا در بارگذاری اطلاعات فاکتور'), 'error');
      } finally {
        setLoading(false);
      }
    };
    loadAll();
  }, [id]);

  const status = invoice?.status || 'DRAFT';
  const isReadOnly = status !== 'DRAFT';

  const productsMap = useMemo(() => {
    const map = {};
    products.forEach((p) => {
      map[String(p.id)] = p;
    });
    return map;
  }, [products]);

  // Enforce walk-in constraints
  const canWalkIn = docType === 'SALE' && paymentMethod !== 'CREDIT';
  useEffect(() => {
    if (!canWalkIn && isWalkIn) {
      setIsWalkIn(false);
    }
  }, [canWalkIn, isWalkIn]);

  // Filter parties based on docType
  const filteredParties = useMemo(() => {
    if (docType === 'PURCHASE') {
      return parties.filter((p) => p.party_type === 'SUPPLIER' || String(p.id) === partyId);
    }
    return parties.filter((p) => p.party_type !== 'SUPPLIER' || String(p.id) === partyId);
  }, [parties, docType, partyId]);

  // Aggregate requested quantities per product for live Stock Guard check
  const requestedPerProduct = useMemo(() => {
    const totals = {};
    rows.forEach((r) => {
      if (r.product) {
        totals[r.product] = (totals[r.product] || 0) + Number(r.quantity || 0);
      }
    });
    return totals;
  }, [rows]);

  // Live financial preview (when finalized, use authoritative backend numbers)
  const summary = useMemo(() => {
    if (isReadOnly && invoice) {
      return {
        subtotal: Number(invoice.subtotal),
        totalDiscount: Number(invoice.total_discount),
        totalTax: Number(invoice.total_tax),
        netPayable: Number(invoice.net_payable),
      };
    }

    const gDisc = Math.min(100, Math.max(0, Number(globalDiscountPct || 0)));
    let subtotal = 0;
    let totalDiscount = 0;
    let totalTax = 0;

    rows.forEach((r) => {
      const prod = productsMap[r.product];
      const qty = Math.max(0, Number(r.quantity || 0));
      const price = Math.max(0, Number(r.unit_price || 0));
      const rowDiscPct = Math.min(100, Math.max(0, Number(r.row_discount_pct || 0)));
      const taxRate = prod ? Number(prod.effective_tax_rate || 0) : 0;

      const gross = qty * price;
      const rowDisc = gross * (rowDiscPct / 100);
      const afterRow = gross - rowDisc;
      const globalShare = afterRow * (gDisc / 100);
      const taxable = afterRow - globalShare;
      const tax = taxable * (taxRate / 100);

      subtotal += gross;
      totalDiscount += rowDisc + globalShare;
      totalTax += tax;
    });

    return {
      subtotal: Math.round(subtotal),
      totalDiscount: Math.round(totalDiscount),
      totalTax: Math.round(totalTax),
      netPayable: Math.round(subtotal - totalDiscount + totalTax),
    };
  }, [isReadOnly, invoice, rows, productsMap, globalDiscountPct]);

  const handleRowChange = (index, field, value) => {
    setFormError('');
    setConflictError(null);
    setRows((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        const updated = { ...row, [field]: value };
        if (field === 'product') {
          const prod = productsMap[value];
          if (prod) {
            updated.unit_price = String(
              Math.round(
                Number(docType === 'SALE' ? prod.selling_price : prod.last_purchase_price)
              )
            );
          }
        }
        return updated;
      })
    );
  };

  const handleDocTypeChange = (nextType) => {
    if (isReadOnly) return;
    setDocType(nextType);
    setPartyId('');
    setConflictError(null);
    setRows((prev) =>
      prev.map((row) => {
        const prod = productsMap[row.product];
        if (!prod) return row;
        return {
          ...row,
          unit_price: String(
            Math.round(
              Number(nextType === 'SALE' ? prod.selling_price : prod.last_purchase_price)
            )
          ),
        };
      })
    );
  };

  const validateForm = () => {
    if (!isWalkIn && !partyId) {
      if (docType === 'PURCHASE') {
        return 'برای فاکتور خرید، انتخاب تأمین‌کننده الزامی است.';
      }
      if (paymentMethod === 'CREDIT') {
        return 'برای فروش نسیه، انتخاب مشتری الزامی است.';
      }
      return 'لطفاً طرف حساب را انتخاب کنید یا گزینه مشتری مهمان را فعال نمایید.';
    }

    const gDisc = Number(globalDiscountPct);
    if (Number.isNaN(gDisc) || gDisc < 0 || gDisc > 100) {
      return 'تخفیف کلی باید بین ۰ تا ۱۰۰ درصد باشد.';
    }

    if (rows.length === 0) {
      return 'فاکتور باید حداقل یک ردیف کالا داشته باشد.';
    }

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.product) {
        return `در ردیف ${formatFaNumber(i + 1)} کالا انتخاب نشده است.`;
      }
      const qty = Number(r.quantity);
      if (Number.isNaN(qty) || qty <= 0 || !Number.isInteger(qty)) {
        return `تعداد در ردیف ${formatFaNumber(i + 1)} باید عدد صحیح بزرگ‌تر از صفر باشد.`;
      }
      const price = Number(r.unit_price);
      if (Number.isNaN(price) || price < 0) {
        return `قیمت واحد در ردیف ${formatFaNumber(i + 1)} نمی‌تواند منفی باشد.`;
      }
      const rDisc = Number(r.row_discount_pct || 0);
      if (Number.isNaN(rDisc) || rDisc < 0 || rDisc > 100) {
        return `تخفیف ردیف ${formatFaNumber(i + 1)} باید بین ۰ تا ۱۰۰ درصد باشد.`;
      }
    }
    return '';
  };

  const buildPayload = () => ({
    doc_type: docType,
    payment_method: paymentMethod,
    party: isWalkIn ? null : Number(partyId),
    global_discount_pct: String(Number(globalDiscountPct || 0)),
    items: rows.map((r) => ({
      product: Number(r.product),
      quantity: Number(r.quantity),
      unit_price: String(Number(r.unit_price)),
      row_discount_pct: String(Number(r.row_discount_pct || 0)),
    })),
  });

  const mapInvoiceItemsToRows = (invData) =>
    invData.items?.length
      ? invData.items.map((it) => ({
          key: String(it.id),
          product: String(it.product),
          quantity: String(it.quantity),
          unit_price: String(Math.round(Number(it.unit_price))),
          row_discount_pct: String(Number(it.row_discount_pct || 0)),
          _detail: it,
        }))
      : [emptyRow()];

  const handleSaveDraft = async () => {
    setFormError('');
    setConflictError(null);
    const err = validateForm();
    if (err) {
      setFormError(err);
      return null;
    }

    setSaving(true);
    try {
      const payload = buildPayload();
      let saved;
      if (isNew) {
        saved = await invoicesApi.createInvoice(payload);
        showMessage(`پیش‌نویس ${saved.invoice_number} ثبت شد.`);
        navigate(`/invoices/${saved.id}`, { replace: true });
      } else {
        saved = await invoicesApi.updateInvoice(id, payload);
        setInvoice(saved);
        setRows(mapInvoiceItemsToRows(saved));
        showMessage('تغییرات پیش‌نویس ذخیره شد.');
      }
      return saved;
    } catch (apiErr) {
      setFormError(extractApiError(apiErr, 'خطا در ذخیره پیش‌نویس فاکتور.'));
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleFinalize = async () => {
    setFormError('');
    setConflictError(null);
    const err = validateForm();
    if (err) {
      setFormError(err);
      return;
    }

    setFinalizing(true);
    try {
      const payload = buildPayload();
      let targetId = id;
      if (isNew) {
        const created = await invoicesApi.createInvoice(payload);
        targetId = created.id;
      } else {
        await invoicesApi.updateInvoice(id, payload);
      }

      const finalized = await invoicesApi.finalizeInvoice(targetId);
      setInvoice(finalized);
      setRows(mapInvoiceItemsToRows(finalized));
      showMessage(`فاکتور ${finalized.invoice_number} با موفقیت نهایی شد.`);
      if (isNew) {
        navigate(`/invoices/${finalized.id}`, { replace: true });
      }
    } catch (apiErr) {
      if (apiErr?.response?.status === 409) {
        setConflictError(apiErr.response.data);
      } else {
        setFormError(extractApiError(apiErr, 'خطا در نهایی‌سازی فاکتور.'));
      }
    } finally {
      setFinalizing(false);
    }
  };

  const handleCancelInvoice = async () => {
    if (!invoice) return;
    setCanceling(true);
    setConflictError(null);
    setFormError('');
    try {
      const canceled = await invoicesApi.cancelInvoice(invoice.id);
      setInvoice(canceled);
      setRows(mapInvoiceItemsToRows(canceled));
      setCancelOpen(false);
      showMessage(`فاکتور ${canceled.invoice_number} با موفقیت ابطال شد.`);
    } catch (apiErr) {
      setCancelOpen(false);
      if (apiErr?.response?.status === 409) {
        setConflictError(apiErr.response.data);
        showMessage(apiErr.response.data?.detail || 'امکان ابطال این فاکتور وجود ندارد.', 'error');
      } else {
        showMessage(extractApiError(apiErr, 'خطا در ابطال فاکتور.'), 'error');
      }
    } finally {
      setCanceling(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl">
        <LoadingSpinner variant="page" label="در حال بارگذاری اطلاعات فاکتور..." />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/invoices')}
            className="p-2 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl text-slate-600 transition-colors"
            title="بازگشت به فهرست"
          >
            <ArrowRight className="w-5 h-5" />
          </button>
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="text-xl font-bold text-slate-900">
                {isNew ? 'صدور فاکتور جدید' : `فاکتور ${invoice?.invoice_number || ''}`}
              </h2>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                  status === 'FINAL'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : status === 'CANCELED'
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : 'bg-amber-50 text-amber-700 border-amber-200'
                }`}
              >
                {status === 'FINAL' ? 'نهایی' : status === 'CANCELED' ? 'باطل' : 'پیش‌نویس'}
              </span>
              {status === 'FINAL' && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200">
                  <Lock className="w-3.5 h-3.5" />
                  <span>قفل قیمت فعال</span>
                </span>
              )}
              {invoice?.parent_invoice_number && (
                <button
                  type="button"
                  onClick={() => navigate(`/invoices/${invoice.parent_invoice}`)}
                  className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700"
                >
                  مرجع: {invoice.parent_invoice_number}
                </button>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {isReadOnly
                ? 'این سند نهایی شده و مقادیر آن غیرقابل تغییر است.'
                : 'اطلاعات کالاها را وارد کنید و پیش‌نویس را ذخیره یا نهایی نمایید.'}
            </p>
          </div>
        </div>

        {status === 'FINAL' && (
          <div className="flex flex-wrap items-center gap-2">
            {(docType === 'SALE' || docType === 'PURCHASE') && (
              <>
                <button
                  type="button"
                  onClick={() => navigate(`/returns?invoice=${invoice.invoice_number}`)}
                  className="flex items-center gap-1.5 px-3.5 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 text-sm font-medium rounded-xl transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>ثبت مرجوعی</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCancelOpen(true)}
                  className="flex items-center gap-1.5 px-3.5 py-2.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-sm font-medium rounded-xl transition-colors"
                >
                  <Ban className="w-4 h-4" />
                  <span>ابطال فاکتور</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setPrintOpen(true)}
              className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-xl transition-colors"
            >
              <Printer className="w-4 h-4" />
              <span>چاپ فاکتور / حواله</span>
            </button>
          </div>
        )}
      </div>

      {/* 409 Conflict Stock Guard Alert */}
      {conflictError && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 space-y-2">
          <div className="flex items-center gap-2 font-bold text-sm">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
            <span>{conflictError.detail || 'تداخل موجودی انبار'}</span>
          </div>
          {Array.isArray(conflictError.details) && conflictError.details.length > 0 && (
            <ul className="list-disc pr-6 text-xs space-y-1">
              {conflictError.details.map((d, idx) => (
                <li key={idx}>
                  کالای «{d.name}» ({d.sku}): درخواست{' '}
                  <strong>{formatFaNumber(d.requested)}</strong> عدد — موجودی فعلی{' '}
                  <strong>{formatFaNumber(d.available)}</strong> عدد
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {formError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {formError}
        </div>
      )}

      {/* Invoice Header Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
        <div className="md:col-span-3">
          <label className="block text-xs font-medium text-slate-700 mb-1.5">نوع سند</label>
          <div className="grid grid-cols-2 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              disabled={isReadOnly}
              onClick={() => handleDocTypeChange('SALE')}
              className={`py-2 rounded-md text-xs font-medium transition-colors ${
                docType === 'SALE'
                  ? 'bg-white text-blue-600 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              فروش
            </button>
            <button
              type="button"
              disabled={isReadOnly}
              onClick={() => handleDocTypeChange('PURCHASE')}
              className={`py-2 rounded-md text-xs font-medium transition-colors ${
                docType === 'PURCHASE'
                  ? 'bg-white text-blue-600 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              خرید
            </button>
          </div>
        </div>

        <div className="md:col-span-3">
          <label className="block text-xs font-medium text-slate-700 mb-1.5">روش پرداخت</label>
          <select
            disabled={isReadOnly}
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm disabled:bg-slate-50"
          >
            <option value="CASH">نقدی</option>
            <option value="POS">کارتخوان</option>
            <option value="CREDIT">نسیه</option>
          </select>
        </div>

        <div className="md:col-span-4">
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            {docType === 'PURCHASE' ? 'تأمین‌کننده' : 'مشتری'}
          </label>
          <select
            disabled={isReadOnly || isWalkIn}
            value={isWalkIn ? '' : partyId}
            onChange={(e) => setPartyId(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm disabled:bg-slate-100 disabled:text-slate-400"
          >
            <option value="">
              {isWalkIn ? 'مشتری مهمان / رهگذر' : 'انتخاب طرف حساب...'}
            </option>
            {filteredParties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.company_name ? ` (${p.company_name})` : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2 pb-2">
          <label
            className={`flex items-center gap-2 text-xs select-none ${
              !canWalkIn || isReadOnly ? 'text-slate-400 cursor-not-allowed' : 'text-slate-700 cursor-pointer'
            }`}
          >
            <input
              type="checkbox"
              disabled={!canWalkIn || isReadOnly}
              checked={isWalkIn}
              onChange={(e) => {
                setIsWalkIn(e.target.checked);
                if (e.target.checked) setPartyId('');
              }}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>مشتری مهمان</span>
          </label>
        </div>
      </div>

      {/* Line Items Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="font-semibold text-sm text-slate-800">اقلام فاکتور</h3>
          {!isReadOnly && (
            <button
              type="button"
              onClick={() => setRows((prev) => [...prev, emptyRow()])}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-medium rounded-lg transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>افزودن ردیف</span>
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-right">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
              <tr>
                <th className="py-3 px-4 w-10 text-center">ردیف</th>
                <th className="py-3 px-4 min-w-[240px]">کالا و موجودی قفسه</th>
                <th className="py-3 px-4 w-32">تعداد</th>
                <th className="py-3 px-4 w-44">قیمت واحد (تومان)</th>
                <th className="py-3 px-4 w-28">تخفیف (٪)</th>
                <th className="py-3 px-4 w-24 text-center">مالیات (٪)</th>
                <th className="py-3 px-4 w-40">مبلغ ردیف</th>
                {!isReadOnly && <th className="py-3 px-4 w-16 text-center">حذف</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row, idx) => {
                const prod = productsMap[row.product];
                const detail = row._detail;
                const availStock = prod ? prod.current_stock : detail?.current_stock ?? 0;
                const shelfCode = prod ? prod.shelf_code : detail?.shelf_code;
                const totalRequestedForProd = row.product ? requestedPerProduct[row.product] || 0 : 0;
                const isStockExceeded =
                  !isReadOnly &&
                  docType === 'SALE' &&
                  Boolean(prod) &&
                  totalRequestedForProd > prod.current_stock;

                const qty = Math.max(0, Number(row.quantity || 0));
                const price = Math.max(0, Number(row.unit_price || 0));
                const rDisc = Math.min(100, Math.max(0, Number(row.row_discount_pct || 0)));
                const gDisc = Math.min(100, Math.max(0, Number(globalDiscountPct || 0)));
                const taxRate = prod
                  ? Number(prod.effective_tax_rate || 0)
                  : Number(detail?.tax_rate || 0);

                const rowNet = isReadOnly && detail
                  ? Number(detail.line_total)
                  : Math.round(
                      qty * price * (1 - rDisc / 100) * (1 - gDisc / 100) * (1 + taxRate / 100)
                    );

                return (
                  <tr key={row.key} className="align-top">
                    <td className="py-3 px-4 text-center text-xs text-slate-500 pt-4">
                      {formatFaNumber(idx + 1)}
                    </td>
                    <td className="py-3 px-4">
                      {isReadOnly && detail ? (
                        <div>
                          <div className="font-medium text-slate-900">{detail.product_name}</div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            کد: {detail.product_sku} | قفسه {detail.shelf_code}
                          </div>
                        </div>
                      ) : (
                        <>
                          <select
                            value={row.product}
                            onChange={(e) => handleRowChange(idx, 'product', e.target.value)}
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                          >
                            <option value="">انتخاب کالا...</option>
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} ({p.sku})
                              </option>
                            ))}
                          </select>
                          {prod && (
                            <p
                              className={`text-xs mt-1 ${
                                isStockExceeded ? 'text-rose-600 font-medium' : 'text-slate-500'
                              }`}
                            >
                              موجودی قفسه {shelfCode}: {formatFaNumber(availStock)} عدد
                            </p>
                          )}
                        </>
                      )}
                    </td>

                    <td className="py-3 px-4">
                      <input
                        type="number"
                        min="1"
                        step="1"
                        disabled={isReadOnly}
                        value={row.quantity}
                        onChange={(e) => handleRowChange(idx, 'quantity', e.target.value)}
                        className={`w-full px-3 py-2 border rounded-lg text-sm focus:outline-none ${
                          isStockExceeded
                            ? 'border-rose-500 bg-rose-50 text-rose-700 ring-1 ring-rose-500'
                            : 'border-slate-300 focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50'
                        }`}
                        dir="ltr"
                      />
                      {isStockExceeded && (
                        <p className="text-[11px] text-rose-600 font-medium mt-1">
                          موجودی قفسه ناکافی است
                        </p>
                      )}
                    </td>

                    <td className="py-3 px-4">
                      <input
                        type="number"
                        min="0"
                        step="1"
                        disabled={isReadOnly}
                        value={row.unit_price}
                        onChange={(e) => handleRowChange(idx, 'unit_price', e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm disabled:bg-slate-50"
                        dir="ltr"
                      />
                    </td>

                    <td className="py-3 px-4">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="1"
                        disabled={isReadOnly}
                        value={row.row_discount_pct}
                        onChange={(e) => handleRowChange(idx, 'row_discount_pct', e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm disabled:bg-slate-50"
                        dir="ltr"
                      />
                    </td>

                    <td className="py-3 px-4 text-center text-xs text-slate-600 pt-4">
                      {formatFaNumber(taxRate)}٪
                    </td>

                    <td className="py-3 px-4 font-semibold text-slate-900 pt-4">
                      {formatToman(rowNet)}
                    </td>

                    {!isReadOnly && (
                      <td className="py-3 px-4 text-center pt-3.5">
                        <button
                          type="button"
                          disabled={rows.length === 1}
                          onClick={() =>
                            setRows((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="p-1.5 text-slate-400 hover:text-rose-600 disabled:opacity-30 rounded-lg"
                          title="حذف ردیف"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Summary Footer */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="w-full max-w-xs">
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            تخفیف کلی فاکتور (۰ تا ۱۰۰٪)
          </label>
          <input
            type="number"
            min="0"
            max="100"
            step="1"
            disabled={isReadOnly}
            value={globalDiscountPct}
            onChange={(e) => setGlobalDiscountPct(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm disabled:bg-slate-50"
            dir="ltr"
          />
        </div>

        <div className="w-full max-w-md space-y-2.5 text-sm">
          <div className="flex justify-between text-slate-600">
            <span>جمع کل ناخالص:</span>
            <span>{formatToman(summary.subtotal)}</span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>مجموع تخفیف‌ها:</span>
            <span className="text-rose-600">{formatToman(summary.totalDiscount)}</span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>مجموع مالیات:</span>
            <span>{formatToman(summary.totalTax)}</span>
          </div>
          <div className="flex justify-between pt-3 border-t border-slate-200 text-base font-bold text-slate-900">
            <span>مبلغ قابل پرداخت:</span>
            <span className="text-blue-600">{formatToman(summary.netPayable)}</span>
          </div>

          {!isReadOnly && (
            <div className="pt-4 flex flex-wrap justify-end gap-3">
              <button
                type="button"
                disabled={saving || finalizing}
                onClick={handleSaveDraft}
                className="flex items-center gap-2 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 text-slate-800 text-sm font-medium rounded-xl transition-colors"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'در حال ذخیره...' : 'ذخیره پیش‌نویس'}</span>
              </button>
              <button
                type="button"
                disabled={saving || finalizing}
                onClick={handleFinalize}
                className="flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-medium rounded-xl transition-colors"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{finalizing ? 'در حال نهایی‌سازی...' : 'تأیید و نهایی‌سازی فاکتور'}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      <SplitPrintModal
        isOpen={printOpen}
        onClose={() => setPrintOpen(false)}
        invoice={invoice}
      />

      <ConfirmDeleteModal
        isOpen={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onConfirm={handleCancelInvoice}
        loading={canceling}
        title="ابطال فاکتور نهایی"
        itemName={invoice?.invoice_number || ''}
        confirmText="تأیید و ابطال فاکتور"
        description="با ابطال این فاکتور، وضعیت آن به «باطل» تغییر می‌یابد، موجودی کالاها و مانده حساب طرف حساب (در صورت نسیه بودن) برگردانده می‌شود و سند در کاردکس ثبت خواهد شد. در صورتی که برای این فاکتور مرجوعی ثبت شده باشد، ابطال امکان‌پذیر نیست."
      />
    </div>
  );
}

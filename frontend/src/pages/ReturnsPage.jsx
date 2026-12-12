import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Search,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Printer,
  ExternalLink,
} from 'lucide-react';
import { invoicesApi } from '../services/invoicesApi';
import {
  extractApiError,
  formatFaDate,
  formatFaNumber,
  formatToman,
} from '../utils/formatters';
import SplitPrintModal from '../components/SplitPrintModal';
import Toast from '../components/Toast';

const DOC_LABELS = {
  SALE: 'فروش',
  PURCHASE: 'خرید',
  RETURN_SALE: 'مرجوعی فروش',
  RETURN_PURCHASE: 'مرجوعی خرید',
};

const PAYMENT_LABELS = {
  CASH: 'نقدی',
  POS: 'کارتخوان',
  CREDIT: 'نسیه',
};

export default function ReturnsPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [query, setQuery] = useState(searchParams.get('invoice') || '');
  const [recentInvoices, setRecentInvoices] = useState([]);
  const [parentInvoice, setParentInvoice] = useState(null);
  const [returnQuantities, setReturnQuantities] = useState({});
  const [searching, setSearching] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdReturn, setCreatedReturn] = useState(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [toast, setToast] = useState(null);

  const showMessage = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const loadParentByNumber = async (invNumber) => {
    const trimmed = (invNumber || '').trim();
    if (!trimmed) {
      setError('لطفاً شماره فاکتور مرجع را وارد کنید.');
      return;
    }
    setSearching(true);
    setError('');
    setCreatedReturn(null);
    try {
      const list = await invoicesApi.getInvoices({ search: trimmed, status: 'FINAL' });
      const exact =
        list.find(
          (i) =>
            i.invoice_number.toLowerCase() === trimmed.toLowerCase() &&
            (i.doc_type === 'SALE' || i.doc_type === 'PURCHASE')
        ) ||
        list.find((i) => i.doc_type === 'SALE' || i.doc_type === 'PURCHASE');

      if (!exact) {
        setParentInvoice(null);
        setError('فاکتور نهاییِ فروش یا خریدی با این شماره یافت نشد.');
        return;
      }

      const full = await invoicesApi.getInvoice(exact.id);
      setParentInvoice(full);
      const initialQty = {};
      full.items?.forEach((it) => {
        initialQty[it.id] = '0';
      });
      setReturnQuantities(initialQty);
    } catch (err) {
      setError(extractApiError(err, 'خطا در جستجوی فاکتور مرجع.'));
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    invoicesApi
      .getInvoices({ status: 'FINAL' })
      .then((data) =>
        setRecentInvoices(
          data.filter((i) => i.doc_type === 'SALE' || i.doc_type === 'PURCHASE').slice(0, 15)
        )
      )
      .catch(() => {});

    const prefill = searchParams.get('invoice');
    if (prefill) {
      setQuery(prefill);
      loadParentByNumber(prefill);
    }
  }, [searchParams]);

  const handleQtyChange = (itemId, val) => {
    setError('');
    setReturnQuantities((prev) => ({ ...prev, [itemId]: val }));
  };

  const hasCapViolation = useMemo(() => {
    if (!parentInvoice) return false;
    return parentInvoice.items?.some((it) => {
      const raw = returnQuantities[it.id];
      if (raw === '' || raw === undefined) return false;
      const num = Number(raw);
      const remaining = it.quantity - it.returned_quantity;
      return Number.isNaN(num) || num < 0 || !Number.isInteger(num) || num > remaining;
    });
  }, [parentInvoice, returnQuantities]);

  const liveRefundTotal = useMemo(() => {
    if (!parentInvoice) return 0;
    const gDisc = Number(parentInvoice.global_discount_pct || 0);
    let total = 0;

    parentInvoice.items?.forEach((it) => {
      const qty = Number(returnQuantities[it.id] || 0);
      if (qty > 0 && Number.isInteger(qty)) {
        const gross = Number(it.unit_price) * qty;
        const rowDisc = gross * (Number(it.row_discount_pct || 0) / 100);
        const afterRow = gross - rowDisc;
        const globalShare = afterRow * (gDisc / 100);
        const taxable = afterRow - globalShare;
        const tax = taxable * (Number(it.tax_rate || 0) / 100);
        total += taxable + tax;
      }
    });
    return Math.round(total);
  }, [parentInvoice, returnQuantities]);

  const handleSubmitReturn = async (e) => {
    e.preventDefault();
    if (!parentInvoice) return;
    setError('');

    const itemsPayload = [];
    for (const it of parentInvoice.items || []) {
      const raw = returnQuantities[it.id];
      const qty = Number(raw || 0);
      const remaining = it.quantity - it.returned_quantity;
      if (Number.isNaN(qty) || qty < 0 || !Number.isInteger(qty)) {
        setError(`تعداد مرجوعی برای «${it.product_name}» باید عدد صحیح غیرمنفی باشد.`);
        return;
      }
      if (qty > remaining) {
        setError(
          `تعداد مرجوعی برای «${it.product_name}» نمی‌تواند از سقف قابل مرجوع (${formatFaNumber(remaining)}) بیشتر باشد.`
        );
        return;
      }
      if (qty > 0) {
        itemsPayload.push({ invoice_item_id: it.id, quantity: qty });
      }
    }

    if (itemsPayload.length === 0) {
      setError('حداقل برای یک کالا تعداد مرجوعی بزرگ‌تر از صفر وارد کنید.');
      return;
    }

    setSubmitting(true);
    try {
      const retDoc = await invoicesApi.registerReturn(parentInvoice.id, itemsPayload);
      setCreatedReturn(retDoc);
      showMessage(`سند مرجوعی ${retDoc.invoice_number} با موفقیت ثبت شد.`);
      // Reload parent invoice so remaining caps update immediately
      const refreshed = await invoicesApi.getInvoice(parentInvoice.id);
      setParentInvoice(refreshed);
      const resetQty = {};
      refreshed.items?.forEach((it) => {
        resetQty[it.id] = '0';
      });
      setReturnQuantities(resetQty);
    } catch (err) {
      const msg = extractApiError(err, 'خطا در ثبت مرجوعی.');
      setError(msg);
      showMessage(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">ثبت مرجوعی کالا</h2>
        <p className="text-sm text-slate-500 mt-1">
          جستجوی فاکتور نهایی و ثبت برگشت جزئی یا کامل اقلام با قیمت قفل‌شده
        </p>
      </div>

      {/* Step 1: Search Parent Invoice */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h3 className="font-semibold text-sm text-slate-800">مرحله ۱: انتخاب فاکتور مرجع (نهایی‌شده)</h3>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadParentByNumber(query);
          }}
          className="flex flex-wrap gap-3 items-center"
        >
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="شماره فاکتور (مثلاً INV-00001)"
              className="w-full pr-9 pl-3 py-2 border border-slate-300 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
              dir="ltr"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors"
          >
            {searching ? 'در حال جستجو...' : 'بارگذاری فاکتور'}
          </button>

          {recentInvoices.length > 0 && (
            <select
              value=""
              onChange={(e) => {
                if (e.target.value) {
                  setQuery(e.target.value);
                  loadParentByNumber(e.target.value);
                }
              }}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-700"
            >
              <option value="">انتخاب از فاکتورهای نهایی اخیر...</option>
              {recentInvoices.map((inv) => (
                <option key={inv.id} value={inv.invoice_number}>
                  {inv.invoice_number} — {DOC_LABELS[inv.doc_type]} — {inv.party_name || 'مشتری مهمان'}
                </option>
              ))}
            </select>
          )}
        </form>

        {error && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {createdReturn && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-medium">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              <span>
                سند مرجوعی <strong className="font-mono">{createdReturn.invoice_number}</strong> به مبلغ{' '}
                <strong>{formatToman(createdReturn.net_payable)}</strong> با موفقیت ثبت شد.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPrintOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-emerald-300 text-emerald-700 hover:bg-emerald-100 text-xs font-medium rounded-lg"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>چاپ سند مرجوعی</span>
              </button>
              <button
                type="button"
                onClick={() => navigate(`/invoices/${createdReturn.id}`)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium rounded-lg"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>مشاهده سند</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Step 2: Parent Summary + Return Items Table */}
      {parentInvoice && (
        <form onSubmit={handleSubmitReturn} className="space-y-4">
          <div className="bg-blue-50/50 border border-blue-200 rounded-xl p-4 grid grid-cols-2 md:grid-cols-5 gap-4 text-xs">
            <div>
              <span className="text-slate-500 block">شماره فاکتور مرجع</span>
              <span className="font-mono font-bold text-slate-900 text-sm" dir="ltr">
                {parentInvoice.invoice_number}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">نوع سند</span>
              <span className="font-semibold text-slate-800">
                {DOC_LABELS[parentInvoice.doc_type]}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">طرف حساب</span>
              <span className="font-semibold text-slate-800">
                {parentInvoice.party_name || 'مشتری مهمان'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">روش پرداخت</span>
              <span className="font-semibold text-slate-800">
                {PAYMENT_LABELS[parentInvoice.payment_method]}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">تاریخ نهایی‌سازی</span>
              <span className="font-semibold text-slate-800">
                {formatFaDate(parentInvoice.finalized_at || parentInvoice.created_at)}
              </span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="font-semibold text-sm text-slate-800">
                مرحله ۲: تعیین تعداد مرجوعی برای اقلام فاکتور
              </h3>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
                  <tr>
                    <th className="py-3 px-4 font-semibold">کالا / SKU</th>
                    <th className="py-3 px-4 font-semibold text-center">تعداد اصلی</th>
                    <th className="py-3 px-4 font-semibold text-center">مرجوعی قبلی</th>
                    <th className="py-3 px-4 font-semibold text-center">سقف قابل مرجوع</th>
                    <th className="py-3 px-4 font-semibold">قیمت قفل‌شده</th>
                    <th className="py-3 px-4 font-semibold text-center">تخفیف / مالیات</th>
                    <th className="py-3 px-4 font-semibold w-40">تعداد مرجوعی</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {parentInvoice.items?.map((it) => {
                    const remaining = it.quantity - it.returned_quantity;
                    const rawVal = returnQuantities[it.id] ?? '0';
                    const numVal = Number(rawVal);
                    const isInvalid =
                      rawVal !== '' &&
                      (Number.isNaN(numVal) ||
                        numVal < 0 ||
                        !Number.isInteger(numVal) ||
                        numVal > remaining);

                    return (
                      <tr key={it.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{it.product_name}</div>
                          <div className="font-mono text-xs text-slate-500" dir="ltr">
                            {it.product_sku}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-center">{formatFaNumber(it.quantity)}</td>
                        <td className="py-3 px-4 text-center text-slate-500">
                          {formatFaNumber(it.returned_quantity)}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                              remaining > 0
                                ? 'bg-blue-50 text-blue-700'
                                : 'bg-slate-100 text-slate-400'
                            }`}
                          >
                            {formatFaNumber(remaining)} عدد
                          </span>
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-800">
                          {formatToman(it.unit_price)}
                        </td>
                        <td className="py-3 px-4 text-center text-xs text-slate-500">
                          {formatFaNumber(it.row_discount_pct)}٪ / {formatFaNumber(it.tax_rate)}٪
                        </td>
                        <td className="py-3 px-4">
                          <input
                            type="number"
                            min="0"
                            max={remaining}
                            step="1"
                            disabled={remaining === 0}
                            value={rawVal}
                            onChange={(e) => handleQtyChange(it.id, e.target.value)}
                            className={`w-full px-3 py-1.5 border rounded-lg text-sm focus:outline-none ${
                              isInvalid
                                ? 'border-rose-500 bg-rose-50 text-rose-700 ring-1 ring-rose-500'
                                : 'border-slate-300 focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100'
                            }`}
                            dir="ltr"
                          />
                          {isInvalid && (
                            <p className="text-[11px] text-rose-600 mt-1">
                              حداکثر {formatFaNumber(remaining)} عدد مجاز است
                            </p>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Footer */}
            <div className="p-5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <div className="text-sm">
                <span className="text-slate-600">مبلغ کل مرجوعی (محاسبه‌شده با نرخ قفل‌شده): </span>
                <span className="text-lg font-bold text-blue-600">
                  {formatToman(liveRefundTotal)}
                </span>
              </div>

              <button
                type="submit"
                disabled={submitting || hasCapViolation || liveRefundTotal === 0}
                className="flex items-center gap-2 px-5 py-2.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-sm font-medium rounded-xl transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{submitting ? 'در حال ثبت...' : 'تأیید و ثبت نهایی مرجوعی'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      <SplitPrintModal
        isOpen={printOpen}
        onClose={() => setPrintOpen(false)}
        invoice={createdReturn}
      />

      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}

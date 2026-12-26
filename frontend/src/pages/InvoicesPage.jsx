import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Search, Plus, Pencil, Trash2, Eye, FileText, RotateCcw, Ban } from 'lucide-react';
import { invoicesApi } from '../services/invoicesApi';
import { extractApiError, formatFaDate, formatToman } from '../utils/formatters';
import ConfirmDeleteModal from '../components/ConfirmDeleteModal';
import LoadingSpinner from '../components/LoadingSpinner';
import { useNotification } from '../context/NotificationContext';

const DOC_TABS = [
  { key: '', label: 'همه' },
  { key: 'SALE', label: 'فروش' },
  { key: 'PURCHASE', label: 'خرید' },
  { key: 'RETURNS', label: 'مرجوعی‌ها' },
];

const DOC_BADGES = {
  SALE: { label: 'فروش', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  PURCHASE: { label: 'خرید', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  RETURN_SALE: { label: 'مرجوعی فروش', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  RETURN_PURCHASE: { label: 'مرجوعی خرید', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
};

const STATUS_BADGES = {
  DRAFT: { label: 'پیش‌نویس', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  FINAL: { label: 'نهایی', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  CANCELED: { label: 'باطل', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
};

const PAYMENT_LABELS = {
  CASH: 'نقدی',
  POS: 'کارتخوان',
  CREDIT: 'نسیه',
};

const VALID_STATUSES = new Set(['', 'DRAFT', 'FINAL', 'CANCELED']);

export default function InvoicesPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialStatus = searchParams.get('status') || '';
  const [docTypeTab, setDocTypeTab] = useState('');
  const [statusFilter, setStatusFilter] = useState(
    VALID_STATUSES.has(initialStatus) ? initialStatus : ''
  );
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');

  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [canceling, setCanceling] = useState(false);
  const notify = useNotification();

  const showMessage = (message, type = 'success') => {
    if (type === 'error') notify.error(message);
    else if (type === 'warning') notify.warning(message);
    else if (type === 'info') notify.info(message);
    else notify.success(message);
  };

  useEffect(() => {
    const urlStatus = searchParams.get('status') || '';
    if (VALID_STATUSES.has(urlStatus) && urlStatus !== statusFilter) {
      setStatusFilter(urlStatus);
    }
  }, [searchParams]);

  const handleStatusChange = (value) => {
    setStatusFilter(value);
    const next = new URLSearchParams(searchParams);
    if (value) {
      next.set('status', value);
    } else {
      next.delete('status');
    }
    setSearchParams(next, { replace: true });
  };

  const loadInvoices = async () => {
    setLoading(true);
    try {
      const params = {
        status: statusFilter,
        date_from: dateFrom,
        date_to: dateTo,
        search: search.trim(),
      };
      if (docTypeTab && docTypeTab !== 'RETURNS') {
        params.doc_type = docTypeTab;
      }
      const data = await invoicesApi.getInvoices(params);
      if (docTypeTab === 'RETURNS') {
        setInvoices(
          data.filter((inv) => inv.doc_type === 'RETURN_SALE' || inv.doc_type === 'RETURN_PURCHASE')
        );
      } else {
        setInvoices(data);
      }
    } catch (err) {
      showMessage(extractApiError(err, 'خطا در دریافت لیست فاکتورها'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      loadInvoices();
    }, 250);
    return () => clearTimeout(timer);
  }, [docTypeTab, statusFilter, dateFrom, dateTo, search]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await invoicesApi.deleteInvoice(deleteTarget.id);
      showMessage(`پیش‌نویس «${deleteTarget.invoice_number}» حذف شد.`);
      setDeleteTarget(null);
      loadInvoices();
    } catch (err) {
      showMessage(extractApiError(err, 'خطا در حذف پیش‌نویس'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setCanceling(true);
    try {
      await invoicesApi.cancelInvoice(cancelTarget.id);
      showMessage(`فاکتور «${cancelTarget.invoice_number}» ابطال شد.`);
      setCancelTarget(null);
      loadInvoices();
    } catch (err) {
      showMessage(extractApiError(err, 'خطا در ابطال فاکتور'), 'error');
      setCancelTarget(null);
    } finally {
      setCanceling(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-slate-500">
          مشاهده، پیگیری و صدور فاکتورهای فروش و خرید
        </p>
        <button
          onClick={() => navigate('/invoices/new')}
          className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-xl transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>صدور فاکتور جدید</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200">
        {DOC_TABS.map((tab) => (
          <button
            key={tab.key || 'ALL'}
            onClick={() => setDocTypeTab(tab.key)}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              docTypeTab === tab.key
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
        <div className="md:col-span-4 relative">
          <label className="block text-xs font-medium text-slate-600 mb-1">جستجو</label>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="شماره فاکتور یا نام طرف حساب..."
              className="w-full pr-9 pl-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div className="md:col-span-2">
          <label className="block text-xs font-medium text-slate-600 mb-1">وضعیت</label>
          <select
            value={statusFilter}
            onChange={(e) => handleStatusChange(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
          >
            <option value="">همه وضعیت‌ها</option>
            <option value="DRAFT">پیش‌نویس</option>
            <option value="FINAL">نهایی</option>
            <option value="CANCELED">باطل</option>
          </select>
        </div>

        <div className="md:col-span-3">
          <label className="block text-xs font-medium text-slate-600 mb-1">از تاریخ</label>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            dir="ltr"
          />
        </div>

        <div className="md:col-span-3">
          <label className="block text-xs font-medium text-slate-600 mb-1">تا تاریخ</label>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            dir="ltr"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-right">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
              <tr>
                <th className="py-3.5 px-4 font-semibold">شماره فاکتور</th>
                <th className="py-3.5 px-4 font-semibold">نوع سند</th>
                <th className="py-3.5 px-4 font-semibold">طرف حساب</th>
                <th className="py-3.5 px-4 font-semibold">تاریخ ثبت</th>
                <th className="py-3.5 px-4 font-semibold">روش پرداخت</th>
                <th className="py-3.5 px-4 font-semibold">مبلغ قابل پرداخت</th>
                <th className="py-3.5 px-4 font-semibold">وضعیت</th>
                <th className="py-3.5 px-4 font-semibold text-center">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan="8" className="p-0">
                    <LoadingSpinner variant="section" label="در حال دریافت فاکتورها..." />
                  </td>
                </tr>
              ) : invoices.length === 0 ? (
                <tr>
                  <td colSpan="8" className="py-10 text-center text-slate-400">
                    <div className="flex flex-col items-center gap-2">
                      <FileText className="w-8 h-8 text-slate-300" />
                      <span>فاکتوری با این مشخصات یافت نشد.</span>
                    </div>
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => {
                  const docBadge = DOC_BADGES[inv.doc_type] || {
                    label: inv.doc_type,
                    cls: 'bg-slate-100 text-slate-700',
                  };
                  const statusBadge = STATUS_BADGES[inv.status] || {
                    label: inv.status,
                    cls: 'bg-slate-100 text-slate-700',
                  };
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3.5 px-4 font-mono text-xs font-semibold text-slate-800" dir="ltr">
                        {inv.invoice_number}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium border ${docBadge.cls}`}
                        >
                          {docBadge.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-800">
                        {inv.party_name || (
                          <span className="text-slate-500 text-xs">مشتری مهمان</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600">
                        {formatFaDate(inv.created_at)}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-700">
                        {PAYMENT_LABELS[inv.payment_method] || inv.payment_method}
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-slate-900">
                        {formatToman(inv.net_payable)}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium border ${statusBadge.cls}`}
                        >
                          {statusBadge.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-center gap-1">
                          {inv.status === 'DRAFT' ? (
                            <>
                              <button
                                onClick={() => navigate(`/invoices/${inv.id}`)}
                                className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>ادامه ویرایش</span>
                              </button>
                              <button
                                onClick={() => setDeleteTarget(inv)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                                title="حذف پیش‌نویس"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                onClick={() => navigate(`/invoices/${inv.id}`)}
                                className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>مشاهده / چاپ</span>
                              </button>
                              {inv.status === 'FINAL' &&
                                (inv.doc_type === 'SALE' || inv.doc_type === 'PURCHASE') && (
                                  <>
                                    <button
                                      onClick={() =>
                                        navigate(`/returns?invoice=${inv.invoice_number}`)
                                      }
                                      className="p-1.5 text-amber-600 hover:bg-amber-50 rounded-lg transition-colors"
                                      title="ثبت مرجوعی"
                                    >
                                      <RotateCcw className="w-4 h-4" />
                                    </button>
                                    <button
                                      onClick={() => setCancelTarget(inv)}
                                      className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                                      title="ابطال فاکتور"
                                    >
                                      <Ban className="w-4 h-4" />
                                    </button>
                                  </>
                                )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmDeleteModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        loading={deleting}
        title="حذف پیش‌نویس فاکتور"
        itemName={deleteTarget?.invoice_number || ''}
        description="این پیش‌نویس هنوز نهایی نشده و هیچ تأثیری بر موجودی انبار نداشته است. با تأیید، پیش‌نویس حذف خواهد شد."
      />

      <ConfirmDeleteModal
        isOpen={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleConfirmCancel}
        loading={canceling}
        title="ابطال فاکتور نهایی"
        itemName={cancelTarget?.invoice_number || ''}
        confirmText="تأیید و ابطال فاکتور"
        description="با ابطال این فاکتور، موجودی کالاها و مانده حساب طرف حساب برگردانده می‌شود. اگر برای این فاکتور مرجوعی ثبت شده باشد، ابطال مجاز نیست."
      />
    </div>
  );
}

import { useEffect, useState } from 'react';
import {
  Search,
  Plus,
  Pencil,
  Trash2,
  RotateCcw,
  Building2,
  User,
  Truck,
} from 'lucide-react';
import { partiesApi } from '../services/partiesApi';
import { extractApiError, formatToman } from '../utils/formatters';
import PartyModal from '../components/PartyModal';
import ConfirmDeleteModal from '../components/ConfirmDeleteModal';
import Toast from '../components/Toast';

const PARTY_TABS = [
  { key: 'SUPPLIER', label: 'تأمین‌کنندگان', icon: Truck },
  { key: 'PERSONAL', label: 'مشتریان حقیقی', icon: User },
  { key: 'CORPORATE', label: 'مشتریان حقوقی', icon: Building2 },
];

export default function PartiesPage() {
  const [activeTab, setActiveTab] = useState('SUPPLIER');
  const [parties, setParties] = useState([]);
  const [search, setSearch] = useState('');
  const [includeInactive, setIncludeInactive] = useState(false);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingParty, setEditingParty] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState(null);

  const showMessage = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const loadParties = async () => {
    setLoading(true);
    try {
      const data = await partiesApi.getParties({
        party_type: activeTab,
        search: search.trim(),
        include_inactive: includeInactive ? 'true' : undefined,
      });
      setParties(data);
    } catch (err) {
      showMessage(extractApiError(err, 'خطا در دریافت لیست طرفین حساب'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      loadParties();
    }, 250);
    return () => clearTimeout(timer);
  }, [activeTab, search, includeInactive]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await partiesApi.deleteParty(deleteTarget.id);
      showMessage(`«${deleteTarget.name}» غیرفعال (حذف) شد.`);
      setDeleteTarget(null);
      loadParties();
    } catch (err) {
      showMessage(extractApiError(err, 'خطا در غیرفعالسازی طرف حساب'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleActivate = async (party) => {
    try {
      await partiesApi.updateParty(party.id, { is_active: true });
      showMessage(`«${party.name}» دوباره فعال شد.`);
      loadParties();
    } catch (err) {
      showMessage(extractApiError(err, 'خطا در فعال‌سازی طرف حساب'), 'error');
    }
  };

  const renderBalanceBadge = (balanceStr) => {
    const num = Number(balanceStr || 0);
    if (num > 0) {
      return (
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
          بدهکار / طلب ما: {formatToman(num)}
        </span>
      );
    }
    if (num < 0) {
      return (
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-rose-50 text-rose-700 border border-rose-200">
          بستانکار / بدهی ما: {formatToman(Math.abs(num))}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-600">
        تسویه
      </span>
    );
  };

  const isCorporateTab = activeTab === 'CORPORATE';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">مدیریت طرفین حساب</h2>
          <p className="text-sm text-slate-500 mt-1">
            مدیریت تأمین‌کنندگان، مشتریان حقیقی، مشتریان حقوقی و وضعیت مانده حساب
          </p>
        </div>
        <button
          onClick={() => {
            setEditingParty(null);
            setModalOpen(true);
          }}
          className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-xl transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>افزودن شخص جدید</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200">
        {PARTY_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                isActive
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="relative flex-1 min-w-[260px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجو بر اساس نام، شرکت، نماینده یا شماره تماس..."
            className="w-full pr-9 pl-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={includeInactive}
            onChange={(e) => setIncludeInactive(e.target.checked)}
            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
          <span>نمایش غیرفعال‌ها</span>
        </label>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-right">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
              <tr>
                <th className="py-3.5 px-4 font-semibold">نام</th>
                {isCorporateTab && (
                  <>
                    <th className="py-3.5 px-4 font-semibold">نام شرکت</th>
                    <th className="py-3.5 px-4 font-semibold">نماینده رابط</th>
                  </>
                )}
                <th className="py-3.5 px-4 font-semibold">شماره تماس</th>
                <th className="py-3.5 px-4 font-semibold">مانده حساب</th>
                <th className="py-3.5 px-4 font-semibold">وضعیت</th>
                <th className="py-3.5 px-4 font-semibold text-center">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td
                    colSpan={isCorporateTab ? 7 : 5}
                    className="py-10 text-center text-slate-400"
                  >
                    در حال بارگذاری...
                  </td>
                </tr>
              ) : parties.length === 0 ? (
                <tr>
                  <td
                    colSpan={isCorporateTab ? 7 : 5}
                    className="py-10 text-center text-slate-400"
                  >
                    موردی با این مشخصات یافت نشد.
                  </td>
                </tr>
              ) : (
                parties.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-slate-900">{p.name}</div>
                      {p.description && activeTab === 'SUPPLIER' && (
                        <div className="text-xs text-slate-500 mt-0.5 truncate max-w-xs">
                          {p.description}
                        </div>
                      )}
                    </td>
                    {isCorporateTab && (
                      <>
                        <td className="py-3.5 px-4 text-slate-800 font-medium">
                          {p.company_name}
                        </td>
                        <td className="py-3.5 px-4 text-slate-700">{p.contact_person}</td>
                      </>
                    )}
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-700" dir="ltr">
                      {p.phone || '—'}
                    </td>
                    <td className="py-3.5 px-4">{renderBalanceBadge(p.balance)}</td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          p.is_active
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {p.is_active ? 'فعال' : 'غیرفعال'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          onClick={() => {
                            setEditingParty(p);
                            setModalOpen(true);
                          }}
                          className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                          title="ویرایش"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        {p.is_active ? (
                          <button
                            onClick={() => setDeleteTarget(p)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                            title="غیرفعال‌سازی"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        ) : (
                          <button
                            onClick={() => handleActivate(p)}
                            className="flex items-center gap-1 px-2 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors"
                            title="فعال‌سازی"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>فعال‌سازی</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <PartyModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        party={editingParty}
        defaultPartyType={activeTab}
        onSaved={(msg) => {
          showMessage(msg);
          loadParties();
        }}
      />

      <ConfirmDeleteModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        loading={deleting}
        title="غیرفعال‌سازی طرف حساب"
        itemName={deleteTarget?.name || ''}
        confirmText="تأیید و غیرفعال‌سازی"
        description="برای حفظ سوابق فاکتورها و گردش مالی، این طرف حساب به صورت غیرفعال درمی‌آید و از فهرست فعال‌ها پنهان می‌شود. در صورت نیاز می‌توانید بعداً با گزینه «نمایش غیرفعال‌ها» آن را بازیابی کنید."
      />

      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}

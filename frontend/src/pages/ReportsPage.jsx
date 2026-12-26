import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  History,
  TrendingUp,
  Scale,
  ShieldCheck,
  Search,
  Eye,
  X,
} from 'lucide-react';
import { catalogApi } from '../services/catalogApi';
import { reportsApi } from '../services/reportsApi';
import {
  extractApiError,
  formatFaDate,
  formatFaNumber,
  formatToman,
} from '../utils/formatters';
import { useNotification } from '../context/NotificationContext';
import LoadingSpinner from '../components/LoadingSpinner';

const REPORT_TABS = [
  { key: 'cardex', label: 'کاردکس کالا', icon: History },
  { key: 'price-history', label: 'تاریخچه نوسان قیمت', icon: TrendingUp },
  { key: 'balances', label: 'تراز اشخاص و هشدار موجودی', icon: Scale },
  { key: 'audit', label: 'لاگ ممیزی سیستم', icon: ShieldCheck },
];

const MOVEMENT_BADGES = {
  INITIAL: { label: 'موجودی اول دوره', cls: 'bg-blue-50 text-blue-700' },
  IN: { label: 'ورود (خرید)', cls: 'bg-emerald-50 text-emerald-700' },
  OUT: { label: 'خروج (فروش)', cls: 'bg-rose-50 text-rose-700' },
  RETURN_IN: { label: 'ورود (مرجوعی فروش)', cls: 'bg-teal-50 text-teal-700' },
  RETURN_OUT: { label: 'خروج (مرجوعی خرید)', cls: 'bg-amber-50 text-amber-700' },
  CANCEL_REVERSAL: { label: 'برگشت بابت ابطال', cls: 'bg-purple-50 text-purple-700' },
};

const ACTION_LABELS = {
  INVOICE_CREATE: 'ایجاد پیش‌نویس',
  INVOICE_UPDATE: 'ویرایش پیش‌نویس',
  INVOICE_DELETE: 'حذف پیش‌نویس',
  INVOICE_FINALIZE: 'نهایی‌سازی فاکتور',
  INVOICE_RETURN: 'ثبت مرجوعی',
  INVOICE_CANCEL: 'ابطال فاکتور',
};

function PriceLineChart({ items }) {
  if (!items || items.length === 0) {
    return (
      <div className="py-10 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
        داده‌ای برای رسم نمودار نوسان قیمت وجود ندارد.
      </div>
    );
  }

  const points = items.map((ph) => ({
    label: formatFaDate(ph.changed_at),
    purchase: Number(ph.new_purchase_price),
    selling: Number(ph.new_selling_price),
  }));

  const width = 760;
  const height = 240;
  const padL = 70;
  const padR = 24;
  const padT = 20;
  const padB = 34;

  const allVals = points.flatMap((p) => [p.purchase, p.selling]);
  const minVal = Math.min(...allVals);
  const maxVal = Math.max(...allVals);
  const range = maxVal - minVal || 1;

  const xPos = (idx) => {
    if (points.length === 1) return padL + (width - padL - padR) / 2;
    return padL + (idx / (points.length - 1)) * (width - padL - padR);
  };
  const yPos = (val) =>
    padT + (1 - (val - minVal) / range) * (height - padT - padB);

  const purchasePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xPos(i)} ${yPos(p.purchase)}`)
    .join(' ');
  const sellingPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xPos(i)} ${yPos(p.selling)}`)
    .join(' ');

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-6 text-xs">
        <div className="flex items-center gap-2">
          <span className="w-3 h-3 rounded-full bg-blue-600 inline-block" />
          <span className="text-slate-700 font-medium">قیمت خرید جدید</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-3 h-3 rounded-full bg-emerald-600 inline-block" />
          <span className="text-slate-700 font-medium">قیمت فروش جدید</span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full min-w-[520px] h-60">
          {[0, 0.5, 1].map((ratio, idx) => {
            const val = minVal + range * (1 - ratio);
            const y = padT + ratio * (height - padT - padB);
            return (
              <g key={idx}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeDasharray="4 4"
                />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px]"
                >
                  {formatFaNumber(Math.round(val))}
                </text>
              </g>
            );
          })}

          {points.length > 1 && (
            <>
              <path d={purchasePath} fill="none" stroke="#2563EB" strokeWidth="2.5" />
              <path d={sellingPath} fill="none" stroke="#10B981" strokeWidth="2.5" />
            </>
          )}

          {points.map((p, i) => (
            <g key={i}>
              <circle cx={xPos(i)} cy={yPos(p.purchase)} r="4" fill="#2563EB" />
              <circle cx={xPos(i)} cy={yPos(p.selling)} r="4" fill="#10B981" />
              {(i === 0 || i === points.length - 1 || points.length <= 6) && (
                <text
                  x={xPos(i)}
                  y={height - 10}
                  textAnchor="middle"
                  className="fill-slate-400 text-[9px]"
                >
                  {p.label.split('،')[0]}
                </text>
              )}
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}

export default function ReportsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') || 'cardex';
  const [activeTab, setActiveTab] = useState(
    REPORT_TABS.some((t) => t.key === initialTab) ? initialTab : 'cardex'
  );
  const notify = useNotification();

  // Shared metadata
  const [products, setProducts] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [categories, setCategories] = useState([]);

  // Tab 1: Cardex
  const [cardexProduct, setCardexProduct] = useState(searchParams.get('product') || '');
  const [cardexType, setCardexType] = useState('');
  const [cardexFrom, setCardexFrom] = useState('');
  const [cardexTo, setCardexTo] = useState('');
  const [cardexRows, setCardexRows] = useState([]);
  const [loadingCardex, setLoadingCardex] = useState(false);

  // Tab 2: Price History
  const [phProduct, setPhProduct] = useState('');
  const [phFrom, setPhFrom] = useState('');
  const [phTo, setPhTo] = useState('');
  const [phRows, setPhRows] = useState([]);
  const [loadingPh, setLoadingPh] = useState(false);

  // Tab 3: Party Balances & Low Stock
  const [balanceType, setBalanceType] = useState('all');
  const [balancesData, setBalancesData] = useState({
    total_receivables: '0.00',
    total_payables: '0.00',
    parties: [],
  });
  const [lsWarehouse, setLsWarehouse] = useState('');
  const [lsCategory, setLsCategory] = useState('');
  const [lsStockStatus, setLsStockStatus] = useState(searchParams.get('stock_status') || 'all');
  const [lowStockRows, setLowStockRows] = useState([]);
  const [loadingBalances, setLoadingBalances] = useState(false);
  const [loadingLowStock, setLoadingLowStock] = useState(false);

  // Tab 4: Audit Log
  const [auditAction, setAuditAction] = useState('');
  const [auditModel, setAuditModel] = useState('');
  const [auditSearch, setAuditSearch] = useState('');
  const [auditFrom, setAuditFrom] = useState('');
  const [auditTo, setAuditTo] = useState('');
  const [auditRows, setAuditRows] = useState([]);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [selectedAudit, setSelectedAudit] = useState(null);

  const showMessage = (message, type = 'error') => {
    if (type === 'error') notify.error(message);
    else if (type === 'warning') notify.warning(message);
    else if (type === 'info') notify.info(message);
    else notify.success(message);
  };

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    const prodParam = searchParams.get('product');
    const stockParam = searchParams.get('stock_status');
    if (tabParam && REPORT_TABS.some((t) => t.key === tabParam)) {
      setActiveTab(tabParam);
    }
    if (prodParam) {
      setCardexProduct(prodParam);
    }
    if (stockParam && ['all', 'out_of_stock', 'low_stock'].includes(stockParam)) {
      setLsStockStatus(stockParam);
    }
  }, [searchParams]);

  useEffect(() => {
    Promise.all([
      catalogApi.getProducts(true),
      catalogApi.getWarehouses(),
      catalogApi.getCategories(),
    ])
      .then(([p, w, c]) => {
        setProducts(p);
        setWarehouses(w);
        setCategories(c);
        if (!phProduct && p.length > 0) {
          setPhProduct(String(p[0].id));
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (activeTab !== 'cardex') return;
    setLoadingCardex(true);
    reportsApi
      .getCardex({
        product: cardexProduct,
        movement_type: cardexType,
        date_from: cardexFrom,
        date_to: cardexTo,
      })
      .then(setCardexRows)
      .catch((err) => showMessage(extractApiError(err, 'خطا در دریافت کاردکس کالا')))
      .finally(() => setLoadingCardex(false));
  }, [activeTab, cardexProduct, cardexType, cardexFrom, cardexTo]);

  useEffect(() => {
    if (activeTab !== 'price-history') return;
    setLoadingPh(true);
    reportsApi
      .getPriceHistory({
        product: phProduct,
        date_from: phFrom,
        date_to: phTo,
      })
      .then(setPhRows)
      .catch((err) => showMessage(extractApiError(err, 'خطا در دریافت تاریخچه قیمت')))
      .finally(() => setLoadingPh(false));
  }, [activeTab, phProduct, phFrom, phTo]);

  useEffect(() => {
    if (activeTab !== 'balances') return;
    setLoadingBalances(true);
    setLoadingLowStock(true);
    reportsApi
      .getPartyBalances({ balance_type: balanceType })
      .then(setBalancesData)
      .catch((err) => showMessage(extractApiError(err, 'خطا در دریافت تراز اشخاص')))
      .finally(() => setLoadingBalances(false));

    reportsApi
      .getLowStock({
        warehouse: lsWarehouse,
        category: lsCategory,
        stock_status: lsStockStatus,
      })
      .then(setLowStockRows)
      .catch((err) => showMessage(extractApiError(err, 'خطا در دریافت هشدارهای موجودی')))
      .finally(() => setLoadingLowStock(false));
  }, [activeTab, balanceType, lsWarehouse, lsCategory, lsStockStatus]);

  useEffect(() => {
    if (activeTab !== 'audit') return;
    const timer = setTimeout(() => {
      setLoadingAudit(true);
      reportsApi
        .getAuditLogs({
          action_type: auditAction,
          target_model: auditModel,
          search: auditSearch.trim(),
          date_from: auditFrom,
          date_to: auditTo,
        })
        .then(setAuditRows)
        .catch((err) => showMessage(extractApiError(err, 'خطا در دریافت لاگ ممیزی')))
        .finally(() => setLoadingAudit(false));
    }, 200);
    return () => clearTimeout(timer);
  }, [activeTab, auditAction, auditModel, auditSearch, auditFrom, auditTo]);

  const switchTab = (key) => {
    setActiveTab(key);
    setSearchParams({ tab: key });
  };

  return (
    <div className="space-y-6">
      <p className="text-sm text-slate-500">
        پایش گردش کالا، نوسانات قیمت، تراز مالی طرفین حساب و سوابق تغییرات سیستم
      </p>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200">
        {REPORT_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => switchTab(tab.key)}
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

      {/* Tab 1: Stock Cardex */}
      {activeTab === 'cardex' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
            <select
              value={cardexProduct}
              onChange={(e) => setCardexProduct(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            >
              <option value="">همه کالاها</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku})
                </option>
              ))}
            </select>

            <select
              value={cardexType}
              onChange={(e) => setCardexType(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            >
              <option value="">همه نوع گردش‌ها</option>
              {Object.entries(MOVEMENT_BADGES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>

            <input
              type="date"
              value={cardexFrom}
              onChange={(e) => setCardexFrom(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
              dir="ltr"
            />
            <input
              type="date"
              value={cardexTo}
              onChange={(e) => setCardexTo(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
              dir="ltr"
            />
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
                  <tr>
                    <th className="py-3 px-4 font-semibold">کالا</th>
                    <th className="py-3 px-4 font-semibold">نوع گردش</th>
                    <th className="py-3 px-4 font-semibold">سند مرجع</th>
                    <th className="py-3 px-4 font-semibold text-center">تغییر تعداد</th>
                    <th className="py-3 px-4 font-semibold text-center">مانده پس از گردش</th>
                    <th className="py-3 px-4 font-semibold">تاریخ ثبت</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingCardex ? (
                    <tr>
                      <td colSpan="6" className="p-0">
                        <LoadingSpinner variant="section" label="در حال دریافت کاردکس..." />
                      </td>
                    </tr>
                  ) : cardexRows.length === 0 ? (
                    <tr>
                      <td colSpan="6" className="py-10 text-center text-slate-400">
                        گردشی یافت نشد.
                      </td>
                    </tr>
                  ) : (
                    cardexRows.map((m) => {
                      const badge = MOVEMENT_BADGES[m.movement_type] || {
                        label: m.movement_type,
                        cls: 'bg-slate-100 text-slate-700',
                      };
                      const isPositive = m.quantity_change > 0;
                      return (
                        <tr key={m.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-900">{m.product_name}</div>
                            <div className="font-mono text-xs text-slate-400" dir="ltr">
                              {m.product_sku}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-slate-700" dir="ltr">
                            {m.invoice_number || '—'}
                          </td>
                          <td className="py-3 px-4 text-center font-bold" dir="ltr">
                            <span className={isPositive ? 'text-emerald-600' : 'text-rose-600'}>
                              {isPositive ? `+${m.quantity_change}` : m.quantity_change}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-center font-semibold text-slate-800">
                            {formatFaNumber(m.stock_after)}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-500">
                            {formatFaDate(m.created_at)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Price History */}
      {activeTab === 'price-history' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
            <select
              value={phProduct}
              onChange={(e) => setPhProduct(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            >
              <option value="">همه کالاها</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku})
                </option>
              ))}
            </select>
            <input
              type="date"
              value={phFrom}
              onChange={(e) => setPhFrom(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
              dir="ltr"
            />
            <input
              type="date"
              value={phTo}
              onChange={(e) => setPhTo(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
              dir="ltr"
            />
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="font-semibold text-sm text-slate-800 mb-3">
              نمودار روند تغییرات قیمت خرید و فروش
            </h3>
            {loadingPh ? (
              <LoadingSpinner variant="section" label="در حال دریافت تاریخچه قیمت..." />
            ) : (
              <PriceLineChart items={phRows} />
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
                  <tr>
                    <th className="py-3 px-4 font-semibold">کالا</th>
                    <th className="py-3 px-4 font-semibold">قیمت خرید قبلی / جدید</th>
                    <th className="py-3 px-4 font-semibold">قیمت فروش قبلی / جدید</th>
                    <th className="py-3 px-4 font-semibold">سند / اپراتور</th>
                    <th className="py-3 px-4 font-semibold">تاریخ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingPh ? (
                    <tr>
                      <td colSpan="5" className="p-0">
                        <LoadingSpinner variant="section" label="در حال دریافت تاریخچه قیمت..." />
                      </td>
                    </tr>
                  ) : phRows.length === 0 ? (
                    <tr>
                      <td colSpan="5" className="py-10 text-center text-slate-400">
                        تغییر قیمتی ثبت نشده است.
                      </td>
                    </tr>
                  ) : (
                    phRows.map((ph) => (
                      <tr key={ph.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{ph.product_name}</div>
                          <div className="font-mono text-xs text-slate-400" dir="ltr">
                            {ph.product_sku}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <span className="text-slate-400 line-through ml-2">
                            {formatToman(ph.old_purchase_price)}
                          </span>
                          <span className="font-semibold text-blue-600">
                            {formatToman(ph.new_purchase_price)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <span className="text-slate-400 line-through ml-2">
                            {formatToman(ph.old_selling_price)}
                          </span>
                          <span className="font-semibold text-emerald-600">
                            {formatToman(ph.new_selling_price)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          <div>{ph.changed_by_username}</div>
                          {ph.source_invoice_number && (
                            <div className="font-mono text-slate-400" dir="ltr">
                              {ph.source_invoice_number}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-500">
                          {formatFaDate(ph.changed_at)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Party Balances & Low Stock */}
      {activeTab === 'balances' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Party Balances */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-sm text-slate-900">تراز مالی طرفین حساب</h3>
                <select
                  value={balanceType}
                  onChange={(e) => setBalanceType(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                >
                  <option value="all">همه اشخاص</option>
                  <option value="receivable">بدهکاران به ما (طلب)</option>
                  <option value="payable">بستانکاران از ما (بدهی)</option>
                </select>
              </div>
              <div className="flex flex-wrap gap-3 text-xs">
                <span className="px-3 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold">
                  کل طلب ما: {formatToman(balancesData.total_receivables)}
                </span>
                <span className="px-3 py-1 rounded-lg bg-rose-50 text-rose-700 font-semibold">
                  کل بدهی ما: {formatToman(balancesData.total_payables)}
                </span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-right">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-3 px-4 font-semibold">نام</th>
                    <th className="py-3 px-4 font-semibold">تلفن</th>
                    <th className="py-3 px-4 font-semibold">مانده حساب</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingBalances ? (
                    <tr>
                      <td colSpan="3" className="p-0">
                        <LoadingSpinner variant="section" label="در حال دریافت تراز اشخاص..." />
                      </td>
                    </tr>
                  ) : balancesData.parties.map((p) => {
                    const num = Number(p.balance);
                    return (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-medium text-slate-900">
                          {p.name}
                          {p.company_name && (
                            <span className="text-slate-400"> ({p.company_name})</span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-500" dir="ltr">
                          {p.phone || '—'}
                        </td>
                        <td className="py-3 px-4">
                          {num > 0 ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-medium">
                              بدهکار: {formatToman(num)}
                            </span>
                          ) : num < 0 ? (
                            <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 font-medium">
                              بستانکار: {formatToman(Math.abs(num))}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
                              تسویه
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Low Stock Alerts */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 space-y-3">
              <h3 className="font-bold text-sm text-slate-900">گزارش کالاهای نیازمند سفارش</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={lsStockStatus}
                  onChange={(e) => {
                    const val = e.target.value;
                    setLsStockStatus(val);
                    const next = new URLSearchParams(searchParams);
                    next.set('tab', 'balances');
                    if (val === 'all') next.delete('stock_status');
                    else next.set('stock_status', val);
                    setSearchParams(next, { replace: true });
                  }}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                >
                  <option value="all">همه موارد (ناموجود و کم‌موجود)</option>
                  <option value="out_of_stock">فقط ناموجود (۰)</option>
                  <option value="low_stock">فقط کم‌موجود</option>
                </select>
                <select
                  value={lsWarehouse}
                  onChange={(e) => setLsWarehouse(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                >
                  <option value="">همه انبارها</option>
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
                <select
                  value={lsCategory}
                  onChange={(e) => setLsCategory(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                >
                  <option value="">همه دسته‌بندی‌ها</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-right">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-3 px-4 font-semibold">کالا</th>
                    <th className="py-3 px-4 font-semibold">انبار / قفسه</th>
                    <th className="py-3 px-4 font-semibold text-center">موجودی</th>
                    <th className="py-3 px-4 font-semibold text-center">حداقل</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingLowStock ? (
                    <tr>
                      <td colSpan="4" className="p-0">
                        <LoadingSpinner variant="section" label="در حال دریافت هشدارهای موجودی..." />
                      </td>
                    </tr>
                  ) : lowStockRows.length === 0 ? (
                    <tr>
                      <td colSpan="4" className="py-8 text-center text-slate-400">
                        کالایی زیر حد هشدار وجود ندارد.
                      </td>
                    </tr>
                  ) : (
                    lowStockRows.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{item.name}</div>
                          <div className="font-mono text-[11px] text-slate-400" dir="ltr">
                            {item.sku}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          {item.warehouse_name} / {item.shelf_code}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full font-semibold ${
                              item.current_stock === 0
                                ? 'bg-rose-50 text-rose-700'
                                : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {item.current_stock === 0
                              ? 'ناموجود'
                              : formatFaNumber(item.current_stock)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center text-slate-600">
                          {formatFaNumber(item.min_stock_alert)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Audit Log */}
      {activeTab === 'audit' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-5 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="جستجوی اپراتور یا شناسه..."
                className="w-full pr-9 pl-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <select
              value={auditAction}
              onChange={(e) => setAuditAction(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            >
              <option value="">همه عملیات‌ها</option>
              {Object.entries(ACTION_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <select
              value={auditModel}
              onChange={(e) => setAuditModel(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            >
              <option value="">همه بخش‌ها</option>
              <option value="Invoice">Invoice</option>
            </select>
            <input
              type="date"
              value={auditFrom}
              onChange={(e) => setAuditFrom(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
              dir="ltr"
            />
            <input
              type="date"
              value={auditTo}
              onChange={(e) => setAuditTo(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
              dir="ltr"
            />
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
                  <tr>
                    <th className="py-3 px-4 font-semibold">زمان</th>
                    <th className="py-3 px-4 font-semibold">اپراتور</th>
                    <th className="py-3 px-4 font-semibold">نوع عملیات</th>
                    <th className="py-3 px-4 font-semibold">موجودیت هدف</th>
                    <th className="py-3 px-4 font-semibold text-center">جزئیات تغییرات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingAudit ? (
                    <tr>
                      <td colSpan="5" className="p-0">
                        <LoadingSpinner variant="section" label="در حال دریافت لاگ ممیزی..." />
                      </td>
                    </tr>
                  ) : auditRows.length === 0 ? (
                    <tr>
                      <td colSpan="5" className="py-10 text-center text-slate-400">
                        رکورد ممیزی یافت نشد.
                      </td>
                    </tr>
                  ) : (
                    auditRows.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {formatFaDate(log.timestamp)}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-800">{log.username}</td>
                        <td className="py-3 px-4">
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700">
                            {ACTION_LABELS[log.action_type] || log.action_type}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-600" dir="ltr">
                          {log.target_model} #{log.target_id}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <button
                            onClick={() => setSelectedAudit(log)}
                            className="inline-flex items-center gap-1 px-3 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>مشاهده تغییرات</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Before / After Diff Modal */}
      {selectedAudit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-4xl bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base text-slate-900">
                  جزئیات تغییرات ممیزی ({ACTION_LABELS[selectedAudit.action_type] || selectedAudit.action_type})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  اپراتور: {selectedAudit.username} | {formatFaDate(selectedAudit.timestamp)}
                </p>
              </div>
              <button
                onClick={() => setSelectedAudit(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-rose-700 bg-rose-50 px-3 py-1.5 rounded-lg">
                  وضعیت قبل (Before)
                </h4>
                <pre
                  className="p-3 bg-slate-900 text-slate-100 rounded-xl text-xs overflow-x-auto max-h-96"
                  dir="ltr"
                >
                  {selectedAudit.before_state
                    ? JSON.stringify(selectedAudit.before_state, null, 2)
                    : 'null'}
                </pre>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-lg">
                  وضعیت بعد (After)
                </h4>
                <pre
                  className="p-3 bg-slate-900 text-slate-100 rounded-xl text-xs overflow-x-auto max-h-96"
                  dir="ltr"
                >
                  {selectedAudit.after_state
                    ? JSON.stringify(selectedAudit.after_state, null, 2)
                    : 'null'}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

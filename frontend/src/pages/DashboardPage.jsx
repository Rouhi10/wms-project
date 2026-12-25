import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import {
  AlertTriangle,
  ArrowUpLeft,
  BadgeDollarSign,
  Boxes,
  Clock,
  CreditCard,
  FileEdit,
  PackageX,
  Plus,
  Scale,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import { reportsApi } from '../services/reportsApi';
import {
  extractApiError,
  formatFaDate,
  formatFaNumber,
  formatToman,
} from '../utils/formatters';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
  Filler
);

const DOC_LABELS = {
  SALE: 'فروش',
  PURCHASE: 'خرید',
  RETURN_SALE: 'مرجوعی فروش',
  RETURN_PURCHASE: 'مرجوعی خرید',
};

const PAYMENT_ROWS = [
  { key: 'CASH', label: 'نقدی', barCls: 'bg-emerald-500' },
  { key: 'POS', label: 'کارتخوان', barCls: 'bg-blue-500' },
  { key: 'CREDIT', label: 'نسیه', barCls: 'bg-indigo-500' },
];

function formatShortFaDate(isoDate) {
  try {
    const d = new Date(`${isoDate}T12:00:00`);
    return new Intl.DateTimeFormat('fa-IR', { month: 'short', day: 'numeric' }).format(d);
  } catch {
    return isoDate;
  }
}

function SalesPurchaseTrendChart({ items }) {
  const chartData = useMemo(() => {
    const safeItems = items || [];
    return {
      labels: safeItems.map((row) => formatShortFaDate(row.date)),
      datasets: [
        {
          label: 'فروش خالص',
          data: safeItems.map((row) => Number(row.net_sales)),
          borderColor: '#10B981',
          backgroundColor: 'rgba(16, 185, 129, 0.12)',
          pointBackgroundColor: '#10B981',
          pointBorderColor: '#FFFFFF',
          pointBorderWidth: 1.5,
          pointRadius: 2.5,
          pointHoverRadius: 5,
          borderWidth: 2.5,
          tension: 0.35,
          fill: true,
        },
        {
          label: 'خرید خالص',
          data: safeItems.map((row) => Number(row.net_purchases)),
          borderColor: '#2563EB',
          backgroundColor: 'rgba(37, 99, 235, 0.10)',
          pointBackgroundColor: '#2563EB',
          pointBorderColor: '#FFFFFF',
          pointBorderWidth: 1.5,
          pointRadius: 2.5,
          pointHoverRadius: 5,
          borderWidth: 2.5,
          tension: 0.35,
          fill: true,
        },
      ],
    };
  }, [items]);

  const options = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: 'index',
        intersect: false,
      },
      plugins: {
        legend: {
          position: 'top',
          align: 'start',
          rtl: true,
          textDirection: 'rtl',
          labels: {
            usePointStyle: true,
            pointStyle: 'circle',
            boxWidth: 8,
            boxHeight: 8,
            padding: 16,
            color: '#334155',
            font: {
              family: 'Vazirmatn, Tahoma, sans-serif',
              size: 12,
              weight: '500',
            },
          },
        },
        tooltip: {
          rtl: true,
          textDirection: 'rtl',
          backgroundColor: '#0f172a',
          titleColor: '#f8fafc',
          bodyColor: '#e2e8f0',
          padding: 10,
          cornerRadius: 10,
          displayColors: true,
          boxPadding: 5,
          titleFont: {
            family: 'Vazirmatn, Tahoma, sans-serif',
            size: 12,
            weight: 'bold',
          },
          bodyFont: {
            family: 'Vazirmatn, Tahoma, sans-serif',
            size: 12,
          },
          callbacks: {
            label: (ctx) => `${ctx.dataset.label}: ${formatToman(ctx.parsed.y)}`,
          },
        },
      },
      scales: {
        x: {
          grid: {
            display: false,
          },
          border: {
            color: '#e2e8f0',
          },
          ticks: {
            maxRotation: 0,
            autoSkip: true,
            maxTicksLimit: 7,
            color: '#64748b',
            font: {
              family: 'Vazirmatn, Tahoma, sans-serif',
              size: 11,
            },
          },
        },
        y: {
          grid: {
            color: '#e2e8f0',
          },
          border: {
            display: false,
            dash: [4, 4],
          },
          ticks: {
            color: '#64748b',
            font: {
              family: 'Vazirmatn, Tahoma, sans-serif',
              size: 11,
            },
            callback: (val) => formatFaNumber(val),
          },
        },
      },
    }),
    []
  );

  if (!items || items.length === 0) {
    return (
      <div className="py-12 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
        داده‌ای برای نمایش نمودار وجود ندارد.
      </div>
    );
  }

  return (
    <div className="w-full h-64">
      <Line data={chartData} options={options} />
    </div>
  );
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    reportsApi
      .getDashboard()
      .then((res) => setData(res))
      .catch((err) => setError(extractApiError(err, 'خطا در دریافت اطلاعات داشبورد')))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-slate-400 text-sm">
        در حال بارگذاری داشبورد...
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-rose-50 border border-rose-200 rounded-xl p-6 text-rose-700 text-sm">
        {error}
      </div>
    );
  }

  const outOfStockCount = data.out_of_stock_count ?? 0;
  const lowStockCount = data.low_stock_count ?? 0;
  const draftCount = data.draft_invoices_count ?? 0;
  const topProducts = (data.top_selling_products ?? []).slice(0, 5);
  const deadStockItems = data.dead_stock_items ?? [];
  const deadStockCount = data.dead_stock_count ?? 0;
  const paymentTotals = data.today_sales_by_payment ?? { CASH: '0.00', POS: '0.00', CREDIT: '0.00' };
  const grossTodayPaymentSum = PAYMENT_ROWS.reduce(
    (sum, r) => sum + Number(paymentTotals[r.key] || 0),
    0
  );

  return (
    <div className="space-y-6">
      {/* Header & Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">داشبورد مدیریتی</h2>
          <p className="text-sm text-slate-500 mt-1">
            نمای کلی فروش خالص، سود ناخالص، ارزش موجودی و اقدامات نیازمند توجه
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => navigate('/invoices/new?doc_type=SALE')}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-xl transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>فاکتور فروش جدید</span>
          </button>
          <button
            onClick={() => navigate('/invoices/new?doc_type=PURCHASE')}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-medium rounded-xl transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>فاکتور خرید جدید</span>
          </button>
          <button
            onClick={() => navigate('/products')}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-medium rounded-xl transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>تعریف کالای جدید</span>
          </button>
        </div>
      </div>

      {/* Row 1: Primary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Net Sales */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">فروش خالص امروز</p>
            <p className="text-lg font-bold text-slate-900 mt-2 truncate">
              {formatToman(data.today_sales_total)}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              این ماه: <span className="font-medium text-slate-700">{formatToman(data.month_sales_total)}</span>
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600 shrink-0">
            <TrendingUp className="w-5 h-5" />
          </div>
        </div>

        {/* Gross Profit */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">سود ناخالص ماه</p>
            <p
              className={`text-lg font-bold mt-2 truncate ${
                Number(data.month_gross_profit) < 0 ? 'text-rose-600' : 'text-emerald-700'
              }`}
            >
              {formatToman(data.month_gross_profit)}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              امروز: <span className="font-medium text-slate-700">{formatToman(data.today_gross_profit)}</span>
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-blue-50 text-blue-600 shrink-0">
            <BadgeDollarSign className="w-5 h-5" />
          </div>
        </div>

        {/* Inventory Value */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">ارزش موجودی</p>
            <p className="text-lg font-bold text-slate-900 mt-2 truncate">
              {formatToman(data.inventory_value)}
            </p>
            <p className="text-xs text-slate-400 mt-1">کالاهای فعال بر اساس آخرین خرید</p>
          </div>
          <div className="p-2.5 rounded-xl bg-indigo-50 text-indigo-600 shrink-0">
            <Boxes className="w-5 h-5" />
          </div>
        </div>

        {/* Receivables & Payables */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-medium text-slate-500">طلب و بدهی</p>
            <p className="text-xs font-semibold text-emerald-700 mt-2 truncate">
              طلب ما: {formatToman(data.total_receivables)}
            </p>
            <p className="text-xs font-semibold text-rose-600 truncate">
              بدهی ما: {formatToman(data.total_payables)}
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-100 text-slate-600 shrink-0">
            <Scale className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Row 2: Action Needed Bar */}
      <section className="space-y-2.5">
        <h3 className="text-xs font-bold text-slate-600">نیاز به اقدام</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => navigate('/reports?tab=balances&stock_status=out_of_stock')}
            className={`border rounded-xl px-4 py-3.5 flex items-center justify-between text-right transition-colors ${
              outOfStockCount > 0
                ? 'bg-rose-50/70 border-rose-200 hover:bg-rose-50'
                : 'bg-white border-slate-200 hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                className={`p-2 rounded-lg shrink-0 ${
                  outOfStockCount > 0
                    ? 'bg-rose-100 text-rose-600'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                <PackageX className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-800">کالاهای ناموجود</p>
                <p className="text-[11px] text-slate-500 mt-0.5">موجودی صفر</p>
              </div>
            </div>
            <span
              className={`text-xl font-bold ${
                outOfStockCount > 0 ? 'text-rose-600' : 'text-slate-700'
              }`}
            >
              {formatFaNumber(outOfStockCount)}
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/reports?tab=balances&stock_status=low_stock')}
            className={`border rounded-xl px-4 py-3.5 flex items-center justify-between text-right transition-colors ${
              lowStockCount > 0
                ? 'bg-amber-50/70 border-amber-200 hover:bg-amber-50'
                : 'bg-white border-slate-200 hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                className={`p-2 rounded-lg shrink-0 ${
                  lowStockCount > 0
                    ? 'bg-amber-100 text-amber-600'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-800">کالاهای کم‌موجود</p>
                <p className="text-[11px] text-slate-500 mt-0.5">بیش از صفر تا حد هشدار</p>
              </div>
            </div>
            <span
              className={`text-xl font-bold ${
                lowStockCount > 0 ? 'text-amber-600' : 'text-slate-700'
              }`}
            >
              {formatFaNumber(lowStockCount)}
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/invoices?status=DRAFT')}
            className={`border rounded-xl px-4 py-3.5 flex items-center justify-between text-right transition-colors ${
              draftCount > 0
                ? 'bg-amber-50/70 border-amber-200 hover:bg-amber-50'
                : 'bg-white border-slate-200 hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                className={`p-2 rounded-lg shrink-0 ${
                  draftCount > 0
                    ? 'bg-amber-100 text-amber-600'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                <FileEdit className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-800">فاکتورهای پیش‌نویس</p>
                <p className="text-[11px] text-slate-500 mt-0.5">در انتظار نهایی‌سازی</p>
              </div>
            </div>
            <span
              className={`text-xl font-bold ${
                draftCount > 0 ? 'text-amber-600' : 'text-slate-700'
              }`}
            >
              {formatFaNumber(draftCount)}
            </span>
          </button>
        </div>
      </section>

      {/* Row 3: 30-Day Trend Chart + Top Selling Products Table */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-sm text-slate-900">
                روند فروش و خرید خالص (۳۰ روز اخیر)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                فروش خالص و خرید خالص پس از کسر مرجوعی‌ها
              </p>
            </div>
          </div>
          <SalesPurchaseTrendChart items={data.last_30_days_trend} />
        </div>

        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <Trophy className="w-4 h-4 text-blue-600" />
              <span>کالاهای پرفروش این ماه</span>
            </h3>
            <span className="text-[11px] text-slate-400">بر اساس تعداد خالص</span>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="w-full text-xs text-right">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">کالا</th>
                  <th className="py-3 px-3 font-semibold text-center">تعداد فروش</th>
                  <th className="py-3 px-3 font-semibold">درآمد خالص</th>
                  <th className="py-3 px-3 font-semibold text-center">موجودی فعلی</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {topProducts.length === 0 ? (
                  <tr>
                    <td colSpan="4" className="py-10 text-center text-slate-400">
                      در این ماه هنوز فروشی ثبت نشده است.
                    </td>
                  </tr>
                ) : (
                  topProducts.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => navigate(`/reports?tab=cardex&product=${item.id}`)}
                      className="hover:bg-blue-50/50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{item.name}</div>
                        <div className="font-mono text-[11px] text-slate-400" dir="ltr">
                          {item.sku}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-center font-bold text-blue-600">
                        {formatFaNumber(item.net_quantity)}
                      </td>
                      <td className="py-3 px-3 font-semibold text-slate-900 whitespace-nowrap">
                        {formatToman(item.net_revenue)}
                      </td>
                      <td className="py-3 px-3 text-center text-slate-700 font-medium">
                        {formatFaNumber(item.current_stock)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Row 4: Two-Column Tables (Low Stock Alerts + 5 Recent Finalized Invoices) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Right Column: Low Stock & Out-of-Stock Alerts */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-bold text-sm text-slate-900">هشدارهای کمبود موجودی</h3>
            <button
              onClick={() => navigate('/reports?tab=balances&stock_status=all')}
              className="text-xs text-blue-600 hover:underline flex items-center gap-1"
            >
              <span>مشاهده همه</span>
              <ArrowUpLeft className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">کالا</th>
                  <th className="py-3 px-4 font-semibold">قفسه</th>
                  <th className="py-3 px-4 font-semibold text-center">موجودی فعلی</th>
                  <th className="py-3 px-4 font-semibold text-center">حداقل مجاز</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.low_stock_items.length === 0 ? (
                  <tr>
                    <td colSpan="4" className="py-8 text-center text-slate-400">
                      در حال حاضر هیچ کالایی زیر حد هشدار نیست.
                    </td>
                  </tr>
                ) : (
                  data.low_stock_items.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{item.name}</div>
                        <div className="font-mono text-[11px] text-slate-400" dir="ltr">
                          {item.sku}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {item.warehouse_name} /{' '}
                        <span className="font-mono font-semibold" dir="ltr">
                          {item.shelf_code}
                        </span>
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

        {/* Left Column: 5 Recent Finalized Invoices */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-bold text-sm text-slate-900">۵ فاکتور نهایی اخیر</h3>
            <button
              onClick={() => navigate('/invoices')}
              className="text-xs text-blue-600 hover:underline flex items-center gap-1"
            >
              <span>فهرست فاکتورها</span>
              <ArrowUpLeft className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">شماره سند</th>
                  <th className="py-3 px-4 font-semibold">نوع</th>
                  <th className="py-3 px-4 font-semibold">طرف حساب</th>
                  <th className="py-3 px-4 font-semibold">مبلغ</th>
                  <th className="py-3 px-4 font-semibold">تاریخ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recent_final_invoices.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="py-8 text-center text-slate-400">
                      هنوز فاکتور نهایی‌شده‌ای ثبت نشده است.
                    </td>
                  </tr>
                ) : (
                  data.recent_final_invoices.map((inv) => (
                    <tr
                      key={inv.id}
                      onClick={() => navigate(`/invoices/${inv.id}`)}
                      className="hover:bg-blue-50/50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-blue-600" dir="ltr">
                        {inv.invoice_number}
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {DOC_LABELS[inv.doc_type] || inv.doc_type}
                      </td>
                      <td className="py-3 px-4 text-slate-800">
                        {inv.party_name || 'مشتری مهمان'}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        {formatToman(inv.net_payable)}
                      </td>
                      <td className="py-3 px-4 text-slate-500">
                        {formatFaDate(inv.finalized_at || inv.created_at)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Row 5: Dead Stock + Today's Sales by Payment Method */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Right Column: Dead Stock (> 60 days without sale) */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-600" />
                <span>کالاهای راکد (بیش از ۶۰ روز)</span>
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                کالاهای فعال و دارای موجودی بدون فروش در ۶۰ روز اخیر
              </p>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                deadStockCount > 0
                  ? 'bg-amber-50 text-amber-700'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {formatFaNumber(deadStockCount)} قلم
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">کالا</th>
                  <th className="py-3 px-4 font-semibold">قفسه</th>
                  <th className="py-3 px-4 font-semibold text-center">موجودی</th>
                  <th className="py-3 px-4 font-semibold">ارزش موجودی</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {deadStockItems.length === 0 ? (
                  <tr>
                    <td colSpan="4" className="py-8 text-center text-slate-400">
                      کالای راکدی یافت نشد.
                    </td>
                  </tr>
                ) : (
                  deadStockItems.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => navigate(`/reports?tab=cardex&product=${item.id}`)}
                      className="hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{item.name}</div>
                        <div className="font-mono text-[11px] text-slate-400" dir="ltr">
                          {item.sku}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {item.warehouse_name} /{' '}
                        <span className="font-mono font-semibold" dir="ltr">
                          {item.shelf_code}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center font-semibold text-slate-800">
                        {formatFaNumber(item.current_stock)}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-800">
                        {formatToman(item.stock_value)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Left Column: Today's Sales by Payment Method (without subtracting returns) */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-1">
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-blue-600" />
              <span>فروش امروز به تفکیک روش پرداخت</span>
            </h3>
            <p className="text-xs text-slate-500">
              مبالغ فاکتورهای فروش نهایی امروز، بدون کسر مرجوعی
            </p>
          </div>

          <div className="space-y-4">
            {PAYMENT_ROWS.map((row) => {
              const amount = Number(paymentTotals[row.key] || 0);
              const pct =
                grossTodayPaymentSum > 0
                  ? Math.round((amount / grossTodayPaymentSum) * 100)
                  : 0;
              return (
                <div key={row.key} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">{row.label}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-slate-400">
                        ({formatFaNumber(pct)}٪)
                      </span>
                      <span className="font-bold text-slate-900">{formatToman(amount)}</span>
                    </div>
                  </div>
                  <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${row.barCls}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500 font-medium">جمع فروش ناخالص امروز (بدون کسر مرجوعی)</span>
            <span className="font-bold text-slate-900">{formatToman(grossTodayPaymentSum)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

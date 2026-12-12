import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Package,
  AlertTriangle,
  TrendingUp,
  Scale,
  Plus,
  ArrowUpLeft,
} from 'lucide-react';
import { reportsApi } from '../services/reportsApi';
import {
  extractApiError,
  formatFaDate,
  formatFaNumber,
  formatToman,
} from '../utils/formatters';

const DOC_LABELS = {
  SALE: 'فروش',
  PURCHASE: 'خرید',
  RETURN_SALE: 'مرجوعی فروش',
  RETURN_PURCHASE: 'مرجوعی خرید',
};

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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">داشبورد مدیریتی</h2>
          <p className="text-sm text-slate-500 mt-1">
            نمای کلی وضعیت انبار، فروش، هشدارهای موجودی و تراز حساب‌ها
          </p>
        </div>

        {/* Quick Actions */}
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

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">کالاهای فعال</p>
            <p className="text-2xl font-bold text-slate-900 mt-2">
              {formatFaNumber(data.active_products_count)}
            </p>
            <p className="text-xs text-slate-400 mt-1">تعداد اقلام فعال در کاتالوگ</p>
          </div>
          <div className="p-2.5 rounded-xl bg-blue-50 text-blue-600">
            <Package className="w-5 h-5" />
          </div>
        </div>

        <div
          className={`border rounded-xl p-5 flex items-start justify-between ${
            data.low_stock_count > 0
              ? 'bg-amber-50/60 border-amber-200'
              : 'bg-white border-slate-200'
          }`}
        >
          <div>
            <p className="text-xs font-medium text-slate-600">هشدار کمبود موجودی</p>
            <p
              className={`text-2xl font-bold mt-2 ${
                data.low_stock_count > 0 ? 'text-rose-600' : 'text-emerald-600'
              }`}
            >
              {formatFaNumber(data.low_stock_count)}
            </p>
            <p className="text-xs text-slate-500 mt-1">کالاهای در حد یا زیر حداقل</p>
          </div>
          <div
            className={`p-2.5 rounded-xl ${
              data.low_stock_count > 0
                ? 'bg-rose-100 text-rose-600'
                : 'bg-emerald-50 text-emerald-600'
            }`}
          >
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">فروش امروز</p>
            <p className="text-lg font-bold text-emerald-600 mt-2">
              {formatToman(data.today_sales_total)}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              فروش این ماه: {formatToman(data.month_sales_total)}
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600">
            <TrendingUp className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between">
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-500">خلاصه تراز طرفین حساب</p>
            <p className="text-xs font-semibold text-emerald-700 mt-2">
              طلب ما: {formatToman(data.total_receivables)}
            </p>
            <p className="text-xs font-semibold text-rose-600">
              بدهی ما: {formatToman(data.total_payables)}
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-100 text-slate-600">
            <Scale className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Two-Column Body */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Right Column: Low Stock Alerts */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-bold text-sm text-slate-900">هشدارهای کمبود موجودی</h3>
            <button
              onClick={() => navigate('/reports?tab=balances')}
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
                        <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 font-semibold">
                          {formatFaNumber(item.current_stock)}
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
    </div>
  );
}

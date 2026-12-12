import { useState } from 'react';
import { Printer, X, FileText, PackageCheck } from 'lucide-react';
import { formatFaDate, formatFaNumber, formatToman } from '../utils/formatters';

const DOC_TYPE_LABELS = {
  SALE: 'فاکتور فروش',
  PURCHASE: 'فاکتور خرید',
  RETURN_SALE: 'برگشت از فروش',
  RETURN_PURCHASE: 'برگشت از خرید',
};

const PAYMENT_LABELS = {
  CASH: 'نقدی',
  POS: 'کارتخوان',
  CREDIT: 'نسیه',
};

export default function SplitPrintModal({ isOpen, onClose, invoice }) {
  const [mode, setMode] = useState('customer'); // 'customer' | 'dispatch'

  if (!isOpen || !invoice) return null;

  const isDispatch = mode === 'dispatch';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-4xl bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header (hidden during print) */}
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
          <div className="flex items-center gap-3">
            <h3 className="text-base font-bold text-slate-900">پیش‌نمایش چاپ دوگانه</h3>
            <div className="inline-flex rounded-lg bg-slate-200/80 p-1">
              <button
                type="button"
                onClick={() => setMode('customer')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  !isDispatch
                    ? 'bg-white text-blue-600 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>فاکتور رسمی مشتری</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('dispatch')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  isDispatch
                    ? 'bg-white text-blue-600 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <PackageCheck className="w-3.5 h-3.5" />
                <span>حواله خروج انبار</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-lg transition-colors"
            >
              <Printer className="w-4 h-4" />
              <span>چاپ سند</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Sheet */}
        <div className="p-6 overflow-y-auto flex-1 bg-slate-100/60">
          <div
            id="printable-sheet"
            className="bg-white border border-slate-200 rounded-xl p-8 space-y-6 text-slate-900"
          >
            {/* Sheet Header */}
            <div className="flex items-start justify-between border-b-2 border-slate-800 pb-4">
              <div>
                <h1 className="text-xl font-bold">
                  {isDispatch
                    ? 'حواله خروج / تحویل کالا از انبار'
                    : DOC_TYPE_LABELS[invoice.doc_type] || 'فاکتور رسمی'}
                </h1>
                <p className="text-xs text-slate-500 mt-1">
                  {isDispatch
                    ? 'برگه عملیات انبار — فاقد اطلاعات مالی و قیمت'
                    : 'سامانه مدیریت انبار و صدور فاکتور'}
                </p>
              </div>
              <div className="text-left space-y-1 text-xs">
                <div>
                  <span className="text-slate-500">شماره سند: </span>
                  <span className="font-mono font-bold text-sm" dir="ltr">
                    {invoice.invoice_number}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">تاریخ صدور: </span>
                  <span>{formatFaDate(invoice.finalized_at || invoice.created_at)}</span>
                </div>
                {!isDispatch && (
                  <div>
                    <span className="text-slate-500">روش پرداخت: </span>
                    <span>{PAYMENT_LABELS[invoice.payment_method] || invoice.payment_method}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Party Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs">
              <div>
                <span className="text-slate-500">طرف حساب: </span>
                <span className="font-semibold">
                  {invoice.party_name || 'مشتری مهمان / فروش نقدی'}
                </span>
                {invoice.party_company_name && (
                  <span className="text-slate-600"> ({invoice.party_company_name})</span>
                )}
              </div>
              {!isDispatch && (
                <div>
                  <span className="text-slate-500">تلفن: </span>
                  <span className="font-mono" dir="ltr">
                    {invoice.party_phone || '—'}
                  </span>
                </div>
              )}
              {invoice.party_address && (
                <div className="sm:col-span-2">
                  <span className="text-slate-500">نشانی: </span>
                  <span>{invoice.party_address}</span>
                </div>
              )}
            </div>

            {/* Sheet Table */}
            {isDispatch ? (
              /* Warehouse Dispatch Slip: STRICTLY NO PRICES */
              <table className="w-full text-xs text-right border-collapse border border-slate-300">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-300">
                    <th className="p-2.5 border border-slate-300 text-center w-12">ردیف</th>
                    <th className="p-2.5 border border-slate-300">کد کالا (SKU)</th>
                    <th className="p-2.5 border border-slate-300">نام کالا</th>
                    <th className="p-2.5 border border-slate-300">انبار</th>
                    <th className="p-2.5 border border-slate-300 text-center">کد قفسه</th>
                    <th className="p-2.5 border border-slate-300 text-center">تعداد</th>
                  </tr>
                </thead>
                <tbody>
                  {invoice.items?.map((item, idx) => (
                    <tr key={item.id || idx} className="border-b border-slate-200">
                      <td className="p-2.5 border border-slate-300 text-center">
                        {formatFaNumber(idx + 1)}
                      </td>
                      <td className="p-2.5 border border-slate-300 font-mono" dir="ltr">
                        {item.product_sku}
                      </td>
                      <td className="p-2.5 border border-slate-300 font-medium">
                        {item.product_name}
                      </td>
                      <td className="p-2.5 border border-slate-300">{item.warehouse_name}</td>
                      <td className="p-2.5 border border-slate-300 text-center">
                        <span
                          className="inline-block px-2.5 py-0.5 rounded bg-slate-800 text-white font-mono font-bold"
                          dir="ltr"
                        >
                          {item.shelf_code}
                        </span>
                      </td>
                      <td className="p-2.5 border border-slate-300 text-center font-bold text-sm">
                        {formatFaNumber(item.quantity)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              /* Official Customer Invoice: Full Financial Details */
              <>
                <table className="w-full text-xs text-right border-collapse border border-slate-300">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-300">
                      <th className="p-2.5 border border-slate-300 text-center w-10">ردیف</th>
                      <th className="p-2.5 border border-slate-300">کد کالا</th>
                      <th className="p-2.5 border border-slate-300">نام کالا</th>
                      <th className="p-2.5 border border-slate-300 text-center">تعداد</th>
                      <th className="p-2.5 border border-slate-300">قیمت واحد</th>
                      <th className="p-2.5 border border-slate-300 text-center">تخفیف</th>
                      <th className="p-2.5 border border-slate-300">مالیات</th>
                      <th className="p-2.5 border border-slate-300">مبلغ کل</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoice.items?.map((item, idx) => (
                      <tr key={item.id || idx} className="border-b border-slate-200">
                        <td className="p-2.5 border border-slate-300 text-center">
                          {formatFaNumber(idx + 1)}
                        </td>
                        <td className="p-2.5 border border-slate-300 font-mono" dir="ltr">
                          {item.product_sku}
                        </td>
                        <td className="p-2.5 border border-slate-300 font-medium">
                          {item.product_name}
                        </td>
                        <td className="p-2.5 border border-slate-300 text-center">
                          {formatFaNumber(item.quantity)}
                        </td>
                        <td className="p-2.5 border border-slate-300">
                          {formatToman(item.unit_price)}
                        </td>
                        <td className="p-2.5 border border-slate-300 text-center">
                          {formatFaNumber(item.row_discount_pct)}٪
                        </td>
                        <td className="p-2.5 border border-slate-300">
                          {formatToman(item.tax_amount)}
                        </td>
                        <td className="p-2.5 border border-slate-300 font-semibold">
                          {formatToman(item.line_total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="flex justify-end">
                  <div className="w-full max-w-xs border border-slate-300 rounded-lg p-4 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-600">جمع کل:</span>
                      <span>{formatToman(invoice.subtotal)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">
                        تخفیف کل (با تخفیف کلی {formatFaNumber(invoice.global_discount_pct)}٪):
                      </span>
                      <span className="text-rose-600">{formatToman(invoice.total_discount)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">مجموع مالیات:</span>
                      <span>{formatToman(invoice.total_tax)}</span>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-slate-300 text-sm font-bold text-slate-900">
                      <span>مبلغ قابل پرداخت:</span>
                      <span>{formatToman(invoice.net_payable)}</span>
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* Signatures */}
            <div className="grid grid-cols-2 gap-8 pt-8 text-xs text-slate-600">
              <div className="border-t border-dashed border-slate-300 pt-2 text-center">
                {isDispatch ? 'مهر و امضای انباردار' : 'مهر و امضای فروشنده'}
              </div>
              <div className="border-t border-dashed border-slate-300 pt-2 text-center">
                {isDispatch ? 'امضای تحویل‌گیرنده' : 'امضای خریدار / مشتری'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

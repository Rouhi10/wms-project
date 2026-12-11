import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { catalogApi } from '../services/catalogApi';
import { extractApiError, formatFaNumber, formatToman } from '../utils/formatters';
import { validateAsciiCode, validateEntityName } from '../utils/validators';

export default function ProductModal({
  isOpen,
  onClose,
  product,
  warehouses,
  categories,
  onSaved,
}) {
  const isEdit = Boolean(product);

  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [skuError, setSkuError] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [shelfId, setShelfId] = useState('');
  const [shelves, setShelves] = useState([]);
  const [lastPurchasePrice, setLastPurchasePrice] = useState('');
  const [pricingMode, setPricingMode] = useState('margin'); // 'margin' | 'price'
  const [profitMarginPct, setProfitMarginPct] = useState('10');
  const [sellingPrice, setSellingPrice] = useState('');
  const [minStockAlert, setMinStockAlert] = useState('5');
  const [initialStock, setInitialStock] = useState('0');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setSkuError('');

    if (product) {
      setName(product.name || '');
      setSku(product.sku || '');
      setCategoryId(String(product.category || ''));
      setWarehouseId(String(product.warehouse_id || ''));
      setShelfId(String(product.shelf || ''));
      setLastPurchasePrice(
        product.last_purchase_price !== undefined ? String(Math.round(Number(product.last_purchase_price))) : ''
      );
      setProfitMarginPct(
        product.profit_margin_pct !== undefined ? String(Number(product.profit_margin_pct)) : '0'
      );
      setSellingPrice(
        product.selling_price !== undefined ? String(Math.round(Number(product.selling_price))) : ''
      );
      setMinStockAlert(String(product.min_stock_alert ?? '0'));
      setInitialStock('0');
      setPricingMode('margin');
    } else {
      setName('');
      setSku('');
      setCategoryId(categories[0] ? String(categories[0].id) : '');
      const firstWh = warehouses.find((w) => w.is_active);
      setWarehouseId(firstWh ? String(firstWh.id) : '');
      setShelfId('');
      setLastPurchasePrice('');
      setProfitMarginPct('10');
      setSellingPrice('');
      setMinStockAlert('5');
      setInitialStock('0');
      setPricingMode('margin');
    }
  }, [isOpen, product, warehouses, categories]);

  // Load shelves when warehouseId changes
  useEffect(() => {
    if (!isOpen || !warehouseId) {
      setShelves([]);
      return;
    }
    catalogApi
      .getShelves(warehouseId)
      .then((data) => {
        setShelves(data);
        if (!product || String(product.warehouse_id) !== warehouseId) {
          setShelfId(data[0] ? String(data[0].id) : '');
        }
      })
      .catch(() => setShelves([]));
  }, [isOpen, warehouseId, product]);

  // Live calculation depending on pricingMode
  useEffect(() => {
    const purchase = Number(lastPurchasePrice);
    if (pricingMode === 'margin') {
      const margin = Number(profitMarginPct);
      if (
        lastPurchasePrice !== '' &&
        !Number.isNaN(purchase) &&
        purchase >= 0 &&
        !Number.isNaN(margin) &&
        margin >= 0
      ) {
        const calc = Math.round(purchase * (1 + margin / 100));
        setSellingPrice(String(calc));
      } else if (lastPurchasePrice === '') {
        setSellingPrice('');
      }
    } else if (pricingMode === 'price') {
      const selling = Number(sellingPrice);
      if (
        lastPurchasePrice !== '' &&
        sellingPrice !== '' &&
        !Number.isNaN(purchase) &&
        purchase > 0 &&
        !Number.isNaN(selling) &&
        selling >= 0
      ) {
        const calcMargin = Math.round(((selling - purchase) / purchase) * 100);
        setProfitMarginPct(String(Math.min(100, Math.max(0, calcMargin))));
      }
    }
  }, [lastPurchasePrice, profitMarginPct, sellingPrice, pricingMode]);

  const selectedCategory = useMemo(
    () => categories.find((c) => String(c.id) === categoryId),
    [categories, categoryId]
  );

  if (!isOpen) return null;

  const handleSkuChange = (val) => {
    setSku(val);
    setSkuError(val.trim() ? validateAsciiCode(val, 'کد کالا (SKU)') : '');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const nameErr = validateEntityName(name, 'نام کالا');
    if (nameErr) {
      setError(nameErr);
      return;
    }

    const codeErr = validateAsciiCode(sku, 'کد کالا (SKU)');
    if (codeErr) {
      setSkuError(codeErr);
      return;
    }

    if (!shelfId) {
      setError('لطفاً یک قفسه معتبر انتخاب کنید.');
      return;
    }

    const purchaseNum = Number(lastPurchasePrice);
    if (Number.isNaN(purchaseNum) || purchaseNum < 0 || !Number.isInteger(purchaseNum)) {
      setError('قیمت خرید به تومان باید عدد صحیح و غیرمنفی (بدون اعشار) باشد.');
      return;
    }

    const sellingNum = Number(sellingPrice);
    if (Number.isNaN(sellingNum) || sellingNum < 0 || !Number.isInteger(sellingNum)) {
      setError('قیمت فروش به تومان باید عدد صحیح و غیرمنفی (بدون اعشار) باشد.');
      return;
    }

    const marginNum = Number(profitMarginPct || 0);
    if (Number.isNaN(marginNum) || marginNum < 0 || marginNum > 100) {
      setError('درصد سود باید عددی بین ۰ تا ۱۰۰ درصد باشد.');
      return;
    }

    const payload = {
      name: name.trim(),
      sku: sku.trim(),
      category: Number(categoryId),
      shelf: Number(shelfId),
      last_purchase_price: String(purchaseNum),
      profit_margin_pct: String(marginNum),
      selling_price: String(sellingNum),
      min_stock_alert: Number(minStockAlert || 0),
    };

    if (!isEdit) {
      payload.initial_stock = Number(initialStock || 0);
    }

    setSubmitting(true);
    try {
      if (isEdit) {
        await catalogApi.updateProduct(product.id, payload);
        onSaved('کالا با موفقیت ویرایش شد.');
      } else {
        await catalogApi.createProduct(payload);
        onSaved('کالای جدید با موفقیت ثبت شد.');
      }
      onClose();
    } catch (err) {
      setError(extractApiError(err, 'خطا در ذخیره اطلاعات کالا.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="w-full max-w-2xl bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900">
            {isEdit ? 'ویرایش کالا' : 'ثبت کالای جدید'}
          </h3>
          <button
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                نام کالا <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="مثلاً لپ‌تاپ لنوو"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                کد کالا (SKU - فقط حروف انگلیسی و اعداد) <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={sku}
                onChange={(e) => handleSkuChange(e.target.value)}
                className={`w-full px-3 py-2 border rounded-lg text-sm font-mono focus:outline-none focus:ring-2 ${
                  skuError
                    ? 'border-rose-400 focus:ring-rose-500'
                    : 'border-slate-300 focus:ring-blue-500'
                }`}
                placeholder="LAP-1001"
                dir="ltr"
              />
              {skuError && <p className="text-xs text-rose-600 mt-1">{skuError}</p>}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                دسته‌بندی <span className="text-rose-500">*</span>
              </label>
              <select
                required
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">انتخاب دسته‌بندی...</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              {selectedCategory && (
                <p className="text-xs text-blue-600 mt-1">
                  مالیات مؤثر دسته: {formatFaNumber(selectedCategory.effective_tax_rate)}٪
                  {selectedCategory.is_tax_inherited ? ' (ارث‌بری‌شده)' : ''}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  انبار <span className="text-rose-500">*</span>
                </label>
                <select
                  required
                  value={warehouseId}
                  onChange={(e) => setWarehouseId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">انتخاب...</option>
                  {warehouses
                    .filter((w) => w.is_active || String(w.id) === warehouseId)
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  قفسه ثابت <span className="text-rose-500">*</span>
                </label>
                <select
                  required
                  value={shelfId}
                  onChange={(e) => setShelfId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">انتخاب...</option>
                  {shelves.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Pricing Section with Mode Toggle */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">روش تعیین قیمت فروش:</span>
              <div className="inline-flex rounded-lg bg-slate-200/80 p-1">
                <button
                  type="button"
                  onClick={() => setPricingMode('margin')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    pricingMode === 'margin'
                      ? 'bg-white text-blue-600 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  محاسبه با درصد سود
                </button>
                <button
                  type="button"
                  onClick={() => setPricingMode('price')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    pricingMode === 'price'
                      ? 'bg-white text-blue-600 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  تعیین مستقیم قیمت فروش
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  آخرین قیمت خرید (تومان) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  required
                  value={lastPurchasePrice}
                  onChange={(e) => setLastPurchasePrice(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  dir="ltr"
                />
                {lastPurchasePrice !== '' && (
                  <p className="text-xs text-slate-500 mt-1">{formatToman(lastPurchasePrice)}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  درصد سود (۰ تا ۱۰۰٪)
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  max="100"
                  disabled={pricingMode !== 'margin'}
                  value={profitMarginPct}
                  onChange={(e) => setProfitMarginPct(e.target.value)}
                  className={`w-full px-3 py-2 border rounded-lg text-sm focus:outline-none ${
                    pricingMode === 'margin'
                      ? 'bg-white border-slate-300 focus:ring-2 focus:ring-blue-500'
                      : 'bg-slate-100 border-slate-200 text-slate-500 cursor-not-allowed'
                  }`}
                  dir="ltr"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  قیمت فروش (تومان) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  required
                  disabled={pricingMode !== 'price'}
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(e.target.value)}
                  className={`w-full px-3 py-2 border rounded-lg text-sm focus:outline-none ${
                    pricingMode === 'price'
                      ? 'bg-white border-slate-300 focus:ring-2 focus:ring-blue-500'
                      : 'bg-slate-100 border-slate-200 text-slate-500 cursor-not-allowed'
                  }`}
                  dir="ltr"
                />
                {sellingPrice !== '' && (
                  <p className="text-xs text-slate-500 mt-1">{formatToman(sellingPrice)}</p>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                حداقل موجودی هشدار
              </label>
              <input
                type="number"
                step="1"
                min="0"
                value={minStockAlert}
                onChange={(e) => setMinStockAlert(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                dir="ltr"
              />
            </div>

            {!isEdit && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  موجودی اول دوره
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={initialStock}
                  onChange={(e) => setInitialStock(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  dir="ltr"
                />
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors"
            >
              {submitting ? 'در حال ذخیره...' : isEdit ? 'ذخیره تغییرات' : 'ثبت کالا'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

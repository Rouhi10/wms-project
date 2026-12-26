import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Plus, Pencil, Trash2, RotateCcw, AlertTriangle, History } from 'lucide-react';
import { catalogApi } from '../services/catalogApi';
import { extractApiError, formatFaNumber, formatToman } from '../utils/formatters';
import ProductModal from '../components/ProductModal';
import ConfirmDeleteModal from '../components/ConfirmDeleteModal';
import LoadingSpinner from '../components/LoadingSpinner';
import { useNotification } from '../context/NotificationContext';

export default function ProductsPage() {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [shelves, setShelves] = useState([]);
  const [categories, setCategories] = useState([]);

  const [search, setSearch] = useState('');
  const [warehouseFilter, setWarehouseFilter] = useState('');
  const [shelfFilter, setShelfFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [includeInactive, setIncludeInactive] = useState(false);
  const [sortField, setSortField] = useState('name');
  const [sortDir, setSortDir] = useState('asc');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [deleteProductTarget, setDeleteProductTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [loading, setLoading] = useState(true);
  const notify = useNotification();

  const showMessage = (message, type = 'success') => {
    if (type === 'error') notify.error(message);
    else if (type === 'warning') notify.warning(message);
    else if (type === 'info') notify.info(message);
    else notify.success(message);
  };

  const loadMetadata = async () => {
    try {
      const [whData, catData, shData] = await Promise.all([
        catalogApi.getWarehouses(true),
        catalogApi.getCategories(),
        catalogApi.getShelves(),
      ]);
      setWarehouses(whData);
      setCategories(catData);
      setShelves(shData);
    } catch (err) {
      showMessage(extractApiError(err, 'خطا در بارگذاری اطلاعات پایه'), 'error');
    }
  };

  const loadProducts = async () => {
    setLoading(true);
    try {
      const data = await catalogApi.getProducts({
        search: search.trim(),
        warehouse: warehouseFilter,
        shelf: shelfFilter,
        category: categoryFilter,
        include_inactive: includeInactive ? 'true' : undefined,
      });
      setProducts(data);
    } catch (err) {
      showMessage(extractApiError(err, 'خطا در دریافت لیست کالاها'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMetadata();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadProducts();
    }, 250);
    return () => clearTimeout(timer);
  }, [search, warehouseFilter, shelfFilter, categoryFilter, includeInactive]);

  const handleConfirmDelete = async () => {
    if (!deleteProductTarget) return;
    setDeleting(true);
    try {
      await catalogApi.deleteProduct(deleteProductTarget.id);
      showMessage(`کالای «${deleteProductTarget.name}» حذف (غیرفعال) شد.`);
      setDeleteProductTarget(null);
      loadProducts();
    } catch (err) {
      showMessage(extractApiError(err, 'خطا در حذف کالا'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleActivate = async (product) => {
    try {
      await catalogApi.updateProduct(product.id, { is_active: true });
      showMessage(`کالای «${product.name}» دوباره فعال شد.`);
      loadProducts();
    } catch (err) {
      showMessage(extractApiError(err, 'خطا در فعال‌سازی کالا'), 'error');
    }
  };

  const filteredShelves = warehouseFilter
    ? shelves.filter((s) => String(s.warehouse) === warehouseFilter)
    : shelves;

  const handleSort = (field) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const sortedProducts = useMemo(() => {
    const numericFields = new Set([
      'current_stock',
      'last_purchase_price',
      'selling_price',
    ]);
    return [...products].sort((a, b) => {
      const valA = a[sortField] ?? '';
      const valB = b[sortField] ?? '';
      let cmp = 0;
      if (numericFields.has(sortField)) {
        cmp = Number(valA) - Number(valB);
      } else {
        cmp = String(valA).localeCompare(String(valB), 'fa');
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [products, sortField, sortDir]);

  const SortHeader = ({ field, label }) => {
    const isActive = sortField === field;
    return (
      <button
        type="button"
        onClick={() => handleSort(field)}
        className="inline-flex items-center gap-1.5 font-semibold text-slate-600 hover:text-slate-900 select-none"
      >
        <span>{label}</span>
        <span className="inline-flex flex-col leading-none gap-0.5">
          <svg
            viewBox="0 0 10 6"
            className={`w-2 h-1.5 ${
              isActive && sortDir === 'asc' ? 'text-blue-600' : 'text-slate-300'
            }`}
            fill="currentColor"
          >
            <path d="M5 0L10 6H0L5 0Z" />
          </svg>
          <svg
            viewBox="0 0 10 6"
            className={`w-2 h-1.5 ${
              isActive && sortDir === 'desc' ? 'text-blue-600' : 'text-slate-300'
            }`}
            fill="currentColor"
          >
            <path d="M5 6L0 0H10L5 6Z" />
          </svg>
        </span>
      </button>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-slate-500">
          مدیریت کالاها، قیمت‌گذاری، قفسه ثابت و هشدار موجودی
        </p>
        <button
          onClick={() => {
            setEditingProduct(null);
            setModalOpen(true);
          }}
          className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-xl transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>کالای جدید</span>
        </button>
      </div>

      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
        <div className="md:col-span-4 relative">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجو بر اساس نام یا کد کالا (SKU)..."
            className="w-full pr-9 pl-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="md:col-span-2">
          <select
            value={warehouseFilter}
            onChange={(e) => {
              setWarehouseFilter(e.target.value);
              setShelfFilter('');
            }}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
          >
            <option value="">همه انبارها</option>
            {warehouses
              .filter((w) => w.is_active)
              .map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <select
            value={shelfFilter}
            onChange={(e) => setShelfFilter(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
          >
            <option value="">همه قفسه‌ها</option>
            {filteredShelves.map((s) => (
              <option key={s.id} value={s.id}>
                {s.warehouse_name} / {s.code}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
          >
            <option value="">همه دسته‌بندی‌ها</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <label className="md:col-span-2 flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={includeInactive}
            onChange={(e) => setIncludeInactive(e.target.checked)}
            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
          <span>نمایش کالاهای غیرفعال</span>
        </label>
      </div>

      {/* Products Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-right">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
              <tr>
                <th className="py-3.5 px-4">
                  <SortHeader field="sku" label="کد کالا (SKU)" />
                </th>
                <th className="py-3.5 px-4">
                  <SortHeader field="name" label="نام کالا" />
                </th>
                <th className="py-3.5 px-4">
                  <SortHeader field="category_name" label="دسته‌بندی و قفسه ثابت" />
                </th>
                <th className="py-3.5 px-4">
                  <SortHeader field="current_stock" label="موجودی فعلی" />
                </th>
                <th className="py-3.5 px-4">
                  <SortHeader field="last_purchase_price" label="آخرین قیمت خرید" />
                </th>
                <th className="py-3.5 px-4">
                  <SortHeader field="selling_price" label="قیمت فروش" />
                </th>
                <th className="py-3.5 px-4 font-semibold text-center">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan="7" className="p-0">
                    <LoadingSpinner variant="section" label="در حال دریافت کالاها..." />
                  </td>
                </tr>
              ) : sortedProducts.length === 0 ? (
                <tr>
                  <td colSpan="7" className="py-10 text-center text-slate-400">
                    کالایی با این مشخصات یافت نشد.
                  </td>
                </tr>
              ) : (
                sortedProducts.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-700" dir="ltr">
                      {p.sku}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-slate-900">{p.name}</span>
                        {!p.is_active && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] bg-rose-50 text-rose-700">
                            غیرفعال
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="text-slate-800">{p.category_name}</div>
                      <div className="text-xs text-slate-500">
                        {p.warehouse_name} — قفسه {p.shelf_code}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      {p.is_below_alert_limit ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>{formatFaNumber(p.current_stock)} عدد (کمبود)</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700">
                          {formatFaNumber(p.current_stock)} عدد
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700">
                      {formatToman(p.last_purchase_price)}
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-slate-900">
                      {formatToman(p.selling_price)}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          onClick={() => navigate(`/reports?tab=cardex&product=${p.id}`)}
                          className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                          title="کاردکس کالا"
                        >
                          <History className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => {
                            setEditingProduct(p);
                            setModalOpen(true);
                          }}
                          className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                          title="ویرایش"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        {p.is_active ? (
                          <button
                            onClick={() => setDeleteProductTarget(p)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                            title="حذف کالا"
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

      <ProductModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        product={editingProduct}
        warehouses={warehouses}
        categories={categories}
        onSaved={(msg) => {
          showMessage(msg);
          loadProducts();
        }}
      />

      <ConfirmDeleteModal
        isOpen={Boolean(deleteProductTarget)}
        onClose={() => setDeleteProductTarget(null)}
        onConfirm={handleConfirmDelete}
        loading={deleting}
        title="حذف کالا"
        itemName={deleteProductTarget?.name || ''}
        description="با حذف این کالا، برای حفظ سوابق فاکتورها به صورت غیرفعال درمی‌آید و از فهرست کالاهای فعال پنهان می‌شود. در صورت نیاز می‌توانید بعداً با فعال کردن گزینه «نمایش کالاهای غیرفعال» آن را بازیابی کنید."
      />
    </div>
  );
}

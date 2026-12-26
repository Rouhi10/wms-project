import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Plus, Pencil, Trash2, RotateCcw, AlertTriangle, History } from 'lucide-react';
import { catalogApi } from '../services/catalogApi';
import { extractApiError, formatFaNumber, formatToman } from '../utils/formatters';
import ProductModal from '../components/ProductModal';
import ConfirmDeleteModal from '../components/ConfirmDeleteModal';
import DataTable from '../components/DataTable';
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

  const columns = useMemo(
    () => [
      {
        key: 'sku',
        label: 'کد کالا (SKU)',
        sortable: true,
        className: 'font-mono text-xs text-slate-700',
        render: (p) => <span dir="ltr">{p.sku}</span>,
      },
      {
        key: 'name',
        label: 'نام کالا',
        sortable: true,
        render: (p) => (
          <div className="flex items-center gap-2">
            <span className="font-medium text-slate-900">{p.name}</span>
            {!p.is_active && (
              <span className="px-2 py-0.5 rounded-full text-[11px] bg-rose-50 text-rose-700">
                غیرفعال
              </span>
            )}
          </div>
        ),
      },
      {
        key: 'category_name',
        label: 'دسته‌بندی و قفسه ثابت',
        sortable: true,
        render: (p) => (
          <>
            <div className="text-slate-800">{p.category_name}</div>
            <div className="text-xs text-slate-500">
              {p.warehouse_name} — قفسه {p.shelf_code}
            </div>
          </>
        ),
      },
      {
        key: 'current_stock',
        label: 'موجودی فعلی',
        sortable: true,
        render: (p) =>
          p.is_below_alert_limit ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>{formatFaNumber(p.current_stock)} عدد (کمبود)</span>
            </span>
          ) : (
            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700">
              {formatFaNumber(p.current_stock)} عدد
            </span>
          ),
      },
      {
        key: 'last_purchase_price',
        label: 'آخرین قیمت خرید',
        sortable: true,
        className: 'text-slate-700 whitespace-nowrap',
        render: (p) => formatToman(p.last_purchase_price),
      },
      {
        key: 'selling_price',
        label: 'قیمت فروش',
        sortable: true,
        className: 'font-semibold text-slate-900 whitespace-nowrap',
        render: (p) => formatToman(p.selling_price),
      },
      {
        key: 'actions',
        label: 'عملیات',
        align: 'center',
        render: (p) => (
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
        ),
      },
    ],
    [navigate]
  );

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
      <DataTable
        columns={columns}
        data={sortedProducts}
        loading={loading}
        loadingLabel="در حال دریافت کالاها..."
        emptyMessage="کالایی با این مشخصات یافت نشد."
        sortField={sortField}
        sortDir={sortDir}
        onSort={handleSort}
      />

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

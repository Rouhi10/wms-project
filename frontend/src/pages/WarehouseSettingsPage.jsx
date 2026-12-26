import { useEffect, useState } from 'react';
import {
  Warehouse as WarehouseIcon,
  Layers,
  Plus,
  Trash2,
  RotateCcw,
  FolderTree,
  Pencil,
  Check,
  X,
  ChevronDown,
  ChevronLeft,
  MapPin,
} from 'lucide-react';
import { catalogApi } from '../services/catalogApi';
import { extractApiError, formatFaNumber } from '../utils/formatters';
import { validateAsciiCode, validateEntityName } from '../utils/validators';
import ConfirmDeleteModal from '../components/ConfirmDeleteModal';
import LoadingSpinner from '../components/LoadingSpinner';
import { useNotification } from '../context/NotificationContext';

export default function WarehouseSettingsPage() {
  const [activeTab, setActiveTab] = useState('warehouses');
  const notify = useNotification();

  // Warehouses & Shelves state
  const [warehouses, setWarehouses] = useState([]);
  const [includeInactiveWh, setIncludeInactiveWh] = useState(false);
  const [selectedWarehouse, setSelectedWarehouse] = useState(null);
  const [shelves, setShelves] = useState([]);
  const [loadingWarehouses, setLoadingWarehouses] = useState(true);
  const [loadingShelves, setLoadingShelves] = useState(false);

  const [showWhForm, setShowWhForm] = useState(false);
  const [editingWh, setEditingWh] = useState(null);
  const [whName, setWhName] = useState('');
  const [whAddress, setWhAddress] = useState('');

  const [shelfCode, setShelfCode] = useState('');
  const [editingShelfId, setEditingShelfId] = useState(null);
  const [editingShelfCode, setEditingShelfCode] = useState('');

  // Shared Delete Modal state
  const [deleteTarget, setDeleteTarget] = useState(null); // { type: 'warehouse' | 'shelf', item }
  const [deleting, setDeleting] = useState(false);

  // Categories state
  const [categories, setCategories] = useState([]);
  const [categoriesLoaded, setCategoriesLoaded] = useState(false);
  const [loadingCategories, setLoadingCategories] = useState(false);
  const [collapsedIds, setCollapsedIds] = useState(new Set());
  const [showCatForm, setShowCatForm] = useState(false);
  const [editingCat, setEditingCat] = useState(null);
  const [catName, setCatName] = useState('');
  const [catParent, setCatParent] = useState('');
  const [catTaxRate, setCatTaxRate] = useState('');
  const [catError, setCatError] = useState('');

  const showMessage = (message, type = 'success') => {
    if (type === 'error') notify.error(message);
    else if (type === 'warning') notify.warning(message);
    else if (type === 'info') notify.info(message);
    else notify.success(message);
  };

  const loadWarehouses = async (showInactive = includeInactiveWh) => {
    setLoadingWarehouses(true);
    try {
      const data = await catalogApi.getWarehouses(showInactive);
      setWarehouses(data);
      if (selectedWarehouse) {
        const updated = data.find((w) => w.id === selectedWarehouse.id);
        setSelectedWarehouse(updated || data[0] || null);
      } else if (data.length > 0) {
        setSelectedWarehouse(data[0]);
      }
    } catch (err) {
      showMessage(extractApiError(err, 'خطا در دریافت لیست انبارها'), 'error');
    } finally {
      setLoadingWarehouses(false);
    }
  };

  const loadShelves = async (warehouseId) => {
    if (!warehouseId) {
      setShelves([]);
      return;
    }
    setLoadingShelves(true);
    try {
      const data = await catalogApi.getShelves(warehouseId);
      setShelves(data);
    } catch (err) {
      showMessage(extractApiError(err, 'خطا در دریافت قفسه‌ها'), 'error');
    } finally {
      setLoadingShelves(false);
    }
  };

  const loadCategories = async () => {
    setLoadingCategories(true);
    try {
      const data = await catalogApi.getCategories();
      setCategories(data);
      setCategoriesLoaded(true);
    } catch (err) {
      showMessage(extractApiError(err, 'خطا در دریافت دسته‌بندی‌ها'), 'error');
    } finally {
      setLoadingCategories(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'warehouses') {
      loadWarehouses(includeInactiveWh);
    }
  }, [activeTab, includeInactiveWh]);

  useEffect(() => {
    if (activeTab === 'warehouses') {
      loadShelves(selectedWarehouse?.id);
    }
  }, [activeTab, selectedWarehouse?.id]);

  useEffect(() => {
    if (activeTab === 'categories' && !categoriesLoaded) {
      loadCategories();
    }
  }, [activeTab, categoriesLoaded]);

  // Handlers: Warehouse
  const openNewWarehouseForm = () => {
    setEditingWh(null);
    setWhName('');
    setWhAddress('');
    setShowWhForm(true);
  };

  const openEditWarehouseForm = (wh) => {
    setEditingWh(wh);
    setWhName(wh.name || '');
    setWhAddress(wh.address || '');
    setShowWhForm(true);
  };

  const handleSaveWarehouse = async (e) => {
    e.preventDefault();
    const whErr = validateEntityName(whName, 'نام انبار');
    if (whErr) {
      showMessage(whErr, 'error');
      return;
    }
    try {
      if (editingWh) {
        const updated = await catalogApi.updateWarehouse(editingWh.id, {
          name: whName.trim(),
          address: whAddress.trim(),
        });
        setShowWhForm(false);
        setEditingWh(null);
        await loadWarehouses(includeInactiveWh);
        if (selectedWarehouse?.id === updated.id) {
          setSelectedWarehouse(updated);
        }
        showMessage('اطلاعات انبار با موفقیت ویرایش شد.');
      } else {
        const created = await catalogApi.createWarehouse({
          name: whName.trim(),
          address: whAddress.trim(),
        });
        setWhName('');
        setWhAddress('');
        setShowWhForm(false);
        await loadWarehouses(includeInactiveWh);
        setSelectedWarehouse(created);
        showMessage('انبار جدید با موفقیت ثبت شد.');
      }
    } catch (err) {
      showMessage(extractApiError(err, 'خطا در ذخیره اطلاعات انبار'), 'error');
    }
  };

  const handleActivateWarehouse = async (wh) => {
    try {
      await catalogApi.updateWarehouse(wh.id, { is_active: true });
      await loadWarehouses(includeInactiveWh);
      showMessage(`انبار «${wh.name}» دوباره فعال شد.`);
    } catch (err) {
      showMessage(extractApiError(err, 'خطا در فعال‌سازی انبار'), 'error');
    }
  };

  // Handlers: Shelf
  const handleCreateShelf = async (e) => {
    e.preventDefault();
    if (!selectedWarehouse) return;
    const codeErr = validateAsciiCode(shelfCode, 'کد قفسه');
    if (codeErr) {
      showMessage(codeErr, 'error');
      return;
    }
    try {
      await catalogApi.createShelf({
        warehouse: selectedWarehouse.id,
        code: shelfCode.trim(),
      });
      setShelfCode('');
      await loadShelves(selectedWarehouse.id);
      showMessage('قفسه جدید با موفقیت افزوده شد.');
    } catch (err) {
      showMessage(extractApiError(err, 'خطا در ثبت قفسه'), 'error');
    }
  };

  const handleSaveShelfEdit = async (shelfId) => {
    const codeErr = validateAsciiCode(editingShelfCode, 'کد قفسه');
    if (codeErr) {
      showMessage(codeErr, 'error');
      return;
    }
    try {
      await catalogApi.updateShelf(shelfId, { code: editingShelfCode.trim() });
      setEditingShelfId(null);
      await loadShelves(selectedWarehouse.id);
      showMessage('کد قفسه ویرایش شد.');
    } catch (err) {
      showMessage(extractApiError(err, 'خطا در ویرایش قفسه'), 'error');
    }
  };

  // Handler: Confirm Delete (Warehouse or Shelf)
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.type === 'warehouse') {
        await catalogApi.deleteWarehouse(deleteTarget.item.id);
        await loadWarehouses(includeInactiveWh);
        showMessage(`انبار «${deleteTarget.item.name}» حذف (غیرفعال) شد.`);
      } else if (deleteTarget.type === 'shelf') {
        await catalogApi.deleteShelf(deleteTarget.item.id);
        await loadShelves(selectedWarehouse.id);
        showMessage(`قفسه «${deleteTarget.item.code}» حذف شد.`);
      }
      setDeleteTarget(null);
    } catch (err) {
      showMessage(extractApiError(err, 'خطا در انجام عملیات حذف'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  // Handlers: Category
  const openNewCategoryForm = () => {
    setEditingCat(null);
    setCatName('');
    setCatParent('');
    setCatTaxRate('');
    setCatError('');
    setShowCatForm(true);
  };

  const openEditCategoryForm = (cat) => {
    setEditingCat(cat);
    setCatName(cat.name);
    setCatParent(cat.parent ? String(cat.parent) : '');
    setCatTaxRate(
      cat.tax_rate !== null && cat.tax_rate !== undefined
        ? String(Number(cat.tax_rate))
        : ''
    );
    setCatError('');
    setShowCatForm(true);
  };

  const handleSaveCategory = async (e) => {
    e.preventDefault();
    setCatError('');

    const catNameErr = validateEntityName(catName, 'نام دسته‌بندی');
    if (catNameErr) {
      setCatError(catNameErr);
      return;
    }

    if (catTaxRate !== '') {
      const parsedTax = Number(catTaxRate);
      if (Number.isNaN(parsedTax) || parsedTax < 0 || parsedTax > 100) {
        setCatError('نرخ مالیات باید عددی بین ۰ تا ۱۰۰ درصد باشد.');
        return;
      }
    }

    const payload = {
      name: catName.trim(),
      parent: catParent ? Number(catParent) : null,
      tax_rate: catTaxRate !== '' ? catTaxRate : null,
    };
    try {
      if (editingCat) {
        await catalogApi.updateCategory(editingCat.id, payload);
        showMessage('دسته‌بندی با موفقیت ویرایش شد.');
      } else {
        await catalogApi.createCategory(payload);
        showMessage('دسته‌بندی جدید با موفقیت ثبت شد.');
      }
      setEditingCat(null);
      setShowCatForm(false);
      await loadCategories();
    } catch (err) {
      setCatError(extractApiError(err, 'خطا در ذخیره دسته‌بندی'));
    }
  };

  const toggleExpand = (catId) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(catId)) {
        next.delete(catId);
      } else {
        next.add(catId);
      }
      return next;
    });
  };

  // Recursive Category Node Renderer
  const renderCategoryNode = (cat, depth = 0) => {
    const children = categories.filter((c) => (c.parent || null) === cat.id);
    const hasChildren = children.length > 0;
    const isCollapsed = collapsedIds.has(cat.id);
    const isEditingThis = editingCat?.id === cat.id;

    return (
      <div key={cat.id}>
        <div
          className={`flex items-center justify-between py-3 px-4 border-b border-slate-100 transition-colors ${
            isEditingThis
              ? 'bg-blue-50/90 border-r-4 border-r-blue-600'
              : depth === 0
              ? 'bg-slate-50/70 hover:bg-slate-100/70'
              : 'hover:bg-slate-50'
          }`}
          style={{ paddingRight: `${depth * 28 + 16}px` }}
        >
          <div className="flex items-center gap-2">
            {hasChildren ? (
              <button
                type="button"
                onClick={() => toggleExpand(cat.id)}
                className="p-1 text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 rounded transition-colors"
                title={isCollapsed ? 'باز کردن زیردسته‌ها' : 'جمع کردن زیردسته‌ها'}
              >
                {isCollapsed ? (
                  <ChevronLeft className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>
            ) : (
              <span className="w-6" />
            )}
            <FolderTree className={`w-4 h-4 ${depth === 0 ? 'text-blue-600' : 'text-slate-400'}`} />
            <span className={`text-sm ${depth === 0 ? 'font-bold text-slate-900' : 'font-medium text-slate-800'}`}>
              {cat.name}
            </span>
            {isEditingThis && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-blue-600 text-white">
                در حال ویرایش
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            {cat.is_tax_inherited ? (
              <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
                {formatFaNumber(cat.effective_tax_rate)}٪ (ارث‌بری‌شده)
              </span>
            ) : cat.tax_rate !== null ? (
              <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200">
                {formatFaNumber(cat.effective_tax_rate)}٪ (صریح)
              </span>
            ) : (
              <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-600">
                ۰٪ (پیش‌فرض)
              </span>
            )}
            <button
              onClick={() => openEditCategoryForm(cat)}
              className={`p-1.5 rounded-lg transition-colors ${
                isEditingThis
                  ? 'text-blue-700 bg-blue-100'
                  : 'text-slate-500 hover:text-blue-600 hover:bg-blue-50'
              }`}
              title="ویرایش"
            >
              <Pencil className="w-4 h-4" />
            </button>
          </div>
        </div>

        {hasChildren && !isCollapsed && (
          <div>{children.map((child) => renderCategoryNode(child, depth + 1))}</div>
        )}
      </div>
    );
  };

  const rootCategories = categories.filter((c) => !c.parent);

  return (
    <div className="space-y-6">
      <p className="text-sm text-slate-500">
        مدیریت انبارها، قفسه‌های نگهداری و ساختار دسته‌بندی کالاها
      </p>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200">
        <button
          onClick={() => setActiveTab('warehouses')}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'warehouses'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          <WarehouseIcon className="w-4 h-4" />
          <span>انبارها و قفسه‌ها</span>
        </button>
        <button
          onClick={() => setActiveTab('categories')}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'categories'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          <FolderTree className="w-4 h-4" />
          <span>دسته‌بندی‌ها و مالیات</span>
        </button>
      </div>

      {/* Tab 1: Warehouses & Shelves */}
      {activeTab === 'warehouses' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Master: Warehouses List */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-bold text-slate-900">فهرست انبارها</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {formatFaNumber(warehouses.length)} انبار ثبت‌شده
                </p>
              </div>
              <button
                onClick={openNewWarehouseForm}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-lg transition-colors shadow-sm"
              >
                <Plus className="w-4 h-4" />
                <span>انبار جدید</span>
              </button>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeInactiveWh}
                onChange={(e) => setIncludeInactiveWh(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>نمایش انبارهای غیرفعال</span>
            </label>

            {showWhForm && (
              <form
                onSubmit={handleSaveWarehouse}
                className="p-4 bg-blue-50/50 border border-blue-200 rounded-xl space-y-3"
              >
                <div className="text-xs font-semibold text-blue-700">
                  {editingWh ? `ویرایش انبار «${editingWh.name}»` : 'ثبت انبار جدید'}
                </div>
                <input
                  type="text"
                  required
                  value={whName}
                  onChange={(e) => setWhName(e.target.value)}
                  placeholder="نام انبار (مثلاً انبار مرکزی)"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <input
                  type="text"
                  value={whAddress}
                  onChange={(e) => setWhAddress(e.target.value)}
                  placeholder="آدرس (اختیاری)"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowWhForm(false);
                      setEditingWh(null);
                    }}
                    className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-200 rounded-lg"
                  >
                    انصراف
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 text-xs bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700"
                  >
                    {editingWh ? 'ذخیره تغییرات' : 'ثبت انبار'}
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-2.5">
              {loadingWarehouses ? (
                <LoadingSpinner variant="section" label="در حال دریافت انبارها..." />
              ) : warehouses.length === 0 ? (
                <div className="text-sm text-slate-400 py-10 text-center border border-dashed border-slate-200 rounded-xl">
                  هیچ انباری ثبت نشده است.
                </div>
              ) : (
                warehouses.map((wh) => {
                  const isSelected = selectedWarehouse?.id === wh.id;
                  const isEditingThis = editingWh?.id === wh.id;
                  return (
                    <div
                      key={wh.id}
                      onClick={() => setSelectedWarehouse(wh)}
                      className={`p-3.5 rounded-xl border cursor-pointer flex items-center justify-between gap-3 transition-all ${
                        isSelected
                          ? 'bg-blue-50/70 border-blue-300 shadow-sm ring-1 ring-blue-200'
                          : wh.is_active
                          ? 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/70'
                          : 'bg-slate-50 border-slate-200 opacity-80'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <WarehouseIcon
                          className={`w-4 h-4 mt-1 shrink-0 ${
                            isSelected
                              ? 'text-blue-600'
                              : wh.is_active
                              ? 'text-slate-500'
                              : 'text-slate-400'
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-sm text-slate-900 truncate">
                              {wh.name}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                                wh.is_active
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-rose-50 text-rose-700 border border-rose-200'
                              }`}
                            >
                              {wh.is_active ? 'فعال' : 'غیرفعال'}
                            </span>
                            {isEditingThis && (
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-blue-600 text-white">
                                در حال ویرایش
                              </span>
                            )}
                          </div>
                          {wh.address ? (
                            <p className="text-xs text-slate-500 mt-1 flex items-center gap-1 truncate">
                              <MapPin className="w-3 h-3 shrink-0 text-slate-400" />
                              <span className="truncate">{wh.address}</span>
                            </p>
                          ) : (
                            <p className="text-xs text-slate-400 mt-1">بدون آدرس</p>
                          )}
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          onClick={() => openEditWarehouseForm(wh)}
                          className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-100/70 rounded-lg transition-colors"
                          title="ویرایش انبار"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        {wh.is_active ? (
                          <button
                            onClick={() =>
                              setDeleteTarget({ type: 'warehouse', item: wh })
                            }
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                            title="حذف انبار"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        ) : (
                          <button
                            onClick={() => handleActivateWarehouse(wh)}
                            className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors"
                            title="فعال‌سازی انبار"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>فعال‌سازی</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Detail: Shelves for Selected Warehouse */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            {selectedWarehouse ? (
              <>
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <Layers className="w-5 h-5 text-blue-600" />
                    <h3 className="font-semibold text-slate-800">
                      قفسه‌های {selectedWarehouse.name}
                    </h3>
                  </div>
                  <span className="text-xs text-slate-500">
                    {formatFaNumber(shelves.length)} قفسه
                  </span>
                </div>

                {selectedWarehouse.is_active ? (
                  <form onSubmit={handleCreateShelf} className="flex gap-2">
                    <input
                      type="text"
                      required
                      value={shelfCode}
                      onChange={(e) => setShelfCode(e.target.value)}
                      placeholder="کد قفسه جدید (مثلاً A-01)"
                      className="flex-1 px-3.5 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      dir="ltr"
                    />
                    <button
                      type="submit"
                      className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                      <span>افزودن قفسه</span>
                    </button>
                  </form>
                ) : (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-700">
                    این انبار غیرفعال است و امکان افزودن قفسه جدید به آن وجود ندارد.
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  {loadingShelves ? (
                    <div className="col-span-2">
                      <LoadingSpinner variant="section" label="در حال دریافت قفسه‌ها..." />
                    </div>
                  ) : shelves.length === 0 ? (
                    <p className="col-span-2 text-sm text-slate-400 py-8 text-center">
                      قفسه‌ای برای این انبار ثبت نشده است.
                    </p>
                  ) : (
                    shelves.map((shelf) => (
                      <div
                        key={shelf.id}
                        className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-xl"
                      >
                        {editingShelfId === shelf.id ? (
                          <div className="flex items-center gap-2 w-full">
                            <input
                              type="text"
                              value={editingShelfCode}
                              onChange={(e) => setEditingShelfCode(e.target.value)}
                              className="flex-1 px-2.5 py-1 bg-white border border-slate-300 rounded text-sm"
                              dir="ltr"
                            />
                            <button
                              onClick={() => handleSaveShelfEdit(shelf.id)}
                              className="p-1 text-emerald-600 hover:bg-emerald-50 rounded"
                              title="ذخیره"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => setEditingShelfId(null)}
                              className="p-1 text-slate-400 hover:bg-slate-200 rounded"
                              title="انصراف"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <span className="font-mono font-semibold text-sm text-slate-800" dir="ltr">
                              {shelf.code}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => {
                                  setEditingShelfId(shelf.id);
                                  setEditingShelfCode(shelf.code);
                                }}
                                className="p-1 text-slate-400 hover:text-blue-600 rounded"
                                title="ویرایش کد قفسه"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() =>
                                  setDeleteTarget({ type: 'shelf', item: shelf })
                                }
                                className="p-1 text-slate-400 hover:text-rose-600 rounded"
                                title="حذف قفسه"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </>
            ) : (
              <p className="text-sm text-slate-400 py-12 text-center">
                یک انبار را از فهرست سمت راست انتخاب کنید.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Categories & Tax */}
      {activeTab === 'categories' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-slate-800">فهرست دسته‌بندی‌ها و نرخ مالیات</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                در صورت عدم ثبت نرخ مالیات برای زیردسته، نرخ مالیات دسته والد اعمال خواهد شد.
              </p>
            </div>
            <button
              onClick={openNewCategoryForm}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-lg transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>افزودن دسته‌بندی</span>
            </button>
          </div>

          {showCatForm && (
            <form
              onSubmit={handleSaveCategory}
              className="p-5 bg-blue-50/40 border-b border-blue-200 space-y-3"
            >
              {editingCat && (
                <div className="text-xs font-medium text-blue-700">
                  در حال ویرایش دسته‌بندی: «{editingCat.name}»
                </div>
              )}
              {catError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  {catError}
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    نام دسته‌بندی
                  </label>
                  <input
                    type="text"
                    required
                    value={catName}
                    onChange={(e) => setCatName(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
                    placeholder="مثلاً لپ‌تاپ"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    دسته والد (اختیاری)
                  </label>
                  <select
                    value={catParent}
                    onChange={(e) => setCatParent(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
                  >
                    <option value="">بدون والد (دسته اصلی)</option>
                    {categories
                      .filter((c) => !editingCat || c.id !== editingCat.id)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    نرخ مالیات (٪)
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="100"
                    value={catTaxRate}
                    onChange={(e) => {
                      setCatError('');
                      setCatTaxRate(e.target.value);
                    }}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
                    placeholder="۰ تا ۱۰۰ (اختیاری)"
                    dir="ltr"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg"
                  >
                    {editingCat ? 'ذخیره تغییرات' : 'ثبت دسته'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCatForm(false);
                      setEditingCat(null);
                      setCatError('');
                    }}
                    className="px-3 py-2 text-sm text-slate-600 hover:bg-slate-200 rounded-lg"
                  >
                    انصراف
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="p-4 bg-slate-50/50 space-y-3">
            {loadingCategories ? (
              <LoadingSpinner variant="section" label="در حال دریافت دسته‌بندی‌ها..." />
            ) : rootCategories.length === 0 ? (
              <p className="text-sm text-slate-400 py-10 text-center">
                هنوز دسته‌بندی‌ای ثبت نشده است.
              </p>
            ) : (
              rootCategories.map((rootCat) => (
                <div
                  key={rootCat.id}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm"
                >
                  {renderCategoryNode(rootCat, 0)}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      <ConfirmDeleteModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        loading={deleting}
        title={deleteTarget?.type === 'warehouse' ? 'حذف انبار' : 'حذف قفسه'}
        itemName={
          deleteTarget?.type === 'warehouse'
            ? deleteTarget?.item?.name
            : `قفسه ${deleteTarget?.item?.code || ''}`
        }
        description={
          deleteTarget?.type === 'warehouse'
            ? 'با حذف این انبار، برای حفظ سوابق فاکتورها به صورت غیرفعال درمی‌آید و از فهرست فعال‌ها پنهان می‌شود. در صورت نیاز می‌توانید بعداً آن را از بخش انبارهای غیرفعال بازیابی کنید.'
            : 'این قفسه به صورت کامل حذف خواهد شد. در صورتی که کالایی در این قفسه ثبت شده باشد، امکان حذف آن وجود نخواهد داشت.'
        }
      />
    </div>
  );
}

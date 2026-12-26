# انبار یار — سامانه یکپارچه مدیریت انبار و فاکتور (WMS)

**انبار یار** یک سامانه مدیریت انبار (Warehouse Management System) و صدور فاکتور برای یک اپراتور/ادمین واحد است.
شامل مدیریت انبارها و قفسه‌ها، دسته‌بندی‌ها و مالیات ارث‌بری‌شونده، کاتالوگ کالا، طرفین حساب، فاکتورهای خرید/فروش، مرجوعی، ابطال فاکتور، کاردکس موجودی، تاریخچه قیمت، تراز اشخاص، گزارش‌ها، لاگ ممیزی و چاپ دوگانه.

## پشته فناوری

| لایه | فناوری |
|------|--------|
| Backend | Python 3.11+ (محلی: 3.14), Django 5.2, Django REST Framework, `djangorestframework-simplejwt`, `django-cors-headers`, `jdatetime` |
| Database | PostgreSQL (محلی: 19) با `psycopg2-binary` و `CheckConstraint`های سطح دیتابیس |
| Frontend | React 18+, Vite, Tailwind CSS, Axios, React Router, Lucide Icons, `chart.js` / `react-chartjs-2`, `react-multi-date-picker`, فونت Vazirmatn (RTL) |
| Authentication | JWT بدون حالت با `SimpleJWT` (`access`: ۱۵ دقیقه در حافظه React، `refresh`: ۸ ساعت در `sessionStorage`) |
| Testing | `pytest` + `pytest-django` (۳۷ تست بک‌اند در فازهای ۰ تا ۵) |
| Methodology | Extreme Programming (XP) — برش‌های عمودی (Vertical Slices)، تست خودکار و PRهای کوچک |

## ساختار مخزن (مونو‌ریپو)

```text
wms-project/
├── backend/
│   ├── config/          # تنظیمات Django، URLها، health/me و تست فاز ۰
│   ├── apps/
│   │   ├── catalog/     # Warehouse, Shelf, Category, Product, StockMovement, PriceHistory
│   │   ├── parties/     # Party (SUPPLIER, PERSONAL, CORPORATE) و validators
│   │   ├── invoicing/   # Invoice, InvoiceItem, PricingTaxCalculator, date_utils, گزارش‌ها و مدیریت خطای 409
│   │   └── audit/       # AuditLog, AuditService و دستور seed_admin
│   ├── pytest.ini
│   └── requirements.txt
├── frontend/
│   └── src/
│       ├── api/         # کلاینت Axios و interceptor تمدید JWT
│       ├── context/     # AuthContext, NotificationContext
│       ├── services/    # catalogApi, partiesApi, invoicesApi, reportsApi
│       ├── components/  # AppShell, AnbarYarLogo, WarehouseBackground, DataTable, JalaliDatePicker, LoadingSpinner, NotificationContainer, ProductModal, PartyModal, SplitPrintModal, ConfirmDeleteModal
│       ├── pages/       # 9 صفحه اصلی (Login, Dashboard, WarehouseSettings, Products, Parties, Invoices, InvoiceBuilder, Returns, Reports)
│       └── utils/       # formatters (شمسی/تومان), validators
├── docs/                # SPEC.md, ARCH.md, UI_SPEC.md, TASKS.md
├── AGENTS.md            # قواعد معماری، تست و گیت
├── README.md
└── .gitignore
```

## قواعد کلیدی کسب‌وکار (غیرقابل مذاکره)

1. **سلسله‌مراتب فیزیکی:** هر انبار چندین قفسه دارد، اما هر کالا دقیقاً یک قفسه ثابت (`shelf_id`) دارد.
2. **حذف نرم و بازیابی:** انبار، کالا و طرف‌حساب هرگز حذف فیزیکی نمی‌شوند (`is_active=False`) و از فهرست غیرفعال‌ها قابل فعال‌سازی مجدد هستند. قفسه فقط در صورت خالی بودن حذف می‌شود (در غیر این صورت `409 Conflict`).
3. **موجودی اول دوره:** هنگام ساخت کالا با مقدار مثبت، حرکت `INITIAL` در `StockMovement` ثبت می‌شود.
4. **Stock Guard و قفل‌گذاری:** نهایی‌سازی فروش، مرجوعی خرید و ابطال خرید با موجودی منفی ممنوع است و با `order_by('id').select_for_update()` در `transaction.atomic()` محافظت و با **HTTP `409 Conflict`** رد می‌شود.
5. **چرخه فاکتور و قفل قیمت:** `DRAFT → FINAL → CANCELED`؛ حرکت موجودی فقط در `FINAL` و `CANCELED`؛ در فروش، قیمت واحد و `unit_cost_at_sale` و `tax_rate` قفل می‌شوند.
6. **مالیات و تخفیف:** ترتیب محاسبه با `Decimal` خالص (`ROUND_HALF_UP`): مبلغ ناخالص ردیف → تخفیف ردیف → سهم تخفیف سراسری → مالیات (ارث‌بری‌شونده از دسته والد) → مبلغ قابل پرداخت.
7. **برگشتی و ابطال:** مرجوعی فقط روی فاکتور `FINAL` فروش/خرید با سقف `quantity - returned_quantity` و نرخ‌های قفل‌شده مجاز است. ابطال فاکتوری که مرجوعی دارد ممنوع است (`409`).
8. **لاگ ممیزی صریح (`AuditLog`):** بدون سیگنال‌های Django؛ برای تمام عملیات‌های فاکتور (`INVOICE_CREATE`, `INVOICE_UPDATE`, `INVOICE_DELETE`, `INVOICE_FINALIZE`, `INVOICE_RETURN`, `INVOICE_CANCEL`) داخل همان `transaction.atomic()` ثبت می‌شود.

## وضعیت و شروع سریع

> وضعیت فعلی: **فازهای ۰ تا ۵ (شامل تکمیل داشبورد، جدول صفحه‌بندی‌شده، اعلان چندپیامی و تقویم شمسی) کامل و مرج شده‌اند** (`37 passed` در `pytest` و بیلد موفق Vite).

### ۱. راه‌اندازی Backend

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate          # ویندوز | macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env          # مقادیر اتصال PostgreSQL (wms_db) را تنظیم کنید
python manage.py migrate
python manage.py seed_admin     # ایجاد اپراتور پیش‌فرض: admin / admin1234
python manage.py runserver
```

### ۲. راه‌اندازی Frontend

```bash
cd frontend
npm install
npm run dev                     # اجرا روی http://localhost:5173
```

### ۳. اجرای تست و بیلد

```bash
# Backend tests
backend\.venv\Scripts\pytest.exe backend

# Frontend production build
cd frontend && npm run build
```

## استراتژی شاخه‌بندی

- `main` — همیشه پایدار و قابل انتشار.
- `develop` — خط اصلی توسعه؛ تمام برنچ‌های ویژگی و مستندات از آن جدا و از طریق Pull Request به آن مرج می‌شوند.
- `feature/phase<N>-<short-name>` یا `docs/<short-name>` — شاخه‌های کوتاه‌عمر که پس از merge در گیت‌هاب و لوکال حذف می‌شوند.

## مستندات

- [AGENTS.md](AGENTS.md) — قواعد معماری، اعتبارسنجی و گیت
- [docs/SPEC.md](docs/SPEC.md) — مشخصات عملکردی و قواعد دامنه
- [docs/ARCH.md](docs/ARCH.md) — معماری نرم‌افزار، مدل‌های داده، محدودیت‌های دیتابیس و قرارداد API
- [docs/UI_SPEC.md](docs/UI_SPEC.md) — راهنمای رابط کاربری RTL و ساختار ۹ صفحه و ۴ مودال
- [docs/TASKS.md](docs/TASKS.md) — نقشه راه و وضعیت تکمیل فازهای ۰ تا ۴

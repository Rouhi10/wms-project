# UI_SPEC.md — Frontend Layout, Pages & UX Blueprint

## 1. Design System & Shared Components
- **Language, Direction & Brand:** Brand name **«سامانه انبار یار»**, 100% Persian (Farsi), `dir="rtl"`, Vazirmatn font, Persian digits where appropriate, currency in Toman (`تومان`), Jalali (`persian`) dates in `Asia/Tehran`.
- **Palette (Tailwind CSS):** Light mode (`bg-slate-50`, white cards with `border-slate-200`, `rounded-xl`).
  - Primary: Blue (`#2563EB`)
  - Success / Final / Receivable: Emerald (`#10B981`)
  - Warning / Low Stock / Draft: Amber (`#F59E0B`)
  - Danger / Stock Guard Error / Canceled / Out-of-Stock / Payable: Rose (`#EF4444`)
- **App Shell (Pages 2–9):**
  - Fixed right-side RTL Sidebar with custom `AnbarYarLogo` SVG, zero-flicker persistent collapse toggle (`w-56` ↔ `w-20` in `localStorage`, square `44×44` active icon box when collapsed), and responsive RTL slide-in drawer on `< lg`.
  - Nav order & short labels: `داشبورد`, `کالا`, `فاکتور`, `مرجوعی`, `طرفین حساب`, `انبار و دسته‌بندی`, `گزارش و ممیزی`.
  - Sticky Top Header Bar with dynamic descriptive page title (`داشبورد مدیریتی`, `مدیریت کالاها`, `فاکتورها`, `صدور فاکتور جدید`, `جزئیات فاکتور`, `مدیریت مرجوعی‌ها`, `مدیریت طرفین حساب`, `انبارها و دسته‌بندی‌ها`, `گزارش‌ها و ممیزی`), sidebar toggle button, and profile dropdown (disabled «تنظیمات — به‌زودی» for future `/settings/profile` + «خروج»).
  - Viewport-locked shell (`h-screen overflow-hidden`) where only `.app-main` scrolls vertically with a slim modern RTL scrollbar (auto-resets to top on route change; unlocked in `@media print`).
  - Pages omit duplicate `<h2>` headings and start with a compact description + action buttons row.
- **Shared Utilities & Components:**
  - `NotificationContext` + `NotificationContainer`: Global stacked notifications at **top-left (`top-4 left-4`)**, max 5 concurrent, with `title`, `message`, `level` (`success`/`error`/`warning`/`info`), configurable `duration`, progress bar, pause-on-hover, and manual close (replaces legacy `Toast`).
  - `LoadingSpinner`: Unified brand-blue loading animation (`variant="page" | "section" | "inline"`).
  - `DataTable`: Reusable table with client-side pagination (**20 rows/page**), sticky desktop header (`lg:sticky lg:-top-6`) with no inner vertical scrollbar, built-in sorting support, and `LoadingSpinner`.
  - `JalaliDatePicker`: `react-multi-date-picker` wrapper (`persian` / `persian_fa`) displaying Jalali dates while emitting ISO `YYYY-MM-DD` strings to APIs.
  - `ConfirmDeleteModal`: Reusable confirmation dialog for warehouse/product/party deactivation, shelf deletion, draft deletion, and invoice cancellation.
  - `AnbarYarLogo` & `WarehouseBackground`: Brand SVG mark and animated isometric warehouse floor background on Login.
  - `utils/formatters.js`: `formatToman`, `formatFaNumber`, `formatFaDate` / `formatShortFaDate` (`calendar: 'persian'`, `timeZone: 'Asia/Tehran'`), `extractApiError`.
  - `utils/validators.js`: Client-side validators matching backend/DB rules (`toEnglishDigits`, `validatePhone`, `validateHumanName`, `validateEntityName`, `validateAsciiCode`).

## 2. Pages (9 Pages + 4 Modals)
1. **Login (`/login`):** Centered glassmorphic card over animated isometric `WarehouseBackground`, title «ورود به سامانه انبار یار», username + password (show/hide toggle on the right side), error banner. No signup link.
2. **Dashboard (`/`):** Quick action buttons (`فاکتور فروش جدید` -> `/invoices/new?doc_type=SALE`, `فاکتور خرید جدید` -> `/invoices/new?doc_type=PURCHASE`, `تعریف کالای جدید` -> `/products`) + 5 responsive rows:
   - *Row 1 (Primary KPIs):* Net Sales Today (+ Month), Gross Profit Month (+ Today), Active Inventory Value, Receivables & Payables.
   - *Row 2 (Action Needed Bar):* Clickable Out-of-Stock (`-> /reports?tab=balances&stock_status=out_of_stock`), Low-Stock (`-> /reports?tab=balances&stock_status=low_stock`), and Draft Invoices (`-> /invoices?status=DRAFT`).
   - *Row 3:* `react-chartjs-2` 30-day net sales & purchases line chart alongside Top 5 Selling Products table (clickable to Cardex).
   - *Row 4:* Low/Out-of-Stock Alerts table + 5 Recent Finalized Invoices table.
   - *Row 5:* Dead Stock (>60 days) table alongside Today's Sales by Payment Method (without subtracting returns).
3. **Warehouses & Categories (`/settings/warehouse` — «انبارها و دسته‌بندی‌ها»):** 2 tabs with per-section `LoadingSpinner` and lazy-loaded Categories tab:
   - *Warehouses & Shelves:* Master-detail 2-column layout with create/edit/delete/reactivate warehouses (toggle inactive) and create/edit/delete shelves.
   - *Categories & Tax:* Collapsible card-grouped tree per root category showing explicit/inherited/default tax badges (`0..100%`), highlighting the category currently being edited.
4. **Products Catalog (`/products`) + Modal 1 (`ProductModal`):** Live search (name/SKU), dropdown filters (warehouse, shelf, category), inactive toggle, `DataTable` (20/page, sticky header, sortable columns, default: `name` asc), stock alert badges, row actions (Cardex shortcut -> `/reports?tab=cardex&product=<id>`, edit, delete, reactivate). **Modal 1:** Add/Edit product with ASCII-only SKU validation, whole-Toman prices, dual pricing mode toggle (`محاسبه با درصد سود` vs. `تعیین مستقیم قیمت فروش`), category effective tax preview, and `موجودی اول دوره` (on create only).
5. **Parties (`/parties` — «مدیریت طرفین حساب») + Modal 2 (`PartyModal`):** 3 tabs (Suppliers, Personal, Corporate), live search, inactive toggle, `DataTable` (20/page, sticky header), semantic balance badges (`بدهکار / طلب ما`, `بستانکار / بدهی ما`, `تسویه`), edit/deactivate/reactivate actions. **Modal 2:** Real-time field validation (phone digits `7..15`, human vs. entity names), dynamic required `company_name` and `contact_person` for Corporate, and notes field for Suppliers.
6. **Invoices List (`/invoices`):** Type tabs (All, Sales, Purchase, Returns), status filter (`Draft`, `Final`, `Canceled` — synced with `?status=` URL param), `JalaliDatePicker` date range, search (invoice number / party name), `DataTable` (20/page, sticky header), context-aware row actions (edit/delete for Draft; view/print, return shortcut, and cancel for Final).
7. **Invoice Builder & Detail (`/invoices/new`, `/invoices/:id`) + Modal 3 (`SplitPrintModal`):**
   - Supports `?doc_type=SALE|PURCHASE` pre-selection on create.
   - Sales/Purchase toggle, Payment Method (`CASH`, `POS`, `CREDIT`), Party selector + Walk-in Guest checkbox (enabled for Cash/POS Sales only).
   - Dynamic line items table showing live shelf stock under product dropdown, inline red **Stock Guard** border/error when combined `qty > current_stock` on Sales, row discount %, auto category tax %, and row net total.
   - Summary footer: subtotal, total discounts, global discount %, total tax, bold net payable; `409 Conflict` structured alert banner; Draft buttons (`ذخیره پیش‌نویس`, `تأیید و نهایی‌سازی فاکتور`); Final read-only state with Price Lock badge + buttons (`ثبت مرجوعی`, `ابطال فاکتور`, `چاپ فاکتور / حواله`).
   - **Modal 3 (Split Print Preview — `@media print`):** Segmented toggle between:
     1. *Official Customer Invoice:* Full prices, discounts, tax, net total, signatures.
     2. *Warehouse Dispatch Slip:* Strictly NO prices; shows SKU, name, warehouse, **Shelf Code**, quantity, signatures.
8. **Returns (`/returns`):** Step 1: Search finalized parent invoice (supports `?invoice=` query param) or pick from recent finalized invoices. Step 2: Table showing original qty, returned qty, remaining returnable cap, locked unit price/discount/tax, bounded return qty input, live refund total, and printable return document on success.
9. **Reports & Audit (`/reports`):** 4 tabs with per-section `LoadingSpinner`, `JalaliDatePicker` filters, and `DataTable` (20/page, sticky header; supports `?tab=cardex&product=<id>` and `?stock_status=`):
   - *Stock Cardex (`StockMovement`)*
   - *Price History (`PriceHistory` responsive SVG line chart + table)*
   - *Party Balances & Low/Out-of-Stock Report*
   - *Audit Log (`AuditLog` table + Before/After JSON diff modal — Modal 4)*

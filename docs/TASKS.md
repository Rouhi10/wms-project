# TASKS.md — Vertical-Slice Implementation Roadmap (XP)

Update checkboxes (`[x]`) as each item is implemented and verified with tests.

## Phase 0: Monorepo Scaffold & Connectivity
- [x] Initialize `/backend` (Django 5, DRF, SimpleJWT, `django-cors-headers`, `psycopg2-binary`, `pytest-django`, `.env` + `.gitignore`).
- [x] Configure PostgreSQL connection and create `apps/catalog`, `apps/parties`, `apps/invoicing`, `apps/audit`.
- [x] Implement JWT auth endpoints (`/api/v1/auth/login/`, `/api/v1/auth/refresh/`, `/api/v1/auth/me/`) and a `/api/v1/health/` check.
- [x] Initialize `/frontend` (React + Vite + Tailwind CSS + Axios + React Router + Vazirmatn RTL setup).
- [x] Build shared RTL App Shell (Sidebar + Topbar) and Login page connected to JWT backend.
- [x] Add `seed_admin` management command (default operator `admin` / `admin1234`) and enforce `IsAuthenticated` globally in DRF settings.

## Phase 1: Week 10 MVP — Base Structure & Products Catalog
- [x] Backend: Models, DB `CheckConstraint`s & migrations for `Warehouse`, `Shelf`, `Category`, `Product`, `StockMovement`, `PriceHistory`.
- [x] Backend: `StockGuardService.register_initial_stock()` & `CatalogService` (whole-Toman auto selling price, soft delete/reactivate, tax inheritance, ASCII code & range validation).
- [x] Backend: Serializers, ViewSets, and `/api/v1/` routes for warehouses, shelves, categories, and products (with live search & filters).
- [x] Backend Tests: `pytest` tests for tax inheritance, auto-pricing, initial stock cardex, soft delete/reactivate, shelf delete protection (`409`), and validation rejection.
- [x] Frontend: Page 3 (Warehouses/Shelves Master-Detail + collapsible Categories tree) and Page 4 (Products Catalog with sorting + Add/Edit Modal with dual pricing mode + shared `ConfirmDeleteModal`).

## Phase 2: Parties Management
- [x] Backend: `Party` model, DB `CheckConstraint`s, migrations, corporate & phone/name validators, soft delete/reactivate, and `/api/v1/parties/` API.
- [x] Backend Tests: `pytest` tests for corporate validation, input/DB constraints, party filtering, read-only balance, and `update_balance` helper.
- [x] Frontend: Page 5 (Parties tabs + Add/Edit Modal with dynamic corporate fields and real-time validation).

## Phase 3: Core Invoicing Engine (Stock Guard, Price Lock & Split Print)
- [x] Backend: `Invoice` & `InvoiceItem` models (with DB `CheckConstraint`s), `AuditLog` model, and `AuditService.log_event()`.
- [x] Backend: `InvoiceService` (`create_draft`, `update_draft`, `delete_draft`, `finalize_invoice`) + `StockGuardService` (`lock_products_for_update`, `validate_stock_availability`, `apply_stock_change`) with `transaction.atomic()` and `order_by('id').select_for_update()`.
- [x] Backend: Price Lock (`unit_cost_at_sale`, locked `tax_rate`), row/global discounts, category tax, `PriceHistory` on purchase, and `409 Conflict` exception handler.
- [x] Backend Tests: `pytest` tests for Stock Guard (`409` + rollback, including duplicate rows), Price Lock immutability, discount/tax `Decimal` accuracy, walk-in guest sales, state immutability, and AuditLog creation.
- [x] Frontend: Page 6 (Invoices List) and Page 7 (Invoice Builder + live stock check + Modal 3 Split Print Preview with `@media print`).

## Phase 4: Returns, Cancellation, Reports & Dashboard
- [x] Backend: `InvoiceService.process_return()` (return cap validation + locked price/tax refund) and `InvoiceService.cancel_invoice()` (block if returns exist, Stock Guard on purchase cancel).
- [x] Backend: Endpoints for Dashboard KPIs, Cardex, Price History, Low Stock Alerts, Party Balances, and Audit Log.
- [x] Backend Tests: `pytest` tests for partial/full returns, exceeding return cap (`409`), canceling invoices with/without returns, insufficient stock on purchase cancel (`409`), and report/dashboard APIs.
- [x] Frontend: Page 8 (Returns), Page 9 (4 Report tabs + SVG price chart + Audit Before/After viewer), and Page 2 (Dashboard wired to live KPIs).

## Phase 5: UI Polish, Enhanced Dashboard, DataTable & Jalali Calendar
- [x] Branding & Login (`feature/ui-login-polish`): Rename to «سامانه انبار یار», fix HTML `<title>`, move password visibility toggle to right, add animated isometric `WarehouseBackground`.
- [x] AppShell & Scroll Layout (`feature/ui-appshell-sidebar`, `feature/ui-scroll-layout`): Add `AnbarYarLogo`, dynamic descriptive header titles, profile dropdown with disabled «تنظیمات (به‌زودی)» and Logout, zero-flicker persistent collapsible sidebar (`w-56`/`w-20`), responsive RTL mobile drawer, and scoped `.app-main` slim scrollbar.
- [x] Enhanced Dashboard (`feature/dashboard-stage1`): Net sales (`SALE - RETURN_SALE`), gross profit, active inventory value, Action Needed bar (out-of-stock / low-stock / drafts), `react-chartjs-2` 30-day trend chart, top 5 selling products table, dead stock (>60 days), payment method breakdown (gross today), `?status=` & `?stock_status=` URL filters, and TDD tests.
- [x] Global UI Infrastructure (`feature/ui-notifications-loading-headers`, `feature/ui-datatable-pagination`): Stacked top-left `NotificationContext` / `NotificationContainer` (max 5), unified `LoadingSpinner`, lazy-loaded Categories tab, Option A page headers, and reusable paginated `DataTable` (20 rows/page, sticky desktop header without inner vertical scrollbar).
- [x] Jalali Calendar (`feature/jalali-calendar`): Backend `jdatetime` + `apps/invoicing/date_utils.py` (Jalali month start & `Asia/Tehran` half-open date filters + boundary test), frontend `react-multi-date-picker` `JalaliDatePicker`, and explicit `calendar: 'persian'` / `timeZone: 'Asia/Tehran'` formatters.

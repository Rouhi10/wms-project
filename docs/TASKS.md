# TASKS.md — Vertical-Slice Implementation Roadmap (XP)

Update checkboxes (`[x]`) as each item is implemented and verified with tests.

## Phase 0: Monorepo Scaffold & Connectivity
- [x] Initialize `/backend` (Django 5, DRF, SimpleJWT, `django-cors-headers`, `psycopg2-binary`, `pytest-django`, `.env` + `.gitignore`).
- [x] Configure PostgreSQL connection and create `apps/catalog`, `apps/parties`, `apps/invoicing`, `apps/audit`.
- [x] Implement JWT auth endpoints (`/api/v1/auth/login/`, `/api/v1/auth/refresh/`) and a `/api/v1/health/` check.
- [x] Initialize `/frontend` (React + Vite + Tailwind CSS + Axios + React Router + Vazirmatn RTL setup).
- [x] Build shared RTL App Shell (Sidebar + Topbar) and Login page connected to JWT backend.
- [x] Add `seed_admin` management command (default operator `admin` / `admin1234`) and enforce `IsAuthenticated` globally in DRF settings.

## Phase 1: Week 10 MVP — Base Structure & Products Catalog
- [ ] Backend: Models & migrations for `Warehouse`, `Shelf`, `Category`, `Product`, `StockMovement`, `PriceHistory`.
- [ ] Backend: `StockGuardService.register_initial_stock()` & Catalog `services.py` (auto selling price, soft delete, tax inheritance).
- [ ] Backend: Serializers, ViewSets, and `/api/v1/` routes for warehouses, shelves, categories, and products (with live search & filters).
- [ ] Backend Tests: `pytest` tests for tax inheritance, auto-pricing, initial stock cardex, soft delete, and negative-value rejection.
- [ ] Frontend: Page 3 (Warehouses/Shelves Master-Detail + Categories tree) and Page 4 (Products Catalog + Add/Edit Modal) wired to real API.

## Phase 2: Parties Management
- [ ] Backend: `Party` model, migrations, validation (`contact_person` required for `CORPORATE`), soft delete, and `/api/v1/parties/` API.
- [ ] Backend Tests: `pytest` tests for corporate validation, party filtering, and balance update helper.
- [ ] Frontend: Page 5 (Parties tabs + Add/Edit Modal with dynamic corporate fields).

## Phase 3: Core Invoicing Engine (Stock Guard, Price Lock & Split Print)
- [ ] Backend: `Invoice` & `InvoiceItem` models, `AuditLog` model, and `AuditService.log_event()`.
- [ ] Backend: `InvoiceService` (`create_draft`, `finalize_invoice`) + `StockGuardService` (`validate_stock_availability`, `apply_stock_change`) with `transaction.atomic()` and `order_by('id').select_for_update()`.
- [ ] Backend: Price Lock (`unit_cost_at_sale`), row/global discounts, category tax, `PriceHistory` on purchase, and `409 Conflict` exception handler.
- [ ] Backend Tests: `pytest` tests for Stock Guard (`409` + rollback), Price Lock immutability, discount/tax `Decimal` accuracy, walk-in guest sales, and AuditLog creation.
- [ ] Frontend: Page 6 (Invoices List) and Page 7 (Invoice Builder + live stock check + Modal 3 Split Print Preview with `@media print`).

## Phase 4: Returns, Cancellation, Reports & Dashboard
- [ ] Backend: `InvoiceService.process_return()` (return cap validation + locked price refund) and `InvoiceService.cancel_invoice()` (block if returns exist).
- [ ] Backend: Endpoints for Dashboard KPIs, Cardex, Price History, Low Stock Alerts, Party Balances, and Audit Log.
- [ ] Backend Tests: `pytest` tests for partial/full returns, exceeding return cap (`409`), and canceling invoices with/without returns.
- [ ] Frontend: Page 8 (Returns), Page 9 (4 Report tabs + Audit Before/After viewer), and Page 2 (Dashboard wired to live KPIs).
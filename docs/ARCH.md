# ARCH.md — Software Architecture & Data Design (WMS)

## 1. Macro & Internal Architecture
- **Macro Pattern:** Decoupled Client-Server (React SPA <-> DRF REST API `/api/v1/`).
- **Backend Layered Pattern:**
  1. **Presentation/API Layer:** Django Middlewares (CORS) -> URL Router (`/api/v1/`) -> JWT Auth (`SimpleJWT`) -> DRF `ViewSets` <-> `Serializers`.
  2. **Business Service Layer (`services.py`):** `InvoiceService`, `StockGuardService`, `AuditService`, `PricingTaxCalculator`. Independent of HTTP request/response objects, uses Django ORM directly.
  3. **Persistence Layer:** Django ORM + PostgreSQL 16.

## 2. Authentication & HTTP Error Semantics
- **JWT (`djangorestframework-simplejwt`):** Short-lived `access` token (15 min, stored in React memory state) + `refresh` token (8 hours, shift duration).
- **Status Codes:**
  - `200 OK` / `201 Created`: Success.
  - `400 Bad Request`: Schema/serializer validation failure (missing fields, negative numbers).
  - `401 Unauthorized`: Missing or expired JWT.
  - `409 Conflict`: Domain/state conflict (`InsufficientStockError`, `ReturnLimitExceededError`, `InvalidInvoiceStateError`, editing a `FINAL` invoice).
  - **User Model & Provisioning:** Use Django's built-in `django.contrib.auth.models.User` (no custom `apps.users` needed). All API endpoints (except `/api/v1/auth/*` and `/api/v1/health/`) require `IsAuthenticated` (single-role operator model). Provide a management command `seed_admin` to create a default operator account (`admin` / `admin1234`) for local development and demo; additional operators are managed via Django Admin (`/admin/`).

## 3. Core Data Models & Indexing
- **`apps.catalog`:**
  - `Warehouse(id, name UK, address, is_active)`
  - `Shelf(id, warehouse FK, code)` — unique together `(warehouse, code)`
  - `Category(id, parent FK nullable, name, tax_rate Decimal)`
  - `Product(id, sku UK, name, category FK, shelf FK, current_stock int, min_stock_alert int, last_purchase_price Decimal, profit_margin_pct Decimal, selling_price Decimal, is_active)`
  - `StockMovement(id, product FK, invoice FK nullable, movement_type, quantity_change, stock_after, created_at)`
  - `PriceHistory(id, product FK, changed_by FK User, source_invoice FK nullable, old_purchase_price, new_purchase_price, old_selling_price, new_selling_price, changed_at)`
  - **Indexes:** B-Tree on `(shelf, is_active)`, `(category, is_active)`, unique index on `sku`, and PostgreSQL `pg_trgm` GIN index on `Product.name` for fast `ILIKE` search.
- **`apps.parties`:**
  - `Party(id, party_type [SUPPLIER|PERSONAL|CORPORATE], name, company_name, contact_person, phone, address, balance Decimal, is_active)`
- **`apps.invoicing`:**
  - `Invoice(id, invoice_number UK, doc_type, status, payment_method, party FK nullable, parent_invoice FK self nullable, created_by FK User, global_discount_pct, total_tax, net_payable, created_at)`
  - `InvoiceItem(id, invoice FK, product FK, quantity, returned_quantity default 0, unit_price, unit_cost_at_sale, row_discount_pct, tax_amount)`
- **`apps.audit`:**
  - `AuditLog(id, user FK User, action_type, target_model, target_id, before_state JSONField, after_state JSONField, timestamp)`

## 4. Key Service Contracts
- `InvoiceService`: `create_draft`, `finalize_invoice`, `cancel_invoice`, `process_return`
- `StockGuardService`: `validate_stock_availability`, `apply_stock_change`, `register_initial_stock`
- `AuditService`: `log_event`

## 5. Key ADRs Summary
- **ADR-001:** Monorepo React SPA + DRF for dynamic multi-line invoice UX and unified XP PRs.
- **ADR-002:** Pragmatic Service Layer (`services.py`) decoupled from HTTP, directly using Django ORM (no Repository boilerplate).
- **ADR-003:** Pessimistic row locking (`order_by('id').select_for_update()`) to guarantee zero negative stock and zero deadlocks.
- **ADR-004:** Explicit `AuditService.log_event()` + Soft Delete (`is_active`), avoiding hidden Django Signals.
- **ADR-005:** Stateless JWT auth via `SimpleJWT`.
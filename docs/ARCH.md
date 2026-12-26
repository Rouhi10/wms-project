# ARCH.md — Software Architecture & Data Design (WMS)

## 1. Macro & Internal Architecture
- **Macro Pattern:** Decoupled Client-Server (React SPA <-> DRF REST API `/api/v1/`).
- **Backend Layered Pattern:**
  1. **Presentation/API Layer:** Django Middlewares (CORS) -> URL Router (`/api/v1/`) -> JWT Auth (`SimpleJWT`) -> DRF `ViewSets`/API views <-> `Serializers` + `custom_exception_handler`.
  2. **Business Service Layer (`services.py`):** `CatalogService`, `StockGuardService`, `PartyService`, `InvoiceService`, `PricingTaxCalculator`, `AuditService`. Independent of HTTP request/response objects, uses Django ORM directly.
  3. **Persistence Layer:** Django ORM + PostgreSQL (local: 19) with database-level `CheckConstraint`s.

## 2. Authentication & HTTP Error Semantics
- **JWT (`djangorestframework-simplejwt`):** Short-lived `access` token (15 min, stored in React memory state) + `refresh` token (8 hours, stored in `sessionStorage` as `wms_refresh_token`).
- **Status Codes:**
  - `200 OK` / `201 Created` / `204 No Content`: Success.
  - `400 Bad Request`: Schema/serializer/service validation failure (missing/invalid fields, negative numbers, invalid phone/SKU, tax or margin outside `0..100`, walk-in on credit/purchase).
  - `401 Unauthorized`: Missing or expired JWT.
  - `409 Conflict`: Domain/state conflict via `custom_exception_handler` (`InsufficientStockError`, `ReturnLimitExceededError`, `InvalidInvoiceStateError`, deleting a shelf that contains products).
- **User Model & Provisioning:** Uses Django's built-in `django.contrib.auth.models.User`. All API endpoints (except `/api/v1/auth/login/`, `/api/v1/auth/refresh/`, and `/api/v1/health/`) require `IsAuthenticated` (single-role operator model). Management command `seed_admin` creates the default operator (`admin` / `admin1234`); additional operators are managed via Django Admin (`/admin/`).

## 3. Core Data Models, Indexes & DB Constraints
- **`apps.catalog`:**
  - `Warehouse(id, name UK, address, is_active)` — constraint: `chk_warehouse_name_not_empty`.
  - `Shelf(id, warehouse FK PROTECT, code)` — unique constraint `(warehouse, code)`, check: `chk_shelf_code_not_empty`.
  - `Category(id, parent FK self nullable PROTECT, name, tax_rate Decimal(5,2) nullable)` — constraints: `chk_category_name_not_empty`, `chk_category_tax_range` (`0..100` or null).
  - `Product(id, sku UK, name, category FK PROTECT, shelf FK PROTECT, current_stock int, min_stock_alert int, last_purchase_price Decimal(15,2), profit_margin_pct Decimal(6,2), selling_price Decimal(15,2), is_active)` — indexes: B-Tree on `(shelf, is_active)`, `(category, is_active)`, unique `sku`; constraints: `chk_product_sku_name_not_empty`, `chk_product_stock_non_neg`, `chk_product_prices_non_neg`, `chk_product_margin_range` (`0..100`). *(Search uses `icontains`; `pg_trgm` GIN index is not currently enabled in migrations.)*
  - `StockMovement(id, product FK PROTECT, invoice FK nullable PROTECT, movement_type [INITIAL|IN|OUT|RETURN_IN|RETURN_OUT|CANCEL_REVERSAL], quantity_change int, stock_after int, created_at)`.
  - `PriceHistory(id, product FK PROTECT, changed_by FK User PROTECT, source_invoice FK nullable PROTECT, old_purchase_price, new_purchase_price, old_selling_price, new_selling_price, changed_at)`.
- **`apps.parties`:**
  - `Party(id, party_type [SUPPLIER|PERSONAL|CORPORATE], name, company_name, contact_person, phone, address, description, balance Decimal(15,2), is_active, created_at, updated_at)` — indexes: `(party_type, is_active)`, `name`; constraints: `chk_party_type_valid`, `chk_party_name_not_empty`, `chk_party_phone_format` (`''` or `^\+?[0-9]{7,15}$`), `chk_party_corporate_fields` (non-empty `company_name` & `contact_person` when `CORPORATE`).
- **`apps.invoicing`:**
  - `Invoice(id, invoice_number UK, doc_type [SALE|PURCHASE|RETURN_SALE|RETURN_PURCHASE], status [DRAFT|FINAL|CANCELED], payment_method [CASH|POS|CREDIT], party FK nullable PROTECT, parent_invoice FK self nullable PROTECT, created_by FK User PROTECT, global_discount_pct Decimal(5,2), subtotal, total_discount, total_tax, net_payable Decimal(15,2), created_at, finalized_at nullable)` — indexes: `(doc_type, status)`, `created_at`; constraints: valid enum choices, `global_discount_pct` in `0..100`, non-negative totals.
  - `InvoiceItem(id, invoice FK CASCADE, product FK PROTECT, quantity PositiveInt, returned_quantity PositiveInt default 0, unit_price, unit_cost_at_sale, row_discount_pct Decimal(5,2), tax_rate Decimal(5,2), tax_amount, line_total Decimal(15,2))` — constraints: `quantity > 0`, `returned_quantity <= quantity`, non-negative prices/totals, percentages in `0..100`.
- **`apps.audit`:**
  - `AuditLog(id, user FK User PROTECT, action_type, target_model, target_id, before_state JSONField nullable, after_state JSONField nullable, timestamp)` — indexes: `(target_model, target_id)`, `-timestamp`.

## 4. API Endpoints (`/api/v1/`)
- **System & Auth:**
  - `GET /api/v1/health/` (open)
  - `POST /api/v1/auth/login/` (open), `POST /api/v1/auth/refresh/` (open), `GET /api/v1/auth/me/` (authenticated)
- **Catalog:**
  - `/api/v1/warehouses/` (soft delete on `DELETE`, `?include_inactive=true`)
  - `/api/v1/shelves/` (`?warehouse=<id>`, hard delete if empty or `409` if protected)
  - `/api/v1/categories/` (read-only `effective_tax_rate`, `is_tax_inherited`)
  - `/api/v1/products/` (`?search=`, `?warehouse=`, `?shelf=`, `?category=`, `?include_inactive=true`, `?low_stock=true` (`0 < stock <= min`), `?out_of_stock=true` (`stock == 0`), soft delete on `DELETE`)
- **Parties:**
  - `/api/v1/parties/` (`?party_type=`, `?search=`, `?include_inactive=true`, read-only `balance`, soft delete on `DELETE`)
- **Invoicing:**
  - `/api/v1/invoices/` (`?doc_type=`, `?status=`, `?date_from=`, `?date_to=`, `?search=`)
  - `POST /api/v1/invoices/{id}/finalize/`
  - `POST /api/v1/invoices/{id}/return/`
  - `POST /api/v1/invoices/{id}/cancel/`
- **Reports & Audit** (reporting views live in `apps.invoicing.report_views`, local/Jalali date helpers in `apps.invoicing.date_utils`, audit in `apps.audit.views`):
  - `GET /api/v1/reports/dashboard/` (returns `out_of_stock_count`, `low_stock_count`, `draft_invoices_count`, `today_sales_total`, `month_sales_total`, `today_gross_profit`, `month_gross_profit`, `inventory_value`, `total_receivables`, `total_payables`, `low_stock_items`, `recent_final_invoices`, `last_30_days_trend`, `top_selling_products`, `dead_stock_count`, `dead_stock_items`, `today_sales_by_payment`)
  - `GET /api/v1/reports/cardex/` (`?product=`, `?movement_type=`, `?date_from=`, `?date_to=`)
  - `GET /api/v1/reports/price-history/` (`?product=`, `?date_from=`, `?date_to=`)
  - `GET /api/v1/reports/low-stock/` (`?warehouse=`, `?category=`, `?stock_status=all|out_of_stock|low_stock`)
  - `GET /api/v1/reports/party-balances/` (`?balance_type=receivable|payable|all`)
  - `GET /api/v1/audit-logs/` (`?action_type=`, `?target_model=`, `?date_from=`, `?date_to=`, `?search=`)

## 5. Key Service Contracts
- `CatalogService`: `create_warehouse`, `update_warehouse`, `soft_delete_warehouse`, `create_shelf`, `update_shelf`, `create_category`, `update_category`, `create_product`, `update_product`, `soft_delete_product`
- `StockGuardService`: `register_initial_stock`, `lock_products_for_update`, `validate_stock_availability`, `apply_stock_change`
- `PartyService`: `create_party`, `update_party`, `soft_delete_party`, `update_balance`
- `PricingTaxCalculator`: `calculate`
- `InvoiceService`: `create_draft`, `update_draft`, `delete_draft`, `finalize_invoice`, `process_return`, `cancel_invoice`, `serialize_invoice_state`
- `AuditService`: `log_event` (with `sanitize_json`)
- `apps.invoicing.date_utils`: `get_local_day_bounds`, `get_jalali_month_start` (via `jdatetime`), `apply_local_date_range`

## 6. Key ADRs Summary
- **ADR-001:** Monorepo React SPA + DRF for dynamic multi-line invoice UX and unified XP PRs.
- **ADR-002:** Pragmatic Service Layer (`services.py`) decoupled from HTTP, directly using Django ORM.
- **ADR-003:** Pessimistic row locking (`order_by('id').select_for_update()`, no nullable outer joins) to prevent negative stock and deadlocks.
- **ADR-004:** Explicit `AuditService.log_event()` + Soft Delete (`is_active`) + PostgreSQL `CheckConstraint`s, avoiding hidden Django Signals.
- **ADR-005:** Stateless JWT auth via `SimpleJWT`.

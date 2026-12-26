# SPEC.md — Functional Specification & Domain Rules (WMS)

## 1. Domain Scope & Business Rules
- **Multi-Warehouse, Single Fixed Shelf per Product:** The system manages multiple warehouses and shelves (`Warehouse` -> `Shelf`), and each `Product` has exactly ONE fixed `shelf_id`. `Product.current_stock` represents the exact stock in that fixed shelf. Empty shelves can be deleted; deleting a shelf containing products returns `409 Conflict`.
- **Categories & Tax Inheritance:** `Category` supports parent/child nesting (`parent_id`) with self-parent and circular-chain prevention. If a subcategory has no explicit `tax_rate`, it inherits the `tax_rate` from its parent category (`get_effective_tax_rate()`), defaulting to `Decimal("0.00")`. Tax rate is a percentage in `[0, 100]`.
- **Pricing & Valuation:**
  - Products track `last_purchase_price`, `profit_margin_pct` (`0..100`), and `selling_price`.
  - Product purchase and selling prices are whole **Toman** integers (decimals rejected by frontend and backend); `calculate_selling_price()` rounds with `ROUND_HALF_UP` to `Decimal('1')`.
  - When a `PURCHASE` invoice is finalized and the purchase price changes, `Product.last_purchase_price` updates, `selling_price` recalculates, and a `PriceHistory` record linked to `source_invoice` is created.
  - When a `SALE` invoice is finalized, **Price Lock** freezes `unit_price`, copies `Product.last_purchase_price` into `InvoiceItem.unit_cost_at_sale`, and freezes `tax_rate` on `InvoiceItem` so historical profit and return refund calculations never drift.
- **Input Validation & Soft Delete / Reactivation:**
  - `sku` and `Shelf.code` accept ASCII alphanumeric + `- _ .` only (`^[A-Za-z0-9._-]+$`, no Persian chars or spaces).
  - Names (`Warehouse`, `Category`, `Product`, `Party`) require at least 2 non-whitespace characters.
  - `Party.phone` accepts empty or 7–15 digits with optional leading `+` (`^\+?[0-9]{7,15}$`).
  - `PERSONAL` party names and `CORPORATE` `contact_person` allow letters/spaces/dots only (no digits or special symbols).
  - `Warehouse`, `Product`, and `Party` use soft delete (`is_active = False`) and support reactivation (`PATCH {"is_active": true}`).
- **Parties (`SUPPLIER`, `PERSONAL`, `CORPORATE`):**
  - `CORPORATE` MUST require non-empty `company_name` and `contact_person`.
  - `balance` is read-only in the API and initialized to `Decimal("0.00")`.
  - Walk-in guest sales (`SALE` with `party = null`) are allowed ONLY for `CASH` and `POS` sales (`PURCHASE` and `CREDIT` sales require a party).
  - **Balance Sign Convention:** `balance > 0` = Receivable (party owes us / بدهکار به ما); `balance < 0` = Payable (we owe party / بستانکار از ما).
- **Invoices (`PURCHASE`, `SALE`, `RETURN_SALE`, `RETURN_PURCHASE`):**
  - Status lifecycle: `DRAFT` -> `FINAL` -> `CANCELED`. Only `DRAFT` invoices are editable or deletable (`409` otherwise).
  - Invoice numbers are auto-generated sequentially (`INV-00001`, ...).
  - **Discounts & Tax Order (`Decimal`, `ROUND_HALF_UP` to `0.01`):**
    1. `row_gross = unit_price * quantity`
    2. `row_discount = row_gross * (row_discount_pct / 100)`
    3. `after_row_discount = row_gross - row_discount`
    4. `global_discount_share = after_row_discount * (global_discount_pct / 100)`
    5. `taxable_base = after_row_discount - global_discount_share`
    6. `tax_amount = taxable_base * (tax_rate / 100)`
    7. `line_total = taxable_base + tax_amount`
    8. `net_payable = subtotal - total_discount + total_tax`
  - **Stock Guard:** Finalizing a `SALE`, registering a `RETURN_PURCHASE`, or canceling a `PURCHASE` MUST fail with `409 Conflict` (and full rollback) if the aggregated requested quantity exceeds `Product.current_stock`.
  - **Returns:** Linked via `parent_invoice` (must be `FINAL` `SALE` or `PURCHASE`). Enforce `return_qty <= (item.quantity - item.returned_quantity)`. Increment `returned_quantity`, calculate refund strictly using the parent item's locked `unit_price`, `unit_cost_at_sale`, `row_discount_pct`, and `tax_rate`, update stock (`RETURN_IN`/`RETURN_OUT`), and adjust credit party balance.
  - **Cancellation:** Only `FINAL` `SALE`/`PURCHASE` invoices with zero active returns can be canceled. Reverses stock (`CANCEL_REVERSAL`), reverses credit party balance, and sets status to `CANCELED`.
- **Cardex & Audit:**
  - Every stock change (including initial stock `INITIAL` on product creation) creates an immutable `StockMovement` record.
  - `AuditLog` explicitly records invoice lifecycle actions (`INVOICE_CREATE`, `INVOICE_UPDATE`, `INVOICE_DELETE`, `INVOICE_FINALIZE`, `INVOICE_RETURN`, `INVOICE_CANCEL`) inside the same `transaction.atomic()` block. *(Note: Product price changes are tracked in `PriceHistory`; soft deletes of warehouse/product/party do not currently emit `AuditLog` rows.)*
- **Calendar, Timezone & Dashboard Metrics:**
  - **Jalali (Shamsi) Calendar:** Monthly dashboard KPIs (`month_sales_total`, `month_gross_profit`, `top_selling_products`) are anchored to the **1st day of the current Jalali month** in local timezone `Asia/Tehran`. API date-filter query params (`date_from`, `date_to`) remain standard ISO Gregorian (`YYYY-MM-DD`) and are converted to aware local-timezone half-open ranges. All UI dates and date pickers are 100% Jalali.
  - **Stock Alert Separation:** Active products with `current_stock == 0` are classified as **Out of Stock (`ناموجود`)**; active products with `0 < current_stock <= min_stock_alert` are classified as **Low Stock (`کم‌موجود`)**.
  - **Dashboard Formulas (`FINAL` invoices only, based on `finalized_at` in `Asia/Tehran`):**
    - *Net Sales (today & month):* `sum(SALE.net_payable) - sum(RETURN_SALE.net_payable)`.
    - *Gross Profit (today & month):* For each `SALE` item, `line_total - tax_amount - (unit_cost_at_sale × quantity)`; subtract the same expression for `RETURN_SALE` items.
    - *Inventory Value:* `sum(current_stock × last_purchase_price)` for **active** products with `current_stock > 0`.
    - *30-Day Trend:* Daily net sales (`SALE - RETURN_SALE`) and net purchases (`PURCHASE - RETURN_PURCHASE`) for the last 30 local days (empty days reported as `0.00`).
    - *Top 5 Selling Products (month):* Ranked by net quantity sold (`SALE - RETURN_SALE`), returning `net_quantity`, `net_revenue` (ex-tax), and `current_stock`.
    - *Dead Stock:* Active products with `current_stock > 0` whose first `INITIAL`/`IN` `StockMovement` is older than 60 days and that have zero `FINAL` `SALE`s in the last 60 days.
    - *Today's Sales by Payment Method:* `CASH`, `POS`, and `CREDIT` totals for today's `FINAL` `SALE` invoices **without subtracting returns**.

## 2. User Stories Coverage (US-01 to US-34)
- **US-01 to US-04 (Base Structure):** Manage warehouses (CRUD, soft delete, reactivate), shelves per warehouse (CRUD, delete if empty), nested categories, and category tax rates with inheritance.
- **US-05 to US-10 (Catalog):** Manage products (SKU, fixed shelf, `min_stock_alert`, margin/direct pricing, soft delete, reactivate), register initial stock, live search (name/SKU), column sorting, and filters (warehouse/shelf/category/inactive).
- **US-11 to US-15 (Parties):** Manage suppliers, personal customers, corporate customers (required `company_name` & `contact_person`), walk-in guest mode, soft delete/reactivate, and financial balance tracking.
- **US-16 to US-25 & US-33 (Invoicing & Printing):** Create/edit/delete draft purchase & sales invoices, row & global discounts, automatic category tax, Stock Guard enforcement, Price Lock on finalize, invoice cancellation, and Split Print Preview (Official Customer Invoice with prices vs. Warehouse Dispatch Slip without prices showing shelf codes).
- **US-26 to US-28 (Returns):** Lookup finalized parent invoice, validate remaining returnable quantity, register partial/full returns at locked prices/taxes, restore/deduct stock, and adjust party balance.
- **US-29 to US-32 & US-34 (Reports & Audit):** Product Stock Cardex (`StockMovement`), Price History (`PriceHistory` chart + table), Low Stock Alerts (`current_stock <= min_stock_alert`), Party Balance summary, Live Dashboard KPIs, and immutable Audit Log (`before_state` / `after_state` JSON diff).

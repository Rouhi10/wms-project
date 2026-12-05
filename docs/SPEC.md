# SPEC.md — Functional Specification & Domain Rules (WMS)

## 1. Domain Scope & Business Rules
- **Multi-Warehouse, Single Fixed Shelf per Product:** The system manages multiple warehouses and shelves (`Warehouse` -> `Shelf`), but each `Product` has exactly ONE fixed `shelf_id`. `Product.current_stock` represents the exact stock in that fixed shelf.
- **Categories & Tax Inheritance:** `Category` supports parent/child nesting (`parent_id`). If a subcategory has no explicit `tax_rate`, it inherits the `tax_rate` from its parent category (`get_effective_tax_rate()`).
- **Pricing & Valuation:**
  - Products track `last_purchase_price`, `profit_margin_pct`, and `selling_price`.
  - When a `PURCHASE` invoice is finalized, `Product.last_purchase_price` updates and a `PriceHistory` record is created.
  - When a `SALE` invoice is finalized, **Price Lock** freezes `unit_price` (sale price) and copies `Product.last_purchase_price` into `InvoiceItem.unit_cost_at_sale` so historical profit calculations never drift.
- **Parties (`Supplier`, `PersonalCustomer`, `CorporateCustomer`):**
  - `CorporateCustomer` MUST require `company_name` and `contact_person`.
  - Walk-in guest sales (`SALE` with `party_id = null`) are allowed for cash/POS sales without creating a customer record.
  - **Balance Sign Convention:** `balance > 0` = Receivable (party owes us / بدهکار به ما); `balance < 0` = Payable (we owe party / بستانکار از ما).
- **Invoices (`PURCHASE`, `SALE`, `RETURN_SALE`, `RETURN_PURCHASE`):**
  - Status lifecycle: `DRAFT` -> `FINAL` -> `CANCELED`. Only `DRAFT` invoices are editable.
  - Discounts & Tax order: apply `row_discount_pct` per line item, apply `global_discount_pct` on the invoice, and compute category-based tax.
  - **Stock Guard:** Finalizing a `SALE` (or `RETURN_PURCHASE`) MUST fail with `409 Conflict` if any item's quantity exceeds `Product.current_stock`.
  - **Returns:** Linked via `parent_invoice_id` (must be `FINAL`). Enforce `return_qty <= (item.quantity - item.returned_quantity)`. Increment `returned_quantity`, calculate refund using the parent item's locked `unit_price`, restore stock (`RETURN_IN`/`RETURN_OUT`), and update party balance.
  - **Cancellation:** Only `FINAL` invoices with zero active returns can be canceled. Reverses stock (`CANCEL_REVERSAL`), reverses party balance, and sets status to `CANCELED`.
- **Cardex & Audit:**
  - Every stock change (including initial stock on product creation) MUST create an immutable `StockMovement` record.
  - Every sensitive action (finalize, cancel, return, price change, soft delete) MUST create an immutable `AuditLog` record.

## 2. User Stories Coverage (US-01 to US-34)
- **US-01 to US-04 (Base Structure):** Manage warehouses (CRUD + soft delete), shelves per warehouse, nested categories, and category tax rates with inheritance.
- **US-05 to US-10 (Catalog):** Manage products (SKU, fixed shelf, min_stock_alert, profit margin auto-pricing, soft delete), register initial stock, live search (name/SKU), and filter by warehouse/shelf/category.
- **US-11 to US-15 (Parties):** Manage suppliers, personal customers, corporate customers (required contact person), walk-in guest mode, and party financial balance tracking.
- **US-16 to US-25 & US-33 (Invoicing & Printing):** Create/edit draft purchase & sales invoices, row & global discounts, automatic category tax, Stock Guard enforcement, Price Lock on finalize, invoice cancellation, and Split Print Preview (Official Customer Invoice with prices vs. Warehouse Dispatch Slip without prices showing shelf codes).
- **US-26 to US-28 (Returns):** Lookup finalized parent invoice, validate remaining returnable quantity, register partial/full returns at locked prices, restore stock, and adjust party balance.
- **US-29 to US-32 & US-34 (Reports & Audit):** Product Stock Cardex (`StockMovement`), Price History (`PriceHistory`), Low Stock Alerts (`current_stock <= min_stock_alert`), Party Balance summary, and immutable Audit Log (`before_state` / `after_state` JSON diff).
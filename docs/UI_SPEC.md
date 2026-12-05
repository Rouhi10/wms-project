# UI_SPEC.md — Frontend Layout, Pages & UX Blueprint

## 1. Design System
- **Language & Direction:** 100% Persian (Farsi), `dir="rtl"`, Vazirmatn font, Persian digits where appropriate, currency in Toman (`تومان`).
- **Palette (Tailwind CSS):** Light mode (`bg-slate-50`, white cards with `border-slate-200`, `rounded-xl`).
  - Primary: Blue (`#2563EB`)
  - Success / Final / Receivable: Emerald (`#10B981`)
  - Warning / Low Stock / Draft: Amber (`#F59E0B`)
  - Danger / Stock Guard Error / Canceled / Payable: Rose (`#EF4444`)
- **App Shell (Pages 2–9):** Fixed right-side RTL Sidebar + Top Header Bar (page title, global quick search, operator badge, logout).

## 2. Pages (9 Pages + 3 Modals)
1. **Login (`/login`):** Centered card, username + password (show/hide toggle), error banner. No signup link.
2. **Dashboard (`/`):** 4 KPI cards (active products, low stock alerts, today's sales, party balance summary), quick action buttons, 2-column tables (Low Stock Alerts + Recent Finalized Invoices).
3. **Base Structure (`/settings/warehouse`):** 2 tabs:
   - *Warehouses & Shelves:* Master-detail 2-column layout.
   - *Categories & Tax:* Nested tree showing inherited/explicit tax badges.
4. **Products Catalog (`/products`) + Modal 1:** Live search (name/SKU), dropdown filters (warehouse, shelf, category), soft-deleted toggle, table with stock alert badges & actions. **Modal 1:** Add/Edit product with auto-calculated selling price and initial stock (on create).
5. **Parties (`/parties`) + Modal 2:** 3 tabs (Suppliers, Personal, Corporate), balance color badges. **Modal 2:** Dynamically requires `company_name` and `contact_person` when Corporate is selected.
6. **Invoices List (`/invoices`):** Type tabs (All, Sales, Purchase, Returns), status filter (`Draft`, `Final`, `Canceled`), date range, search, context-aware row actions.
7. **Invoice Builder & Detail (`/invoices/new`, `/invoices/:id`) + Modal 3:**
   - Sales/Purchase toggle, Party selector + Walk-in Guest checkbox, Payment Method.
   - Dynamic line items table showing live shelf stock under product name, inline red **Stock Guard** border/error if `qty > current_stock`, row discount %, auto category tax.
   - Footer: global discount %, total tax, bold net payable; Draft buttons (`ذخیره پیش‌نویس`, `تأیید و نهایی‌سازی`); Final read-only state with Price Lock badge + buttons (`چاپ`, `ثبت مرجوعی`, `ابطال`).
   - **Modal 3 (Split Print Preview — `@media print`):** Segmented toggle between:
     1. *Official Customer Invoice:* Full prices, discounts, tax, net total.
     2. *Warehouse Dispatch Slip:* Strictly NO prices; shows SKU, name, quantity, and **Shelf Code**.
8. **Returns (`/returns`):** Step 1: Search finalized parent invoice. Step 2: Table showing original qty, returned qty, remaining returnable cap, locked unit price, and bounded return qty input.
9. **Reports & Audit (`/reports`):** 4 tabs:
   - *Stock Cardex (`StockMovement`)*
   - *Price History (`PriceHistory` chart + table)*
   - *Party Balances & Low Stock Report*
   - *Audit Log (`AuditLog` table + Before/After JSON diff modal)*
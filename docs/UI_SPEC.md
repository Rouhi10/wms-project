# UI_SPEC.md — Frontend Layout, Pages & UX Blueprint

## 1. Design System & Shared Components
- **Language & Direction:** 100% Persian (Farsi), `dir="rtl"`, Vazirmatn font, Persian digits where appropriate, currency in Toman (`تومان`).
- **Palette (Tailwind CSS):** Light mode (`bg-slate-50`, white cards with `border-slate-200`, `rounded-xl`).
  - Primary: Blue (`#2563EB`)
  - Success / Final / Receivable: Emerald (`#10B981`)
  - Warning / Low Stock / Draft: Amber (`#F59E0B`)
  - Danger / Stock Guard Error / Canceled / Payable: Rose (`#EF4444`)
- **App Shell (Pages 2–9):** Fixed right-side RTL Sidebar + Top Header Bar (title, operator badge, logout).
- **Shared Utilities & Components:**
  - `ConfirmDeleteModal`: Reusable confirmation dialog for warehouse/product/party deactivation, shelf deletion, draft deletion, and invoice cancellation.
  - `Toast`: Non-blocking success/error notification banner.
  - `utils/formatters.js`: `formatToman`, `formatFaNumber`, `formatFaDate`, `extractApiError`.
  - `utils/validators.js`: Client-side validators matching backend/DB rules (`toEnglishDigits`, `validatePhone`, `validateHumanName`, `validateEntityName`, `validateAsciiCode`).

## 2. Pages (9 Pages + 4 Modals)
1. **Login (`/login`):** Centered card, username + password (show/hide toggle), error banner. No signup link.
2. **Dashboard (`/`):** 4 live KPI cards (active products, low stock alerts, today's/month sales, receivables vs. payables), quick action buttons (`فاکتور فروش جدید` -> `/invoices/new?doc_type=SALE`, `فاکتور خرید جدید` -> `/invoices/new?doc_type=PURCHASE`, `تعریف کالای جدید` -> `/products`), 2-column tables (Low Stock Alerts + 5 Recent Finalized Invoices).
3. **Warehouses & Categories (`/settings/warehouse` — «انبارها و دسته‌بندی‌ها»):** 2 tabs:
   - *Warehouses & Shelves:* Master-detail 2-column layout with create/edit/delete/reactivate warehouses (toggle inactive) and create/edit/delete shelves.
   - *Categories & Tax:* Collapsible card-grouped tree per root category showing explicit/inherited/default tax badges (`0..100%`), highlighting the category currently being edited.
4. **Products Catalog (`/products`) + Modal 1 (`ProductModal`):** Live search (name/SKU), dropdown filters (warehouse, shelf, category), inactive toggle, sortable column headers (asc/desc arrows, default: `name` asc), stock alert badges, row actions (Cardex shortcut -> `/reports?tab=cardex&product=<id>`, edit, delete, reactivate). **Modal 1:** Add/Edit product with ASCII-only SKU validation, whole-Toman prices, dual pricing mode toggle (`محاسبه با درصد سود` vs. `تعیین مستقیم قیمت فروش`), category effective tax preview, and `موجودی اول دوره` (on create only).
5. **Parties (`/parties` — «مدیریت طرفین حساب») + Modal 2 (`PartyModal`):** 3 tabs (Suppliers, Personal, Corporate), live search, inactive toggle, semantic balance badges (`بدهکار / طلب ما`, `بستانکار / بدهی ما`, `تسویه`), edit/deactivate/reactivate actions. **Modal 2:** Real-time field validation (phone digits `7..15`, human vs. entity names), dynamic required `company_name` and `contact_person` for Corporate, and notes field for Suppliers.
6. **Invoices List (`/invoices`):** Type tabs (All, Sales, Purchase, Returns), status filter (`Draft`, `Final`, `Canceled`), date range, search (invoice number / party name), context-aware row actions (edit/delete for Draft; view/print, return shortcut, and cancel for Final).
7. **Invoice Builder & Detail (`/invoices/new`, `/invoices/:id`) + Modal 3 (`SplitPrintModal`):**
   - Supports `?doc_type=SALE|PURCHASE` pre-selection on create.
   - Sales/Purchase toggle, Payment Method (`CASH`, `POS`, `CREDIT`), Party selector + Walk-in Guest checkbox (enabled for Cash/POS Sales only).
   - Dynamic line items table showing live shelf stock under product dropdown, inline red **Stock Guard** border/error when combined `qty > current_stock` on Sales, row discount %, auto category tax %, and row net total.
   - Summary footer: subtotal, total discounts, global discount %, total tax, bold net payable; `409 Conflict` structured alert banner; Draft buttons (`ذخیره پیش‌نویس`, `تأیید و نهایی‌سازی فاکتور`); Final read-only state with Price Lock badge + buttons (`ثبت مرجوعی`, `ابطال فاکتور`, `چاپ فاکتور / حواله`).
   - **Modal 3 (Split Print Preview — `@media print`):** Segmented toggle between:
     1. *Official Customer Invoice:* Full prices, discounts, tax, net total, signatures.
     2. *Warehouse Dispatch Slip:* Strictly NO prices; shows SKU, name, warehouse, **Shelf Code**, quantity, signatures.
8. **Returns (`/returns`):** Step 1: Search finalized parent invoice (supports `?invoice=` query param) or pick from recent finalized invoices. Step 2: Table showing original qty, returned qty, remaining returnable cap, locked unit price/discount/tax, bounded return qty input, live refund total, and printable return document on success.
9. **Reports & Audit (`/reports`):** 4 tabs (supports `?tab=cardex&product=<id>`):
   - *Stock Cardex (`StockMovement`)*
   - *Price History (`PriceHistory` responsive SVG line chart + table)*
   - *Party Balances & Low Stock Report*
   - *Audit Log (`AuditLog` table + Before/After JSON diff modal — Modal 4)*

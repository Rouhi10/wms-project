# AGENTS.md — Warehouse Management & Invoicing System (WMS)

Read `docs/SPEC.md`, `docs/ARCH.md`, `docs/UI_SPEC.md`, and `docs/TASKS.md` before writing code.

## Tech Stack & Monorepo Layout
- **Monorepo:**
  - `/backend`: Python 3.11+, Django 5.x, Django REST Framework (DRF), `djangorestframework-simplejwt`, PostgreSQL 16, `pytest` + `pytest-django`
  - `/frontend`: React 18+, Vite, Tailwind CSS, Axios, React Hook Form
  - `/docs`: Engineering specs and task tracker
- **Django Apps:** `apps.catalog`, `apps.parties`, `apps.invoicing`, `apps.audit` under `/backend/apps/`.
- **API Prefix:** All endpoints MUST be served under `/api/v1/`.

## Non-Negotiable Architectural Invariants
1. **Pragmatic Service Layer (No Fat Views):**
   - Put all business logic (Stock Guard, Price Lock, tax/discount math, returns, cancellation, balance updates) in `services.py` inside each app.
   - Views/ViewSets only handle HTTP, auth, serializer validation, calling services, and mapping domain exceptions to HTTP status codes.
2. **Strict Financial Precision:**
   - NEVER use `float` for prices, discounts, tax rates, totals, or balances.
   - Always use Python `Decimal` and Django `DecimalField(max_digits=15, decimal_places=2)`.
3. **Concurrency, Atomicity & Deadlock Prevention:**
   - Wrap invoice finalization, returns, and cancellations in `with transaction.atomic():`.
   - Always lock `Product` rows in deterministic ascending order before stock checks/updates: `Product.objects.filter(id__in=ids).order_by('id').select_for_update()`.
   - Domain errors (`InsufficientStockError`, `ReturnLimitExceededError`, `InvalidInvoiceStateError`) MUST propagate out of `transaction.atomic()` to trigger automatic DB rollback, and map to **HTTP `409 Conflict`** (NOT `400`).
4. **No Django Signals for Auditing:**
   - NEVER use `post_save`/`pre_delete` signals for `AuditLog`. Call `AuditService.log_event(user, action_type, target_model, target_id, before_state, after_state)` explicitly inside the same `transaction.atomic()` block.
5. **Soft Delete Only:**
   - Never hard-delete `Warehouse`, `Product`, or `Party`. Set `is_active = False` to preserve historical invoice integrity.
6. **UI Language & Direction:**
   - The entire React frontend MUST be **100% Persian (Farsi)** with strict **RTL (`dir="rtl"`)**, Vazirmatn font, and Toman currency formatting.
7. **XP / Testing Discipline:**
   - Every new service method MUST have `pytest-django` unit/service tests covering both happy paths and edge/error cases (especially Stock Guard, Price Lock, Return Cap, and Cancel constraints).
   - After completing any checklist item, update `docs/TASKS.md`.

## Explicit Out-of-Scope (Do NOT Implement)
- Online payment gateways (Shaparak/Zarinpal), double-entry accounting/general ledger, barcode scanner hardware integration, public user registration/signup, SMS/email notifications, or multi-shelf stock splitting for a single product.

## Git & Branching Rules (STRICT)
- **NEVER** commit, merge, or write new feature code directly on `main` or `develop`.
- Before starting any phase or task, check `git branch --show-current`.
- Always branch off `develop` using the naming convention `feature/phase<N>-<short-name>` (e.g., `feature/phase2-parties`, `feature/phase3-invoicing`).
- Use Conventional Commits (`feat(scope): ...`, `fix(scope): ...`, `test(scope): ...`, `docs: ...`).
- Never push directly to `main`; leave PR/merge to `develop` for human review.
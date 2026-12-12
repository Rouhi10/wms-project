import re
from collections import defaultdict
from decimal import Decimal
from django.core.exceptions import ValidationError
from django.db import transaction

from apps.invoicing.exceptions import InsufficientStockError
from .models import Warehouse, Shelf, Category, Product, StockMovement, PriceHistory

PERSIAN_CHAR_RE = re.compile(r'[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]')
ASCII_CODE_RE = re.compile(r'^[A-Za-z0-9._-]+$')


class StockGuardService:
    @staticmethod
    def register_initial_stock(product: Product, qty: int) -> StockMovement | None:
        if qty < 0:
            raise ValidationError({'initial_stock': 'موجودی اول دوره نمی‌تواند منفی باشد.'})
        if qty == 0:
            return None

        product.current_stock = qty
        product.save(update_fields=['current_stock'])

        return StockMovement.objects.create(
            product=product,
            movement_type=StockMovement.MovementType.INITIAL,
            quantity_change=qty,
            stock_after=qty,
        )

    @staticmethod
    def lock_products_for_update(product_ids: list[int]) -> dict[int, Product]:
        unique_ids = sorted(set(product_ids))
        if not unique_ids:
            return {}
        locked = (
            Product.objects.filter(id__in=unique_ids)
            .order_by('id')
            .select_for_update()
        )
        return {p.id: p for p in locked}

    @staticmethod
    def validate_stock_availability(locked_products: dict[int, Product], items) -> None:
        requested_totals: dict[int, int] = defaultdict(int)
        for item in items:
            pid = item.product_id if hasattr(item, 'product_id') else item['product_id']
            qty = item.quantity if hasattr(item, 'quantity') else item['quantity']
            requested_totals[pid] += int(qty)

        violations = []
        for pid in sorted(requested_totals.keys()):
            product = locked_products[pid]
            requested = requested_totals[pid]
            if requested > product.current_stock:
                violations.append({
                    'product_id': product.id,
                    'sku': product.sku,
                    'name': product.name,
                    'requested': requested,
                    'available': product.current_stock,
                })

        if violations:
            raise InsufficientStockError(
                'موجودی انبار برای یک یا چند کالا کافی نیست.',
                details=violations,
            )

    @staticmethod
    def apply_stock_change(
        product: Product,
        quantity_change: int,
        movement_type: str,
        invoice=None,
    ) -> StockMovement:
        new_stock = product.current_stock + quantity_change
        if new_stock < 0:
            raise InsufficientStockError(
                'موجودی انبار کافی نیست.',
                details=[{
                    'product_id': product.id,
                    'sku': product.sku,
                    'name': product.name,
                    'requested': abs(quantity_change),
                    'available': product.current_stock,
                }],
            )

        product.current_stock = new_stock
        product.save(update_fields=['current_stock'])

        return StockMovement.objects.create(
            product=product,
            invoice=invoice,
            movement_type=movement_type,
            quantity_change=quantity_change,
            stock_after=new_stock,
        )


class CatalogService:
    @staticmethod
    def _validate_non_empty_name(value: str | None, field: str, label: str):
        if value is not None and len(value.strip()) < 2:
            raise ValidationError({field: f'{label} باید حداقل ۲ کاراکتر باشد.'})

    @staticmethod
    def _validate_code(value: str | None, field: str, label: str):
        if value is not None:
            cleaned = value.strip()
            if not cleaned or PERSIAN_CHAR_RE.search(cleaned) or not ASCII_CODE_RE.match(cleaned):
                raise ValidationError({field: f'{label} باید فقط شامل حروف انگلیسی، اعداد و علامت‌های (- _ .) بدون فاصله باشد.'})

    @staticmethod
    def create_warehouse(name: str, address: str = '') -> Warehouse:
        CatalogService._validate_non_empty_name(name, 'name', 'نام انبار')
        return Warehouse.objects.create(name=name.strip(), address=(address or '').strip())

    @staticmethod
    def update_warehouse(warehouse: Warehouse, data: dict) -> Warehouse:
        if 'name' in data:
            CatalogService._validate_non_empty_name(data['name'], 'name', 'نام انبار')
            warehouse.name = data['name'].strip()
        if 'address' in data:
            warehouse.address = (data['address'] or '').strip()
        if 'is_active' in data:
            warehouse.is_active = data['is_active']
        warehouse.save()
        return warehouse

    @staticmethod
    def soft_delete_warehouse(warehouse: Warehouse) -> Warehouse:
        warehouse.is_active = False
        warehouse.save(update_fields=['is_active'])
        return warehouse

    @staticmethod
    def create_shelf(warehouse: Warehouse, code: str) -> Shelf:
        if not warehouse.is_active:
            raise ValidationError({'warehouse': 'افزودن قفسه به انبار غیرفعال مجاز نیست.'})
        CatalogService._validate_code(code, 'code', 'کد قفسه')
        return Shelf.objects.create(warehouse=warehouse, code=code.strip())

    @staticmethod
    def update_shelf(shelf: Shelf, data: dict) -> Shelf:
        warehouse = data.get('warehouse', shelf.warehouse)
        if not warehouse.is_active:
            raise ValidationError({'warehouse': 'انتقال قفسه به انبار غیرفعال مجاز نیست.'})
        if 'code' in data:
            CatalogService._validate_code(data['code'], 'code', 'کد قفسه')
            shelf.code = data['code'].strip()
        if 'warehouse' in data:
            shelf.warehouse = data['warehouse']
        shelf.save()
        return shelf

    @staticmethod
    def _validate_category_tax(tax_rate: Decimal | None):
        if tax_rate is not None and (tax_rate < Decimal('0.00') or tax_rate > Decimal('100.00')):
            raise ValidationError({'tax_rate': 'نرخ مالیات باید بین ۰ تا ۱۰۰ درصد باشد.'})

    @staticmethod
    def _validate_category_parent(category: Category, parent: Category | None):
        if parent is None:
            return
        if category.pk is not None and parent.pk == category.pk:
            raise ValidationError({'parent': 'دسته‌بندی نمی‌تواند والد خودش باشد.'})
        visited = set()
        current = parent
        while current is not None:
            if category.pk is not None and current.pk == category.pk:
                raise ValidationError({'parent': 'ایجاد حلقه در سلسله‌مراتب دسته‌بندی مجاز نیست.'})
            if current.pk in visited:
                break
            visited.add(current.pk)
            current = current.parent

    @staticmethod
    def create_category(name: str, parent: Category | None = None, tax_rate: Decimal | None = None) -> Category:
        CatalogService._validate_non_empty_name(name, 'name', 'نام دسته‌بندی')
        CatalogService._validate_category_tax(tax_rate)
        return Category.objects.create(name=name.strip(), parent=parent, tax_rate=tax_rate)

    @staticmethod
    def update_category(category: Category, data: dict) -> Category:
        if 'name' in data:
            CatalogService._validate_non_empty_name(data['name'], 'name', 'نام دسته‌بندی')
        if 'tax_rate' in data:
            CatalogService._validate_category_tax(data['tax_rate'])
        if 'parent' in data:
            CatalogService._validate_category_parent(category, data['parent'])
        for field in ('name', 'parent', 'tax_rate'):
            if field in data:
                val = data[field].strip() if field == 'name' else data[field]
                setattr(category, field, val)
        category.save()
        return category

    @staticmethod
    def _validate_sku(sku: str | None):
        if sku is not None:
            CatalogService._validate_code(sku, 'sku', 'کد کالا (SKU)')

    @staticmethod
    def _validate_product_numbers(data: dict):
        for field, label in (
            ('last_purchase_price', 'قیمت خرید'),
            ('selling_price', 'قیمت فروش'),
        ):
            val = data.get(field)
            if val is not None:
                if val < 0:
                    raise ValidationError({field: f'{label} نمی‌تواند منفی باشد.'})
                if val % Decimal('1') != Decimal('0'):
                    raise ValidationError({field: f'{label} به تومان باید عدد صحیح (بدون اعشار) باشد.'})

        margin = data.get('profit_margin_pct')
        if margin is not None and (margin < Decimal('0.00') or margin > Decimal('100.00')):
            raise ValidationError({'profit_margin_pct': 'درصد سود باید بین ۰ تا ۱۰۰ درصد باشد.'})

        min_alert = data.get('min_stock_alert')
        if min_alert is not None and min_alert < 0:
            raise ValidationError({'min_stock_alert': 'حداقل موجودی هشدار نمی‌تواند منفی باشد.'})

    @staticmethod
    def create_product(data: dict, initial_stock: int, user) -> Product:
        CatalogService._validate_non_empty_name(data.get('name'), 'name', 'نام کالا')
        CatalogService._validate_sku(data.get('sku'))
        CatalogService._validate_product_numbers(data)
        if initial_stock < 0:
            raise ValidationError({'initial_stock': 'موجودی اول دوره نمی‌تواند منفی باشد.'})

        with transaction.atomic():
            product = Product(
                sku=data['sku'].strip(),
                name=data['name'].strip(),
                category=data['category'],
                shelf=data['shelf'],
                min_stock_alert=data.get('min_stock_alert', 0),
                last_purchase_price=data['last_purchase_price'],
                profit_margin_pct=data.get('profit_margin_pct', Decimal('0.00')),
                is_active=data.get('is_active', True),
            )
            if data.get('selling_price') is not None:
                product.selling_price = data['selling_price']
            else:
                product.selling_price = product.calculate_selling_price()
            product.save()

            StockGuardService.register_initial_stock(product, initial_stock)
            return product

    @staticmethod
    def update_product(product: Product, data: dict, user) -> Product:
        if 'name' in data:
            CatalogService._validate_non_empty_name(data['name'], 'name', 'نام کالا')
        CatalogService._validate_sku(data.get('sku'))
        CatalogService._validate_product_numbers(data)

        with transaction.atomic():
            old_purchase_price = product.last_purchase_price
            old_selling_price = product.selling_price

            price_inputs_changed = (
                ('last_purchase_price' in data and data['last_purchase_price'] != old_purchase_price)
                or ('profit_margin_pct' in data and data['profit_margin_pct'] != product.profit_margin_pct)
            )

            for field in (
                'sku',
                'name',
                'category',
                'shelf',
                'min_stock_alert',
                'last_purchase_price',
                'profit_margin_pct',
                'is_active',
            ):
                if field in data:
                    setattr(product, field, data[field])

            if 'selling_price' in data and data['selling_price'] is not None:
                product.selling_price = data['selling_price']
            elif price_inputs_changed:
                product.selling_price = product.calculate_selling_price()

            product.save()

            if (
                product.last_purchase_price != old_purchase_price
                or product.selling_price != old_selling_price
            ):
                PriceHistory.objects.create(
                    product=product,
                    changed_by=user,
                    old_purchase_price=old_purchase_price,
                    new_purchase_price=product.last_purchase_price,
                    old_selling_price=old_selling_price,
                    new_selling_price=product.selling_price,
                )

            return product

    @staticmethod
    def soft_delete_product(product: Product) -> Product:
        product.is_active = False
        product.save(update_fields=['is_active'])
        return product

import re
from decimal import Decimal
from django.core.exceptions import ValidationError
from django.db import transaction

from .models import Warehouse, Shelf, Category, Product, StockMovement, PriceHistory

PERSIAN_CHAR_RE = re.compile(r'[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]')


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


class CatalogService:
    @staticmethod
    def create_warehouse(name: str, address: str = '') -> Warehouse:
        return Warehouse.objects.create(name=name, address=address)

    @staticmethod
    def update_warehouse(warehouse: Warehouse, data: dict) -> Warehouse:
        for field in ('name', 'address', 'is_active'):
            if field in data:
                setattr(warehouse, field, data[field])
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
        return Shelf.objects.create(warehouse=warehouse, code=code)

    @staticmethod
    def update_shelf(shelf: Shelf, data: dict) -> Shelf:
        warehouse = data.get('warehouse', shelf.warehouse)
        if not warehouse.is_active:
            raise ValidationError({'warehouse': 'انتقال قفسه به انبار غیرفعال مجاز نیست.'})
        if 'warehouse' in data:
            shelf.warehouse = data['warehouse']
        if 'code' in data:
            shelf.code = data['code']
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
        CatalogService._validate_category_tax(tax_rate)
        return Category.objects.create(name=name, parent=parent, tax_rate=tax_rate)

    @staticmethod
    def update_category(category: Category, data: dict) -> Category:
        if 'tax_rate' in data:
            CatalogService._validate_category_tax(data['tax_rate'])
        if 'parent' in data:
            CatalogService._validate_category_parent(category, data['parent'])
        for field in ('name', 'parent', 'tax_rate'):
            if field in data:
                setattr(category, field, data[field])
        category.save()
        return category

    @staticmethod
    def _validate_sku(sku: str | None):
        if sku is not None and PERSIAN_CHAR_RE.search(sku):
            raise ValidationError({'sku': 'کد کالا (SKU) نباید شامل حروف فارسی باشد.'})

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
        CatalogService._validate_sku(data.get('sku'))
        CatalogService._validate_product_numbers(data)
        if initial_stock < 0:
            raise ValidationError({'initial_stock': 'موجودی اول دوره نمی‌تواند منفی باشد.'})

        with transaction.atomic():
            product = Product(
                sku=data['sku'],
                name=data['name'],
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

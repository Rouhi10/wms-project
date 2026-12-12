from decimal import Decimal, ROUND_HALF_UP
from django.conf import settings
from django.db import models
from django.db.models import Q


class Warehouse(models.Model):
    name = models.CharField(max_length=150, unique=True)
    address = models.TextField(blank=True, default='')
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ['id']
        constraints = [
            models.CheckConstraint(
                condition=~Q(name=''),
                name='chk_warehouse_name_not_empty',
            )
        ]

    def __str__(self):
        return self.name


class Shelf(models.Model):
    warehouse = models.ForeignKey(
        Warehouse,
        on_delete=models.PROTECT,
        related_name='shelves',
    )
    code = models.CharField(max_length=50)

    class Meta:
        ordering = ['warehouse_id', 'code']
        constraints = [
            models.UniqueConstraint(
                fields=['warehouse', 'code'],
                name='unique_shelf_per_warehouse',
            ),
            models.CheckConstraint(
                condition=~Q(code=''),
                name='chk_shelf_code_not_empty',
            ),
        ]

    def __str__(self):
        return f'{self.warehouse.name} - {self.code}'


class Category(models.Model):
    parent = models.ForeignKey(
        'self',
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name='children',
    )
    name = models.CharField(max_length=150)
    tax_rate = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        null=True,
        blank=True,
    )

    class Meta:
        ordering = ['id']
        verbose_name_plural = 'Categories'
        constraints = [
            models.CheckConstraint(
                condition=~Q(name=''),
                name='chk_category_name_not_empty',
            ),
            models.CheckConstraint(
                condition=Q(tax_rate__isnull=True) | (Q(tax_rate__gte=0) & Q(tax_rate__lte=100)),
                name='chk_category_tax_range',
            ),
        ]

    def __str__(self):
        return self.name

    def get_effective_tax_rate(self) -> Decimal:
        visited = set()
        current = self
        while current is not None:
            if current.id is not None:
                if current.id in visited:
                    break
                visited.add(current.id)
            if current.tax_rate is not None:
                return current.tax_rate
            current = current.parent
        return Decimal('0.00')


class Product(models.Model):
    sku = models.CharField(max_length=64, unique=True)
    name = models.CharField(max_length=255)
    category = models.ForeignKey(
        Category,
        on_delete=models.PROTECT,
        related_name='products',
    )
    shelf = models.ForeignKey(
        Shelf,
        on_delete=models.PROTECT,
        related_name='products',
    )
    current_stock = models.IntegerField(default=0)
    min_stock_alert = models.IntegerField(default=0)
    last_purchase_price = models.DecimalField(max_digits=15, decimal_places=2)
    profit_margin_pct = models.DecimalField(
        max_digits=6,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    selling_price = models.DecimalField(max_digits=15, decimal_places=2)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ['id']
        indexes = [
            models.Index(fields=['shelf', 'is_active'], name='idx_product_shelf_active'),
            models.Index(fields=['category', 'is_active'], name='idx_product_cat_active'),
        ]
        constraints = [
            models.CheckConstraint(
                condition=~Q(sku='') & ~Q(name=''),
                name='chk_product_sku_name_not_empty',
            ),
            models.CheckConstraint(
                condition=Q(current_stock__gte=0) & Q(min_stock_alert__gte=0),
                name='chk_product_stock_non_neg',
            ),
            models.CheckConstraint(
                condition=Q(last_purchase_price__gte=0) & Q(selling_price__gte=0),
                name='chk_product_prices_non_neg',
            ),
            models.CheckConstraint(
                condition=Q(profit_margin_pct__gte=0) & Q(profit_margin_pct__lte=100),
                name='chk_product_margin_range',
            ),
        ]

    def __str__(self):
        return f'{self.sku} - {self.name}'

    def calculate_selling_price(self) -> Decimal:
        multiplier = Decimal('1') + (self.profit_margin_pct / Decimal('100'))
        return (self.last_purchase_price * multiplier).quantize(
            Decimal('1'),
            rounding=ROUND_HALF_UP,
        )

    def is_below_alert_limit(self) -> bool:
        return self.current_stock <= self.min_stock_alert


class StockMovement(models.Model):
    class MovementType(models.TextChoices):
        INITIAL = 'INITIAL', 'Initial'
        IN = 'IN', 'In'
        OUT = 'OUT', 'Out'
        RETURN_IN = 'RETURN_IN', 'Return In'
        RETURN_OUT = 'RETURN_OUT', 'Return Out'
        CANCEL_REVERSAL = 'CANCEL_REVERSAL', 'Cancel Reversal'

    product = models.ForeignKey(
        Product,
        on_delete=models.PROTECT,
        related_name='stock_movements',
    )
    invoice = models.ForeignKey(
        'invoicing.Invoice',
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name='stock_movements',
    )
    movement_type = models.CharField(max_length=20, choices=MovementType.choices)
    quantity_change = models.IntegerField()
    stock_after = models.IntegerField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at', '-id']

    def __str__(self):
        return f'{self.product.sku} ({self.movement_type}): {self.quantity_change}'


class PriceHistory(models.Model):
    product = models.ForeignKey(
        Product,
        on_delete=models.PROTECT,
        related_name='price_histories',
    )
    changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='price_changes',
    )
    source_invoice = models.ForeignKey(
        'invoicing.Invoice',
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name='price_histories',
    )
    old_purchase_price = models.DecimalField(max_digits=15, decimal_places=2)
    new_purchase_price = models.DecimalField(max_digits=15, decimal_places=2)
    old_selling_price = models.DecimalField(max_digits=15, decimal_places=2)
    new_selling_price = models.DecimalField(max_digits=15, decimal_places=2)
    changed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-changed_at', '-id']
        verbose_name_plural = 'Price Histories'

    def __str__(self):
        return f'{self.product.sku} @ {self.changed_at}'

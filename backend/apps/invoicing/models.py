from decimal import Decimal
from django.conf import settings
from django.db import models
from django.db.models import F, Q


class Invoice(models.Model):
    class DocType(models.TextChoices):
        SALE = 'SALE', 'فروش'
        PURCHASE = 'PURCHASE', 'خرید'
        RETURN_SALE = 'RETURN_SALE', 'مرجوعی فروش'
        RETURN_PURCHASE = 'RETURN_PURCHASE', 'مرجوعی خرید'

    class Status(models.TextChoices):
        DRAFT = 'DRAFT', 'پیش‌نویس'
        FINAL = 'FINAL', 'نهایی'
        CANCELED = 'CANCELED', 'باطل'

    class PaymentMethod(models.TextChoices):
        CASH = 'CASH', 'نقدی'
        POS = 'POS', 'کارتخوان'
        CREDIT = 'CREDIT', 'نسیه'

    invoice_number = models.CharField(max_length=32, unique=True)
    doc_type = models.CharField(max_length=20, choices=DocType.choices)
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.DRAFT,
    )
    payment_method = models.CharField(
        max_length=20,
        choices=PaymentMethod.choices,
        default=PaymentMethod.CASH,
    )
    party = models.ForeignKey(
        'parties.Party',
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name='invoices',
    )
    parent_invoice = models.ForeignKey(
        'self',
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name='return_invoices',
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='created_invoices',
    )
    global_discount_pct = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    subtotal = models.DecimalField(
        max_digits=15,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    total_discount = models.DecimalField(
        max_digits=15,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    total_tax = models.DecimalField(
        max_digits=15,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    net_payable = models.DecimalField(
        max_digits=15,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    created_at = models.DateTimeField(auto_now_add=True)
    finalized_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at', '-id']
        indexes = [
            models.Index(fields=['doc_type', 'status'], name='idx_inv_type_status'),
            models.Index(fields=['created_at'], name='idx_inv_created_at'),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(doc_type__in=['SALE', 'PURCHASE', 'RETURN_SALE', 'RETURN_PURCHASE']),
                name='chk_inv_doc_type',
            ),
            models.CheckConstraint(
                condition=Q(status__in=['DRAFT', 'FINAL', 'CANCELED']),
                name='chk_inv_status',
            ),
            models.CheckConstraint(
                condition=Q(payment_method__in=['CASH', 'POS', 'CREDIT']),
                name='chk_inv_payment_method',
            ),
            models.CheckConstraint(
                condition=Q(global_discount_pct__gte=0) & Q(global_discount_pct__lte=100),
                name='chk_inv_global_discount_range',
            ),
            models.CheckConstraint(
                condition=(
                    Q(subtotal__gte=0)
                    & Q(total_discount__gte=0)
                    & Q(total_tax__gte=0)
                    & Q(net_payable__gte=0)
                ),
                name='chk_inv_totals_non_neg',
            ),
        ]

    def __str__(self):
        return f'{self.invoice_number} ({self.doc_type} - {self.status})'


class InvoiceItem(models.Model):
    invoice = models.ForeignKey(
        Invoice,
        on_delete=models.CASCADE,
        related_name='items',
    )
    product = models.ForeignKey(
        'catalog.Product',
        on_delete=models.PROTECT,
        related_name='invoice_items',
    )
    quantity = models.PositiveIntegerField()
    returned_quantity = models.PositiveIntegerField(default=0)
    unit_price = models.DecimalField(
        max_digits=15,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    unit_cost_at_sale = models.DecimalField(
        max_digits=15,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    row_discount_pct = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    tax_rate = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    tax_amount = models.DecimalField(
        max_digits=15,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    line_total = models.DecimalField(
        max_digits=15,
        decimal_places=2,
        default=Decimal('0.00'),
    )

    class Meta:
        ordering = ['id']
        constraints = [
            models.CheckConstraint(
                condition=Q(quantity__gt=0),
                name='chk_invitem_qty_positive',
            ),
            models.CheckConstraint(
                condition=Q(returned_quantity__lte=F('quantity')),
                name='chk_invitem_returned_lte_qty',
            ),
            models.CheckConstraint(
                condition=(
                    Q(unit_price__gte=0)
                    & Q(unit_cost_at_sale__gte=0)
                    & Q(tax_amount__gte=0)
                    & Q(line_total__gte=0)
                ),
                name='chk_invitem_prices_non_neg',
            ),
            models.CheckConstraint(
                condition=(
                    Q(row_discount_pct__gte=0)
                    & Q(row_discount_pct__lte=100)
                    & Q(tax_rate__gte=0)
                    & Q(tax_rate__lte=100)
                ),
                name='chk_invitem_pct_range',
            ),
        ]

    def __str__(self):
        return f'{self.invoice.invoice_number} - {self.product.sku} x{self.quantity}'

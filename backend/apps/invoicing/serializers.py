from decimal import Decimal
from rest_framework import serializers

from apps.catalog.models import Product
from .models import Invoice, InvoiceItem


class InvoiceItemInputSerializer(serializers.Serializer):
    product = serializers.PrimaryKeyRelatedField(queryset=Product.objects.all())
    quantity = serializers.IntegerField(min_value=1)
    unit_price = serializers.DecimalField(
        max_digits=15,
        decimal_places=2,
        min_value=Decimal('0.00'),
        required=False,
        allow_null=True,
    )
    row_discount_pct = serializers.DecimalField(
        max_digits=5,
        decimal_places=2,
        min_value=Decimal('0.00'),
        max_value=Decimal('100.00'),
        required=False,
        default=Decimal('0.00'),
    )


class ReturnItemInputSerializer(serializers.Serializer):
    invoice_item_id = serializers.IntegerField(required=False)
    product_id = serializers.IntegerField(required=False)
    quantity = serializers.IntegerField(min_value=1)

    def validate(self, attrs):
        if attrs.get('invoice_item_id') is None and attrs.get('product_id') is None:
            raise serializers.ValidationError('شناسه ردیف فاکتور یا شناسه کالا الزامی است.')
        return attrs


class ReturnCreateSerializer(serializers.Serializer):
    items = ReturnItemInputSerializer(many=True, allow_empty=False)


class InvoiceItemDetailSerializer(serializers.ModelSerializer):
    product_sku = serializers.CharField(source='product.sku', read_only=True)
    product_name = serializers.CharField(source='product.name', read_only=True)
    shelf_code = serializers.CharField(source='product.shelf.code', read_only=True)
    warehouse_name = serializers.CharField(source='product.shelf.warehouse.name', read_only=True)
    current_stock = serializers.IntegerField(source='product.current_stock', read_only=True)

    class Meta:
        model = InvoiceItem
        fields = [
            'id',
            'product',
            'product_sku',
            'product_name',
            'shelf_code',
            'warehouse_name',
            'current_stock',
            'quantity',
            'returned_quantity',
            'unit_price',
            'unit_cost_at_sale',
            'row_discount_pct',
            'tax_rate',
            'tax_amount',
            'line_total',
        ]


class InvoiceListSerializer(serializers.ModelSerializer):
    party_name = serializers.CharField(source='party.name', read_only=True, default=None)
    created_by_username = serializers.CharField(source='created_by.username', read_only=True)
    items_count = serializers.IntegerField(source='items.count', read_only=True)
    parent_invoice_number = serializers.CharField(
        source='parent_invoice.invoice_number', read_only=True, default=None
    )
    has_returns = serializers.SerializerMethodField()

    class Meta:
        model = Invoice
        fields = [
            'id',
            'invoice_number',
            'doc_type',
            'status',
            'payment_method',
            'party',
            'party_name',
            'parent_invoice',
            'parent_invoice_number',
            'has_returns',
            'created_by_username',
            'global_discount_pct',
            'subtotal',
            'total_discount',
            'total_tax',
            'net_payable',
            'items_count',
            'created_at',
            'finalized_at',
        ]

    def get_has_returns(self, obj) -> bool:
        return obj.return_invoices.exists()


class InvoiceDetailSerializer(serializers.ModelSerializer):
    party_name = serializers.CharField(source='party.name', read_only=True, default=None)
    party_company_name = serializers.CharField(source='party.company_name', read_only=True, default='')
    party_phone = serializers.CharField(source='party.phone', read_only=True, default='')
    party_address = serializers.CharField(source='party.address', read_only=True, default='')
    created_by_username = serializers.CharField(source='created_by.username', read_only=True)
    parent_invoice_number = serializers.CharField(
        source='parent_invoice.invoice_number', read_only=True, default=None
    )
    has_returns = serializers.SerializerMethodField()
    items = InvoiceItemDetailSerializer(many=True, read_only=True)

    class Meta:
        model = Invoice
        fields = [
            'id',
            'invoice_number',
            'doc_type',
            'status',
            'payment_method',
            'party',
            'party_name',
            'party_company_name',
            'party_phone',
            'party_address',
            'parent_invoice',
            'parent_invoice_number',
            'has_returns',
            'created_by',
            'created_by_username',
            'global_discount_pct',
            'subtotal',
            'total_discount',
            'total_tax',
            'net_payable',
            'created_at',
            'finalized_at',
            'items',
        ]

    def get_has_returns(self, obj) -> bool:
        return obj.return_invoices.exists()


class InvoiceWriteSerializer(serializers.ModelSerializer):
    items = InvoiceItemInputSerializer(many=True, allow_empty=False)
    global_discount_pct = serializers.DecimalField(
        max_digits=5,
        decimal_places=2,
        min_value=Decimal('0.00'),
        max_value=Decimal('100.00'),
        required=False,
        default=Decimal('0.00'),
    )

    class Meta:
        model = Invoice
        fields = [
            'doc_type',
            'payment_method',
            'party',
            'global_discount_pct',
            'items',
        ]

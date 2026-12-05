import re
from decimal import Decimal
from rest_framework import serializers
from rest_framework.validators import UniqueTogetherValidator

from .models import Warehouse, Shelf, Category, Product

PERSIAN_CHAR_RE = re.compile(r'[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]')


class WarehouseSerializer(serializers.ModelSerializer):
    class Meta:
        model = Warehouse
        fields = ['id', 'name', 'address', 'is_active']


class ShelfSerializer(serializers.ModelSerializer):
    warehouse_name = serializers.CharField(source='warehouse.name', read_only=True)

    class Meta:
        model = Shelf
        fields = ['id', 'warehouse', 'warehouse_name', 'code']
        validators = [
            UniqueTogetherValidator(
                queryset=Shelf.objects.all(),
                fields=['warehouse', 'code'],
                message='کد قفسه در این انبار تکراری است.',
            )
        ]


class CategorySerializer(serializers.ModelSerializer):
    effective_tax_rate = serializers.SerializerMethodField()
    is_tax_inherited = serializers.SerializerMethodField()

    class Meta:
        model = Category
        fields = [
            'id',
            'parent',
            'name',
            'tax_rate',
            'effective_tax_rate',
            'is_tax_inherited',
        ]

    def validate_tax_rate(self, value):
        if value is not None and (value < Decimal('0.00') or value > Decimal('100.00')):
            raise serializers.ValidationError('نرخ مالیات باید بین ۰ تا ۱۰۰ درصد باشد.')
        return value

    def get_effective_tax_rate(self, obj) -> str:
        return f'{obj.get_effective_tax_rate():.2f}'

    def get_is_tax_inherited(self, obj) -> bool:
        return obj.tax_rate is None and obj.parent_id is not None


class ProductSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source='category.name', read_only=True)
    shelf_code = serializers.CharField(source='shelf.code', read_only=True)
    warehouse_id = serializers.IntegerField(source='shelf.warehouse_id', read_only=True)
    warehouse_name = serializers.CharField(source='shelf.warehouse.name', read_only=True)
    effective_tax_rate = serializers.SerializerMethodField()
    is_below_alert_limit = serializers.BooleanField(read_only=True)

    selling_price = serializers.DecimalField(
        max_digits=15,
        decimal_places=2,
        min_value=Decimal('0.00'),
        required=False,
        allow_null=True,
    )
    last_purchase_price = serializers.DecimalField(
        max_digits=15,
        decimal_places=2,
        min_value=Decimal('0.00'),
    )
    profit_margin_pct = serializers.DecimalField(
        max_digits=6,
        decimal_places=2,
        min_value=Decimal('0.00'),
        max_value=Decimal('100.00'),
        required=False,
        default=Decimal('0.00'),
    )
    min_stock_alert = serializers.IntegerField(min_value=0, required=False, default=0)
    initial_stock = serializers.IntegerField(
        min_value=0,
        required=False,
        default=0,
        write_only=True,
    )

    class Meta:
        model = Product
        fields = [
            'id',
            'sku',
            'name',
            'category',
            'category_name',
            'shelf',
            'shelf_code',
            'warehouse_id',
            'warehouse_name',
            'current_stock',
            'min_stock_alert',
            'last_purchase_price',
            'profit_margin_pct',
            'selling_price',
            'initial_stock',
            'effective_tax_rate',
            'is_below_alert_limit',
            'is_active',
        ]
        read_only_fields = ['current_stock']

    def validate_sku(self, value):
        if PERSIAN_CHAR_RE.search(value):
            raise serializers.ValidationError('کد کالا (SKU) نباید شامل حروف فارسی باشد.')
        return value

    def validate_last_purchase_price(self, value):
        if value % Decimal('1') != Decimal('0'):
            raise serializers.ValidationError('قیمت خرید به تومان باید عدد صحیح (بدون اعشار) باشد.')
        return value

    def validate_selling_price(self, value):
        if value is not None and value % Decimal('1') != Decimal('0'):
            raise serializers.ValidationError('قیمت فروش به تومان باید عدد صحیح (بدون اعشار) باشد.')
        return value

    def get_effective_tax_rate(self, obj) -> str:
        return f'{obj.category.get_effective_tax_rate():.2f}'

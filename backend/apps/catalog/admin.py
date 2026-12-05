from django.contrib import admin
from .models import Warehouse, Shelf, Category, Product, StockMovement, PriceHistory


@admin.register(Warehouse)
class WarehouseAdmin(admin.ModelAdmin):
    list_display = ('id', 'name', 'is_active')
    list_filter = ('is_active',)
    search_fields = ('name',)


@admin.register(Shelf)
class ShelfAdmin(admin.ModelAdmin):
    list_display = ('id', 'warehouse', 'code')
    list_filter = ('warehouse',)
    search_fields = ('code',)


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ('id', 'name', 'parent', 'tax_rate')
    search_fields = ('name',)


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ('id', 'sku', 'name', 'category', 'shelf', 'current_stock', 'selling_price', 'is_active')
    list_filter = ('is_active', 'category', 'shelf__warehouse')
    search_fields = ('sku', 'name')


@admin.register(StockMovement)
class StockMovementAdmin(admin.ModelAdmin):
    list_display = ('id', 'product', 'movement_type', 'quantity_change', 'stock_after', 'created_at')
    list_filter = ('movement_type',)


@admin.register(PriceHistory)
class PriceHistoryAdmin(admin.ModelAdmin):
    list_display = ('id', 'product', 'changed_by', 'old_selling_price', 'new_selling_price', 'changed_at')

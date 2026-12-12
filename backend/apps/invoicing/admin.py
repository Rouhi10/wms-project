from django.contrib import admin
from .models import Invoice, InvoiceItem


class InvoiceItemInline(admin.TabularInline):
    model = InvoiceItem
    extra = 0


@admin.register(Invoice)
class InvoiceAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'invoice_number',
        'doc_type',
        'status',
        'payment_method',
        'party',
        'net_payable',
        'created_at',
        'finalized_at',
    )
    list_filter = ('doc_type', 'status', 'payment_method')
    search_fields = ('invoice_number', 'party__name')
    inlines = [InvoiceItemInline]


@admin.register(InvoiceItem)
class InvoiceItemAdmin(admin.ModelAdmin):
    list_display = ('id', 'invoice', 'product', 'quantity', 'unit_price', 'line_total')

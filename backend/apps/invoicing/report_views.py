from decimal import Decimal
from django.db.models import F, Sum
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.response import Response

from apps.catalog.models import PriceHistory, Product, StockMovement
from apps.parties.models import Party
from .models import Invoice


@api_view(['GET'])
def dashboard_report(request):
    today = timezone.localdate()

    active_products_count = Product.objects.filter(is_active=True).count()
    low_stock_qs = (
        Product.objects.filter(is_active=True, current_stock__lte=F('min_stock_alert'))
        .select_related('shelf', 'shelf__warehouse')
        .order_by('current_stock', 'id')
    )
    low_stock_count = low_stock_qs.count()

    final_sales = Invoice.objects.filter(
        status=Invoice.Status.FINAL,
        doc_type=Invoice.DocType.SALE,
    )
    today_sales = final_sales.filter(finalized_at__date=today).aggregate(
        total=Sum('net_payable')
    )['total'] or Decimal('0.00')
    month_sales = final_sales.filter(
        finalized_at__year=today.year,
        finalized_at__month=today.month,
    ).aggregate(total=Sum('net_payable'))['total'] or Decimal('0.00')

    active_parties = Party.objects.filter(is_active=True)
    total_receivables = active_parties.filter(balance__gt=0).aggregate(
        total=Sum('balance')
    )['total'] or Decimal('0.00')
    total_payables = abs(
        active_parties.filter(balance__lt=0).aggregate(total=Sum('balance'))['total']
        or Decimal('0.00')
    )

    low_stock_items = [
        {
            'id': p.id,
            'sku': p.sku,
            'name': p.name,
            'current_stock': p.current_stock,
            'min_stock_alert': p.min_stock_alert,
            'shelf_code': p.shelf.code,
            'warehouse_name': p.shelf.warehouse.name,
        }
        for p in low_stock_qs[:10]
    ]

    recent_final = (
        Invoice.objects.filter(status=Invoice.Status.FINAL)
        .select_related('party')
        .order_by('-finalized_at', '-id')[:5]
    )
    recent_final_invoices = [
        {
            'id': inv.id,
            'invoice_number': inv.invoice_number,
            'doc_type': inv.doc_type,
            'party_name': inv.party.name if inv.party else None,
            'payment_method': inv.payment_method,
            'net_payable': f'{inv.net_payable:.2f}',
            'finalized_at': inv.finalized_at,
            'created_at': inv.created_at,
        }
        for inv in recent_final
    ]

    return Response({
        'active_products_count': active_products_count,
        'low_stock_count': low_stock_count,
        'today_sales_total': f'{today_sales:.2f}',
        'month_sales_total': f'{month_sales:.2f}',
        'total_receivables': f'{total_receivables:.2f}',
        'total_payables': f'{total_payables:.2f}',
        'low_stock_items': low_stock_items,
        'recent_final_invoices': recent_final_invoices,
    })


@api_view(['GET'])
def cardex_report(request):
    qs = StockMovement.objects.select_related('product', 'invoice').order_by('-created_at', '-id')

    product_id = request.query_params.get('product', '').strip()
    if product_id:
        qs = qs.filter(product_id=product_id)

    movement_type = request.query_params.get('movement_type', '').strip()
    if movement_type:
        qs = qs.filter(movement_type=movement_type)

    date_from = request.query_params.get('date_from', '').strip()
    if date_from:
        qs = qs.filter(created_at__date__gte=date_from)

    date_to = request.query_params.get('date_to', '').strip()
    if date_to:
        qs = qs.filter(created_at__date__lte=date_to)

    data = [
        {
            'id': m.id,
            'product': m.product_id,
            'product_sku': m.product.sku,
            'product_name': m.product.name,
            'invoice': m.invoice_id,
            'invoice_number': m.invoice.invoice_number if m.invoice else None,
            'movement_type': m.movement_type,
            'quantity_change': m.quantity_change,
            'stock_after': m.stock_after,
            'created_at': m.created_at,
        }
        for m in qs
    ]
    return Response(data)


@api_view(['GET'])
def price_history_report(request):
    qs = PriceHistory.objects.select_related(
        'product', 'changed_by', 'source_invoice'
    ).order_by('changed_at', 'id')

    product_id = request.query_params.get('product', '').strip()
    if product_id:
        qs = qs.filter(product_id=product_id)

    date_from = request.query_params.get('date_from', '').strip()
    if date_from:
        qs = qs.filter(changed_at__date__gte=date_from)

    date_to = request.query_params.get('date_to', '').strip()
    if date_to:
        qs = qs.filter(changed_at__date__lte=date_to)

    data = [
        {
            'id': ph.id,
            'product': ph.product_id,
            'product_sku': ph.product.sku,
            'product_name': ph.product.name,
            'old_purchase_price': f'{ph.old_purchase_price:.2f}',
            'new_purchase_price': f'{ph.new_purchase_price:.2f}',
            'old_selling_price': f'{ph.old_selling_price:.2f}',
            'new_selling_price': f'{ph.new_selling_price:.2f}',
            'changed_by': ph.changed_by_id,
            'changed_by_username': ph.changed_by.username,
            'source_invoice': ph.source_invoice_id,
            'source_invoice_number': ph.source_invoice.invoice_number if ph.source_invoice else None,
            'changed_at': ph.changed_at,
        }
        for ph in qs
    ]
    return Response(data)


@api_view(['GET'])
def low_stock_report(request):
    qs = (
        Product.objects.filter(is_active=True, current_stock__lte=F('min_stock_alert'))
        .select_related('category', 'shelf', 'shelf__warehouse')
        .order_by('current_stock', 'id')
    )

    warehouse_id = request.query_params.get('warehouse', '').strip()
    if warehouse_id:
        qs = qs.filter(shelf__warehouse_id=warehouse_id)

    category_id = request.query_params.get('category', '').strip()
    if category_id:
        qs = qs.filter(category_id=category_id)

    data = [
        {
            'id': p.id,
            'sku': p.sku,
            'name': p.name,
            'category_name': p.category.name,
            'warehouse_name': p.shelf.warehouse.name,
            'shelf_code': p.shelf.code,
            'current_stock': p.current_stock,
            'min_stock_alert': p.min_stock_alert,
        }
        for p in qs
    ]
    return Response(data)


@api_view(['GET'])
def party_balances_report(request):
    active_parties = Party.objects.filter(is_active=True)
    total_receivables = active_parties.filter(balance__gt=0).aggregate(
        total=Sum('balance')
    )['total'] or Decimal('0.00')
    total_payables = abs(
        active_parties.filter(balance__lt=0).aggregate(total=Sum('balance'))['total']
        or Decimal('0.00')
    )

    balance_type = request.query_params.get('balance_type', 'all').strip().lower()
    qs = active_parties.order_by('-balance', 'id')
    if balance_type == 'receivable':
        qs = qs.filter(balance__gt=0)
    elif balance_type == 'payable':
        qs = qs.filter(balance__lt=0)

    parties_data = [
        {
            'id': party.id,
            'party_type': party.party_type,
            'name': party.name,
            'company_name': party.company_name,
            'phone': party.phone,
            'balance': f'{party.balance:.2f}',
        }
        for party in qs
    ]

    return Response({
        'total_receivables': f'{total_receivables:.2f}',
        'total_payables': f'{total_payables:.2f}',
        'parties': parties_data,
    })

from datetime import datetime, time, timedelta
from decimal import Decimal
from django.db.models import DecimalField, ExpressionWrapper, F, Min, Q, Sum
from django.db.models.functions import TruncDate
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.response import Response

from apps.catalog.models import PriceHistory, Product, StockMovement
from apps.parties.models import Party
from .models import Invoice, InvoiceItem


_MONEY_EXPR_FIELD = DecimalField(max_digits=18, decimal_places=2)


def _net_sales_between(start_dt, end_dt):
    qs = Invoice.objects.filter(
        status=Invoice.Status.FINAL,
        finalized_at__gte=start_dt,
        finalized_at__lt=end_dt,
    )
    sales = qs.filter(doc_type=Invoice.DocType.SALE).aggregate(
        total=Sum('net_payable')
    )['total'] or Decimal('0.00')
    returns = qs.filter(doc_type=Invoice.DocType.RETURN_SALE).aggregate(
        total=Sum('net_payable')
    )['total'] or Decimal('0.00')
    return sales - returns


def _gross_profit_between(start_dt, end_dt):
    profit_expr = ExpressionWrapper(
        F('line_total') - F('tax_amount') - (F('unit_cost_at_sale') * F('quantity')),
        output_field=_MONEY_EXPR_FIELD,
    )
    qs = InvoiceItem.objects.filter(
        invoice__status=Invoice.Status.FINAL,
        invoice__finalized_at__gte=start_dt,
        invoice__finalized_at__lt=end_dt,
    )
    sale_profit = qs.filter(invoice__doc_type=Invoice.DocType.SALE).aggregate(
        total=Sum(profit_expr)
    )['total'] or Decimal('0.00')
    return_profit = qs.filter(invoice__doc_type=Invoice.DocType.RETURN_SALE).aggregate(
        total=Sum(profit_expr)
    )['total'] or Decimal('0.00')
    return sale_profit - return_profit


@api_view(['GET'])
def dashboard_report(request):
    tz = timezone.get_current_timezone()
    today = timezone.localdate()
    today_start = timezone.make_aware(datetime.combine(today, time.min), tz)
    tomorrow_start = today_start + timedelta(days=1)
    month_start = timezone.make_aware(datetime.combine(today.replace(day=1), time.min), tz)

    active_products_count = Product.objects.filter(is_active=True).count()
    out_of_stock_count = Product.objects.filter(is_active=True, current_stock=0).count()
    low_stock_only_qs = Product.objects.filter(
        is_active=True,
        current_stock__gt=0,
        current_stock__lte=F('min_stock_alert'),
    )
    low_stock_count = low_stock_only_qs.count()

    draft_invoices_count = Invoice.objects.filter(status=Invoice.Status.DRAFT).count()

    today_sales = _net_sales_between(today_start, tomorrow_start)
    month_sales = _net_sales_between(month_start, tomorrow_start)
    today_gross_profit = _gross_profit_between(today_start, tomorrow_start)
    month_gross_profit = _gross_profit_between(month_start, tomorrow_start)

    stock_value_expr = ExpressionWrapper(
        F('current_stock') * F('last_purchase_price'),
        output_field=_MONEY_EXPR_FIELD,
    )
    inventory_value = Product.objects.filter(is_active=True, current_stock__gt=0).aggregate(
        total=Sum(stock_value_expr)
    )['total'] or Decimal('0.00')

    # 30-day net sales & net purchases trend (local date buckets, zeros for empty days)
    trend_start_date = today - timedelta(days=29)
    trend_start_dt = timezone.make_aware(datetime.combine(trend_start_date, time.min), tz)
    daily_rows = (
        Invoice.objects.filter(
            status=Invoice.Status.FINAL,
            finalized_at__gte=trend_start_dt,
            finalized_at__lt=tomorrow_start,
            doc_type__in=[
                Invoice.DocType.SALE,
                Invoice.DocType.RETURN_SALE,
                Invoice.DocType.PURCHASE,
                Invoice.DocType.RETURN_PURCHASE,
            ],
        )
        .annotate(day=TruncDate('finalized_at', tzinfo=tz))
        .values('day', 'doc_type')
        .annotate(total=Sum('net_payable'))
    )
    daily_map = {}
    for row in daily_rows:
        day_key = row['day'].isoformat()
        daily_map.setdefault(day_key, {})[row['doc_type']] = row['total'] or Decimal('0.00')

    last_30_days_trend = []
    for offset in range(30):
        day_obj = trend_start_date + timedelta(days=offset)
        day_key = day_obj.isoformat()
        bucket = daily_map.get(day_key, {})
        net_sales = bucket.get(Invoice.DocType.SALE, Decimal('0.00')) - bucket.get(
            Invoice.DocType.RETURN_SALE, Decimal('0.00')
        )
        net_purchases = bucket.get(Invoice.DocType.PURCHASE, Decimal('0.00')) - bucket.get(
            Invoice.DocType.RETURN_PURCHASE, Decimal('0.00')
        )
        last_30_days_trend.append({
            'date': day_key,
            'net_sales': f'{net_sales:.2f}',
            'net_purchases': f'{net_purchases:.2f}',
        })

    # Top 5 selling products of current month by NET quantity (SALE - RETURN_SALE)
    month_item_rows = (
        InvoiceItem.objects.filter(
            invoice__status=Invoice.Status.FINAL,
            invoice__finalized_at__gte=month_start,
            invoice__finalized_at__lt=tomorrow_start,
            invoice__doc_type__in=[Invoice.DocType.SALE, Invoice.DocType.RETURN_SALE],
        )
        .values(
            'product_id',
            'product__sku',
            'product__name',
            'product__current_stock',
            'invoice__doc_type',
        )
        .annotate(
            qty=Sum('quantity'),
            revenue=Sum(
                ExpressionWrapper(
                    F('line_total') - F('tax_amount'),
                    output_field=_MONEY_EXPR_FIELD,
                )
            ),
        )
    )
    top_map = {}
    for row in month_item_rows:
        pid = row['product_id']
        entry = top_map.setdefault(pid, {
            'id': pid,
            'sku': row['product__sku'],
            'name': row['product__name'],
            'current_stock': row['product__current_stock'],
            'net_quantity': 0,
            'net_revenue': Decimal('0.00'),
        })
        if row['invoice__doc_type'] == Invoice.DocType.SALE:
            entry['net_quantity'] += row['qty'] or 0
            entry['net_revenue'] += row['revenue'] or Decimal('0.00')
        else:
            entry['net_quantity'] -= row['qty'] or 0
            entry['net_revenue'] -= row['revenue'] or Decimal('0.00')

    top_selling_products = [
        {
            'id': entry['id'],
            'sku': entry['sku'],
            'name': entry['name'],
            'current_stock': entry['current_stock'],
            'net_quantity': entry['net_quantity'],
            'net_revenue': f"{entry['net_revenue']:.2f}",
        }
        for entry in sorted(
            (e for e in top_map.values() if e['net_quantity'] > 0),
            key=lambda x: (-x['net_quantity'], x['id']),
        )[:5]
    ]

    # Dead stock: active, stock > 0, first INITIAL/IN > 60 days ago, no FINAL SALE in last 60 days
    dead_cutoff_dt = today_start - timedelta(days=60)
    recently_sold_ids = (
        InvoiceItem.objects.filter(
            invoice__status=Invoice.Status.FINAL,
            invoice__doc_type=Invoice.DocType.SALE,
            invoice__finalized_at__gte=dead_cutoff_dt,
        )
        .values_list('product_id', flat=True)
        .distinct()
    )
    dead_stock_qs = (
        Product.objects.filter(is_active=True, current_stock__gt=0)
        .annotate(
            first_in_at=Min(
                'stock_movements__created_at',
                filter=Q(
                    stock_movements__movement_type__in=[
                        StockMovement.MovementType.INITIAL,
                        StockMovement.MovementType.IN,
                    ]
                ),
            )
        )
        .filter(first_in_at__lt=dead_cutoff_dt)
        .exclude(id__in=recently_sold_ids)
        .select_related('shelf', 'shelf__warehouse')
        .order_by('first_in_at', 'id')
    )
    dead_stock_count = dead_stock_qs.count()
    dead_stock_items = [
        {
            'id': p.id,
            'sku': p.sku,
            'name': p.name,
            'current_stock': p.current_stock,
            'stock_value': f'{(Decimal(p.current_stock) * p.last_purchase_price):.2f}',
            'first_in_at': p.first_in_at,
            'shelf_code': p.shelf.code,
            'warehouse_name': p.shelf.warehouse.name,
        }
        for p in dead_stock_qs[:10]
    ]

    # Today's gross sales by payment method (WITHOUT subtracting returns)
    pm_rows = (
        Invoice.objects.filter(
            status=Invoice.Status.FINAL,
            doc_type=Invoice.DocType.SALE,
            finalized_at__gte=today_start,
            finalized_at__lt=tomorrow_start,
        )
        .values('payment_method')
        .annotate(total=Sum('net_payable'))
    )
    pm_totals = {
        Invoice.PaymentMethod.CASH: Decimal('0.00'),
        Invoice.PaymentMethod.POS: Decimal('0.00'),
        Invoice.PaymentMethod.CREDIT: Decimal('0.00'),
    }
    for row in pm_rows:
        pm_totals[row['payment_method']] = row['total'] or Decimal('0.00')
    today_sales_by_payment = {k: f'{v:.2f}' for k, v in pm_totals.items()}

    active_parties = Party.objects.filter(is_active=True)
    total_receivables = active_parties.filter(balance__gt=0).aggregate(
        total=Sum('balance')
    )['total'] or Decimal('0.00')
    total_payables = abs(
        active_parties.filter(balance__lt=0).aggregate(total=Sum('balance'))['total']
        or Decimal('0.00')
    )

    alert_qs = (
        Product.objects.filter(is_active=True, current_stock__lte=F('min_stock_alert'))
        .select_related('shelf', 'shelf__warehouse')
        .order_by('current_stock', 'id')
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
        for p in alert_qs[:10]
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
        'out_of_stock_count': out_of_stock_count,
        'low_stock_count': low_stock_count,
        'draft_invoices_count': draft_invoices_count,
        'today_sales_total': f'{today_sales:.2f}',
        'month_sales_total': f'{month_sales:.2f}',
        'today_gross_profit': f'{today_gross_profit:.2f}',
        'month_gross_profit': f'{month_gross_profit:.2f}',
        'inventory_value': f'{inventory_value:.2f}',
        'total_receivables': f'{total_receivables:.2f}',
        'total_payables': f'{total_payables:.2f}',
        'low_stock_items': low_stock_items,
        'recent_final_invoices': recent_final_invoices,
        'last_30_days_trend': last_30_days_trend,
        'top_selling_products': top_selling_products,
        'dead_stock_count': dead_stock_count,
        'dead_stock_items': dead_stock_items,
        'today_sales_by_payment': today_sales_by_payment,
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
    stock_status = request.query_params.get('stock_status', 'all').strip().lower()
    qs = Product.objects.filter(is_active=True)
    if stock_status == 'out_of_stock':
        qs = qs.filter(current_stock=0)
    elif stock_status == 'low_stock':
        qs = qs.filter(current_stock__gt=0, current_stock__lte=F('min_stock_alert'))
    else:
        qs = qs.filter(current_stock__lte=F('min_stock_alert'))

    qs = qs.select_related('category', 'shelf', 'shelf__warehouse').order_by('current_stock', 'id')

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

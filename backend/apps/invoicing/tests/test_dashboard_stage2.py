from datetime import datetime, time, timedelta
from decimal import Decimal
import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APIClient

from apps.catalog.models import StockMovement
from apps.catalog.services import CatalogService
from apps.invoicing.models import Invoice
from apps.parties.services import PartyService

User = get_user_model()


@pytest.fixture
def op_user(db):
    return User.objects.create_user(username='dash2_op', password='password123')


@pytest.fixture
def client(op_user):
    c = APIClient()
    c.force_authenticate(user=op_user)
    return c


@pytest.fixture
def s2_data(db, op_user):
    wh = CatalogService.create_warehouse('انبار تست ۲', 'تهران')
    shelf = CatalogService.create_shelf(wh, 'B-01')
    cat = CatalogService.create_category('ابزار', tax_rate=Decimal('0.00'))

    def make_prod(sku, name, stock, cost='1000.00', sell='1500.00', active=True):
        p = CatalogService.create_product(
            data={
                'sku': sku,
                'name': name,
                'category': cat,
                'shelf': shelf,
                'last_purchase_price': Decimal(cost),
                'profit_margin_pct': Decimal('50.00'),
                'selling_price': Decimal(sell),
                'min_stock_alert': 2,
            },
            initial_stock=stock,
            user=op_user,
        )
        if not active:
            CatalogService.soft_delete_product(p)
        return p

    products = [make_prod(f'TOP-{i}', f'کالای {i}', 50) for i in range(1, 7)]
    p_dead = make_prod('DEAD-1', 'کالای راکد', 5, cost='2000.00')
    p_new_in = make_prod('NEW-1', 'کالای تازه‌وارد', 5, cost='2000.00')
    p_sold_recent = make_prod('ACT-1', 'کالای فعال فروخته‌شده', 5, cost='2000.00')
    p_dead_inactive = make_prod('DEAD-INACT', 'کالای راکد غیرفعال', 5, cost='2000.00', active=False)

    customer = PartyService.create_party({
        'party_type': 'PERSONAL',
        'name': 'سارا محمدی',
        'phone': '09120001122',
    })
    supplier = PartyService.create_party({
        'party_type': 'SUPPLIER',
        'name': 'تأمین ابزار',
        'phone': '02122334455',
    })
    return {
        'products': products,
        'p_dead': p_dead,
        'p_new_in': p_new_in,
        'p_sold_recent': p_sold_recent,
        'p_dead_inactive': p_dead_inactive,
        'customer': customer,
        'supplier': supplier,
    }


def _create_and_finalize(client, payload):
    r1 = client.post('/api/v1/invoices/', payload, format='json')
    assert r1.status_code == 201, r1.content
    inv_id = r1.json()['id']
    r2 = client.post(f'/api/v1/invoices/{inv_id}/finalize/')
    assert r2.status_code == 200, r2.content
    return r2.json()


@pytest.mark.django_db
def test_30_day_trend_top_selling_and_payment_breakdown(client, s2_data):
    products = s2_data['products']
    customer = s2_data['customer']
    supplier = s2_data['supplier']
    tz = timezone.get_current_timezone()
    today = timezone.localdate()

    # Create sales today across all 3 payment methods
    sale_cash = _create_and_finalize(client, {
        'doc_type': 'SALE',
        'payment_method': 'CASH',
        'party': None,
        'items': [{'product': products[0].id, 'quantity': 5, 'unit_price': '1000.00'}],  # 5000
    })
    sale_pos = _create_and_finalize(client, {
        'doc_type': 'SALE',
        'payment_method': 'POS',
        'party': None,
        'items': [{'product': products[1].id, 'quantity': 4, 'unit_price': '1000.00'}],  # 4000
    })
    _create_and_finalize(client, {
        'doc_type': 'SALE',
        'payment_method': 'CREDIT',
        'party': customer.id,
        'items': [
            {'product': products[2].id, 'quantity': 3, 'unit_price': '1000.00'},
            {'product': products[3].id, 'quantity': 2, 'unit_price': '1000.00'},
            {'product': products[4].id, 'quantity': 6, 'unit_price': '1000.00'},
            {'product': products[5].id, 'quantity': 1, 'unit_price': '1000.00'},
        ],  # 12000
    })

    # Return 4 units of products[0] from sale_cash (4000 returned)
    # Net qty of products[0] becomes 5 - 4 = 1 (drops below products[1..4])
    # Payment method breakdown for today MUST remain GROSS (without subtracting returns!)
    ret_sale = client.post(
        f"/api/v1/invoices/{sale_cash['id']}/return/",
        {'items': [{'invoice_item_id': sale_cash['items'][0]['id'], 'quantity': 4}]},
        format='json',
    )
    assert ret_sale.status_code == 201

    # Purchase + Return purchase 2 days ago
    pur = _create_and_finalize(client, {
        'doc_type': 'PURCHASE',
        'payment_method': 'CREDIT',
        'party': supplier.id,
        'items': [{'product': products[0].id, 'quantity': 10, 'unit_price': '800.00'}],  # 8000
    })
    ret_pur = client.post(
        f"/api/v1/invoices/{pur['id']}/return/",
        {'items': [{'invoice_item_id': pur['items'][0]['id'], 'quantity': 2}]},  # 1600
        format='json',
    )
    assert ret_pur.status_code == 201
    two_days_ago = timezone.make_aware(
        datetime.combine(today - timedelta(days=2), time(12, 0)), tz
    )
    Invoice.objects.filter(pk__in=[pur['id'], ret_pur.json()['id']]).update(
        finalized_at=two_days_ago
    )

    dash = client.get('/api/v1/reports/dashboard/').json()

    # 1. 30-day trend: always 30 entries ending today, zeros for empty days
    trend = dash['last_30_days_trend']
    assert len(trend) == 30
    assert trend[-1]['date'] == today.isoformat()
    assert trend[0]['date'] == (today - timedelta(days=29)).isoformat()
    assert Decimal(trend[-1]['net_sales']) == Decimal('17000.00')  # 21000 - 4000
    assert Decimal(trend[-1]['net_purchases']) == Decimal('0.00')
    assert Decimal(trend[-3]['net_purchases']) == Decimal('6400.00')  # 8000 - 1600
    assert Decimal(trend[-3]['net_sales']) == Decimal('0.00')
    assert Decimal(trend[0]['net_sales']) == Decimal('0.00')

    # 2. Top 5 selling products of month by NET quantity:
    # products[4]=6, products[1]=4, products[2]=3, products[3]=2, products[0]=1 (or products[5]=1; tie by id -> products[0])
    top = dash['top_selling_products']
    assert len(top) == 5
    assert [x['id'] for x in top] == [
        products[4].id,
        products[1].id,
        products[2].id,
        products[3].id,
        products[0].id,
    ]
    assert [x['net_quantity'] for x in top] == [6, 4, 3, 2, 1]
    assert Decimal(top[0]['net_revenue']) == Decimal('6000.00')
    assert Decimal(top[4]['net_revenue']) == Decimal('1000.00')
    assert 'current_stock' in top[0]

    # 3. Payment breakdown today (WITHOUT subtracting returns)
    pm = dash['today_sales_by_payment']
    assert Decimal(pm['CASH']) == Decimal('5000.00')
    assert Decimal(pm['POS']) == Decimal('4000.00')
    assert Decimal(pm['CREDIT']) == Decimal('12000.00')


@pytest.mark.django_db
def test_dead_stock_detection(client, s2_data):
    p_dead = s2_data['p_dead']
    p_new_in = s2_data['p_new_in']
    p_sold_recent = s2_data['p_sold_recent']
    p_dead_inactive = s2_data['p_dead_inactive']
    tz = timezone.get_current_timezone()
    today = timezone.localdate()

    old_date = timezone.make_aware(datetime.combine(today - timedelta(days=75), time(10, 0)), tz)
    recent_date = timezone.make_aware(datetime.combine(today - timedelta(days=30), time(10, 0)), tz)

    # Mark p_dead, p_sold_recent, p_dead_inactive first entry > 60 days ago
    StockMovement.objects.filter(
        product__in=[p_dead, p_sold_recent, p_dead_inactive],
        movement_type=StockMovement.MovementType.INITIAL,
    ).update(created_at=old_date)

    # p_new_in arrived only 30 days ago -> NOT dead stock
    StockMovement.objects.filter(
        product=p_new_in,
        movement_type=StockMovement.MovementType.INITIAL,
    ).update(created_at=recent_date)

    # p_sold_recent had a FINAL SALE 30 days ago -> NOT dead stock
    sale = _create_and_finalize(client, {
        'doc_type': 'SALE',
        'payment_method': 'CASH',
        'party': None,
        'items': [{'product': p_sold_recent.id, 'quantity': 1, 'unit_price': '2500.00'}],
    })
    Invoice.objects.filter(pk=sale['id']).update(finalized_at=recent_date)

    dash = client.get('/api/v1/reports/dashboard/').json()
    assert dash['dead_stock_count'] == 1
    assert [x['id'] for x in dash['dead_stock_items']] == [p_dead.id]
    assert Decimal(dash['dead_stock_items'][0]['stock_value']) == Decimal('10000.00')

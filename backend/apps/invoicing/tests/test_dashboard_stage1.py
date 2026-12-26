from datetime import date, datetime, time, timedelta
from decimal import Decimal
from unittest.mock import patch
import jdatetime
import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APIClient

from apps.catalog.services import CatalogService
from apps.invoicing.models import Invoice
from apps.parties.services import PartyService

User = get_user_model()


@pytest.fixture
def op_user(db):
    return User.objects.create_user(username='dash_op', password='password123')


@pytest.fixture
def client(op_user):
    c = APIClient()
    c.force_authenticate(user=op_user)
    return c


@pytest.fixture
def setup_data(db, op_user):
    wh = CatalogService.create_warehouse('انبار مرکزی', 'تهران')
    shelf = CatalogService.create_shelf(wh, 'A-01')
    cat = CatalogService.create_category('الکترونیک', tax_rate=Decimal('10.00'))

    # Healthy stock: 10 > 3 -> value = 10 * 1000 = 10000
    p_normal = CatalogService.create_product(
        data={
            'sku': 'P-NORM',
            'name': 'کالای عادی',
            'category': cat,
            'shelf': shelf,
            'last_purchase_price': Decimal('1000.00'),
            'profit_margin_pct': Decimal('50.00'),
            'selling_price': Decimal('1500.00'),
            'min_stock_alert': 3,
        },
        initial_stock=10,
        user=op_user,
    )
    # Low stock: 2 <= 5 (and > 0) -> value = 2 * 500 = 1000
    p_low = CatalogService.create_product(
        data={
            'sku': 'P-LOW',
            'name': 'کالای کم‌موجود',
            'category': cat,
            'shelf': shelf,
            'last_purchase_price': Decimal('500.00'),
            'profit_margin_pct': Decimal('20.00'),
            'selling_price': Decimal('600.00'),
            'min_stock_alert': 5,
        },
        initial_stock=2,
        user=op_user,
    )
    # Out of stock: active, stock == 0 -> value = 0
    p_zero = CatalogService.create_product(
        data={
            'sku': 'P-ZERO',
            'name': 'کالای ناموجود',
            'category': cat,
            'shelf': shelf,
            'last_purchase_price': Decimal('2000.00'),
            'profit_margin_pct': Decimal('20.00'),
            'selling_price': Decimal('2400.00'),
            'min_stock_alert': 4,
        },
        initial_stock=0,
        user=op_user,
    )
    # Inactive with stock == 0 -> must NOT appear in out_of_stock or low_stock
    p_inactive_zero = CatalogService.create_product(
        data={
            'sku': 'P-INACT-0',
            'name': 'ناموجود غیرفعال',
            'category': cat,
            'shelf': shelf,
            'last_purchase_price': Decimal('700.00'),
            'profit_margin_pct': Decimal('10.00'),
            'selling_price': Decimal('770.00'),
            'min_stock_alert': 3,
        },
        initial_stock=0,
        user=op_user,
    )
    CatalogService.soft_delete_product(p_inactive_zero)

    # Inactive with positive stock: 3 * 300 = 900
    p_inactive_stocked = CatalogService.create_product(
        data={
            'sku': 'P-INACT-3',
            'name': 'دارای موجودی غیرفعال',
            'category': cat,
            'shelf': shelf,
            'last_purchase_price': Decimal('300.00'),
            'profit_margin_pct': Decimal('10.00'),
            'selling_price': Decimal('330.00'),
            'min_stock_alert': 5,
        },
        initial_stock=3,
        user=op_user,
    )
    CatalogService.soft_delete_product(p_inactive_stocked)

    customer = PartyService.create_party({
        'party_type': 'PERSONAL',
        'name': 'علی رضایی',
        'phone': '09121112233',
    })
    return {
        'p_normal': p_normal,
        'p_low': p_low,
        'p_zero': p_zero,
        'p_inactive_zero': p_inactive_zero,
        'p_inactive_stocked': p_inactive_stocked,
        'customer': customer,
    }


def _create_invoice(client, payload):
    r = client.post('/api/v1/invoices/', payload, format='json')
    assert r.status_code == 201, r.content
    return r.json()


def _finalize(client, inv_id):
    r = client.post(f'/api/v1/invoices/{inv_id}/finalize/')
    assert r.status_code == 200, r.content
    return r.json()


@pytest.mark.django_db
def test_net_sales_gross_profit_drafts_and_inventory_value(client, setup_data):
    p_normal = setup_data['p_normal']  # stock=10, cost=1000, tax=10%
    customer = setup_data['customer']

    # Draft invoice (must count in draft_invoices_count, NOT in sales/profit)
    _create_invoice(client, {
        'doc_type': 'SALE',
        'payment_method': 'CASH',
        'party': customer.id,
        'items': [{'product': p_normal.id, 'quantity': 1, 'unit_price': '1500.00'}],
    })

    # Sale finalized today:
    # qty=4, unit_price=1500, row_discount=10% -> after_row = 5400
    # tax 10% = 540 -> line_total = 5940
    # cost = 4 * 1000 = 4000
    # profit = 5940 - 540 - 4000 = 1400
    sale_draft = _create_invoice(client, {
        'doc_type': 'SALE',
        'payment_method': 'CREDIT',
        'party': customer.id,
        'items': [{
            'product': p_normal.id,
            'quantity': 4,
            'unit_price': '1500.00',
            'row_discount_pct': '10.00',
        }],
    })
    sale = _finalize(client, sale_draft['id'])
    sale_item_id = sale['items'][0]['id']

    # Return 1 unit of that sale today:
    # net_payable returned = 1485.00 (1350 + 135 tax)
    # profit reversed = 1485 - 135 - 1000 = 350.00
    ret = client.post(
        f"/api/v1/invoices/{sale['id']}/return/",
        {'items': [{'invoice_item_id': sale_item_id, 'quantity': 1}]},
        format='json',
    )
    assert ret.status_code == 201, ret.content

    # Another sale that gets CANCELED -> must NOT affect sales or profit
    canceled_draft = _create_invoice(client, {
        'doc_type': 'SALE',
        'payment_method': 'CASH',
        'party': customer.id,
        'items': [{'product': p_normal.id, 'quantity': 2, 'unit_price': '1500.00'}],
    })
    canceled = _finalize(client, canceled_draft['id'])
    cancel_res = client.post(f"/api/v1/invoices/{canceled['id']}/cancel/")
    assert cancel_res.status_code == 200

    # Current stock of p_normal: 10 - 4 + 1 = 7
    # Inventory value (ACTIVE products with current_stock > 0 only):
    # p_normal (7 * 1000 = 7000) + p_low (2 * 500 = 1000) = 8000.00 (p_inactive_stocked excluded)
    res = client.get('/api/v1/reports/dashboard/')
    assert res.status_code == 200
    d = res.json()

    assert d['draft_invoices_count'] == 1
    assert Decimal(d['today_sales_total']) == Decimal('5940.00') - Decimal('1485.00')
    assert Decimal(d['month_sales_total']) == Decimal('4455.00')
    assert Decimal(d['today_gross_profit']) == Decimal('1400.00') - Decimal('350.00')
    assert Decimal(d['month_gross_profit']) == Decimal('1050.00')
    assert Decimal(d['inventory_value']) == Decimal('8000.00')


@pytest.mark.django_db
def test_out_of_stock_and_low_stock_separation(client, setup_data):
    p_low = setup_data['p_low']
    p_zero = setup_data['p_zero']

    dash = client.get('/api/v1/reports/dashboard/')
    assert dash.status_code == 200
    d = dash.json()
    assert d['out_of_stock_count'] == 1
    assert d['low_stock_count'] == 1

    # Low-stock report filtering
    all_ls = client.get('/api/v1/reports/low-stock/')
    assert all_ls.status_code == 200
    assert {x['id'] for x in all_ls.json()} == {p_zero.id, p_low.id}

    only_out = client.get('/api/v1/reports/low-stock/?stock_status=out_of_stock')
    assert only_out.status_code == 200
    assert [x['id'] for x in only_out.json()] == [p_zero.id]

    only_low = client.get('/api/v1/reports/low-stock/?stock_status=low_stock')
    assert only_low.status_code == 200
    assert [x['id'] for x in only_low.json()] == [p_low.id]

    # Products API consistency
    prod_low = client.get('/api/v1/products/?low_stock=true')
    assert prod_low.status_code == 200
    assert [x['id'] for x in prod_low.json()] == [p_low.id]

    prod_out = client.get('/api/v1/products/?out_of_stock=true')
    assert prod_out.status_code == 200
    assert [x['id'] for x in prod_out.json()] == [p_zero.id]


@pytest.mark.django_db
def test_local_timezone_boundary_for_today_and_month(client, setup_data):
    p_normal = setup_data['p_normal']
    customer = setup_data['customer']
    tz = timezone.get_current_timezone()
    today = timezone.localdate()

    # Sale finalized at 00:30 local time (in Tehran +03:30, that is previous day in UTC!)
    sale_today_draft = _create_invoice(client, {
        'doc_type': 'SALE',
        'payment_method': 'CASH',
        'party': customer.id,
        'items': [{'product': p_normal.id, 'quantity': 1, 'unit_price': '1500.00'}],
    })
    sale_today = _finalize(client, sale_today_draft['id'])
    early_today = timezone.make_aware(datetime.combine(today, time(0, 30)), tz)
    Invoice.objects.filter(pk=sale_today['id']).update(finalized_at=early_today)

    # Sale finalized yesterday at 23:59 local time -> NOT today!
    sale_prev_draft = _create_invoice(client, {
        'doc_type': 'SALE',
        'payment_method': 'CASH',
        'party': customer.id,
        'items': [{'product': p_normal.id, 'quantity': 1, 'unit_price': '2000.00'}],
    })
    sale_prev = _finalize(client, sale_prev_draft['id'])
    late_yesterday = timezone.make_aware(
        datetime.combine(today - timedelta(days=1), time(23, 59)), tz
    )
    Invoice.objects.filter(pk=sale_prev['id']).update(finalized_at=late_yesterday)

    dash = client.get('/api/v1/reports/dashboard/').json()
    # 1500 * 1.10 = 1650.00 (profit = 500.00)
    assert Decimal(dash['today_sales_total']) == Decimal('1650.00')
    assert Decimal(dash['today_gross_profit']) == Decimal('500.00')
    # Month includes yesterday only if same Jalali (Shamsi) month
    today_j = jdatetime.date.fromgregorian(date=today)
    yesterday_j = jdatetime.date.fromgregorian(date=today - timedelta(days=1))
    if (yesterday_j.year, yesterday_j.month) == (today_j.year, today_j.month):
        assert Decimal(dash['month_sales_total']) == Decimal('3850.00')
        assert Decimal(dash['month_gross_profit']) == Decimal('1500.00')
    else:
        assert Decimal(dash['month_sales_total']) == Decimal('1650.00')
        assert Decimal(dash['month_gross_profit']) == Decimal('500.00')


@pytest.mark.django_db
def test_jalali_month_boundary_excludes_previous_shamsi_month(client, setup_data):
    """2026-12-26 is 5 Dey 1405; 2026-12-21 is 30 Azar 1405 (same Gregorian month, prior Jalali month)."""
    p_normal = setup_data['p_normal']  # cost=1000, tax=10%
    customer = setup_data['customer']
    tz = timezone.get_current_timezone()

    # Sale on 30 Azar 1405 (2026-12-21 23:00 Tehran) -> MUST be excluded from Dey 1405!
    azar_draft = _create_invoice(client, {
        'doc_type': 'SALE',
        'payment_method': 'CASH',
        'party': customer.id,
        'items': [{'product': p_normal.id, 'quantity': 1, 'unit_price': '2000.00'}],
    })
    azar_sale = _finalize(client, azar_draft['id'])
    Invoice.objects.filter(pk=azar_sale['id']).update(
        finalized_at=timezone.make_aware(datetime(2026, 12, 21, 23, 0), tz)
    )

    # Sale on 1 Dey 1405 (2026-12-22 00:15 Tehran) -> MUST be included in Dey 1405!
    dey_draft = _create_invoice(client, {
        'doc_type': 'SALE',
        'payment_method': 'CASH',
        'party': customer.id,
        'items': [{'product': p_normal.id, 'quantity': 1, 'unit_price': '1500.00'}],
    })
    dey_sale = _finalize(client, dey_draft['id'])
    Invoice.objects.filter(pk=dey_sale['id']).update(
        finalized_at=timezone.make_aware(datetime(2026, 12, 22, 0, 15), tz)
    )

    with patch('apps.invoicing.report_views.timezone.localdate', return_value=date(2026, 12, 26)):
        dash = client.get('/api/v1/reports/dashboard/').json()

    # Only the 1 Dey sale counts in month sales & profit (1500 * 1.10 = 1650.00, profit = 500.00)
    assert Decimal(dash['month_sales_total']) == Decimal('1650.00')
    assert Decimal(dash['month_gross_profit']) == Decimal('500.00')
    assert Decimal(dash['today_sales_total']) == Decimal('0.00')

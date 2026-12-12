from decimal import Decimal
import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from apps.audit.models import AuditLog
from apps.catalog.models import StockMovement
from apps.catalog.services import CatalogService
from apps.invoicing.models import Invoice, InvoiceItem
from apps.parties.services import PartyService

User = get_user_model()


@pytest.fixture
def user(db):
    return User.objects.create_user(username='phase4_op', password='password123')


@pytest.fixture
def auth_client(user):
    client = APIClient()
    client.force_authenticate(user=user)
    return client


@pytest.fixture
def p4_data(db, user):
    wh = CatalogService.create_warehouse('انبار اصلی', 'تهران')
    shelf = CatalogService.create_shelf(wh, 'S-01')
    cat = CatalogService.create_category('قطعات', tax_rate=Decimal('10.00'))

    p1 = CatalogService.create_product(
        data={
            'sku': 'RAM-16G',
            'name': 'رم ۱۶ گیگ',
            'category': cat,
            'shelf': shelf,
            'last_purchase_price': Decimal('1000000.00'),
            'profit_margin_pct': Decimal('20.00'),
            'selling_price': Decimal('1200000.00'),
            'min_stock_alert': 5,
        },
        initial_stock=10,
        user=user,
    )
    p2 = CatalogService.create_product(
        data={
            'sku': 'SSD-1T',
            'name': 'اس‌اس‌دی ۱ ترابایت',
            'category': cat,
            'shelf': shelf,
            'last_purchase_price': Decimal('2000000.00'),
            'profit_margin_pct': Decimal('25.00'),
            'selling_price': Decimal('2500000.00'),
            'min_stock_alert': 8,
        },
        initial_stock=4,  # low stock initially
        user=user,
    )
    customer = PartyService.create_party({
        'party_type': 'PERSONAL',
        'name': 'محسن کاظمی',
        'phone': '09123334455',
    })
    supplier = PartyService.create_party({
        'party_type': 'SUPPLIER',
        'name': 'شرکت تأمین حافظه',
        'phone': '02144556677',
    })
    return {
        'wh': wh,
        'cat': cat,
        'p1': p1,
        'p2': p2,
        'customer': customer,
        'supplier': supplier,
    }


def _create_and_finalize(auth_client, payload):
    r1 = auth_client.post('/api/v1/invoices/', payload, format='json')
    assert r1.status_code == 201
    inv_id = r1.json()['id']
    r2 = auth_client.post(f'/api/v1/invoices/{inv_id}/finalize/')
    assert r2.status_code == 200
    return r2.json()


@pytest.mark.django_db
def test_partial_and_full_return_sale_and_purchase_locked_prices(auth_client, p4_data, user):
    p1 = p4_data['p1']
    cat = p4_data['cat']
    customer = p4_data['customer']
    supplier = p4_data['supplier']

    # 1. Finalize CREDIT SALE: qty=4, unit_price=1000000, row_disc=10%, global_disc=0%, tax=10%
    # per unit net = 1000000 * 0.9 * 1.1 = 990000 -> total 3960000
    sale = _create_and_finalize(auth_client, {
        'doc_type': 'SALE',
        'payment_method': 'CREDIT',
        'party': customer.id,
        'items': [{
            'product': p1.id,
            'quantity': 4,
            'unit_price': '1000000.00',
            'row_discount_pct': '10.00',
        }],
    })
    sale_item_id = sale['items'][0]['id']
    p1.refresh_from_db()
    customer.refresh_from_db()
    assert p1.current_stock == 6
    assert customer.balance == Decimal('3960000.00')

    # Change product selling_price & category tax_rate AFTER sale finalized!
    CatalogService.update_product(p1, {'selling_price': Decimal('5000000')}, user=user)
    CatalogService.update_category(cat, {'tax_rate': Decimal('20.00')})

    # Partial return of qty=1 -> must use parent's LOCKED unit_price (1000000) & tax (10%) -> 990000
    ret1 = auth_client.post(
        f"/api/v1/invoices/{sale['id']}/return/",
        {'items': [{'invoice_item_id': sale_item_id, 'quantity': 1}]},
        format='json',
    )
    assert ret1.status_code == 201
    ret1_data = ret1.json()
    assert ret1_data['doc_type'] == 'RETURN_SALE'
    assert ret1_data['status'] == 'FINAL'
    assert ret1_data['parent_invoice'] == sale['id']
    assert Decimal(ret1_data['net_payable']) == Decimal('990000.00')

    p1.refresh_from_db()
    customer.refresh_from_db()
    sale_item = InvoiceItem.objects.get(pk=sale_item_id)
    assert sale_item.returned_quantity == 1
    assert p1.current_stock == 7
    assert customer.balance == Decimal('2970000.00')
    assert StockMovement.objects.filter(
        invoice_id=ret1_data['id'], movement_type=StockMovement.MovementType.RETURN_IN
    ).exists()
    assert AuditLog.objects.filter(action_type='INVOICE_RETURN', target_id=str(ret1_data['id'])).exists()

    # 2. Finalize CREDIT PURCHASE (cat tax is now 20%): qty=5, unit_price=1000000 -> net=6000000
    pur = _create_and_finalize(auth_client, {
        'doc_type': 'PURCHASE',
        'payment_method': 'CREDIT',
        'party': supplier.id,
        'items': [{'product': p1.id, 'quantity': 5, 'unit_price': '1000000.00'}],
    })
    pur_item_id = pur['items'][0]['id']
    p1.refresh_from_db()
    supplier.refresh_from_db()
    assert p1.current_stock == 12
    assert supplier.balance == Decimal('-6000000.00')

    # Change category tax again after purchase finalized to verify RETURN_PURCHASE uses locked 20%
    CatalogService.update_category(cat, {'tax_rate': Decimal('5.00')})

    # Full return of PURCHASE (qty=5) -> RETURN_OUT, supplier balance moves +6000000 -> 0.00
    ret_pur = auth_client.post(
        f"/api/v1/invoices/{pur['id']}/return/",
        {'items': [{'invoice_item_id': pur_item_id, 'quantity': 5}]},
        format='json',
    )
    assert ret_pur.status_code == 201
    assert ret_pur.json()['doc_type'] == 'RETURN_PURCHASE'
    p1.refresh_from_db()
    supplier.refresh_from_db()
    assert p1.current_stock == 7
    assert supplier.balance == Decimal('0.00')
    assert StockMovement.objects.filter(
        invoice_id=ret_pur.json()['id'], movement_type=StockMovement.MovementType.RETURN_OUT
    ).exists()


@pytest.mark.django_db
def test_exceeding_return_cap_409_and_rollback(auth_client, p4_data):
    p1 = p4_data['p1']
    customer = p4_data['customer']

    sale = _create_and_finalize(auth_client, {
        'doc_type': 'SALE',
        'payment_method': 'CREDIT',
        'party': customer.id,
        'items': [{'product': p1.id, 'quantity': 3, 'unit_price': '1000000.00'}],
    })
    sale_item_id = sale['items'][0]['id']

    # First partial return: 2 of 3
    r1 = auth_client.post(
        f"/api/v1/invoices/{sale['id']}/return/",
        {'items': [{'invoice_item_id': sale_item_id, 'quantity': 2}]},
        format='json',
    )
    assert r1.status_code == 201

    p1.refresh_from_db()
    customer.refresh_from_db()
    stock_before = p1.current_stock
    balance_before = customer.balance
    mov_count_before = StockMovement.objects.count()
    inv_count_before = Invoice.objects.count()

    # Second return tries 2 when only 1 remains -> 409 Conflict + full rollback
    r2 = auth_client.post(
        f"/api/v1/invoices/{sale['id']}/return/",
        {'items': [{'invoice_item_id': sale_item_id, 'quantity': 2}]},
        format='json',
    )
    assert r2.status_code == 409
    assert r2.json()['code'] == 'RETURN_LIMIT_EXCEEDED'
    assert r2.json()['details'][0]['remaining_returnable'] == 1

    p1.refresh_from_db()
    customer.refresh_from_db()
    assert p1.current_stock == stock_before
    assert customer.balance == balance_before
    assert StockMovement.objects.count() == mov_count_before
    assert Invoice.objects.count() == inv_count_before


@pytest.mark.django_db
def test_cancel_sale_and_purchase_reverses_stock_and_balance(auth_client, p4_data):
    p1 = p4_data['p1']  # stock=10
    customer = p4_data['customer']
    supplier = p4_data['supplier']

    # Finalize CREDIT SALE of 3
    sale = _create_and_finalize(auth_client, {
        'doc_type': 'SALE',
        'payment_method': 'CREDIT',
        'party': customer.id,
        'items': [{'product': p1.id, 'quantity': 3, 'unit_price': '1000000.00'}],
    })
    p1.refresh_from_db()
    customer.refresh_from_db()
    assert p1.current_stock == 7
    assert customer.balance == Decimal('3300000.00')

    # Cancel SALE
    cancel_sale = auth_client.post(f"/api/v1/invoices/{sale['id']}/cancel/")
    assert cancel_sale.status_code == 200
    assert cancel_sale.json()['status'] == 'CANCELED'

    p1.refresh_from_db()
    customer.refresh_from_db()
    assert p1.current_stock == 10
    assert customer.balance == Decimal('0.00')
    assert StockMovement.objects.filter(
        invoice_id=sale['id'], movement_type=StockMovement.MovementType.CANCEL_REVERSAL
    ).exists()
    assert AuditLog.objects.filter(action_type='INVOICE_CANCEL', target_id=str(sale['id'])).exists()

    # Finalize CREDIT PURCHASE of 4
    pur = _create_and_finalize(auth_client, {
        'doc_type': 'PURCHASE',
        'payment_method': 'CREDIT',
        'party': supplier.id,
        'items': [{'product': p1.id, 'quantity': 4, 'unit_price': '1000000.00'}],
    })
    p1.refresh_from_db()
    supplier.refresh_from_db()
    assert p1.current_stock == 14
    assert supplier.balance == Decimal('-4400000.00')

    # Cancel PURCHASE
    cancel_pur = auth_client.post(f"/api/v1/invoices/{pur['id']}/cancel/")
    assert cancel_pur.status_code == 200
    assert cancel_pur.json()['status'] == 'CANCELED'
    p1.refresh_from_db()
    supplier.refresh_from_db()
    assert p1.current_stock == 10
    assert supplier.balance == Decimal('0.00')


@pytest.mark.django_db
def test_cancel_blocked_if_returns_exist_or_draft_or_already_canceled(auth_client, p4_data):
    p1 = p4_data['p1']
    customer = p4_data['customer']

    # Draft cannot be canceled (409)
    draft = auth_client.post(
        '/api/v1/invoices/',
        {
            'doc_type': 'SALE',
            'payment_method': 'CASH',
            'party': None,
            'items': [{'product': p1.id, 'quantity': 1, 'unit_price': '1200000.00'}],
        },
        format='json',
    ).json()
    assert auth_client.post(f"/api/v1/invoices/{draft['id']}/cancel/").status_code == 409

    # Finalize sale, register partial return, then attempt cancel -> 409
    sale = _create_and_finalize(auth_client, {
        'doc_type': 'SALE',
        'payment_method': 'CASH',
        'party': customer.id,
        'items': [{'product': p1.id, 'quantity': 2, 'unit_price': '1200000.00'}],
    })
    sale_item_id = sale['items'][0]['id']
    assert auth_client.post(
        f"/api/v1/invoices/{sale['id']}/return/",
        {'items': [{'invoice_item_id': sale_item_id, 'quantity': 1}]},
        format='json',
    ).status_code == 201

    p1.refresh_from_db()
    stock_before = p1.current_stock

    cancel_blocked = auth_client.post(f"/api/v1/invoices/{sale['id']}/cancel/")
    assert cancel_blocked.status_code == 409
    assert cancel_blocked.json()['code'] == 'INVALID_INVOICE_STATE'
    p1.refresh_from_db()
    assert p1.current_stock == stock_before
    assert Invoice.objects.get(pk=sale['id']).status == Invoice.Status.FINAL


@pytest.mark.django_db
def test_cancel_purchase_fails_409_when_stock_already_sold(auth_client, p4_data):
    p2 = p4_data['p2']  # initial stock = 4
    supplier = p4_data['supplier']

    # Buy 6 -> stock becomes 10
    pur = _create_and_finalize(auth_client, {
        'doc_type': 'PURCHASE',
        'payment_method': 'CREDIT',
        'party': supplier.id,
        'items': [{'product': p2.id, 'quantity': 6, 'unit_price': '2000000.00'}],
    })
    # Sell 7 -> stock becomes 3 (< 6 needed to reverse purchase!)
    _create_and_finalize(auth_client, {
        'doc_type': 'SALE',
        'payment_method': 'CASH',
        'party': None,
        'items': [{'product': p2.id, 'quantity': 7, 'unit_price': '2500000.00'}],
    })

    supplier.refresh_from_db()
    bal_before = supplier.balance

    cancel_resp = auth_client.post(f"/api/v1/invoices/{pur['id']}/cancel/")
    assert cancel_resp.status_code == 409
    assert cancel_resp.json()['code'] == 'INSUFFICIENT_STOCK'

    p2.refresh_from_db()
    supplier.refresh_from_db()
    assert p2.current_stock == 3
    assert supplier.balance == bal_before
    assert Invoice.objects.get(pk=pur['id']).status == Invoice.Status.FINAL


@pytest.mark.django_db
def test_reports_dashboard_and_audit_logs_and_auth(auth_client, p4_data):
    p1 = p4_data['p1']
    p2 = p4_data['p2']
    customer = p4_data['customer']
    supplier = p4_data['supplier']

    # Unauthenticated requests must return 401
    anon = APIClient()
    for url in (
        '/api/v1/reports/dashboard/',
        '/api/v1/reports/cardex/',
        '/api/v1/reports/price-history/',
        '/api/v1/reports/low-stock/',
        '/api/v1/reports/party-balances/',
        '/api/v1/audit-logs/',
    ):
        assert anon.get(url).status_code == 401

    # Perform a credit sale and a credit purchase updating price
    sale = _create_and_finalize(auth_client, {
        'doc_type': 'SALE',
        'payment_method': 'CREDIT',
        'party': customer.id,
        'items': [{'product': p1.id, 'quantity': 2, 'unit_price': '1200000.00'}],
    })
    _create_and_finalize(auth_client, {
        'doc_type': 'PURCHASE',
        'payment_method': 'CREDIT',
        'party': supplier.id,
        'items': [{'product': p1.id, 'quantity': 1, 'unit_price': '1500000.00'}],
    })

    # Dashboard KPIs
    dash = auth_client.get('/api/v1/reports/dashboard/')
    assert dash.status_code == 200
    d = dash.json()
    assert d['active_products_count'] == 2
    assert d['low_stock_count'] == 1  # p2 has stock 4 <= min 8
    assert Decimal(d['today_sales_total']) == Decimal(sale['net_payable'])
    assert Decimal(d['total_receivables']) == Decimal('2640000.00')
    assert Decimal(d['total_payables']) == Decimal('1650000.00')
    assert len(d['low_stock_items']) == 1
    assert d['low_stock_items'][0]['id'] == p2.id
    assert len(d['recent_final_invoices']) == 2

    # Cardex
    cardex = auth_client.get(f'/api/v1/reports/cardex/?product={p1.id}')
    assert cardex.status_code == 200
    assert len(cardex.json()) == 3  # INITIAL + OUT + IN

    # Price History
    ph = auth_client.get(f'/api/v1/reports/price-history/?product={p1.id}')
    assert ph.status_code == 200
    assert len(ph.json()) == 1
    assert Decimal(ph.json()[0]['new_purchase_price']) == Decimal('1500000.00')

    # Low Stock
    ls = auth_client.get('/api/v1/reports/low-stock/')
    assert ls.status_code == 200
    assert [x['id'] for x in ls.json()] == [p2.id]

    # Party Balances
    pb_rec = auth_client.get('/api/v1/reports/party-balances/?balance_type=receivable')
    assert pb_rec.status_code == 200
    assert [x['id'] for x in pb_rec.json()['parties']] == [customer.id]

    pb_pay = auth_client.get('/api/v1/reports/party-balances/?balance_type=payable')
    assert pb_pay.status_code == 200
    assert [x['id'] for x in pb_pay.json()['parties']] == [supplier.id]

    # Audit Logs
    logs = auth_client.get('/api/v1/audit-logs/?action_type=INVOICE_FINALIZE')
    assert logs.status_code == 200
    assert len(logs.json()) == 2

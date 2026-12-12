from decimal import Decimal
import pytest
from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from rest_framework.test import APIClient

from apps.audit.models import AuditLog
from apps.catalog.models import PriceHistory, StockMovement
from apps.catalog.services import CatalogService
from apps.invoicing.models import Invoice, InvoiceItem
from apps.parties.services import PartyService

User = get_user_model()


@pytest.fixture
def user(db):
    return User.objects.create_user(username='inv_operator', password='password123')


@pytest.fixture
def auth_client(user):
    client = APIClient()
    client.force_authenticate(user=user)
    return client


@pytest.fixture
def setup_data(db, user):
    wh = CatalogService.create_warehouse('انبار مرکزی', 'تهران')
    shelf = CatalogService.create_shelf(wh, 'A-01')
    parent_cat = CatalogService.create_category('الکترونیک', tax_rate=Decimal('10.00'))
    child_cat = CatalogService.create_category('لوازم جانبی', parent=parent_cat, tax_rate=None)

    p1 = CatalogService.create_product(
        data={
            'sku': 'MOUSE-01',
            'name': 'ماوس بی‌سیم',
            'category': child_cat,
            'shelf': shelf,
            'last_purchase_price': Decimal('100000.00'),
            'profit_margin_pct': Decimal('20.00'),
            'selling_price': Decimal('120000.00'),
        },
        initial_stock=5,
        user=user,
    )
    p2 = CatalogService.create_product(
        data={
            'sku': 'KB-01',
            'name': 'کیبورد سیمی',
            'category': child_cat,
            'shelf': shelf,
            'last_purchase_price': Decimal('200000.00'),
            'profit_margin_pct': Decimal('25.00'),
            'selling_price': Decimal('250000.00'),
        },
        initial_stock=10,
        user=user,
    )

    customer = PartyService.create_party({
        'party_type': 'PERSONAL',
        'name': 'امیر حسینی',
        'phone': '09121234567',
    })
    supplier = PartyService.create_party({
        'party_type': 'SUPPLIER',
        'name': 'پخش قطعات ایران',
        'phone': '02188776655',
    })

    return {
        'p1': p1,
        'p2': p2,
        'customer': customer,
        'supplier': supplier,
    }


@pytest.mark.django_db
def test_stock_guard_409_and_full_rollback(auth_client, setup_data):
    p1 = setup_data['p1']  # stock = 5
    p2 = setup_data['p2']  # stock = 10
    customer = setup_data['customer']

    # Case 1: Single row exceeds stock (requested 6 > 5) + valid row p2 (2 <= 10)
    draft_resp = auth_client.post(
        '/api/v1/invoices/',
        {
            'doc_type': 'SALE',
            'payment_method': 'CREDIT',
            'party': customer.id,
            'items': [
                {'product': p2.id, 'quantity': 2, 'unit_price': '250000.00'},
                {'product': p1.id, 'quantity': 6, 'unit_price': '120000.00'},
            ],
        },
        format='json',
    )
    assert draft_resp.status_code == 201
    inv_id = draft_resp.json()['id']

    initial_movement_count = StockMovement.objects.count()
    initial_finalize_logs = AuditLog.objects.filter(action_type='INVOICE_FINALIZE').count()

    fin_resp = auth_client.post(f'/api/v1/invoices/{inv_id}/finalize/')
    assert fin_resp.status_code == 409
    assert fin_resp.json()['code'] == 'INSUFFICIENT_STOCK'
    assert fin_resp.json()['details'][0]['product_id'] == p1.id
    assert fin_resp.json()['details'][0]['requested'] == 6
    assert fin_resp.json()['details'][0]['available'] == 5

    # Verify full rollback (even p2 was not deducted!)
    p1.refresh_from_db()
    p2.refresh_from_db()
    customer.refresh_from_db()
    inv = Invoice.objects.get(pk=inv_id)
    assert p1.current_stock == 5
    assert p2.current_stock == 10
    assert customer.balance == Decimal('0.00')
    assert inv.status == Invoice.Status.DRAFT
    assert StockMovement.objects.count() == initial_movement_count
    assert AuditLog.objects.filter(action_type='INVOICE_FINALIZE').count() == initial_finalize_logs

    # Case 2: Duplicate rows of same product whose combined qty exceeds stock (3 + 3 = 6 > 5)
    dup_draft = auth_client.post(
        '/api/v1/invoices/',
        {
            'doc_type': 'SALE',
            'payment_method': 'CASH',
            'party': None,
            'items': [
                {'product': p1.id, 'quantity': 3, 'unit_price': '120000.00'},
                {'product': p1.id, 'quantity': 3, 'unit_price': '120000.00'},
            ],
        },
        format='json',
    )
    assert dup_draft.status_code == 201
    dup_fin = auth_client.post(f"/api/v1/invoices/{dup_draft.json()['id']}/finalize/")
    assert dup_fin.status_code == 409
    assert dup_fin.json()['details'][0]['requested'] == 6
    p1.refresh_from_db()
    assert p1.current_stock == 5


@pytest.mark.django_db
def test_price_lock_immutability_and_purchase_price_history(auth_client, setup_data):
    p1 = setup_data['p1']  # last_purchase_price=100000, profit_margin=20%
    supplier = setup_data['supplier']

    # 1. Create & finalize SALE when last_purchase_price = 100000
    sale_resp = auth_client.post(
        '/api/v1/invoices/',
        {
            'doc_type': 'SALE',
            'payment_method': 'CASH',
            'party': None,
            'items': [{'product': p1.id, 'quantity': 2, 'unit_price': '120000.00'}],
        },
        format='json',
    )
    assert sale_resp.status_code == 201
    sale_id = sale_resp.json()['id']

    sale_fin = auth_client.post(f'/api/v1/invoices/{sale_id}/finalize/')
    assert sale_fin.status_code == 200
    sale_item = InvoiceItem.objects.get(invoice_id=sale_id)
    assert sale_item.unit_cost_at_sale == Decimal('100000.00')

    # 2. Create & finalize PURCHASE updating cost to 180000
    pur_resp = auth_client.post(
        '/api/v1/invoices/',
        {
            'doc_type': 'PURCHASE',
            'payment_method': 'CASH',
            'party': supplier.id,
            'items': [{'product': p1.id, 'quantity': 4, 'unit_price': '180000.00'}],
        },
        format='json',
    )
    assert pur_resp.status_code == 201
    pur_id = pur_resp.json()['id']

    pur_fin = auth_client.post(f'/api/v1/invoices/{pur_id}/finalize/')
    assert pur_fin.status_code == 200

    p1.refresh_from_db()
    assert p1.last_purchase_price == Decimal('180000.00')
    # 180000 * 1.20 = 216000
    assert p1.selling_price == Decimal('216000.00')
    assert p1.current_stock == 7  # 5 - 2 + 4

    # Original SALE item's unit_cost_at_sale MUST remain locked at 100000.00
    sale_item.refresh_from_db()
    assert sale_item.unit_cost_at_sale == Decimal('100000.00')
    assert sale_item.unit_price == Decimal('120000.00')

    # PriceHistory created and linked to source_invoice
    ph = PriceHistory.objects.filter(product=p1, source_invoice_id=pur_id)
    assert ph.count() == 1
    assert ph.first().old_purchase_price == Decimal('100000.00')
    assert ph.first().new_purchase_price == Decimal('180000.00')


@pytest.mark.django_db
def test_decimal_precision_discounts_and_inherited_tax(auth_client, setup_data):
    p1 = setup_data['p1']  # inherited category tax = 10.00%
    customer = setup_data['customer']

    # unit_price = 1000.00, qty = 3 -> row_gross = 3000.00
    # row_discount_pct = 10.00 -> row_discount = 300.00 -> after_row = 2700.00
    # global_discount_pct = 5.00 -> global_disc = 135.00 -> taxable = 2565.00
    # inherited tax = 10.00% -> tax_amount = 256.50 -> net_payable = 2821.50
    resp = auth_client.post(
        '/api/v1/invoices/',
        {
            'doc_type': 'SALE',
            'payment_method': 'POS',
            'party': customer.id,
            'global_discount_pct': '5.00',
            'items': [
                {
                    'product': p1.id,
                    'quantity': 3,
                    'unit_price': '1000.00',
                    'row_discount_pct': '10.00',
                }
            ],
        },
        format='json',
    )
    assert resp.status_code == 201
    data = resp.json()
    assert Decimal(data['subtotal']) == Decimal('3000.00')
    assert Decimal(data['total_discount']) == Decimal('435.00')
    assert Decimal(data['total_tax']) == Decimal('256.50')
    assert Decimal(data['net_payable']) == Decimal('2821.50')
    assert Decimal(data['items'][0]['tax_rate']) == Decimal('10.00')


@pytest.mark.django_db
def test_state_immutability_409_on_final_invoice(auth_client, setup_data):
    p1 = setup_data['p1']
    draft_resp = auth_client.post(
        '/api/v1/invoices/',
        {
            'doc_type': 'SALE',
            'payment_method': 'CASH',
            'party': None,
            'items': [{'product': p1.id, 'quantity': 1, 'unit_price': '120000.00'}],
        },
        format='json',
    )
    inv_id = draft_resp.json()['id']
    assert auth_client.post(f'/api/v1/invoices/{inv_id}/finalize/').status_code == 200

    # Editing FINAL invoice -> 409
    patch_resp = auth_client.patch(
        f'/api/v1/invoices/{inv_id}/',
        {'global_discount_pct': '5.00'},
        format='json',
    )
    assert patch_resp.status_code == 409
    assert patch_resp.json()['code'] == 'INVALID_INVOICE_STATE'

    # Deleting FINAL invoice -> 409
    del_resp = auth_client.delete(f'/api/v1/invoices/{inv_id}/')
    assert del_resp.status_code == 409

    # Re-finalizing FINAL invoice -> 409
    refin_resp = auth_client.post(f'/api/v1/invoices/{inv_id}/finalize/')
    assert refin_resp.status_code == 409


@pytest.mark.django_db
def test_walkin_guest_rules_and_credit_party_balance(auth_client, setup_data):
    p1 = setup_data['p1']
    customer = setup_data['customer']
    supplier = setup_data['supplier']

    # Walk-in CASH SALE -> 201
    r_cash = auth_client.post(
        '/api/v1/invoices/',
        {
            'doc_type': 'SALE',
            'payment_method': 'CASH',
            'party': None,
            'items': [{'product': p1.id, 'quantity': 1, 'unit_price': '100000.00'}],
        },
        format='json',
    )
    assert r_cash.status_code == 201

    # Walk-in POS SALE -> 201
    r_pos = auth_client.post(
        '/api/v1/invoices/',
        {
            'doc_type': 'SALE',
            'payment_method': 'POS',
            'party': None,
            'items': [{'product': p1.id, 'quantity': 1, 'unit_price': '100000.00'}],
        },
        format='json',
    )
    assert r_pos.status_code == 201

    # Walk-in CREDIT SALE -> 400
    r_credit_walkin = auth_client.post(
        '/api/v1/invoices/',
        {
            'doc_type': 'SALE',
            'payment_method': 'CREDIT',
            'party': None,
            'items': [{'product': p1.id, 'quantity': 1, 'unit_price': '100000.00'}],
        },
        format='json',
    )
    assert r_credit_walkin.status_code == 400

    # Walk-in PURCHASE -> 400
    r_pur_walkin = auth_client.post(
        '/api/v1/invoices/',
        {
            'doc_type': 'PURCHASE',
            'payment_method': 'CASH',
            'party': None,
            'items': [{'product': p1.id, 'quantity': 1, 'unit_price': '100000.00'}],
        },
        format='json',
    )
    assert r_pur_walkin.status_code == 400

    # Credit SALE adds +net_payable to customer balance
    sale_credit = auth_client.post(
        '/api/v1/invoices/',
        {
            'doc_type': 'SALE',
            'payment_method': 'CREDIT',
            'party': customer.id,
            'items': [{'product': p1.id, 'quantity': 1, 'unit_price': '100000.00'}],
        },
        format='json',
    )
    assert sale_credit.status_code == 201
    sale_net = Decimal(sale_credit.json()['net_payable'])  # 100000 + 10% tax = 110000.00
    assert auth_client.post(f"/api/v1/invoices/{sale_credit.json()['id']}/finalize/").status_code == 200
    customer.refresh_from_db()
    assert customer.balance == sale_net

    # Credit PURCHASE adds -net_payable to supplier balance
    pur_credit = auth_client.post(
        '/api/v1/invoices/',
        {
            'doc_type': 'PURCHASE',
            'payment_method': 'CREDIT',
            'party': supplier.id,
            'items': [{'product': p1.id, 'quantity': 2, 'unit_price': '100000.00'}],
        },
        format='json',
    )
    assert pur_credit.status_code == 201
    pur_net = Decimal(pur_credit.json()['net_payable'])  # 200000 + 10% tax = 220000.00
    assert auth_client.post(f"/api/v1/invoices/{pur_credit.json()['id']}/finalize/").status_code == 200
    supplier.refresh_from_db()
    assert supplier.balance == -pur_net


@pytest.mark.django_db
def test_audit_log_and_filters_and_db_constraints(auth_client, setup_data, user):
    p1 = setup_data['p1']
    customer = setup_data['customer']

    # Create draft -> INVOICE_CREATE
    create_resp = auth_client.post(
        '/api/v1/invoices/',
        {
            'doc_type': 'SALE',
            'payment_method': 'CASH',
            'party': customer.id,
            'items': [{'product': p1.id, 'quantity': 1, 'unit_price': '120000.00'}],
        },
        format='json',
    )
    assert create_resp.status_code == 201
    inv_id = create_resp.json()['id']
    inv_num = create_resp.json()['invoice_number']

    create_log = AuditLog.objects.get(action_type='INVOICE_CREATE', target_id=str(inv_id))
    assert create_log.before_state is None
    assert create_log.after_state['status'] == 'DRAFT'

    # Update draft -> INVOICE_UPDATE
    upd_resp = auth_client.put(
        f'/api/v1/invoices/{inv_id}/',
        {
            'doc_type': 'SALE',
            'payment_method': 'POS',
            'party': customer.id,
            'global_discount_pct': '5.00',
            'items': [{'product': p1.id, 'quantity': 2, 'unit_price': '120000.00'}],
        },
        format='json',
    )
    assert upd_resp.status_code == 200
    upd_log = AuditLog.objects.get(action_type='INVOICE_UPDATE', target_id=str(inv_id))
    assert upd_log.before_state['payment_method'] == 'CASH'
    assert upd_log.after_state['payment_method'] == 'POS'

    # Finalize -> INVOICE_FINALIZE
    fin_resp = auth_client.post(f'/api/v1/invoices/{inv_id}/finalize/')
    assert fin_resp.status_code == 200
    fin_log = AuditLog.objects.get(action_type='INVOICE_FINALIZE', target_id=str(inv_id))
    assert fin_log.before_state['status'] == 'DRAFT'
    assert fin_log.after_state['status'] == 'FINAL'

    # Search & filter endpoints
    assert len(auth_client.get(f'/api/v1/invoices/?search={inv_num}').json()) == 1
    assert len(auth_client.get('/api/v1/invoices/?search=امیر').json()) == 1
    assert len(auth_client.get('/api/v1/invoices/?doc_type=SALE&status=FINAL').json()) == 1
    assert len(auth_client.get('/api/v1/invoices/?doc_type=PURCHASE').json()) == 0

    # DB CheckConstraint guards
    inv = Invoice.objects.get(pk=inv_id)
    with pytest.raises(IntegrityError):
        with transaction.atomic():
            InvoiceItem.objects.create(invoice=inv, product=p1, quantity=0)

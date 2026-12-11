from decimal import Decimal
import pytest
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from rest_framework.test import APIClient

from apps.catalog.models import Warehouse, Shelf, Category, Product, StockMovement, PriceHistory
from apps.catalog.services import CatalogService

User = get_user_model()


@pytest.fixture
def user(db):
    return User.objects.create_user(username='operator1', password='password123')


@pytest.fixture
def auth_client(user):
    client = APIClient()
    client.force_authenticate(user=user)
    return client


@pytest.fixture
def base_structure(db):
    wh1 = CatalogService.create_warehouse('انبار مرکزی', 'تهران')
    wh2 = CatalogService.create_warehouse('انبار غرب', 'کرج')
    shelf1 = CatalogService.create_shelf(wh1, 'A-01')
    shelf2 = CatalogService.create_shelf(wh2, 'B-01')
    parent_cat = CatalogService.create_category('الکترونیک', tax_rate=Decimal('9.00'))
    child_cat = CatalogService.create_category('لپ‌تاپ', parent=parent_cat, tax_rate=None)
    return {
        'wh1': wh1,
        'wh2': wh2,
        'shelf1': shelf1,
        'shelf2': shelf2,
        'parent_cat': parent_cat,
        'child_cat': child_cat,
    }


@pytest.mark.django_db
def test_category_tax_inheritance_and_circular_parent(base_structure):
    parent_cat = base_structure['parent_cat']
    child_cat = base_structure['child_cat']
    grandchild = CatalogService.create_category('گیمینگ', parent=child_cat, tax_rate=None)

    assert child_cat.get_effective_tax_rate() == Decimal('9.00')
    assert grandchild.get_effective_tax_rate() == Decimal('9.00')

    # Explicit tax overrides parent
    CatalogService.update_category(child_cat, {'tax_rate': Decimal('12.50')})
    assert child_cat.get_effective_tax_rate() == Decimal('12.50')
    grandchild.refresh_from_db()
    assert grandchild.get_effective_tax_rate() == Decimal('12.50')

    # Self-parenting rejected
    with pytest.raises(ValidationError):
        CatalogService.update_category(parent_cat, {'parent': parent_cat})

    # Circular chain rejected
    with pytest.raises(ValidationError):
        CatalogService.update_category(parent_cat, {'parent': grandchild})


@pytest.mark.django_db
def test_product_decimal_auto_pricing(base_structure, user):
    product = CatalogService.create_product(
        data={
            'sku': 'SKU-DEC-01',
            'name': 'محصول تست دقت',
            'category': base_structure['child_cat'],
            'shelf': base_structure['shelf1'],
            'last_purchase_price': Decimal('1005.00'),
            'profit_margin_pct': Decimal('15.00'),
        },
        initial_stock=0,
        user=user,
    )
    # 1005 * 1.15 = 1155.75 -> rounded to integer Toman: 1156
    assert product.selling_price == Decimal('1156')
    assert isinstance(product.selling_price, Decimal)
    assert StockMovement.objects.filter(product=product).count() == 0


@pytest.mark.django_db
def test_initial_stock_creates_stock_movement(base_structure, user):
    product = CatalogService.create_product(
        data={
            'sku': 'SKU-INIT-01',
            'name': 'مانیتور ۲۴ اینچ',
            'category': base_structure['child_cat'],
            'shelf': base_structure['shelf1'],
            'last_purchase_price': Decimal('5000000.00'),
            'profit_margin_pct': Decimal('10.00'),
            'min_stock_alert': 5,
        },
        initial_stock=12,
        user=user,
    )
    assert product.current_stock == 12
    assert product.selling_price == Decimal('5500000.00')
    assert product.is_below_alert_limit() is False

    movements = StockMovement.objects.filter(product=product)
    assert movements.count() == 1
    mv = movements.first()
    assert mv.movement_type == StockMovement.MovementType.INITIAL
    assert mv.quantity_change == 12
    assert mv.stock_after == 12


@pytest.mark.django_db
def test_update_product_price_creates_price_history(base_structure, user):
    product = CatalogService.create_product(
        data={
            'sku': 'SKU-PH-01',
            'name': 'کیبورد مکانیکی',
            'category': base_structure['child_cat'],
            'shelf': base_structure['shelf1'],
            'last_purchase_price': Decimal('1000000.00'),
            'profit_margin_pct': Decimal('20.00'),
        },
        initial_stock=5,
        user=user,
    )

    # Non-price update should NOT create PriceHistory
    CatalogService.update_product(product, {'name': 'کیبورد مکانیکی پرو'}, user=user)
    assert PriceHistory.objects.filter(product=product).count() == 0

    # Price update should create PriceHistory
    CatalogService.update_product(
        product,
        {'last_purchase_price': Decimal('1200000.00')},
        user=user,
    )
    assert product.selling_price == Decimal('1440000.00')
    histories = PriceHistory.objects.filter(product=product)
    assert histories.count() == 1
    ph = histories.first()
    assert ph.changed_by == user
    assert ph.old_purchase_price == Decimal('1000000.00')
    assert ph.new_purchase_price == Decimal('1200000.00')
    assert ph.old_selling_price == Decimal('1200000.00')
    assert ph.new_selling_price == Decimal('1440000.00')


@pytest.mark.django_db
def test_soft_delete_warehouse_and_product_api(auth_client, base_structure, user):
    wh1 = base_structure['wh1']
    product = CatalogService.create_product(
        data={
            'sku': 'SKU-DEL-01',
            'name': 'کالای قابل حذف',
            'category': base_structure['child_cat'],
            'shelf': base_structure['shelf1'],
            'last_purchase_price': Decimal('100000.00'),
            'profit_margin_pct': Decimal('10.00'),
        },
        initial_stock=3,
        user=user,
    )

    # Soft delete warehouse via API
    del_wh = auth_client.delete(f'/api/v1/warehouses/{wh1.id}/')
    assert del_wh.status_code == 204
    wh1.refresh_from_db()
    assert wh1.is_active is False

    # Hidden from default list, visible with ?include_inactive=true
    list_default = auth_client.get('/api/v1/warehouses/')
    assert all(w['id'] != wh1.id for w in list_default.json())
    list_all = auth_client.get('/api/v1/warehouses/?include_inactive=true')
    assert any(w['id'] == wh1.id for w in list_all.json())

    # Reject creating shelf in inactive warehouse
    shelf_resp = auth_client.post(
        '/api/v1/shelves/',
        {'warehouse': wh1.id, 'code': 'Z-99'},
        format='json',
    )
    assert shelf_resp.status_code == 400

    # Soft delete product via API
    del_prod = auth_client.delete(f'/api/v1/products/{product.id}/')
    assert del_prod.status_code == 204
    product.refresh_from_db()
    assert product.is_active is False

    prod_default = auth_client.get('/api/v1/products/')
    assert all(p['id'] != product.id for p in prod_default.json())
    prod_all = auth_client.get('/api/v1/products/?include_inactive=true')
    assert any(p['id'] == product.id for p in prod_all.json())


@pytest.mark.django_db
def test_validation_rejects_negative_values_and_duplicate_sku(auth_client, base_structure):
    base_payload = {
        'sku': 'SKU-VAL-01',
        'name': 'کالای معتبر',
        'category': base_structure['child_cat'].id,
        'shelf': base_structure['shelf1'].id,
        'last_purchase_price': '50000.00',
        'profit_margin_pct': '10.00',
        'initial_stock': 5,
    }

    # Negative purchase price
    resp = auth_client.post('/api/v1/products/', {**base_payload, 'last_purchase_price': '-10.00'}, format='json')
    assert resp.status_code == 400

    # Negative margin
    resp = auth_client.post('/api/v1/products/', {**base_payload, 'profit_margin_pct': '-5.00'}, format='json')
    assert resp.status_code == 400

    # Negative initial stock
    resp = auth_client.post('/api/v1/products/', {**base_payload, 'initial_stock': -1}, format='json')
    assert resp.status_code == 400

    # Valid create
    ok_resp = auth_client.post('/api/v1/products/', base_payload, format='json')
    assert ok_resp.status_code == 201

    # Duplicate SKU
    dup_resp = auth_client.post('/api/v1/products/', base_payload, format='json')
    assert dup_resp.status_code == 400


@pytest.mark.django_db
def test_product_search_and_combined_filters(auth_client, base_structure, user):
    p1 = CatalogService.create_product(
        data={
            'sku': 'LAP-001',
            'name': 'لپ‌تاپ ایسوس',
            'category': base_structure['child_cat'],
            'shelf': base_structure['shelf1'],
            'last_purchase_price': Decimal('30000000.00'),
            'profit_margin_pct': Decimal('10.00'),
            'min_stock_alert': 5,
        },
        initial_stock=2,  # low stock
        user=user,
    )
    p2 = CatalogService.create_product(
        data={
            'sku': 'MON-002',
            'name': 'مانیتور ال‌جی',
            'category': base_structure['parent_cat'],
            'shelf': base_structure['shelf2'],
            'last_purchase_price': Decimal('10000000.00'),
            'profit_margin_pct': Decimal('15.00'),
            'min_stock_alert': 3,
        },
        initial_stock=10,
        user=user,
    )

    # Search by name
    r1 = auth_client.get('/api/v1/products/?search=ایسوس')
    assert len(r1.json()) == 1
    assert r1.json()[0]['id'] == p1.id

    # Search by SKU
    r2 = auth_client.get('/api/v1/products/?search=MON-002')
    assert len(r2.json()) == 1
    assert r2.json()[0]['id'] == p2.id

    # Combined filters: warehouse + shelf + category
    r3 = auth_client.get(
        f"/api/v1/products/?warehouse={base_structure['wh1'].id}"
        f"&shelf={base_structure['shelf1'].id}"
        f"&category={base_structure['child_cat'].id}"
    )
    assert len(r3.json()) == 1
    assert r3.json()[0]['id'] == p1.id

    # Low stock filter
    r4 = auth_client.get('/api/v1/products/?low_stock=true')
    assert len(r4.json()) == 1
    assert r4.json()[0]['id'] == p1.id


@pytest.mark.django_db
def test_new_validations_and_reactivation(auth_client, base_structure):
    # Tax > 100 rejected
    tax_resp = auth_client.post(
        '/api/v1/categories/',
        {'name': 'مالیات نامعتبر', 'tax_rate': '105.00'},
        format='json',
    )
    assert tax_resp.status_code == 400

    base_payload = {
        'sku': 'SKU-NEW-01',
        'name': 'کالای تست جدید',
        'category': base_structure['child_cat'].id,
        'shelf': base_structure['shelf1'].id,
        'last_purchase_price': '100000',
        'profit_margin_pct': '15',
        'initial_stock': 5,
    }

    # Persian SKU rejected
    persian_sku = auth_client.post('/api/v1/products/', {**base_payload, 'sku': 'کد-۱۲۳'}, format='json')
    assert persian_sku.status_code == 400

    # Decimal purchase price rejected
    dec_price = auth_client.post('/api/v1/products/', {**base_payload, 'last_purchase_price': '1000.50'}, format='json')
    assert dec_price.status_code == 400

    # Margin > 100 rejected
    high_margin = auth_client.post('/api/v1/products/', {**base_payload, 'profit_margin_pct': '120'}, format='json')
    assert high_margin.status_code == 400

    # Create valid product, deactivate, then reactivate
    ok_resp = auth_client.post('/api/v1/products/', base_payload, format='json')
    assert ok_resp.status_code == 201
    prod_id = ok_resp.json()['id']

    assert auth_client.delete(f'/api/v1/products/{prod_id}/').status_code == 204
    reactivate_prod = auth_client.patch(f'/api/v1/products/{prod_id}/', {'is_active': True}, format='json')
    assert reactivate_prod.status_code == 200
    assert reactivate_prod.json()['is_active'] is True

    # Deactivate and reactivate warehouse
    wh_id = base_structure['wh1'].id
    assert auth_client.delete(f'/api/v1/warehouses/{wh_id}/').status_code == 204
    reactivate_wh = auth_client.patch(f'/api/v1/warehouses/{wh_id}/', {'is_active': True}, format='json')
    assert reactivate_wh.status_code == 200
    assert reactivate_wh.json()['is_active'] is True

    # Edit warehouse name/address
    edit_wh = auth_client.patch(
        f'/api/v1/warehouses/{wh_id}/',
        {'name': 'انبار مرکزی ویرایش‌شده', 'address': 'خیابان ولیعصر'},
        format='json',
    )
    assert edit_wh.status_code == 200
    assert edit_wh.json()['name'] == 'انبار مرکزی ویرایش‌شده'

    # Deleting shelf with products returns 409; empty shelf returns 204
    shelf_with_prod = base_structure['shelf1'].id
    assert auth_client.delete(f'/api/v1/shelves/{shelf_with_prod}/').status_code == 409
    empty_shelf = base_structure['shelf2'].id
    assert auth_client.delete(f'/api/v1/shelves/{empty_shelf}/').status_code == 204

    # Persian shelf code rejected (400)
    bad_shelf = auth_client.post(
        '/api/v1/shelves/',
        {'warehouse': wh_id, 'code': 'قفسه-۱'},
        format='json',
    )
    assert bad_shelf.status_code == 400

    # Short / whitespace-only warehouse name rejected (400)
    bad_wh = auth_client.post('/api/v1/warehouses/', {'name': ' ا '}, format='json')
    assert bad_wh.status_code == 400

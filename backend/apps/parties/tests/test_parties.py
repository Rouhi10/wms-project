from decimal import Decimal
import pytest
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from rest_framework.test import APIClient

from apps.parties.models import Party
from apps.parties.services import PartyService

User = get_user_model()


@pytest.fixture
def user(db):
    return User.objects.create_user(username='party_op', password='password123')


@pytest.fixture
def auth_client(user):
    client = APIClient()
    client.force_authenticate(user=user)
    return client


@pytest.mark.django_db
def test_unauthenticated_parties_rejected():
    client = APIClient()
    resp = client.get('/api/v1/parties/')
    assert resp.status_code == 401


@pytest.mark.django_db
def test_create_all_party_types_and_initial_balance(auth_client):
    sup_resp = auth_client.post(
        '/api/v1/parties/',
        {
            'party_type': 'SUPPLIER',
            'name': 'تأمین قطعات شرق',
            'phone': '02188881111',
            'description': 'تأمین‌کننده قطعات اصلی',
        },
        format='json',
    )
    assert sup_resp.status_code == 201
    assert Decimal(sup_resp.json()['balance']) == Decimal('0.00')

    per_resp = auth_client.post(
        '/api/v1/parties/',
        {
            'party_type': 'PERSONAL',
            'name': 'علی محمدی',
            'phone': '09121112233',
        },
        format='json',
    )
    assert per_resp.status_code == 201
    assert Decimal(per_resp.json()['balance']) == Decimal('0.00')

    corp_resp = auth_client.post(
        '/api/v1/parties/',
        {
            'party_type': 'CORPORATE',
            'name': 'قرارداد سازمانی پارس',
            'company_name': 'شرکت فناوری پارس',
            'contact_person': 'سارا کریمی',
            'phone': '02144556677',
        },
        format='json',
    )
    assert corp_resp.status_code == 201
    assert Decimal(corp_resp.json()['balance']) == Decimal('0.00')

    corp = Party.objects.get(pk=corp_resp.json()['id'])
    assert corp.validate_representative() is True


@pytest.mark.django_db
def test_corporate_validation_create_and_update(auth_client):
    # Missing company_name and contact_person
    r1 = auth_client.post(
        '/api/v1/parties/',
        {
            'party_type': 'CORPORATE',
            'name': 'مشتری حقوقی ناقص',
        },
        format='json',
    )
    assert r1.status_code == 400
    assert 'company_name' in r1.json()
    assert 'contact_person' in r1.json()

    # Whitespace-only strings rejected
    r2 = auth_client.post(
        '/api/v1/parties/',
        {
            'party_type': 'CORPORATE',
            'name': 'مشتری حقوقی',
            'company_name': '   ',
            'contact_person': '  \t ',
        },
        format='json',
    )
    assert r2.status_code == 400
    assert 'company_name' in r2.json()
    assert 'contact_person' in r2.json()

    # Updating PERSONAL -> CORPORATE without representative fields fails with 400
    per = PartyService.create_party({'party_type': 'PERSONAL', 'name': 'رضا احمدی'})
    r3 = auth_client.patch(
        f'/api/v1/parties/{per.id}/',
        {'party_type': 'CORPORATE'},
        format='json',
    )
    assert r3.status_code == 400

    # Updating CORPORATE with blank contact_person fails with 400
    corp = PartyService.create_party(
        {
            'party_type': 'CORPORATE',
            'name': 'حساب شرکتی',
            'company_name': 'پویا',
            'contact_person': 'مجید نوری',
        }
    )
    r4 = auth_client.patch(
        f'/api/v1/parties/{corp.id}/',
        {'contact_person': '   '},
        format='json',
    )
    assert r4.status_code == 400


@pytest.mark.django_db
def test_balance_is_read_only_in_api(auth_client):
    create_resp = auth_client.post(
        '/api/v1/parties/',
        {
            'party_type': 'PERSONAL',
            'name': 'حسین رضایی',
            'balance': '9999999.00',
        },
        format='json',
    )
    assert create_resp.status_code == 201
    party_id = create_resp.json()['id']
    assert Decimal(create_resp.json()['balance']) == Decimal('0.00')

    patch_resp = auth_client.patch(
        f'/api/v1/parties/{party_id}/',
        {'balance': '500000.00', 'phone': '09120000000'},
        format='json',
    )
    assert patch_resp.status_code == 200
    assert Decimal(patch_resp.json()['balance']) == Decimal('0.00')
    assert patch_resp.json()['phone'] == '09120000000'


@pytest.mark.django_db
def test_update_balance_decimal_precision_and_float_rejection():
    party = PartyService.create_party({'party_type': 'SUPPLIER', 'name': 'تأمین‌کننده تست'})

    # Positive (receivable)
    updated = PartyService.update_balance(party.id, Decimal('1500000.25'))
    assert updated.balance == Decimal('1500000.25')

    # Negative (payable)
    updated = PartyService.update_balance(party.id, Decimal('-2000000.50'))
    assert updated.balance == Decimal('-500000.25')

    # Float must be rejected
    with pytest.raises(ValidationError):
        PartyService.update_balance(party.id, 100.5)


@pytest.mark.django_db
def test_soft_delete_and_include_inactive(auth_client):
    party = PartyService.create_party({'party_type': 'PERSONAL', 'name': 'مشتری موقت'})

    del_resp = auth_client.delete(f'/api/v1/parties/{party.id}/')
    assert del_resp.status_code == 204
    party.refresh_from_db()
    assert party.is_active is False

    default_list = auth_client.get('/api/v1/parties/')
    assert all(p['id'] != party.id for p in default_list.json())

    all_list = auth_client.get('/api/v1/parties/?include_inactive=true')
    assert any(p['id'] == party.id for p in all_list.json())

    # Reactivate
    react_resp = auth_client.patch(f'/api/v1/parties/{party.id}/', {'is_active': True}, format='json')
    assert react_resp.status_code == 200
    assert react_resp.json()['is_active'] is True


@pytest.mark.django_db
def test_filter_by_party_type_and_live_search(auth_client):
    sup = PartyService.create_party(
        {'party_type': 'SUPPLIER', 'name': 'آریا تجارت', 'phone': '02177001122'}
    )
    per = PartyService.create_party(
        {'party_type': 'PERSONAL', 'name': 'بهرام صادقی', 'phone': '09123334455'}
    )
    corp = PartyService.create_party(
        {
            'party_type': 'CORPORATE',
            'name': 'واحد خرید آلفا',
            'company_name': 'صنایع آلفا',
            'contact_person': 'مریم توسلی',
            'phone': '02166554433',
        }
    )

    # Filter by party_type
    r_sup = auth_client.get('/api/v1/parties/?party_type=SUPPLIER')
    assert [p['id'] for p in r_sup.json()] == [sup.id]

    r_corp = auth_client.get('/api/v1/parties/?party_type=CORPORATE')
    assert [p['id'] for p in r_corp.json()] == [corp.id]

    # Search by name
    r_name = auth_client.get('/api/v1/parties/?search=بهرام')
    assert [p['id'] for p in r_name.json()] == [per.id]

    # Search by company_name
    r_comp = auth_client.get('/api/v1/parties/?search=صنایع آلفا')
    assert [p['id'] for p in r_comp.json()] == [corp.id]

    # Search by contact_person
    r_rep = auth_client.get('/api/v1/parties/?search=توسلی')
    assert [p['id'] for p in r_rep.json()] == [corp.id]

    # Search by phone
    r_phone = auth_client.get('/api/v1/parties/?search=0912333')
    assert [p['id'] for p in r_phone.json()] == [per.id]


@pytest.mark.django_db
def test_party_input_validation_api_service_and_db_constraints(auth_client):
    # Letters in phone rejected (400)
    r_phone_letters = auth_client.post(
        '/api/v1/parties/',
        {'party_type': 'PERSONAL', 'name': 'علی رضایی', 'phone': '0912abc4567'},
        format='json',
    )
    assert r_phone_letters.status_code == 400
    assert 'phone' in r_phone_letters.json()

    # Too short phone rejected (400)
    r_phone_short = auth_client.post(
        '/api/v1/parties/',
        {'party_type': 'PERSONAL', 'name': 'علی رضایی', 'phone': '09'},
        format='json',
    )
    assert r_phone_short.status_code == 400
    assert 'phone' in r_phone_short.json()

    # Digits/symbols in personal customer name rejected (400)
    r_bad_name = auth_client.post(
        '/api/v1/parties/',
        {'party_type': 'PERSONAL', 'name': 'علی 123', 'phone': '09123456789'},
        format='json',
    )
    assert r_bad_name.status_code == 400
    assert 'name' in r_bad_name.json()

    # Digits in corporate contact_person rejected (400)
    r_bad_rep = auth_client.post(
        '/api/v1/parties/',
        {
            'party_type': 'CORPORATE',
            'name': 'شرکت پارس',
            'company_name': 'فناوری پارس 2',
            'contact_person': 'سارا 99',
        },
        format='json',
    )
    assert r_bad_rep.status_code == 400
    assert 'contact_person' in r_bad_rep.json()

    # Service-level validation rejects invalid phone
    with pytest.raises(ValidationError):
        PartyService.create_party({'party_type': 'SUPPLIER', 'name': 'تأمین‌کننده', 'phone': 'invalid'})

    # DB-level CheckConstraint rejects invalid phone even bypassing service/serializer
    with pytest.raises(IntegrityError):
        with transaction.atomic():
            Party.objects.create(party_type='PERSONAL', name='تست دیتابیس', phone='abc1234')

    # DB-level CheckConstraint rejects CORPORATE without company_name
    with pytest.raises(IntegrityError):
        with transaction.atomic():
            Party.objects.create(party_type='CORPORATE', name='شرکت ناقص', company_name='', contact_person='')

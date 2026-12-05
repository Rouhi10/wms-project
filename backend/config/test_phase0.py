import pytest
from django.contrib.auth import get_user_model
from django.core.management import call_command
from rest_framework.test import APIClient

User = get_user_model()


@pytest.mark.django_db
def test_health_check_open():
    client = APIClient()
    response = client.get('/api/v1/health/')
    assert response.status_code == 200
    assert response.json() == {'status': 'ok', 'database': 'connected'}


@pytest.mark.django_db
def test_me_requires_authentication():
    client = APIClient()
    response = client.get('/api/v1/auth/me/')
    assert response.status_code == 401


@pytest.mark.django_db
def test_seed_admin_and_jwt_auth_flow():
    call_command('seed_admin')
    assert User.objects.filter(username='admin').exists()

    client = APIClient()
    login_resp = client.post(
        '/api/v1/auth/login/',
        {'username': 'admin', 'password': 'admin1234'},
        format='json',
    )
    assert login_resp.status_code == 200
    data = login_resp.json()
    assert 'access' in data
    assert 'refresh' in data

    client.credentials(HTTP_AUTHORIZATION=f"Bearer {data['access']}")
    me_resp = client.get('/api/v1/auth/me/')
    assert me_resp.status_code == 200
    assert me_resp.json()['username'] == 'admin'

    refresh_resp = client.post(
        '/api/v1/auth/refresh/',
        {'refresh': data['refresh']},
        format='json',
    )
    assert refresh_resp.status_code == 200
    assert 'access' in refresh_resp.json()

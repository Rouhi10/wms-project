from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .report_views import (
    cardex_report,
    dashboard_report,
    low_stock_report,
    party_balances_report,
    price_history_report,
)
from .views import InvoiceViewSet

router = DefaultRouter()
router.register('invoices', InvoiceViewSet, basename='invoice')

urlpatterns = [
    path('', include(router.urls)),
    path('reports/dashboard/', dashboard_report, name='report-dashboard'),
    path('reports/cardex/', cardex_report, name='report-cardex'),
    path('reports/price-history/', price_history_report, name='report-price-history'),
    path('reports/low-stock/', low_stock_report, name='report-low-stock'),
    path('reports/party-balances/', party_balances_report, name='report-party-balances'),
]

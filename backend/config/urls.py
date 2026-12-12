from django.contrib import admin
from django.urls import include, path
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from config.views import health_check, me_view

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/v1/health/', health_check, name='health-check'),
    path('api/v1/auth/login/', TokenObtainPairView.as_view(), name='token-obtain-pair'),
    path('api/v1/auth/refresh/', TokenRefreshView.as_view(), name='token-refresh'),
    path('api/v1/auth/me/', me_view, name='auth-me'),
    path('api/v1/', include('apps.catalog.urls')),
    path('api/v1/', include('apps.parties.urls')),
    path('api/v1/', include('apps.invoicing.urls')),
    path('api/v1/', include('apps.audit.urls')),
]

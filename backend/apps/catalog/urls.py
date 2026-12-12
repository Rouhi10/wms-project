from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import WarehouseViewSet, ShelfViewSet, CategoryViewSet, ProductViewSet

router = DefaultRouter()
router.register('warehouses', WarehouseViewSet, basename='warehouse')
router.register('shelves', ShelfViewSet, basename='shelf')
router.register('categories', CategoryViewSet, basename='category')
router.register('products', ProductViewSet, basename='product')

urlpatterns = [
    path('', include(router.urls)),
]

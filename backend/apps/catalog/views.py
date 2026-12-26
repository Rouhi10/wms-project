from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import F, ProtectedError, Q
from rest_framework import status, viewsets
from rest_framework.exceptions import ValidationError as DRFValidationError
from rest_framework.response import Response

from .models import Warehouse, Shelf, Category, Product
from .serializers import (
    WarehouseSerializer,
    ShelfSerializer,
    CategorySerializer,
    ProductSerializer,
)
from .services import CatalogService


def _raise_drf_validation(exc: DjangoValidationError):
    if hasattr(exc, 'message_dict'):
        raise DRFValidationError(exc.message_dict)
    raise DRFValidationError(exc.messages)


class WarehouseViewSet(viewsets.ModelViewSet):
    serializer_class = WarehouseSerializer

    def get_queryset(self):
        qs = Warehouse.objects.all()
        include_inactive = self.request.query_params.get('include_inactive', '').lower() == 'true'
        if self.action == 'list' and not include_inactive:
            qs = qs.filter(is_active=True)
        return qs

    def perform_create(self, serializer):
        warehouse = CatalogService.create_warehouse(
            name=serializer.validated_data['name'],
            address=serializer.validated_data.get('address', ''),
        )
        serializer.instance = warehouse

    def perform_update(self, serializer):
        CatalogService.update_warehouse(serializer.instance, serializer.validated_data)

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        CatalogService.soft_delete_warehouse(instance)
        return Response(status=status.HTTP_204_NO_CONTENT)


class ShelfViewSet(viewsets.ModelViewSet):
    serializer_class = ShelfSerializer

    def get_queryset(self):
        qs = Shelf.objects.select_related('warehouse').all()
        warehouse_id = self.request.query_params.get('warehouse')
        if warehouse_id:
            qs = qs.filter(warehouse_id=warehouse_id)
        return qs

    def perform_create(self, serializer):
        try:
            shelf = CatalogService.create_shelf(
                warehouse=serializer.validated_data['warehouse'],
                code=serializer.validated_data['code'],
            )
            serializer.instance = shelf
        except DjangoValidationError as exc:
            _raise_drf_validation(exc)

    def perform_update(self, serializer):
        try:
            CatalogService.update_shelf(serializer.instance, serializer.validated_data)
        except DjangoValidationError as exc:
            _raise_drf_validation(exc)

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        try:
            instance.delete()
        except ProtectedError:
            return Response(
                {'detail': 'امکان حذف قفسه به دلیل وجود کالا در آن وجود ندارد.'},
                status=status.HTTP_409_CONFLICT,
            )
        return Response(status=status.HTTP_204_NO_CONTENT)


class CategoryViewSet(viewsets.ModelViewSet):
    serializer_class = CategorySerializer
    queryset = Category.objects.select_related('parent').all()

    def perform_create(self, serializer):
        try:
            cat = CatalogService.create_category(
                name=serializer.validated_data['name'],
                parent=serializer.validated_data.get('parent'),
                tax_rate=serializer.validated_data.get('tax_rate'),
            )
            serializer.instance = cat
        except DjangoValidationError as exc:
            _raise_drf_validation(exc)

    def perform_update(self, serializer):
        try:
            CatalogService.update_category(serializer.instance, serializer.validated_data)
        except DjangoValidationError as exc:
            _raise_drf_validation(exc)


class ProductViewSet(viewsets.ModelViewSet):
    serializer_class = ProductSerializer

    def get_queryset(self):
        qs = Product.objects.select_related(
            'category',
            'category__parent',
            'shelf',
            'shelf__warehouse',
        ).all()

        include_inactive = self.request.query_params.get('include_inactive', '').lower() == 'true'
        if self.action == 'list' and not include_inactive:
            qs = qs.filter(is_active=True)

        search = self.request.query_params.get('search', '').strip()
        if search:
            qs = qs.filter(Q(name__icontains=search) | Q(sku__icontains=search))

        warehouse_id = self.request.query_params.get('warehouse')
        if warehouse_id:
            qs = qs.filter(shelf__warehouse_id=warehouse_id)

        shelf_id = self.request.query_params.get('shelf')
        if shelf_id:
            qs = qs.filter(shelf_id=shelf_id)

        category_id = self.request.query_params.get('category')
        if category_id:
            qs = qs.filter(category_id=category_id)

        low_stock = self.request.query_params.get('low_stock', '').lower() == 'true'
        if low_stock:
            qs = qs.filter(current_stock__gt=0, current_stock__lte=F('min_stock_alert'))

        out_of_stock = self.request.query_params.get('out_of_stock', '').lower() == 'true'
        if out_of_stock:
            qs = qs.filter(current_stock=0)

        return qs

    def perform_create(self, serializer):
        data = dict(serializer.validated_data)
        initial_stock = data.pop('initial_stock', 0)
        try:
            product = CatalogService.create_product(
                data=data,
                initial_stock=initial_stock,
                user=self.request.user,
            )
            serializer.instance = product
        except DjangoValidationError as exc:
            _raise_drf_validation(exc)

    def perform_update(self, serializer):
        data = dict(serializer.validated_data)
        data.pop('initial_stock', None)
        try:
            CatalogService.update_product(
                product=serializer.instance,
                data=data,
                user=self.request.user,
            )
        except DjangoValidationError as exc:
            _raise_drf_validation(exc)

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        CatalogService.soft_delete_product(instance)
        return Response(status=status.HTTP_204_NO_CONTENT)

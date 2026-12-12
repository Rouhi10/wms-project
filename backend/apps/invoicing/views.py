from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Q
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError as DRFValidationError
from rest_framework.response import Response

from .exceptions import InvalidInvoiceStateError
from .models import Invoice
from .serializers import (
    InvoiceDetailSerializer,
    InvoiceListSerializer,
    InvoiceWriteSerializer,
    ReturnCreateSerializer,
)
from .services import InvoiceService


def _raise_drf_validation(exc: DjangoValidationError):
    if hasattr(exc, 'message_dict'):
        raise DRFValidationError(exc.message_dict)
    raise DRFValidationError(exc.messages)


class InvoiceViewSet(viewsets.ModelViewSet):
    def get_queryset(self):
        qs = (
            Invoice.objects.select_related('party', 'created_by', 'parent_invoice')
            .prefetch_related(
                'return_invoices',
                'items',
                'items__product',
                'items__product__shelf',
                'items__product__shelf__warehouse',
            )
            .all()
        )

        doc_type = self.request.query_params.get('doc_type', '').strip().upper()
        if doc_type:
            qs = qs.filter(doc_type=doc_type)

        inv_status = self.request.query_params.get('status', '').strip().upper()
        if inv_status:
            qs = qs.filter(status=inv_status)

        date_from = self.request.query_params.get('date_from', '').strip()
        if date_from:
            qs = qs.filter(created_at__date__gte=date_from)

        date_to = self.request.query_params.get('date_to', '').strip()
        if date_to:
            qs = qs.filter(created_at__date__lte=date_to)

        search = self.request.query_params.get('search', '').strip()
        if search:
            qs = qs.filter(
                Q(invoice_number__icontains=search) | Q(party__name__icontains=search)
            )

        return qs

    def get_serializer_class(self):
        if self.action == 'list':
            return InvoiceListSerializer
        if self.action in ('create', 'update', 'partial_update'):
            return InvoiceWriteSerializer
        return InvoiceDetailSerializer

    def create(self, request, *args, **kwargs):
        serializer = InvoiceWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        validated = dict(serializer.validated_data)
        items_data = validated.pop('items')

        try:
            invoice = InvoiceService.create_draft(validated, items_data, request.user)
        except DjangoValidationError as exc:
            _raise_drf_validation(exc)

        detail = InvoiceDetailSerializer(self.get_queryset().get(pk=invoice.pk))
        return Response(detail.data, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop('partial', False)
        instance = self.get_object()
        if instance.status != Invoice.Status.DRAFT:
            raise InvalidInvoiceStateError('تنها فاکتورهای پیش‌نویس قابل ویرایش هستند.')
        serializer = InvoiceWriteSerializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        validated = dict(serializer.validated_data)
        items_data = validated.pop('items', None)

        try:
            invoice = InvoiceService.update_draft(instance, validated, items_data, request.user)
        except DjangoValidationError as exc:
            _raise_drf_validation(exc)

        detail = InvoiceDetailSerializer(self.get_queryset().get(pk=invoice.pk))
        return Response(detail.data, status=status.HTTP_200_OK)

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        InvoiceService.delete_draft(instance, request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=['post'])
    def finalize(self, request, pk=None):
        instance = self.get_object()
        try:
            invoice = InvoiceService.finalize_invoice(instance.pk, request.user)
        except DjangoValidationError as exc:
            _raise_drf_validation(exc)

        detail = InvoiceDetailSerializer(self.get_queryset().get(pk=invoice.pk))
        return Response(detail.data, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], url_path='return')
    def register_return(self, request, pk=None):
        instance = self.get_object()
        serializer = ReturnCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            return_invoice = InvoiceService.process_return(
                instance.pk,
                serializer.validated_data['items'],
                request.user,
            )
        except DjangoValidationError as exc:
            _raise_drf_validation(exc)

        detail = InvoiceDetailSerializer(self.get_queryset().get(pk=return_invoice.pk))
        return Response(detail.data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'])
    def cancel(self, request, pk=None):
        instance = self.get_object()
        try:
            invoice = InvoiceService.cancel_invoice(instance.pk, request.user)
        except DjangoValidationError as exc:
            _raise_drf_validation(exc)

        detail = InvoiceDetailSerializer(self.get_queryset().get(pk=invoice.pk))
        return Response(detail.data, status=status.HTTP_200_OK)

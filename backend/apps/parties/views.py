from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Q
from rest_framework import status, viewsets
from rest_framework.exceptions import ValidationError as DRFValidationError
from rest_framework.response import Response

from .models import Party
from .serializers import PartySerializer
from .services import PartyService


def _raise_drf_validation(exc: DjangoValidationError):
    if hasattr(exc, 'message_dict'):
        raise DRFValidationError(exc.message_dict)
    raise DRFValidationError(exc.messages)


class PartyViewSet(viewsets.ModelViewSet):
    serializer_class = PartySerializer

    def get_queryset(self):
        qs = Party.objects.all()

        include_inactive = self.request.query_params.get('include_inactive', '').lower() == 'true'
        if self.action == 'list' and not include_inactive:
            qs = qs.filter(is_active=True)

        party_type = self.request.query_params.get('party_type', '').strip().upper()
        if party_type:
            qs = qs.filter(party_type=party_type)

        search = self.request.query_params.get('search', '').strip()
        if search:
            qs = qs.filter(
                Q(name__icontains=search)
                | Q(company_name__icontains=search)
                | Q(contact_person__icontains=search)
                | Q(phone__icontains=search)
            )

        return qs

    def perform_create(self, serializer):
        try:
            party = PartyService.create_party(serializer.validated_data)
            serializer.instance = party
        except DjangoValidationError as exc:
            _raise_drf_validation(exc)

    def perform_update(self, serializer):
        try:
            PartyService.update_party(serializer.instance, serializer.validated_data)
        except DjangoValidationError as exc:
            _raise_drf_validation(exc)

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        PartyService.soft_delete_party(instance)
        return Response(status=status.HTTP_204_NO_CONTENT)

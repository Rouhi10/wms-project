from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from .models import Party
from .validators import (
    validate_entity_name,
    validate_human_name,
    validate_phone_number,
)


class PartySerializer(serializers.ModelSerializer):
    class Meta:
        model = Party
        fields = [
            'id',
            'party_type',
            'name',
            'company_name',
            'contact_person',
            'phone',
            'address',
            'description',
            'balance',
            'is_active',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['balance', 'created_at', 'updated_at']

    def validate(self, attrs):
        instance = self.instance
        party_type = attrs.get('party_type', instance.party_type if instance else None)
        name = attrs.get('name', instance.name if instance else '')
        company_name = attrs.get('company_name', instance.company_name if instance else '')
        contact_person = attrs.get('contact_person', instance.contact_person if instance else '')
        phone = attrs.get('phone', instance.phone if instance else '')

        errors = {}

        try:
            if party_type == Party.PartyType.PERSONAL:
                validate_human_name(name, 'نام و نام خانوادگی')
            else:
                validate_entity_name(name, 'نام')
        except DjangoValidationError as exc:
            errors['name'] = exc.messages[0]

        if party_type == Party.PartyType.CORPORATE:
            try:
                validate_entity_name(company_name, 'نام شرکت')
            except DjangoValidationError as exc:
                errors['company_name'] = exc.messages[0]

            try:
                validate_human_name(contact_person, 'نام نماینده رابط')
            except DjangoValidationError as exc:
                errors['contact_person'] = exc.messages[0]

        try:
            validate_phone_number(phone)
        except DjangoValidationError as exc:
            errors['phone'] = exc.messages[0]

        if errors:
            raise serializers.ValidationError(errors)

        return attrs

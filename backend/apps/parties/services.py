from decimal import Decimal
from django.core.exceptions import ValidationError
from django.db import transaction

from .models import Party
from .validators import (
    validate_entity_name,
    validate_human_name,
    validate_phone_number,
)


class PartyService:
    @staticmethod
    def _validate_party_fields(
        party_type: str,
        name: str,
        company_name: str,
        contact_person: str,
        phone: str,
    ):
        errors = {}

        if party_type not in Party.PartyType.values:
            errors['party_type'] = 'نوع طرف حساب نامعتبر است.'

        try:
            if party_type == Party.PartyType.PERSONAL:
                validate_human_name(name, 'نام و نام خانوادگی')
            else:
                validate_entity_name(name, 'نام')
        except ValidationError as exc:
            errors['name'] = exc.messages[0]

        if party_type == Party.PartyType.CORPORATE:
            try:
                validate_entity_name(company_name, 'نام شرکت')
            except ValidationError as exc:
                errors['company_name'] = exc.messages[0]

            try:
                validate_human_name(contact_person, 'نام نماینده رابط')
            except ValidationError as exc:
                errors['contact_person'] = exc.messages[0]

        try:
            validate_phone_number(phone)
        except ValidationError as exc:
            errors['phone'] = exc.messages[0]

        if errors:
            raise ValidationError(errors)

    @staticmethod
    def create_party(data: dict) -> Party:
        party_type = data['party_type']
        name = (data.get('name') or '').strip()
        company_name = (data.get('company_name') or '').strip()
        contact_person = (data.get('contact_person') or '').strip()
        phone = (data.get('phone') or '').strip()

        PartyService._validate_party_fields(
            party_type, name, company_name, contact_person, phone
        )

        return Party.objects.create(
            party_type=party_type,
            name=name,
            company_name=company_name if party_type == Party.PartyType.CORPORATE else '',
            contact_person=contact_person if party_type == Party.PartyType.CORPORATE else '',
            phone=phone,
            address=(data.get('address') or '').strip(),
            description=(data.get('description') or '').strip(),
            balance=Decimal('0.00'),
            is_active=data.get('is_active', True),
        )

    @staticmethod
    def update_party(party: Party, data: dict) -> Party:
        party_type = data.get('party_type', party.party_type)
        name = (data['name'] if 'name' in data else party.name).strip()
        company_name = (
            data['company_name'] if 'company_name' in data else party.company_name
        ).strip()
        contact_person = (
            data['contact_person'] if 'contact_person' in data else party.contact_person
        ).strip()
        phone = (data['phone'] if 'phone' in data else party.phone).strip()

        PartyService._validate_party_fields(
            party_type, name, company_name, contact_person, phone
        )

        party.party_type = party_type
        party.name = name
        party.company_name = company_name if party_type == Party.PartyType.CORPORATE else ''
        party.contact_person = contact_person if party_type == Party.PartyType.CORPORATE else ''
        party.phone = phone
        if 'address' in data:
            party.address = (data['address'] or '').strip()
        if 'description' in data:
            party.description = (data['description'] or '').strip()
        if 'is_active' in data:
            party.is_active = data['is_active']

        party.save()
        return party

    @staticmethod
    def soft_delete_party(party: Party) -> Party:
        party.is_active = False
        party.save(update_fields=['is_active', 'updated_at'])
        return party

    @staticmethod
    def update_balance(party_id: int, amount: Decimal) -> Party:
        if not isinstance(amount, Decimal):
            raise ValidationError({'amount': 'مبلغ تغییر مانده باید از نوع Decimal باشد.'})

        with transaction.atomic():
            party = Party.objects.select_for_update().get(pk=party_id)
            party.balance = (party.balance + amount).quantize(Decimal('0.01'))
            party.save(update_fields=['balance', 'updated_at'])
            return party

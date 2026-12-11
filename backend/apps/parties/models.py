from decimal import Decimal
from django.db import models
from django.db.models import Q


class Party(models.Model):
    class PartyType(models.TextChoices):
        SUPPLIER = 'SUPPLIER', 'تأمین‌کننده'
        PERSONAL = 'PERSONAL', 'مشتری حقیقی'
        CORPORATE = 'CORPORATE', 'مشتری حقوقی'

    party_type = models.CharField(max_length=20, choices=PartyType.choices)
    name = models.CharField(max_length=255)
    company_name = models.CharField(max_length=255, blank=True, default='')
    contact_person = models.CharField(max_length=255, blank=True, default='')
    phone = models.CharField(max_length=50, blank=True, default='')
    address = models.TextField(blank=True, default='')
    description = models.TextField(blank=True, default='')
    balance = models.DecimalField(
        max_digits=15,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['id']
        verbose_name_plural = 'Parties'
        indexes = [
            models.Index(fields=['party_type', 'is_active'], name='idx_party_type_active'),
            models.Index(fields=['name'], name='idx_party_name'),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(party_type__in=['SUPPLIER', 'PERSONAL', 'CORPORATE']),
                name='chk_party_type_valid',
            ),
            models.CheckConstraint(
                condition=~Q(name=''),
                name='chk_party_name_not_empty',
            ),
            models.CheckConstraint(
                condition=Q(phone='') | Q(phone__regex=r'^\+?[0-9]{7,15}$'),
                name='chk_party_phone_format',
            ),
            models.CheckConstraint(
                condition=~Q(party_type='CORPORATE') | (~Q(company_name='') & ~Q(contact_person='')),
                name='chk_party_corporate_fields',
            ),
        ]

    def __str__(self):
        return f'{self.name} ({self.get_party_type_display()})'

    def validate_representative(self) -> bool:
        if self.party_type != self.PartyType.CORPORATE:
            return True
        return bool((self.company_name or '').strip() and (self.contact_person or '').strip())

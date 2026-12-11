from django.contrib import admin
from .models import Party


@admin.register(Party)
class PartyAdmin(admin.ModelAdmin):
    list_display = ('id', 'name', 'party_type', 'company_name', 'contact_person', 'phone', 'balance', 'is_active')
    list_filter = ('party_type', 'is_active')
    search_fields = ('name', 'company_name', 'contact_person', 'phone')

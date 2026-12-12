from django.contrib import admin
from .models import AuditLog


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ('id', 'action_type', 'target_model', 'target_id', 'user', 'timestamp')
    list_filter = ('action_type', 'target_model')
    search_fields = ('target_id', 'user__username')
    readonly_fields = (
        'user',
        'action_type',
        'target_model',
        'target_id',
        'before_state',
        'after_state',
        'timestamp',
    )

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

from django.db.models import Q
from rest_framework import serializers, viewsets

from .models import AuditLog


class AuditLogSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source='user.username', read_only=True)

    class Meta:
        model = AuditLog
        fields = [
            'id',
            'user',
            'username',
            'action_type',
            'target_model',
            'target_id',
            'before_state',
            'after_state',
            'timestamp',
        ]


class AuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = AuditLogSerializer

    def get_queryset(self):
        qs = AuditLog.objects.select_related('user').order_by('-timestamp', '-id')

        action_type = self.request.query_params.get('action_type', '').strip()
        if action_type:
            qs = qs.filter(action_type=action_type)

        target_model = self.request.query_params.get('target_model', '').strip()
        if target_model:
            qs = qs.filter(target_model=target_model)

        date_from = self.request.query_params.get('date_from', '').strip()
        if date_from:
            qs = qs.filter(timestamp__date__gte=date_from)

        date_to = self.request.query_params.get('date_to', '').strip()
        if date_to:
            qs = qs.filter(timestamp__date__lte=date_to)

        search = self.request.query_params.get('search', '').strip()
        if search:
            qs = qs.filter(
                Q(user__username__icontains=search)
                | Q(action_type__icontains=search)
                | Q(target_model__icontains=search)
                | Q(target_id__icontains=search)
            )

        return qs

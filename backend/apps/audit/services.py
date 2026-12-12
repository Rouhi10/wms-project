from datetime import date, datetime
from decimal import Decimal

from .models import AuditLog


def sanitize_json(value):
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, dict):
        return {str(k): sanitize_json(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [sanitize_json(v) for v in value]
    return value


class AuditService:
    @staticmethod
    def log_event(
        user,
        action_type: str,
        target_model: str,
        target_id,
        before_state=None,
        after_state=None,
    ) -> AuditLog:
        return AuditLog.objects.create(
            user=user,
            action_type=action_type,
            target_model=target_model,
            target_id=str(target_id),
            before_state=sanitize_json(before_state) if before_state is not None else None,
            after_state=sanitize_json(after_state) if after_state is not None else None,
        )

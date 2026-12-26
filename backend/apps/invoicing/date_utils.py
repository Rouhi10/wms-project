from datetime import date, datetime, time, timedelta
import jdatetime
from django.utils import timezone


def get_local_day_bounds(target_date: date):
    """Return aware (start_of_day, start_of_next_day) datetimes in the active timezone."""
    tz = timezone.get_current_timezone()
    start_dt = timezone.make_aware(datetime.combine(target_date, time.min), tz)
    return start_dt, start_dt + timedelta(days=1)


def get_jalali_month_start(target_date: date):
    """Return aware datetime at 00:00 local time on the 1st of target_date's Jalali month."""
    tz = timezone.get_current_timezone()
    j_today = jdatetime.date.fromgregorian(date=target_date)
    j_month_start = jdatetime.date(j_today.year, j_today.month, 1)
    g_month_start = j_month_start.togregorian()
    return timezone.make_aware(datetime.combine(g_month_start, time.min), tz)


def apply_local_date_range(qs, field_name: str, date_from: str = '', date_to: str = ''):
    """Filter a DateTimeField queryset using inclusive ISO YYYY-MM-DD dates in local TZ."""
    tz = timezone.get_current_timezone()

    if date_from:
        try:
            d_from = date.fromisoformat(date_from)
            start_dt = timezone.make_aware(datetime.combine(d_from, time.min), tz)
            qs = qs.filter(**{f'{field_name}__gte': start_dt})
        except ValueError:
            pass

    if date_to:
        try:
            d_to = date.fromisoformat(date_to)
            end_dt = timezone.make_aware(
                datetime.combine(d_to + timedelta(days=1), time.min), tz
            )
            qs = qs.filter(**{f'{field_name}__lt': end_dt})
        except ValueError:
            pass

    return qs

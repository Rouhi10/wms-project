import re
from django.core.exceptions import ValidationError

PHONE_RE = re.compile(r'^\+?[0-9]{7,15}$')
# Persian + English letters + ZWNJ + spaces
HUMAN_NAME_RE = re.compile(r'^[\u0600-\u06FF\u200cA-Za-z\s.]+$')
# Entity / Company names may also include digits and dash
ENTITY_NAME_RE = re.compile(r'^[\u0600-\u06FF\u200cA-Za-z0-9\s.\-()]+$')
HAS_LETTER_RE = re.compile(r'[\u0600-\u06FFA-Za-z]')


def validate_phone_number(value: str) -> str:
    cleaned = (value or '').strip()
    if not cleaned:
        return ''
    if not PHONE_RE.match(cleaned):
        raise ValidationError(
            'شماره تماس باید فقط شامل ارقام انگلیسی (۷ تا ۱۵ رقم، با + اختیاری در ابتدا) باشد.'
        )
    return cleaned


def validate_human_name(value: str, label: str = 'نام') -> str:
    cleaned = (value or '').strip()
    if len(cleaned) < 2:
        raise ValidationError(f'{label} باید حداقل ۲ کاراکتر باشد.')
    if not HAS_LETTER_RE.search(cleaned) or not HUMAN_NAME_RE.match(cleaned):
        raise ValidationError(
            f'{label} باید فقط شامل حروف فارسی یا انگلیسی باشد (بدون عدد و علائم خاص).'
        )
    return cleaned


def validate_entity_name(value: str, label: str = 'نام') -> str:
    cleaned = (value or '').strip()
    if len(cleaned) < 2:
        raise ValidationError(f'{label} باید حداقل ۲ کاراکتر باشد.')
    if not HAS_LETTER_RE.search(cleaned) or not ENTITY_NAME_RE.match(cleaned):
        raise ValidationError(
            f'{label} نامعتبر است؛ فقط حروف، اعداد و علائم مجاز (. - پرانتز) مجاز هستند.'
        )
    return cleaned

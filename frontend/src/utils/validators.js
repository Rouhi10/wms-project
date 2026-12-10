const PHONE_RE = /^\+?[0-9]{7,15}$/;
const HUMAN_NAME_RE = /^[\u0600-\u06FF\u200cA-Za-z\s.]+$/;
const ENTITY_NAME_RE = /^[\u0600-\u06FF\u200cA-Za-z0-9\s.\-()]+$/;
const HAS_LETTER_RE = /[\u0600-\u06FFA-Za-z]/;
const ASCII_CODE_RE = /^[A-Za-z0-9._-]+$/;
const PERSIAN_CHAR_RE = /[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

export function toEnglishDigits(str = '') {
  return String(str)
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

export function validatePhone(value) {
  const cleaned = (value || '').trim();
  if (!cleaned) return '';
  if (!PHONE_RE.test(cleaned)) {
    return 'شماره تماس باید فقط شامل ۷ تا ۱۵ رقم (با + اختیاری در ابتدا) و بدون حروف باشد.';
  }
  return '';
}

export function validateHumanName(value, label = 'نام') {
  const cleaned = (value || '').trim();
  if (cleaned.length < 2) {
    return `${label} باید حداقل ۲ کاراکتر باشد.`;
  }
  if (!HAS_LETTER_RE.test(cleaned) || !HUMAN_NAME_RE.test(cleaned)) {
    return `${label} باید فقط شامل حروف فارسی یا انگلیسی باشد (بدون عدد و علائم خاص).`;
  }
  return '';
}

export function validateEntityName(value, label = 'نام') {
  const cleaned = (value || '').trim();
  if (cleaned.length < 2) {
    return `${label} باید حداقل ۲ کاراکتر باشد.`;
  }
  if (!HAS_LETTER_RE.test(cleaned) || !ENTITY_NAME_RE.test(cleaned)) {
    return `${label} نامعتبر است؛ فقط حروف، اعداد و علائم (. - پرانتز) مجاز هستند.`;
  }
  return '';
}

export function validateAsciiCode(value, label = 'کد') {
  const cleaned = (value || '').trim();
  if (!cleaned || PERSIAN_CHAR_RE.test(cleaned) || !ASCII_CODE_RE.test(cleaned)) {
    return `${label} باید فقط شامل حروف انگلیسی، اعداد و علامت‌های (- _ .) بدون فاصله باشد.`;
  }
  return '';
}

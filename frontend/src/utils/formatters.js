export function formatToman(value) {
  if (value === null || value === undefined || value === '') return '۰ تومان';
  const num = Number(value);
  if (Number.isNaN(num)) return `${value} تومان`;
  return `${new Intl.NumberFormat('fa-IR').format(Math.round(num))} تومان`;
}

export function formatFaNumber(value) {
  if (value === null || value === undefined) return '۰';
  const num = Number(value);
  if (Number.isNaN(num)) return String(value);
  return new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 2 }).format(num);
}

export function formatFaDate(isoString) {
  if (!isoString) return '—';
  try {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      calendar: 'persian',
      timeZone: 'Asia/Tehran',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(isoString));
  } catch {
    return isoString;
  }
}

export function formatShortFaDate(isoDate) {
  if (!isoDate) return '';
  try {
    const d = isoDate.length === 10 ? new Date(`${isoDate}T12:00:00+03:30`) : new Date(isoDate);
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      calendar: 'persian',
      timeZone: 'Asia/Tehran',
      month: 'short',
      day: 'numeric',
    }).format(d);
  } catch {
    return isoDate;
  }
}

export function extractApiError(err, fallback = 'خطایی در ارتباط با سرور رخ داد.') {
  const data = err?.response?.data;
  if (!data) return fallback;
  if (typeof data === 'string') return data;
  if (data.detail) return data.detail;
  if (Array.isArray(data)) return data.join(' ');
  const firstKey = Object.keys(data)[0];
  if (firstKey) {
    const val = data[firstKey];
    if (Array.isArray(val)) return val.join(' ');
    if (typeof val === 'string') return val;
  }
  return fallback;
}

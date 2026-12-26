import DatePicker from 'react-multi-date-picker';
import DateObject from 'react-date-object';
import persian from 'react-date-object/calendars/persian';
import persian_fa from 'react-date-object/locales/persian_fa';
import gregorian from 'react-date-object/calendars/gregorian';
import gregorian_en from 'react-date-object/locales/gregorian_en';
import { Calendar, X } from 'lucide-react';

function parseIsoToPersianDate(isoDate) {
  if (!isoDate) return null;
  try {
    const obj = new DateObject({
      date: isoDate,
      format: 'YYYY-MM-DD',
      calendar: gregorian,
      locale: gregorian_en,
    });
    return obj.convert(persian, persian_fa);
  } catch {
    return null;
  }
}

function persianDateToIso(dateObj) {
  if (!dateObj) return '';
  try {
    return dateObj.convert(gregorian, gregorian_en).format('YYYY-MM-DD');
  } catch {
    return '';
  }
}

export default function JalaliDatePicker({
  value = '',
  onChange,
  placeholder = 'انتخاب تاریخ',
  className = '',
}) {
  const pickerValue = parseIsoToPersianDate(value);

  return (
    <div className={`relative w-full ${className}`}>
      <DatePicker
        value={pickerValue}
        onChange={(selected) => {
          onChange(selected ? persianDateToIso(selected) : '');
        }}
        calendar={persian}
        locale={persian_fa}
        format="YYYY/MM/DD"
        calendarPosition="bottom-right"
        containerClassName="w-full"
        inputClass="w-full pr-9 pl-7 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-right"
        placeholder={placeholder}
        portal
      />
      <Calendar className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          className="absolute left-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 rounded"
          aria-label="پاک کردن تاریخ"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

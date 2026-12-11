import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { partiesApi } from '../services/partiesApi';
import { extractApiError } from '../utils/formatters';
import {
  toEnglishDigits,
  validateEntityName,
  validateHumanName,
  validatePhone,
} from '../utils/validators';

export default function PartyModal({
  isOpen,
  onClose,
  party,
  defaultPartyType = 'SUPPLIER',
  onSaved,
}) {
  const isEdit = Boolean(party);

  const [partyType, setPartyType] = useState(defaultPartyType);
  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [description, setDescription] = useState('');

  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setFieldErrors({});

    if (party) {
      setPartyType(party.party_type || 'SUPPLIER');
      setName(party.name || '');
      setCompanyName(party.company_name || '');
      setContactPerson(party.contact_person || '');
      setPhone(party.phone || '');
      setAddress(party.address || '');
      setDescription(party.description || '');
    } else {
      setPartyType(defaultPartyType || 'SUPPLIER');
      setName('');
      setCompanyName('');
      setContactPerson('');
      setPhone('');
      setAddress('');
      setDescription('');
    }
  }, [isOpen, party, defaultPartyType]);

  if (!isOpen) return null;

  const isCorporate = partyType === 'CORPORATE';
  const isSupplier = partyType === 'SUPPLIER';
  const isPersonal = partyType === 'PERSONAL';

  const validateSingleField = (field, value, currentType = partyType) => {
    if (field === 'name') {
      return currentType === 'PERSONAL'
        ? validateHumanName(value, 'نام و نام خانوادگی')
        : validateEntityName(value, 'نام');
    }
    if (field === 'phone') {
      return validatePhone(value);
    }
    if (field === 'company_name' && currentType === 'CORPORATE') {
      return validateEntityName(value, 'نام شرکت');
    }
    if (field === 'contact_person' && currentType === 'CORPORATE') {
      return validateHumanName(value, 'نام نماینده رابط');
    }
    return '';
  };

  const validateClient = () => {
    const errs = {};
    const nameErr = validateSingleField('name', name);
    if (nameErr) errs.name = nameErr;

    const phoneErr = validateSingleField('phone', phone);
    if (phoneErr) errs.phone = phoneErr;

    if (isCorporate) {
      const compErr = validateSingleField('company_name', companyName);
      if (compErr) errs.company_name = compErr;

      const repErr = validateSingleField('contact_person', contactPerson);
      if (repErr) errs.contact_person = repErr;
    }

    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!validateClient()) return;

    const payload = {
      party_type: partyType,
      name: name.trim(),
      company_name: isCorporate ? companyName.trim() : '',
      contact_person: isCorporate ? contactPerson.trim() : '',
      phone: phone.trim(),
      address: address.trim(),
      description: isSupplier ? description.trim() : '',
    };

    setSubmitting(true);
    try {
      if (isEdit) {
        await partiesApi.updateParty(party.id, payload);
        onSaved('اطلاعات طرف حساب با موفقیت ویرایش شد.');
      } else {
        await partiesApi.createParty(payload);
        onSaved('طرف حساب جدید با موفقیت ثبت شد.');
      }
      onClose();
    } catch (err) {
      const data = err?.response?.data;
      if (data && typeof data === 'object' && !Array.isArray(data) && !data.detail) {
        const mapped = {};
        Object.entries(data).forEach(([k, v]) => {
          mapped[k] = Array.isArray(v) ? v.join(' ') : String(v);
        });
        setFieldErrors(mapped);
      } else {
        setError(extractApiError(err, 'خطا در ذخیره اطلاعات طرف حساب.'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="w-full max-w-xl bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900">
            {isEdit ? 'ویرایش طرف حساب' : 'ثبت طرف حساب جدید'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              نوع طرف حساب <span className="text-rose-500">*</span>
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { value: 'SUPPLIER', label: 'تأمین‌کننده' },
                { value: 'PERSONAL', label: 'مشتری حقیقی' },
                { value: 'CORPORATE', label: 'مشتری حقوقی' },
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setPartyType(opt.value);
                    setFieldErrors({});
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-medium border transition-colors ${
                    partyType === opt.value
                      ? 'bg-blue-50 border-blue-500 text-blue-700'
                      : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {isCorporate ? 'عنوان حساب / نام نمایشی' : isPersonal ? 'نام و نام خانوادگی' : 'نام تأمین‌کننده'}{' '}
                <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => {
                  const val = e.target.value;
                  setName(val);
                  setFieldErrors((prev) => ({
                    ...prev,
                    name: val.trim() ? validateSingleField('name', val) : '',
                  }));
                }}
                onBlur={() =>
                  setFieldErrors((prev) => ({
                    ...prev,
                    name: validateSingleField('name', name),
                  }))
                }
                className={`w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 ${
                  fieldErrors.name
                    ? 'border-rose-400 focus:ring-rose-500'
                    : 'border-slate-300 focus:ring-blue-500'
                }`}
                placeholder={isCorporate ? 'مثلاً واحد خرید پارس' : 'مثلاً علی رضایی'}
              />
              {fieldErrors.name && (
                <p className="text-xs text-rose-600 mt-1">{fieldErrors.name}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                شماره تماس (فقط ارقام، ۷ تا ۱۵ رقم)
              </label>
              <input
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => {
                  const val = toEnglishDigits(e.target.value);
                  setPhone(val);
                  setFieldErrors((prev) => ({
                    ...prev,
                    phone: validateSingleField('phone', val),
                  }));
                }}
                onBlur={() =>
                  setFieldErrors((prev) => ({
                    ...prev,
                    phone: validateSingleField('phone', phone),
                  }))
                }
                className={`w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 ${
                  fieldErrors.phone
                    ? 'border-rose-400 focus:ring-rose-500'
                    : 'border-slate-300 focus:ring-blue-500'
                }`}
                placeholder="09123456789"
                dir="ltr"
              />
              {fieldErrors.phone && (
                <p className="text-xs text-rose-600 mt-1">{fieldErrors.phone}</p>
              )}
            </div>
          </div>

          {isCorporate && (
            <div className="p-4 bg-blue-50/40 border border-blue-200 rounded-xl grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  نام شرکت <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCompanyName(val);
                    setFieldErrors((prev) => ({
                      ...prev,
                      company_name: val.trim() ? validateSingleField('company_name', val) : '',
                    }));
                  }}
                  onBlur={() =>
                    setFieldErrors((prev) => ({
                      ...prev,
                      company_name: validateSingleField('company_name', companyName),
                    }))
                  }
                  className={`w-full px-3 py-2 bg-white border rounded-lg text-sm focus:outline-none focus:ring-2 ${
                    fieldErrors.company_name
                      ? 'border-rose-400 focus:ring-rose-500'
                      : 'border-slate-300 focus:ring-blue-500'
                  }`}
                  placeholder="مثلاً شرکت فناوری پارس"
                />
                {fieldErrors.company_name && (
                  <p className="text-xs text-rose-600 mt-1">{fieldErrors.company_name}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  نام نماینده رابط <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={contactPerson}
                  onChange={(e) => {
                    const val = e.target.value;
                    setContactPerson(val);
                    setFieldErrors((prev) => ({
                      ...prev,
                      contact_person: val.trim()
                        ? validateSingleField('contact_person', val)
                        : '',
                    }));
                  }}
                  onBlur={() =>
                    setFieldErrors((prev) => ({
                      ...prev,
                      contact_person: validateSingleField('contact_person', contactPerson),
                    }))
                  }
                  className={`w-full px-3 py-2 bg-white border rounded-lg text-sm focus:outline-none focus:ring-2 ${
                    fieldErrors.contact_person
                      ? 'border-rose-400 focus:ring-rose-500'
                      : 'border-slate-300 focus:ring-blue-500'
                  }`}
                  placeholder="مثلاً سارا کریمی"
                />
                {fieldErrors.contact_person && (
                  <p className="text-xs text-rose-600 mt-1">{fieldErrors.contact_person}</p>
                )}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">آدرس</label>
            <textarea
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="نشانی پستی یا محل فعالیت..."
            />
          </div>

          {isSupplier && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                توضیحات و یادداشت تأمین‌کننده
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="شرایط تسویه، اقلام اصلی یا توضیحات تکمیلی..."
              />
            </div>
          )}

          <div className="pt-4 border-t border-slate-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors"
            >
              {submitting ? 'در حال ذخیره...' : isEdit ? 'ذخیره تغییرات' : 'ثبت طرف حساب'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

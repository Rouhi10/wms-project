import { useEffect, useState } from 'react';
import apiClient from '../api/client';

export default function PlaceholderDashboard() {
  const [health, setHealth] = useState(null);

  useEffect(() => {
    apiClient
      .get('/health/')
      .then((res) => setHealth(res.data))
      .catch(() => setHealth({ status: 'error' }));
  }, []);

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6">
      <h2 className="text-lg font-bold text-slate-900 mb-2">داشبورد سامانه</h2>
      <p className="text-sm text-slate-600 mb-4">
        زیرساخت اولیه (فاز ۰) با موفقیت راه‌اندازی شد.
      </p>
      <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-medium">
        <span>وضعیت سرور:</span>
        <span>{health?.status === 'ok' ? 'متصل (OK)' : 'در حال بررسی...'}</span>
      </div>
    </div>
  );
}

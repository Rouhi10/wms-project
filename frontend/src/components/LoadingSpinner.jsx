export default function LoadingSpinner({
  variant = 'section',
  label = 'در حال بارگذاری...',
  className = '',
}) {
  if (variant === 'inline') {
    return (
      <span
        className={`inline-block w-4 h-4 rounded-full border-2 border-current/25 border-t-current animate-spin shrink-0 ${className}`}
        role="status"
        aria-label={label}
      />
    );
  }

  const isPage = variant === 'page';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center gap-3 select-none ${
        isPage ? 'min-h-[320px] py-16' : 'py-12'
      } ${className}`}
    >
      <div className="relative flex items-center justify-center w-12 h-12">
        <div className="w-12 h-12 rounded-full border-[3px] border-blue-100" />
        <div className="absolute inset-0 rounded-full border-[3px] border-transparent border-t-blue-600 border-r-blue-400 animate-spin" />
        
      </div>
      {label && <p className="text-xs font-medium text-slate-500">{label}</p>}
    </div>
  );
}

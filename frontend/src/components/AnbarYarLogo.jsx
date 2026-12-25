export default function AnbarYarLogo({ className = 'w-8 h-8' }) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="40" height="40" rx="10" fill="#2563EB" />
      {/* Isometric warehouse box */}
      <path d="M20 8L30 13.5V24.5L20 30L10 24.5V13.5L20 8Z" fill="#DBEAFE" />
      <path d="M20 8L30 13.5L20 19L10 13.5L20 8Z" fill="#EFF6FF" />
      <path d="M20 19L30 13.5V24.5L20 30V19Z" fill="#93C5FD" />
      <path d="M20 19L10 13.5V24.5L20 30V19Z" fill="#60A5FA" />
      {/* Accent shelf notch */}
      <path
        d="M15 10.75L25 16.25"
        stroke="#2563EB"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      {/* Smart inventory dot */}
      <circle cx="29.5" cy="10.5" r="3.5" fill="#10B981" stroke="#FFFFFF" strokeWidth="1.5" />
    </svg>
  );
}

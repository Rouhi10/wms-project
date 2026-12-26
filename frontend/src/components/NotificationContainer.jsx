import { useEffect, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useNotification } from '../context/NotificationContext';

const LEVEL_STYLES = {
  success: {
    container: 'bg-white border-emerald-200 shadow-emerald-900/5',
    iconWrap: 'bg-emerald-50 text-emerald-600',
    title: 'text-emerald-800',
    bar: 'bg-emerald-500',
    Icon: CheckCircle2,
    role: 'status',
  },
  error: {
    container: 'bg-white border-rose-200 shadow-rose-900/5',
    iconWrap: 'bg-rose-50 text-rose-600',
    title: 'text-rose-800',
    bar: 'bg-rose-500',
    Icon: AlertCircle,
    role: 'alert',
  },
  warning: {
    container: 'bg-white border-amber-200 shadow-amber-900/5',
    iconWrap: 'bg-amber-50 text-amber-600',
    title: 'text-amber-800',
    bar: 'bg-amber-500',
    Icon: AlertTriangle,
    role: 'alert',
  },
  info: {
    container: 'bg-white border-blue-200 shadow-blue-900/5',
    iconWrap: 'bg-blue-50 text-blue-600',
    title: 'text-blue-800',
    bar: 'bg-blue-500',
    Icon: Info,
    role: 'status',
  },
};

function NotificationItem({ notification, onDismiss }) {
  const { id, title, message, level, duration } = notification;
  const style = LEVEL_STYLES[level] || LEVEL_STYLES.info;
  const { Icon } = style;

  const [paused, setPaused] = useState(false);
  const remainingRef = useRef(duration);
  const startedAtRef = useRef(null);

  useEffect(() => {
    if (!duration || duration <= 0) return undefined;
    if (paused) return undefined;

    startedAtRef.current = Date.now();
    const timer = setTimeout(() => {
      onDismiss(id);
    }, remainingRef.current);

    return () => {
      clearTimeout(timer);
      if (startedAtRef.current !== null) {
        const elapsed = Date.now() - startedAtRef.current;
        remainingRef.current = Math.max(0, remainingRef.current - elapsed);
        startedAtRef.current = null;
      }
    };
  }, [id, duration, paused, onDismiss]);

  return (
    <div
      role={style.role}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={`notification-enter pointer-events-auto relative overflow-hidden rounded-xl border shadow-lg ${style.container}`}
    >
      <div className="p-3.5 flex items-start gap-3">
        <div className={`p-1.5 rounded-lg shrink-0 mt-0.5 ${style.iconWrap}`}>
          <Icon className="w-4 h-4" />
        </div>
        <div className="flex-1 min-w-0">
          <p className={`text-xs font-bold leading-5 ${style.title}`}>{title}</p>
          {message && (
            <p className="text-xs text-slate-600 leading-5 mt-0.5 break-words">{message}</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => onDismiss(id)}
          className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors shrink-0"
          aria-label="بستن اعلان"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {duration > 0 && (
        <div className="h-1 w-full bg-slate-100 overflow-hidden">
          <div
            className={`h-full ${style.bar} origin-right`}
            style={{
              animation: `notification-progress ${duration}ms linear forwards`,
              animationPlayState: paused ? 'paused' : 'running',
            }}
          />
        </div>
      )}
    </div>
  );
}

export default function NotificationContainer() {
  const { notifications, dismiss } = useNotification();

  if (notifications.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed top-4 left-4 z-[60] flex flex-col gap-2.5 w-80 max-w-[calc(100vw-2rem)] pointer-events-none"
    >
      {notifications.map((notification) => (
        <NotificationItem
          key={notification.id}
          notification={notification}
          onDismiss={dismiss}
        />
      ))}
    </div>
  );
}

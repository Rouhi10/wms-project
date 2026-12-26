import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

const NotificationContext = createContext(null);

const MAX_NOTIFICATIONS = 5;

const DEFAULT_TITLES = {
  success: 'موفق',
  error: 'خطا',
  warning: 'هشدار',
  info: 'راهنما',
};

const DEFAULT_DURATIONS = {
  success: 4000,
  error: 6500,
  warning: 5500,
  info: 4500,
};

function normalizeArgs(level, titleOrMessage, message, duration) {
  if (message === undefined) {
    return {
      level,
      title: DEFAULT_TITLES[level] || DEFAULT_TITLES.info,
      message: String(titleOrMessage ?? ''),
      duration,
    };
  }
  return {
    level,
    title: titleOrMessage || DEFAULT_TITLES[level] || DEFAULT_TITLES.info,
    message: String(message ?? ''),
    duration,
  };
}

export function NotificationProvider({ children }) {
  const [notifications, setNotifications] = useState([]);
  const idCounterRef = useRef(0);

  const dismiss = useCallback((id) => {
    setNotifications((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearAll = useCallback(() => {
    setNotifications([]);
  }, []);

  const show = useCallback(({ title, message, level = 'info', duration } = {}) => {
    const safeLevel = DEFAULT_TITLES[level] ? level : 'info';
    const resolvedDuration =
      typeof duration === 'number' && duration >= 0
        ? duration
        : DEFAULT_DURATIONS[safeLevel];
    const id = ++idCounterRef.current;

    const entry = {
      id,
      level: safeLevel,
      title: title || DEFAULT_TITLES[safeLevel],
      message: message ? String(message) : '',
      duration: resolvedDuration,
    };

    setNotifications((prev) => {
      const next = [...prev, entry];
      return next.length > MAX_NOTIFICATIONS ? next.slice(next.length - MAX_NOTIFICATIONS) : next;
    });

    return id;
  }, []);

  const success = useCallback(
    (titleOrMessage, message, duration) =>
      show(normalizeArgs('success', titleOrMessage, message, duration)),
    [show]
  );

  const error = useCallback(
    (titleOrMessage, message, duration) =>
      show(normalizeArgs('error', titleOrMessage, message, duration)),
    [show]
  );

  const warning = useCallback(
    (titleOrMessage, message, duration) =>
      show(normalizeArgs('warning', titleOrMessage, message, duration)),
    [show]
  );

  const info = useCallback(
    (titleOrMessage, message, duration) =>
      show(normalizeArgs('info', titleOrMessage, message, duration)),
    [show]
  );

  const value = useMemo(
    () => ({ notifications, show, success, error, warning, info, dismiss, clearAll }),
    [notifications, show, success, error, warning, info, dismiss, clearAll]
  );

  return (
    <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>
  );
}

export function useNotification() {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotification must be used within a NotificationProvider');
  }
  return ctx;
}

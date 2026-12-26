import { useEffect, useRef, useState } from 'react';
import { matchPath, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  ChevronDown,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  Settings,
  UserCheck,
  Users,
  Warehouse,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import AnbarYarLogo from './AnbarYarLogo';

const SIDEBAR_STORAGE_KEY = 'wms_sidebar_collapsed';

const navItems = [
  { to: '/', label: 'داشبورد', icon: LayoutDashboard, end: true },
  { to: '/products', label: 'کالا', icon: Package },
  { to: '/invoices', label: 'فاکتور', icon: FileText },
  { to: '/returns', label: 'مرجوعی', icon: RotateCcw },
  { to: '/parties', label: 'طرفین حساب', icon: Users },
  { to: '/settings/warehouse', label: 'انبار و دسته‌بندی', icon: Warehouse },
  { to: '/reports', label: 'گزارش و ممیزی', icon: BarChart3 },
];

function getPageTitle(pathname) {
  if (matchPath('/invoices/new', pathname)) return 'صدور فاکتور جدید';
  if (matchPath('/invoices/:id', pathname)) return 'جزئیات فاکتور';
  if (pathname.startsWith('/invoices')) return 'فاکتورها';
  if (pathname.startsWith('/products')) return 'مدیریت کالاها';
  if (pathname.startsWith('/returns')) return 'مدیریت مرجوعی‌ها';
  if (pathname.startsWith('/parties')) return 'مدیریت طرفین حساب';
  if (pathname.startsWith('/settings/warehouse')) return 'انبارها و دسته‌بندی‌ها';
  if (pathname.startsWith('/reports')) return 'گزارش‌ها و ممیزی';
  return 'داشبورد مدیریتی';
}

export default function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [transitionsReady, setTransitionsReady] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const profileMenuRef = useRef(null);
  const mainRef = useRef(null);
  const pageTitle = getPageTitle(location.pathname);

  // Enable CSS transitions only after first paint so refresh never flickers
  useEffect(() => {
    const id = requestAnimationFrame(() => setTransitionsReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  // Persist sidebar collapsed state
  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, String(collapsed));
    } catch {
      // Ignore storage errors (e.g., private browsing restrictions)
    }
  }, [collapsed]);

  // Close mobile drawer and reset scroll position on route change
  useEffect(() => {
    setMobileOpen(false);
    mainRef.current?.scrollTo({ top: 0 });
  }, [location.pathname]);

  // Close profile dropdown on outside click and Escape for both menus
  useEffect(() => {
    const handleMouseDown = (event) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target)) {
        setProfileOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setProfileOpen(false);
        setMobileOpen(false);
      }
    };

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleLogout = () => {
    setProfileOpen(false);
    logout();
    navigate('/login');
  };

  const sidebarTransition = transitionsReady
    ? 'transition-[width,transform] duration-300 ease-in-out'
    : '';
  const contentTransition = transitionsReady
    ? 'transition-[margin] duration-300 ease-in-out'
    : '';
  const labelTransition = transitionsReady
    ? 'transition-all duration-200 ease-in-out'
    : '';
  const logoTransition = transitionsReady
    ? 'transition-all duration-300 ease-in-out'
    : '';

  return (
    <div className="app-shell h-screen overflow-hidden bg-slate-50 flex">
      {/* Mobile Backdrop Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-20 bg-slate-900/30 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Fixed Right RTL Sidebar (Drawer on mobile, collapsible on desktop) */}
      <aside
        className={`fixed inset-y-0 right-0 z-30 bg-white border-l border-slate-200 flex flex-col w-56 ${
          collapsed ? 'lg:w-20' : 'lg:w-56'
        } ${
          mobileOpen ? 'translate-x-0' : 'translate-x-full'
        } lg:translate-x-0 ${sidebarTransition}`}
        aria-label="منوی اصلی"
      >
        {/* Brand Header — icon center locked at 40px from right edge */}
        <div className="h-16 px-3 flex items-center justify-between border-b border-slate-200 shrink-0">
          <div className="flex items-center mx-[6px] px-1.5 min-w-0">
            <AnbarYarLogo
              className={`shrink-0 ${logoTransition} w-8 h-8`}
            />
            <span
              className={`text-[17px] font-bold text-blue-600 whitespace-nowrap overflow-hidden ${labelTransition} ${
                collapsed
                  ? 'mr-2.5 opacity-100 max-w-[140px] lg:mr-0 lg:opacity-0 lg:max-w-0'
                  : 'mr-2.5 opacity-100 max-w-[140px]'
              }`}
            >
              سامانه انبار یار
            </span>
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            aria-label="بستن منو"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Links — icon center locked at 40px; collapses to exact 44x44 square */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto overflow-x-hidden">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  `h-11 mx-[6px] px-3 flex items-center rounded-xl text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-blue-50 text-blue-600'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`
                }
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span
                  className={`whitespace-nowrap overflow-hidden ${labelTransition} ${
                    collapsed
                      ? 'mr-3 opacity-100 max-w-[140px] lg:mr-0 lg:opacity-0 lg:max-w-0'
                      : 'mr-3 opacity-100 max-w-[140px]'
                  }`}
                >
                  {item.label}
                </span>
              </NavLink>
            );
          })}
        </nav>
      </aside>

      {/* Main Content Area */}
      <div
        className={`app-content flex-1 flex flex-col min-w-0 h-screen overflow-hidden mr-0 ${
          collapsed ? 'lg:mr-20' : 'lg:mr-56'
        } ${contentTransition}`}
      >
        {/* Top Header Bar */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0 z-10">
          <div className="flex items-center gap-3 min-w-0">
            {/* Mobile Hamburger Toggle */}
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
              aria-label="باز کردن منو"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Desktop Sidebar Collapse Toggle */}
            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              className="hidden lg:inline-flex p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors"
              aria-label={collapsed ? 'باز کردن نوار کناری' : 'جمع کردن نوار کناری'}
              title={collapsed ? 'باز کردن نوار کناری' : 'جمع کردن نوار کناری'}
            >
              {collapsed ? (
                <PanelRightOpen className="w-5 h-5" />
              ) : (
                <PanelRightClose className="w-5 h-5" />
              )}
            </button>

            <h1 className="text-base font-semibold text-slate-800 truncate">
              {pageTitle}
            </h1>
          </div>

          {/* Profile Dropdown */}
          <div className="relative shrink-0" ref={profileMenuRef}>
            <button
              type="button"
              onClick={() => setProfileOpen((prev) => !prev)}
              className="flex items-center gap-2 px-3 py-1.5 bg-slate-100 hover:bg-slate-200/70 rounded-lg text-sm text-slate-700 transition-colors"
              aria-expanded={profileOpen}
              aria-haspopup="menu"
            >
              <UserCheck className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="max-w-[120px] truncate font-medium">
                {user?.username || 'اپراتور'}
              </span>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
                  profileOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {profileOpen && (
              <div
                role="menu"
                className="absolute left-0 top-full mt-2 w-52 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-30"
              >
                <button
                  type="button"
                  role="menuitem"
                  disabled
                  aria-disabled="true"
                  className="w-full px-3.5 py-2 flex items-center justify-between text-sm text-slate-400 cursor-not-allowed"
                >
                  <span className="flex items-center gap-2.5">
                    <Settings className="w-4 h-4" />
                    <span>تنظیمات</span>
                  </span>
                  <span className="text-[11px] bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full">
                    به‌زودی
                  </span>
                </button>

                <div className="my-1 border-t border-slate-100" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={handleLogout}
                  className="w-full px-3.5 py-2 flex items-center gap-2.5 text-sm font-medium text-rose-600 hover:bg-rose-50 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  <span>خروج</span>
                </button>
              </div>
            )}
          </div>
        </header>

        <main ref={mainRef} className="app-main flex-1 overflow-y-auto p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

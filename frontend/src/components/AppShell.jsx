import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Warehouse,
  Package,
  Users,
  FileText,
  RotateCcw,
  BarChart3,
  LogOut,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const navItems = [
  { to: '/', label: 'داشبورد', icon: LayoutDashboard, end: true },
  { to: '/settings/warehouse', label: 'انبارها و دسته‌بندی‌ها', icon: Warehouse },
  { to: '/products', label: 'کالاها', icon: Package },
  { to: '/parties', label: 'مدیریت طرفین حساب', icon: Users },
  { to: '/invoices', label: 'فاکتورها', icon: FileText },
  { to: '/returns', label: 'مرجوعی', icon: RotateCcw },
  { to: '/reports', label: 'گزارش‌ها و ممیزی', icon: BarChart3 },
];

export default function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Fixed Right RTL Sidebar */}
      <aside className="w-64 bg-white border-l border-slate-200 flex flex-col fixed inset-y-0 right-0 z-20">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <span className="text-lg font-bold text-blue-600">سامانه انبارداری</span>
        </div>
        <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-blue-50 text-blue-600'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`
                }
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 mr-64 flex flex-col min-w-0">
        {/* Top Header Bar */}
        <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between sticky top-0 z-10">
          <h1 className="text-base font-semibold text-slate-800">
            مدیریت انبار و صدور فاکتور
          </h1>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-100 rounded-lg text-sm text-slate-700">
              <UserCheck className="w-4 h-4 text-blue-600" />
              <span>{user?.username || 'اپراتور'}</span>
            </div>
            <button
              onClick={handleLogout}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>خروج</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

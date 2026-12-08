import { useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  CalendarCheck,
  BedDouble,
  Users,
  UserCheck,
  CreditCard,
  Coins,
  ClipboardList,
  BarChart3,
  Settings,
  Mail,
  LogOut,
  Menu,
  X,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import BrandLogo from './BrandLogo';
import ThemeToggle from './ThemeToggle';

const ADMIN_LINKS = [
  { to: '/admin-portal/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/admin-portal/bookings', label: 'Bookings', icon: CalendarCheck },
  { to: '/admin-portal/rooms', label: 'Room Management', icon: BedDouble },
  { to: '/admin-portal/staff', label: 'Staff Management', icon: Users },
  { to: '/admin-portal/users', label: 'Users & Passwords', icon: UserCheck },
  { to: '/admin-portal/payments', label: 'Payment Gateway', icon: CreditCard },
  { to: '/admin-portal/loyalty', label: 'Loyalty & Coupons', icon: Coins },
  { to: '/admin-portal/operations', label: 'Hotel Operations', icon: ClipboardList },
  { to: '/admin-portal/reports', label: 'Reports & Analytics', icon: BarChart3 },
  { to: '/admin-portal/settings', label: 'Hotel Settings & CMS', icon: Settings },
  { to: '/admin-portal/messages', label: 'Contact Messages', icon: Mail },
];

export default function AdminLayout({ title, children }) {
  const { admin, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate('/admin-portal');
  };

  const navContent = (
    <div className="flex flex-col h-full">
      <div className="p-5 border-b border-stone-200">
        <Link to="/admin-portal/dashboard" className="block text-slate-900">
          <BrandLogo textClass="text-base font-semibold leading-tight" />
        </Link>
        <p className="text-xs text-slate-500 mt-1.5">Private Admin Portal</p>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {ADMIN_LINKS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive ? 'btn-primary' : 'text-slate-700 hover:bg-stone-100'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="p-3 border-t border-stone-200 space-y-1">
        <Link
          to="/"
          className="flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium text-slate-600 hover:bg-stone-100"
        >
          <ExternalLink className="w-4 h-4 shrink-0" />
          <span>View Public Website</span>
        </Link>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium text-red-600 hover:bg-red-50"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Logout</span>
        </button>
      </div>
    </div>
  );

  return (
    <div
      className="min-h-screen flex bg-stone-50"
      style={{ backgroundColor: 'var(--color-bg)', color: 'var(--color-text)' }}
    >
      <aside className="hidden lg:block w-64 bg-white border-r border-stone-200 shrink-0">
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40 animate-modal-backdrop"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative w-64 max-w-full bg-white h-full shadow-xl z-10 animate-drawer-left">
            <button
              type="button"
              aria-label="Close sidebar"
              onClick={() => setSidebarOpen(false)}
              className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-500 hover:bg-stone-100"
            >
              <X className="w-5 h-5" />
            </button>
            {navContent}
          </aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-stone-200 px-4 sm:px-6 flex items-center justify-between sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-700 hover:bg-stone-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-lg font-semibold text-slate-900 truncate">{title}</h1>
          </div>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <div className="text-sm text-slate-600">
              Admin: <strong className="text-slate-900">{admin?.username}</strong>
            </div>
          </div>
        </header>

        <main key={pathname} className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto animate-page-enter">
          {children}
        </main>
      </div>
    </div>
  );
}

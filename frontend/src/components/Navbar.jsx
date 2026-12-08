import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Menu, X, User, Coins } from 'lucide-react';
import BrandLogo from './BrandLogo';
import ThemeToggle from './ThemeToggle';
import { useCustomerAuth } from '../context/CustomerAuthContext';

const NAV_ITEMS = [
  { to: '/', label: 'Home', end: true },
  { to: '/rooms', label: 'Rooms' },
  { to: '/about', label: 'About' },
  { to: '/contact', label: 'Contact' },
];

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const { customer, wallet } = useCustomerAuth();

  const linkClass = ({ isActive }) =>
    `nav-link-animated text-sm font-medium px-1 py-1.5 ${isActive
      ? 'nav-link-active text-theme-primary'
      : 'text-slate-600 hover:text-slate-900'
    }`;

  return (
    <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-stone-200/80 transition-colors">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        <Link to="/" className="text-slate-900 hover:opacity-90">
          <BrandLogo />
        </Link>

        <nav className="hidden md:flex items-center gap-7">
          {NAV_ITEMS.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={linkClass}>
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="hidden md:flex items-center gap-3">
          <ThemeToggle />
          {customer ? (
            <Link
              to="/account"
              className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 hover:text-slate-900 px-3 py-1.5 rounded-lg border border-stone-200 hover:bg-stone-50"
            >
              <User className="w-4 h-4 text-theme-primary" />
              <span className="max-w-[110px] truncate">{customer.full_name.split(' ')[0]}</span>
              {wallet && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                  <Coins className="w-3 h-3" /> {wallet.balance}
                </span>
              )}
            </Link>
          ) : (
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 px-3 py-2 rounded-lg hover:bg-stone-100"
            >
              <User className="w-4 h-4" />
              Sign In
            </Link>
          )}
          <Link to="/booking" className="btn-primary px-4 py-2 rounded-lg text-sm font-medium">
            Book Now
          </Link>
        </div>

        <div className="md:hidden flex items-center gap-2">
          <ThemeToggle />
          <button
            type="button"
            aria-label="Toggle navigation menu"
            onClick={() => setOpen((prev) => !prev)}
            className="p-2 rounded-lg text-slate-700 hover:bg-stone-100"
          >
            {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="md:hidden border-t border-stone-200 bg-white px-4 py-4 space-y-2 animate-fade-in">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                `block px-3 py-2 rounded-lg text-sm font-medium ${isActive ? 'bg-stone-100 text-theme-primary' : 'text-slate-700 hover:bg-stone-50'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
          <div className="pt-2 border-t border-stone-100 flex flex-col gap-2">
            <Link
              to="/booking"
              onClick={() => setOpen(false)}
              className="btn-primary text-center px-4 py-2.5 rounded-lg text-sm font-medium"
            >
              Book a Room
            </Link>
            <Link
              to={customer ? '/account' : '/login'}
              onClick={() => setOpen(false)}
              className="text-center px-4 py-2 rounded-lg text-sm font-medium text-slate-700 border border-stone-200 hover:bg-stone-50"
            >
              {customer ? `My Account (${wallet?.balance ?? 0} pts)` : 'Guest Sign In / Register'}
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}

import { Link } from 'react-router-dom';
import { MapPin, Phone, Mail, Clock } from 'lucide-react';
import { useHotel } from '../context/HotelContext';
import BrandLogo from './BrandLogo';

export default function Footer() {
  const { settings } = useHotel();

  return (
    <footer className="bg-slate-900 text-stone-300 mt-auto">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 grid gap-8 md:grid-cols-3">
        <div>
          <BrandLogo textClass="text-lg font-semibold text-white" />
          <p className="mt-3 text-sm text-stone-400 leading-relaxed max-w-sm">
            {settings.description}
          </p>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-white uppercase tracking-wider mb-3">
            Explore
          </h3>
          <ul className="space-y-2 text-sm">
            <li>
              <Link to="/" className="hover:text-white transition-colors">
                Home
              </Link>
            </li>
            <li>
              <Link to="/rooms" className="hover:text-white transition-colors">
                Rooms &amp; Suites
              </Link>
            </li>
            <li>
              <Link to="/booking" className="hover:text-white transition-colors">
                Reserve a Stay
              </Link>
            </li>
            <li>
              <Link to="/about" className="hover:text-white transition-colors">
                About Us
              </Link>
            </li>
            <li>
              <Link to="/contact" className="hover:text-white transition-colors">
                Contact
              </Link>
            </li>
            <li>
              <Link to="/account" className="hover:text-white transition-colors">
                Guest Rewards &amp; Account
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-white uppercase tracking-wider mb-3">
            Contact &amp; Hours
          </h3>
          <ul className="space-y-2.5 text-sm text-stone-400">
            {settings.address && (
              <li className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 mt-0.5 shrink-0 text-stone-400" />
                <span>{settings.address}</span>
              </li>
            )}
            {settings.phone && (
              <li className="flex items-center gap-2.5">
                <Phone className="w-4 h-4 shrink-0 text-stone-400" />
                <span>{settings.phone}</span>
              </li>
            )}
            {settings.email && (
              <li className="flex items-center gap-2.5">
                <Mail className="w-4 h-4 shrink-0 text-stone-400" />
                <span>{settings.email}</span>
              </li>
            )}
            <li className="flex items-center gap-2.5">
              <Clock className="w-4 h-4 shrink-0 text-stone-400" />
              <span>
                Check-in: {settings.check_in_time} &middot; Check-out: {settings.check_out_time}
              </span>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-slate-800 py-4 px-4 text-center text-xs text-stone-500">
        &copy; {new Date().getFullYear()} {settings.hotel_name}. All rights reserved.
      </div>
    </footer>
  );
}

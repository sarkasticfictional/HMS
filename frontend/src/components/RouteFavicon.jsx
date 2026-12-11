import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useHotel } from '../context/HotelContext';

const ADMIN_SUBTITLES = {
  '/admin-portal': 'Admin Login',
  '/admin-portal/dashboard': 'Admin Dashboard',
  '/admin-portal/bookings': 'Admin Bookings',
  '/admin-portal/rooms': 'Admin Rooms',
  '/admin-portal/staff': 'Admin Staff',
  '/admin-portal/users': 'Admin Users',
  '/admin-portal/payments': 'Admin Payments',
  '/admin-portal/loyalty': 'Admin Loyalty',
  '/admin-portal/operations': 'Admin Operations',
  '/admin-portal/reports': 'Admin Reports',
  '/admin-portal/settings': 'Admin Settings',
  '/admin-portal/messages': 'Admin Messages',
};

function inferIconMimeType(url) {
  const clean = String(url || '').split('?')[0].split('#')[0].toLowerCase();
  if (clean.endsWith('.svg')) return 'image/svg+xml';
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.gif')) return 'image/gif';
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg';
  if (clean.endsWith('.ico')) return 'image/x-icon';
  return '';
}

function resolveRouteMeta(pathname, customPublicLogo) {
  // Admin and Staff portals always keep their own distinct SVGs
  if (pathname.startsWith('/admin-portal')) {
    return {
      icon: '/favicons/admin.svg',
      section: ADMIN_SUBTITLES[pathname] || 'Admin Portal',
    };
  }
  if (pathname.startsWith('/staff-portal')) {
    return {
      icon: '/favicons/staff.svg',
      section: pathname === '/staff-portal/dashboard' ? 'Staff Dashboard' : 'Staff Portal',
    };
  }

  // Public website: uses admin-configured logo/SVG if set, matching BrandLogo
  const custom = customPublicLogo?.trim();

  if (pathname === '/account') {
    return { icon: custom || '/favicons/customer.svg', section: 'My Account' };
  }
  if (pathname === '/login') {
    return { icon: custom || '/favicons/customer.svg', section: 'Guest Sign In' };
  }
  if (pathname === '/register') {
    return { icon: custom || '/favicons/customer.svg', section: 'Create Account' };
  }
  if (pathname === '/forgot-password') {
    return { icon: custom || '/favicons/customer.svg', section: 'Reset Password' };
  }
  if (pathname === '/rooms') {
    return { icon: custom || '/favicons/rooms.svg', section: 'Rooms & Suites' };
  }
  if (pathname.startsWith('/rooms/')) {
    return { icon: custom || '/favicons/rooms.svg', section: 'Room Details' };
  }
  if (pathname === '/booking') {
    return { icon: custom || '/favicons/booking.svg', section: 'Book Your Stay' };
  }
  if (pathname === '/payment') {
    return { icon: custom || '/favicons/payment.svg', section: 'Secure Payment' };
  }
  if (pathname === '/about') {
    return { icon: custom || '/favicons/public.svg', section: 'About Us' };
  }
  if (pathname === '/contact') {
    return { icon: custom || '/favicons/public.svg', section: 'Contact Us' };
  }
  return { icon: custom || '/favicons/public.svg', section: '' };
}

export default function RouteFavicon() {
  const { pathname } = useLocation();
  const { settings } = useHotel();

  useEffect(() => {
    const { icon, section } = resolveRouteMeta(pathname, settings.logo);
    const siteTitle = settings.website_title || settings.hotel_name || 'Grand Horizon Hotel';

    document.title = section ? `${section} | ${siteTitle}` : siteTitle;

    let link = document.querySelector("link#app-favicon[rel='icon']");
    if (!link) {
      link = document.createElement('link');
      link.id = 'app-favicon';
      link.rel = 'icon';
      document.head.appendChild(link);
    }

    const mime = inferIconMimeType(icon);
    if (mime) {
      link.setAttribute('type', mime);
    } else {
      link.removeAttribute('type');
    }

    if (link.getAttribute('href') !== icon) {
      link.setAttribute('href', icon);
    }
  }, [pathname, settings.logo, settings.website_title, settings.hotel_name]);

  return null;
}

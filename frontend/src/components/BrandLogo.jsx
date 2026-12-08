import { Building2 } from 'lucide-react';
import { useHotel } from '../context/HotelContext';

export default function BrandLogo({ className = '', iconClass = 'w-6 h-6', textClass = 'text-lg font-semibold' }) {
  const { settings } = useHotel();

  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      {settings.logo ? (
        <img
          src={settings.logo}
          alt={settings.hotel_name}
          className="h-9 w-9 rounded-md object-cover border border-stone-200 bg-white"
        />
      ) : (
        <span
          className="h-9 w-9 rounded-md flex items-center justify-center text-white shrink-0"
          style={{ backgroundColor: 'var(--color-primary)' }}
        >
          <Building2 className={iconClass} />
        </span>
      )}
      <span className={textClass}>{settings.hotel_name}</span>
    </span>
  );
}

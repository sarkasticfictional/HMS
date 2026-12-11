import { useHotel } from '../context/HotelContext';

export const DEFAULT_PUBLIC_LOGO = '/favicons/public.svg';

export default function BrandLogo({
  className = '',
  textClass = 'text-lg font-semibold',
}) {
  const { settings } = useHotel();
  const logoSrc = settings.logo?.trim() || DEFAULT_PUBLIC_LOGO;

  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <img
        key={logoSrc}
        src={logoSrc}
        alt={settings.hotel_name || 'Hotel Logo'}
        onError={(e) => {
          if (!e.currentTarget.dataset.fallbackApplied) {
            e.currentTarget.dataset.fallbackApplied = '1';
            e.currentTarget.src = DEFAULT_PUBLIC_LOGO;
          }
        }}
        className="h-9 w-9 rounded-lg object-contain shrink-0 bg-white/95 p-0.5 border border-stone-200/80 shadow-xs"
      />
      <span className={textClass}>{settings.hotel_name}</span>
    </span>
  );
}

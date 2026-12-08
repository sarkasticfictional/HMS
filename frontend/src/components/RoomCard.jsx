import { Link } from 'react-router-dom';
import { Users, ArrowRight } from 'lucide-react';
import { useHotel } from '../context/HotelContext';
import StatusBadge from './StatusBadge';

export default function RoomCard({ room, queryParams = '' }) {
  const { formatCurrency } = useHotel();
  const isAvailable = room.availability_status === 'Available';
  const imageSrc = room.room_image || '/images/room-classic.jpg';

  return (
    <div className="group h-full bg-white border border-stone-200 rounded-xl overflow-hidden shadow-sm flex flex-col card-hover">
      <div className="relative h-52 bg-stone-100 overflow-hidden">
        <img
          src={imageSrc}
          alt={room.room_name}
          className="w-full h-full object-cover img-zoom"
          onError={(e) => {
            e.currentTarget.src = '/images/room-classic.jpg';
          }}
        />
        <div className="absolute top-3 left-3">
          <span className="px-2.5 py-1 rounded-md text-xs font-medium bg-white/95 text-slate-800 border border-stone-200">
            {room.category}
          </span>
        </div>
        <div className="absolute top-3 right-3">
          <StatusBadge status={room.availability_status} />
        </div>
      </div>

      <div className="p-5 flex-1 flex flex-col">
        <div className="flex items-start justify-between gap-3 mb-2">
          <h3 className="text-lg font-semibold text-slate-900">{room.room_name}</h3>
          <div className="text-right shrink-0">
            <span className="text-lg font-bold text-theme-primary">
              {formatCurrency(room.price_per_night)}
            </span>
            <span className="block text-xs text-slate-500">per night</span>
          </div>
        </div>

        <p className="text-sm text-slate-600 line-clamp-2 mb-4">{room.description}</p>

        <div className="flex items-center gap-2 text-xs text-slate-600 mb-3">
          <Users className="w-4 h-4 text-theme-secondary" />
          <span>Up to {room.capacity} {room.capacity === 1 ? 'Guest' : 'Guests'}</span>
        </div>

        {room.amenities?.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-5">
            {room.amenities.slice(0, 4).map((amenity) => (
              <span
                key={amenity}
                className="px-2 py-0.5 text-xs rounded bg-stone-100 text-slate-700"
              >
                {amenity}
              </span>
            ))}
            {room.amenities.length > 4 && (
              <span className="px-2 py-0.5 text-xs rounded bg-stone-100 text-slate-500">
                +{room.amenities.length - 4} more
              </span>
            )}
          </div>
        )}

        <div className="mt-auto pt-4 border-t border-stone-100 flex items-center gap-3">
          <Link
            to={`/rooms/${room.id}${queryParams}`}
            className="flex-1 text-center px-3 py-2 rounded-lg text-sm font-medium border border-stone-300 text-slate-700 hover:bg-stone-50"
          >
            Room Details
          </Link>
          {isAvailable ? (
            <Link
              to={`/booking?roomId=${room.id}${queryParams ? `&${queryParams.replace(/^\?/, '')}` : ''}`}
              className="flex-1 btn-primary inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium group/btn"
            >
              Book Now <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover/btn:translate-x-0.5" />
            </Link>
          ) : (
            <button
              type="button"
              disabled
              className="flex-1 px-3 py-2 rounded-lg text-sm font-medium bg-stone-200 text-stone-500 cursor-not-allowed"
            >
              Unavailable
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

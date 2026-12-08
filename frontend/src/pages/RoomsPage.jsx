import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Filter, XCircle } from 'lucide-react';
import { api } from '../services/api';
import PublicLayout from '../components/PublicLayout';
import RoomCard from '../components/RoomCard';
import Reveal from '../components/Reveal';

export default function RoomsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [allRooms, setAllRooms] = useState([]);
  const [filteredRooms, setFilteredRooms] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const checkIn = searchParams.get('checkIn') || '';
  const checkOut = searchParams.get('checkOut') || '';
  const guests = searchParams.get('guests') || '';
  const hasDateSearch = Boolean(checkIn && checkOut);

  useEffect(() => {
    setLoading(true);
    setError('');
    const params = {};
    if (checkIn && checkOut) {
      params.checkIn = checkIn;
      params.checkOut = checkOut;
    }
    if (guests) params.guests = guests;

    Promise.all([api.getRooms(), api.getRooms(params)])
      .then(([all, matching]) => {
        setAllRooms(all);
        setFilteredRooms(matching);
      })
      .catch((err) => setError(err.message || 'Failed to load rooms'))
      .finally(() => setLoading(false));
  }, [checkIn, checkOut, guests]);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(allRooms.map((r) => r.category).filter(Boolean)));
    return ['All', ...unique];
  }, [allRooms]);

  const visibleRooms = useMemo(() => {
    if (selectedCategory === 'All') return filteredRooms;
    return filteredRooms.filter((room) => room.category === selectedCategory);
  }, [filteredRooms, selectedCategory]);

  const queryParams = hasDateSearch
    ? `?${new URLSearchParams({ checkIn, checkOut, ...(guests ? { guests } : {}) }).toString()}`
    : '';

  return (
    <PublicLayout>
      <section className="bg-white border-b border-stone-200 py-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <h1 className="text-3xl font-bold text-slate-900 mb-2">Rooms &amp; Suites</h1>
          <p className="text-slate-600 max-w-2xl">
            Browse our full collection of accommodations. All rates and availability update directly from our reservation system.
          </p>

          {hasDateSearch && (
            <div className="mt-4 inline-flex flex-wrap items-center gap-3 px-4 py-2 rounded-lg bg-stone-100 text-sm text-slate-700">
              <span>
                Showing available rooms for <strong>{checkIn}</strong> to <strong>{checkOut}</strong>
                {guests ? ` (${guests} guests)` : ''}
              </span>
              <button
                type="button"
                onClick={() => setSearchParams({})}
                className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:underline"
              >
                <XCircle className="w-3.5 h-3.5" /> Clear filter
              </button>
            </div>
          )}

          {/* Category Filters */}
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 mr-2">
              <Filter className="w-3.5 h-3.5" /> Category:
            </span>
            {categories.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3.5 py-1.5 rounded-full text-sm font-medium border transition-colors ${active
                      ? 'btn-primary border-transparent'
                      : 'bg-white text-slate-700 border-stone-300 hover:bg-stone-50'
                    }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12">
        {error && (
          <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-red-700 mb-6">
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="h-96 border border-stone-200 rounded-xl skeleton-shimmer" />
            ))}
          </div>
        ) : visibleRooms.length === 0 ? (
          <div className="bg-white border border-stone-200 rounded-xl p-10 text-center animate-scale-in">
            <p className="text-lg font-medium text-slate-900 mb-2">No rooms match your filter</p>
            <p className="text-sm text-slate-600 mb-4">
              Try selecting a different category or clearing your date search.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('All');
                setSearchParams({});
              }}
              className="btn-primary px-4 py-2 rounded-lg text-sm font-medium"
            >
              Show All Rooms
            </button>
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {visibleRooms.map((room, idx) => (
              <Reveal key={room.id} variant="up" delay={(idx % 3) * 85} className="h-full">
                <RoomCard room={room} queryParams={queryParams} />
              </Reveal>
            ))}
          </div>
        )}
      </section>
    </PublicLayout>
  );
}

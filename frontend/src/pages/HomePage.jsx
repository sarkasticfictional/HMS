import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Calendar, Users, Search, Sparkles, Star, ArrowRight, CheckCircle2 } from 'lucide-react';
import { api } from '../services/api';
import { useHotel } from '../context/HotelContext';
import { getLocalDateOffset } from '../utils/dates';
import PublicLayout from '../components/PublicLayout';
import RoomCard from '../components/RoomCard';
import Reveal from '../components/Reveal';
import DateRangePicker from '../components/DateRangePicker';

const DEFAULT_TESTIMONIALS = [
  {
    name: 'Claire Bennett',
    role: 'Business Traveler',
    quote:
      'Quiet rooms, attentive front-desk staff, and seamless check-in. Every detail felt thoughtfully prepared.',
  },
  {
    name: 'David & Maya Patel',
    role: 'Weekend Guests',
    quote:
      'The rooftop pool at sunset and the breakfast dining room made our anniversary stay unforgettable.',
  },
  {
    name: 'Hannah Lindqvist',
    role: 'Architecture Consultant',
    quote:
      'Calm, timeless interiors and a wonderfully comfortable bed. My first choice whenever I visit the city.',
  },
];

export default function HomePage() {
  const { settings } = useHotel();
  const navigate = useNavigate();

  const [rooms, setRooms] = useState([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [checkIn, setCheckIn] = useState(getLocalDateOffset(1));
  const [checkOut, setCheckOut] = useState(getLocalDateOffset(3));
  const [guests, setGuests] = useState(2);

  const testimonials =
    Array.isArray(settings.testimonials) && settings.testimonials.length > 0
      ? settings.testimonials
      : DEFAULT_TESTIMONIALS;
  const heroImage = settings.hero_banner || '/images/hotel-hero.jpg';

  useEffect(() => {
    api
      .getRooms()
      .then((data) => setRooms(data.slice(0, 3)))
      .catch((err) => console.error('Failed to load featured rooms:', err))
      .finally(() => setLoadingRooms(false));
  }, []);

  const handleSearch = (e) => {
    e.preventDefault();
    const params = new URLSearchParams({ checkIn, checkOut, guests: String(guests) });
    navigate(`/rooms?${params.toString()}`);
  };

  return (
    <PublicLayout>
      {/* Hero Section */}
      <section className="relative bg-slate-900 text-white overflow-hidden">
        <img
          src={heroImage}
          alt={settings.hotel_name}
          onError={(e) => {
            e.currentTarget.src = '/images/hotel-hero.jpg';
          }}
          className="absolute inset-0 w-full h-full object-cover opacity-55 hero-ken-burns"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/75 via-slate-900/45 to-slate-900/20" />
        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 py-20 sm:py-28">
          <div className="max-w-2xl">
            <span
              className="inline-block px-3.5 py-1 rounded-full text-xs font-semibold uppercase tracking-wider mb-4 text-white animate-fade-up stagger-1 shadow-sm"
              style={{ backgroundColor: 'var(--color-secondary)' }}
            >
              Welcome to {settings.hotel_name}
            </span>
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight leading-tight mb-4 animate-fade-up stagger-2">
              {settings.hotel_name}
            </h1>
            <p className="text-base sm:text-lg text-stone-200 mb-8 leading-relaxed animate-fade-up stagger-3">
              {settings.description}
            </p>
            <div className="flex flex-wrap gap-3 animate-fade-up stagger-4">
              <Link
                to="/rooms"
                className="btn-primary px-6 py-3 rounded-lg font-medium inline-flex items-center gap-2 group"
              >
                Explore Rooms <ArrowRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1" />
              </Link>
              <Link
                to="/about"
                className="px-6 py-3 rounded-lg font-medium bg-white/95 text-slate-900 hover:bg-white hover:-translate-y-0.5 transition-all duration-300 shadow-sm"
              >
                Our Story
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Room Search Bar */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 -mt-8 relative z-20 animate-fade-up stagger-5">
        <form
          onSubmit={handleSearch}
          className="bg-white/95 backdrop-blur-md border border-stone-200/90 rounded-xl shadow-lg p-4 sm:p-6 grid gap-4 lg:grid-cols-12 items-start"
        >
          <div className="lg:col-span-7">
            <DateRangePicker
              checkIn={checkIn}
              checkOut={checkOut}
              onChange={({ checkIn: ci, checkOut: co }) => {
                setCheckIn(ci);
                setCheckOut(co);
              }}
              layout="row"
              showPresets
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Guests
            </label>
            <div className="relative">
              <Users className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={guests}
                onChange={(e) => setGuests(Number(e.target.value))}
                className="w-full pl-9 pr-3 py-3 border border-stone-300 rounded-lg text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-slate-400"
              >
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? 'Guest' : 'Guests'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="lg:col-span-3 lg:pt-4">
            <button
              type="submit"
              className="btn-primary w-full py-3 px-5 rounded-lg text-sm font-medium inline-flex items-center justify-center gap-2"
            >
              <Search className="w-4 h-4" />
              Search Available Rooms
            </button>
          </div>
        </form>
      </section>

      {/* Featured Rooms */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-16">
        <Reveal variant="up">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-theme-secondary mb-1">
                Accommodations
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">Featured Rooms &amp; Suites</h2>
            </div>
            <Link
              to="/rooms"
              className="text-sm font-medium text-theme-primary hover:underline inline-flex items-center gap-1 group"
            >
              View all rooms <ArrowRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1" />
            </Link>
          </div>
        </Reveal>

        {loadingRooms ? (
          <div className="grid gap-6 md:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-96 border border-stone-200 rounded-xl skeleton-shimmer" />
            ))}
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {rooms.map((room, idx) => (
              <Reveal key={room.id} variant="up" delay={idx * 90} className="h-full">
                <RoomCard room={room} />
              </Reveal>
            ))}
          </div>
        )}
      </section>

      {/* Hotel Facilities */}
      <section className="bg-white border-y border-stone-200 py-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <Reveal variant="up">
            <div className="text-center max-w-2xl mx-auto mb-10">
              <p className="text-xs font-semibold uppercase tracking-wider text-theme-secondary mb-1">
                Amenities &amp; Services
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">
                Designed for Effortless Stays
              </h2>
            </div>
          </Reveal>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {(settings.facilities || []).map((facility, idx) => {
              const name = typeof facility === 'string' ? facility : facility.name;
              const desc = typeof facility === 'string' ? '' : facility.description;
              return (
                <Reveal key={`${name}-${idx}`} variant="up" delay={(idx % 3) * 80}>
                  <div className="h-full p-5 rounded-xl border border-stone-200 bg-stone-50/50 card-hover">
                    <div className="flex items-center gap-2.5 mb-2">
                      <Sparkles className="w-5 h-5 text-theme-secondary shrink-0" />
                      <h3 className="font-semibold text-slate-900">{name}</h3>
                    </div>
                    {desc && <p className="text-sm text-slate-600">{desc}</p>}
                  </div>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* About Section */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-16 grid gap-10 lg:grid-cols-2 items-center overflow-hidden">
        <Reveal variant="left">
          <div className="group rounded-xl overflow-hidden border border-stone-200 shadow-sm">
            <img
              src="/images/hotel-lobby.jpg"
              alt={`${settings.hotel_name} Lobby`}
              className="w-full h-80 object-cover img-zoom"
            />
          </div>
        </Reveal>
        <Reveal variant="right" delay={100}>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-theme-secondary mb-1">
              About {settings.hotel_name}
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 mb-4">
              Warm Hospitality in Every Detail
            </h2>
            <p className="text-slate-600 mb-5 leading-relaxed">
              {settings.description}
            </p>
            <ul className="space-y-2.5 mb-6 text-sm text-slate-700">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-theme-secondary" />
                Check-in from {settings.check_in_time} &middot; Check-out until {settings.check_out_time}
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-theme-secondary" />
                Instant transparent rate calculation with clear tax breakdown
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-theme-secondary" />
                Dedicated concierge and 24-hour guest support
              </li>
            </ul>
            <Link
              to="/about"
              className="btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium group"
            >
              Learn More About Us <ArrowRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1" />
            </Link>
          </div>
        </Reveal>
      </section>

      {/* Testimonials */}
      <section className="bg-white border-t border-stone-200 py-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <Reveal variant="up">
            <div className="text-center max-w-xl mx-auto mb-10">
              <p className="text-xs font-semibold uppercase tracking-wider text-theme-secondary mb-1">
                Guest Reviews
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">What Our Guests Say</h2>
            </div>
          </Reveal>

          <div className="grid gap-6 md:grid-cols-3">
            {testimonials.map((item, idx) => (
              <Reveal key={`${item.name}-${idx}`} variant="up" delay={idx * 90} className="h-full">
                <div className="h-full p-6 rounded-xl border border-stone-200 bg-stone-50/40 flex flex-col card-hover">
                  <div className="flex gap-1 mb-3">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star
                        key={star}
                        className="w-4 h-4 fill-current text-theme-secondary"
                      />
                    ))}
                  </div>
                  <p className="text-sm text-slate-700 italic mb-4 flex-1">&ldquo;{item.quote}&rdquo;</p>
                  <div>
                    <p className="font-semibold text-sm text-slate-900">{item.name}</p>
                    <p className="text-xs text-slate-500">{item.role}</p>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}

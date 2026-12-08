import { Link } from 'react-router-dom';
import { Sparkles, Clock, MapPin, ArrowRight } from 'lucide-react';
import { useHotel } from '../context/HotelContext';
import PublicLayout from '../components/PublicLayout';
import Reveal from '../components/Reveal';

export default function AboutPage() {
  const { settings } = useHotel();

  return (
    <PublicLayout>
      <section className="bg-white border-b border-stone-200 py-14">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 grid gap-10 lg:grid-cols-2 items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-theme-secondary mb-2">
              Our Story
            </p>
            <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 mb-4">
              Welcome to {settings.hotel_name}
            </h1>
            <p className="text-slate-600 leading-relaxed mb-4">
              {settings.description}
            </p>
            <p className="text-slate-600 leading-relaxed mb-6">
              Founded with a commitment to thoughtful design and calm, personal service, {settings.hotel_name} brings together quiet residential-style guest rooms, seasonal dining, and flexible amenities for both business and leisure stays.
            </p>
            <div className="flex flex-wrap gap-6 text-sm text-slate-700">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-theme-secondary" />
                <span>Check-in: {settings.check_in_time}</span>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-theme-secondary" />
                <span>Check-out: {settings.check_out_time}</span>
              </div>
              {settings.address && (
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-theme-secondary" />
                  <span>{settings.address}</span>
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl overflow-hidden border border-stone-200 shadow-sm">
            <img
              src="/images/hotel-hero.jpg"
              alt={settings.hotel_name}
              className="w-full h-80 object-cover"
            />
          </div>
        </div>
      </section>

      {/* Gallery */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-14">
        <Reveal variant="up">
          <h2 className="text-2xl font-bold text-slate-900 mb-6">Inside the Property</h2>
        </Reveal>
        <div className="grid gap-6 md:grid-cols-3">
          <Reveal variant="up" delay={0}>
            <div className="group h-full rounded-xl overflow-hidden border border-stone-200 bg-white card-hover">
              <div className="overflow-hidden">
                <img src="/images/hotel-lobby.jpg" alt="Hotel Lobby" className="w-full h-56 object-cover img-zoom" />
              </div>
              <div className="p-4">
                <h3 className="font-semibold text-slate-900">Reception &amp; Lounge</h3>
                <p className="text-sm text-slate-600 mt-1">A warm, sunlit welcome space open 24 hours a day.</p>
              </div>
            </div>
          </Reveal>
          <Reveal variant="up" delay={90}>
            <div className="group h-full rounded-xl overflow-hidden border border-stone-200 bg-white card-hover">
              <div className="overflow-hidden">
                <img src="/images/hotel-pool.jpg" alt="Rooftop Pool" className="w-full h-56 object-cover img-zoom" />
              </div>
              <div className="p-4">
                <h3 className="font-semibold text-slate-900">Rooftop Terrace &amp; Pool</h3>
                <p className="text-sm text-slate-600 mt-1">Unwind above the city with panoramic sunset views.</p>
              </div>
            </div>
          </Reveal>
          <Reveal variant="up" delay={180}>
            <div className="group h-full rounded-xl overflow-hidden border border-stone-200 bg-white card-hover">
              <div className="overflow-hidden">
                <img src="/images/hotel-dining.jpg" alt="Dining Room" className="w-full h-56 object-cover img-zoom" />
              </div>
              <div className="p-4">
                <h3 className="font-semibold text-slate-900">Dining Room</h3>
                <p className="text-sm text-slate-600 mt-1">Seasonal breakfast, lunch, and evening hospitality.</p>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Facilities */}
      <section className="bg-white border-t border-stone-200 py-14">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <Reveal variant="up">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
              <div>
                <h2 className="text-2xl font-bold text-slate-900">Hotel Facilities</h2>
                <p className="text-slate-600 text-sm mt-1">
                  Amenities included for guests staying at {settings.hotel_name}.
                </p>
              </div>
              <Link
                to="/rooms"
                className="btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium self-start"
              >
                Browse Rooms <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </Reveal>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(settings.facilities || []).map((facility, idx) => {
              const name = typeof facility === 'string' ? facility : facility.name;
              const desc = typeof facility === 'string' ? '' : facility.description;
              return (
                <Reveal key={`${name}-${idx}`} variant="up" delay={(idx % 3) * 80}>
                  <div className="h-full p-5 rounded-xl border border-stone-200 bg-stone-50/50 card-hover">
                    <div className="flex items-center gap-2 mb-1.5">
                      <Sparkles className="w-4 h-4 text-theme-secondary" />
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
    </PublicLayout>
  );
}

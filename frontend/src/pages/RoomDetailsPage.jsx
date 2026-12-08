import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, Users, Calendar, AlertCircle, Star } from 'lucide-react';
import { api } from '../services/api';
import { useHotel } from '../context/HotelContext';
import { getLocalDateOffset } from '../utils/dates';
import PublicLayout from '../components/PublicLayout';
import StatusBadge from '../components/StatusBadge';
import DateRangePicker from '../components/DateRangePicker';

export default function RoomDetailsPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { formatCurrency } = useHotel();

  const [room, setRoom] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [activeImage, setActiveImage] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [checkIn, setCheckIn] = useState(searchParams.get('checkIn') || getLocalDateOffset(1));
  const [checkOut, setCheckOut] = useState(searchParams.get('checkOut') || getLocalDateOffset(3));
  const [guests, setGuests] = useState(Number(searchParams.get('guests')) || 1);
  const [quote, setQuote] = useState(null);
  const [checkingQuote, setCheckingQuote] = useState(false);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      api.getRoomById(id),
      api.getRoomReviews(id).catch(() => []),
    ])
      .then(([data, roomReviews]) => {
        setRoom(data);
        setReviews(Array.isArray(roomReviews) ? roomReviews : []);
        const images = data.gallery_images?.length ? data.gallery_images : [data.room_image || '/images/room-classic.jpg'];
        setActiveImage(images[0]);
        setGuests((prev) => Math.min(Math.max(1, prev), data.capacity));
      })
      .catch((err) => setError(err.message || 'Room not found'))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    if (!room || !checkIn || !checkOut) return;
    setCheckingQuote(true);
    api
      .checkAvailability(room.id, checkIn, checkOut, guests)
      .then((res) => setQuote(res))
      .catch(() => setQuote(null))
      .finally(() => setCheckingQuote(false));
  }, [room, checkIn, checkOut, guests]);

  if (loading) {
    return (
      <PublicLayout>
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12">
          <div className="h-96 border border-stone-200 rounded-xl skeleton-shimmer" />
        </div>
      </PublicLayout>
    );
  }

  if (error || !room) {
    return (
      <PublicLayout>
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-16 text-center">
          <h1 className="text-2xl font-bold text-slate-900 mb-3">Room Not Found</h1>
          <p className="text-slate-600 mb-6">{error}</p>
          <Link to="/rooms" className="btn-primary px-5 py-2.5 rounded-lg text-sm font-medium">
            Back to All Rooms
          </Link>
        </div>
      </PublicLayout>
    );
  }

  const gallery = room.gallery_images?.length
    ? room.gallery_images
    : [room.room_image || '/images/room-classic.jpg'];
  const canBook = room.availability_status === 'Available' && quote?.available;

  const proceedToBooking = () => {
    const qs = new URLSearchParams({
      roomId: String(room.id),
      checkIn,
      checkOut,
      guests: String(guests),
    });
    navigate(`/booking?${qs.toString()}`);
  };

  return (
    <PublicLayout>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
        <Link
          to="/rooms"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 mb-6"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Rooms
        </Link>

        <div className="grid gap-8 lg:grid-cols-3">
          {/* Left: Gallery & Details */}
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
              <div className="h-80 sm:h-96 bg-stone-100 overflow-hidden">
                <img
                  key={activeImage}
                  src={activeImage || '/images/room-classic.jpg'}
                  alt={room.room_name}
                  className="w-full h-full object-cover animate-fade-in"
                  onError={(e) => {
                    e.currentTarget.src = '/images/room-classic.jpg';
                  }}
                />
              </div>
              {gallery.length > 1 && (
                <div className="p-3 flex gap-3 overflow-x-auto bg-stone-50 border-t border-stone-200">
                  {gallery.map((img, idx) => (
                    <button
                      key={`${img}-${idx}`}
                      type="button"
                      onClick={() => setActiveImage(img)}
                      className={`h-16 w-24 rounded-lg overflow-hidden border-2 shrink-0 ${
                        activeImage === img ? 'border-theme-primary' : 'border-transparent opacity-75 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={img}
                        alt={`${room.room_name} ${idx + 1}`}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          e.currentTarget.src = '/images/room-classic.jpg';
                        }}
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-stone-200 rounded-xl p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-theme-secondary">
                    {room.category} Room
                  </span>
                  <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">{room.room_name}</h1>
                </div>
                <StatusBadge status={room.availability_status} />
              </div>

              <div className="flex flex-wrap items-center gap-6 text-sm text-slate-600 pb-5 mb-5 border-b border-stone-200">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-theme-secondary" /> Max Capacity: {room.capacity} Guests
                </span>
                <span>
                  Rate: <strong className="text-slate-900">{formatCurrency(room.price_per_night)}</strong> / night
                </span>
              </div>

              <h2 className="text-lg font-semibold text-slate-900 mb-2">Description</h2>
              <p className="text-slate-600 leading-relaxed mb-6">{room.description}</p>

              <h2 className="text-lg font-semibold text-slate-900 mb-3">Room Amenities</h2>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {(room.amenities || []).map((amenity) => (
                  <div key={amenity} className="flex items-center gap-2 text-sm text-slate-700">
                    <Check className="w-4 h-4 text-theme-secondary shrink-0" />
                    <span>{amenity}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Verified Guest Reviews */}
            <div className="bg-white border border-stone-200 rounded-xl p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold text-slate-900">
                  Guest Reviews ({reviews.length})
                </h2>
                {reviews.length > 0 && (
                  <span className="inline-flex items-center gap-1 text-sm font-semibold text-theme-secondary">
                    <Star className="w-4 h-4 fill-current" />
                    {(reviews.reduce((sum, rv) => sum + Number(rv.rating || 0), 0) / reviews.length).toFixed(1)} / 5
                  </span>
                )}
              </div>
              {reviews.length === 0 ? (
                <p className="text-sm text-slate-500">No guest reviews for this room yet.</p>
              ) : (
                <div className="space-y-3">
                  {reviews.map((rv) => (
                    <div key={rv.id} className="p-4 rounded-lg bg-stone-50 border border-stone-200">
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="font-semibold text-sm text-slate-900">{rv.guest_name}</span>
                        <div className="flex gap-0.5 text-theme-secondary">
                          {Array.from({ length: Number(rv.rating || 5) }).map((_, i) => (
                            <Star key={i} className="w-3.5 h-3.5 fill-current" />
                          ))}
                        </div>
                      </div>
                      <p className="text-sm text-slate-600">{rv.comment}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right: Cost Estimator & Booking CTA */}
          <div>
            <div className="bg-white border border-stone-200 rounded-xl p-6 shadow-sm sticky top-24">
              <div className="flex items-baseline justify-between pb-4 mb-5 border-b border-stone-200">
                <div>
                  <span className="text-2xl font-bold text-theme-primary">
                    {formatCurrency(room.price_per_night)}
                  </span>
                  <span className="text-sm text-slate-500"> / night</span>
                </div>
                <StatusBadge status={room.availability_status} />
              </div>

              <div className="space-y-4 mb-5">
                <DateRangePicker
                  checkIn={checkIn}
                  checkOut={checkOut}
                  onChange={({ checkIn: ci, checkOut: co }) => {
                    setCheckIn(ci);
                    setCheckOut(co);
                  }}
                  layout="stack"
                  showPresets
                />

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Number of Guests
                  </label>
                  <select
                    value={guests}
                    onChange={(e) => setGuests(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm bg-white"
                  >
                    {Array.from({ length: room.capacity }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>
                        {n} {n === 1 ? 'Guest' : 'Guests'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {checkingQuote ? (
                <div className="p-3 rounded-lg bg-stone-50 text-sm text-slate-600 mb-5">
                  Checking availability and calculating total...
                </div>
              ) : quote && !quote.available ? (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2 mb-5">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{quote.reason}</span>
                </div>
              ) : quote?.available ? (
                <div className="p-4 rounded-lg bg-stone-50 border border-stone-200 space-y-2 text-sm mb-5">
                  <div className="flex justify-between text-slate-600">
                    <span>
                      {formatCurrency(quote.pricePerNight)} &times; {quote.nights}{' '}
                      {quote.nights === 1 ? 'night' : 'nights'}
                    </span>
                    <span>{formatCurrency(quote.subtotal)}</span>
                  </div>
                  {quote.seasonalRuleName && quote.seasonalMultiplier !== 1 && (
                    <div className="text-xs px-2.5 py-1.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800">
                      Seasonal rate: <strong>{quote.seasonalRuleName}</strong> ({quote.seasonalMultiplier}x)
                    </div>
                  )}
                  <div className="flex justify-between text-slate-600">
                    <span>Taxes &amp; Fees ({quote.taxPercentage}%)</span>
                    <span>{formatCurrency(quote.taxAmount)}</span>
                  </div>
                  <div className="pt-2 border-t border-stone-200 flex justify-between font-bold text-slate-900 text-base">
                    <span>Estimated Total</span>
                    <span className="text-theme-primary">{formatCurrency(quote.totalPrice)}</span>
                  </div>
                </div>
              ) : null}

              <button
                type="button"
                disabled={!canBook}
                onClick={proceedToBooking}
                className="btn-primary w-full py-3 rounded-lg font-medium text-sm"
              >
                {room.availability_status !== 'Available'
                  ? `Currently ${room.availability_status}`
                  : canBook
                    ? 'Proceed to Booking'
                    : 'Select Valid Dates'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </PublicLayout>
  );
}

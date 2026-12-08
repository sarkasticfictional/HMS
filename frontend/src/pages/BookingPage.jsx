import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Calendar,
  Users,
  AlertCircle,
  BedDouble,
  Clock,
} from 'lucide-react';
import { api } from '../services/api';
import { useHotel } from '../context/HotelContext';
import { useCustomerAuth } from '../context/CustomerAuthContext';
import { getLocalDateOffset } from '../utils/dates';
import PublicLayout from '../components/PublicLayout';
import StatusBadge from '../components/StatusBadge';
import DateRangePicker from '../components/DateRangePicker';

export default function BookingPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { settings, formatCurrency } = useHotel();
  const { customer, refreshDashboard } = useCustomerAuth();

  const [rooms, setRooms] = useState([]);
  const [loadingRooms, setLoadingRooms] = useState(true);

  const [selectedRoomId, setSelectedRoomId] = useState(searchParams.get('roomId') || '');
  const [checkInDate, setCheckInDate] = useState(searchParams.get('checkIn') || getLocalDateOffset(1));
  const [checkOutDate, setCheckOutDate] = useState(searchParams.get('checkOut') || getLocalDateOffset(3));
  const [numberOfGuests, setNumberOfGuests] = useState(Number(searchParams.get('guests')) || 1);

  const [guestName, setGuestName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');

  const [availability, setAvailability] = useState(null);
  const [checkingAvail, setCheckingAvail] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    if (customer) {
      setGuestName((prev) => prev || customer.full_name || '');
      setEmail((prev) => prev || customer.email || '');
      setPhone((prev) => prev || customer.phone || '');
    }
  }, [customer]);

  useEffect(() => {
    api
      .getRooms()
      .then((data) => {
        setRooms(data);
        if (!selectedRoomId && data.length > 0) {
          const firstAvail = data.find((r) => r.availability_status === 'Available') || data[0];
          setSelectedRoomId(String(firstAvail.id));
        }
      })
      .catch((err) => setSubmitError(err.message || 'Failed to load rooms'))
      .finally(() => setLoadingRooms(false));
  }, []);

  const selectedRoom = rooms.find((r) => String(r.id) === String(selectedRoomId)) || null;

  // Live availability & price estimate check
  useEffect(() => {
    if (!selectedRoomId || !checkInDate || !checkOutDate) {
      setAvailability(null);
      return;
    }

    setCheckingAvail(true);
    api
      .checkAvailability(selectedRoomId, checkInDate, checkOutDate, numberOfGuests)
      .then((data) => setAvailability(data))
      .catch((err) => {
        setAvailability({ available: false, reason: err.message });
      })
      .finally(() => setCheckingAvail(false));
  }, [selectedRoomId, checkInDate, checkOutDate, numberOfGuests]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');

    const today = getLocalDateOffset(0);
    if (!guestName.trim() || !email.trim() || !phone.trim()) {
      setSubmitError('Please fill in your full name, email address, and phone number.');
      return;
    }
    if (checkInDate < today) {
      setSubmitError('Past booking dates are not accepted.');
      return;
    }
    if (checkOutDate <= checkInDate) {
      setSubmitError('Check-out date must be after check-in date.');
      return;
    }
    if (selectedRoom && numberOfGuests > selectedRoom.capacity) {
      setSubmitError(`Guest count cannot exceed the room capacity of ${selectedRoom.capacity}.`);
      return;
    }
    if (availability && !availability.available) {
      setSubmitError(availability.reason || 'This room is not available for the selected dates.');
      return;
    }

    setSubmitting(true);
    try {
      const booking = await api.createBooking({
        guest_name: guestName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        room_id: Number(selectedRoomId),
        check_in_date: checkInDate,
        check_out_date: checkOutDate,
        number_of_guests: Number(numberOfGuests),
      });
      if (customer) {
        refreshDashboard();
      }
      navigate(`/payment?bookingId=${booking.id}`);
    } catch (err) {
      setSubmitError(err.message || 'Unable to complete booking.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicLayout>
      <section className="bg-white border-b border-stone-200 py-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <h1 className="text-3xl font-bold text-slate-900 mb-2">Complete Your Reservation</h1>
          <p className="text-slate-600">
            Select your room, dates, and guest details below, then proceed to our secure payment page for instant booking confirmation.
          </p>
        </div>
      </section>

      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
        {loadingRooms ? (
          <div className="h-72 border border-stone-200 rounded-xl skeleton-shimmer" />
        ) : (
          <div className="grid gap-8 lg:grid-cols-3">
            {/* Booking Form */}
            <form
              onSubmit={handleSubmit}
              className="lg:col-span-2 bg-white border border-stone-200 rounded-xl p-6 space-y-6"
            >
              {submitError && (
                <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}

              <div>
                <h2 className="text-lg font-semibold text-slate-900 mb-4">1. Stay Details</h2>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Select Room
                    </label>
                    <div className="relative">
                      <BedDouble className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <select
                        value={selectedRoomId}
                        onChange={(e) => setSelectedRoomId(e.target.value)}
                        required
                        className="w-full pl-9 pr-3 py-2.5 border border-stone-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-400"
                      >
                        {rooms.map((room) => (
                          <option key={room.id} value={room.id}>
                            {room.room_name} — {formatCurrency(room.price_per_night)}/night (Max {room.capacity} guests)
                            {room.availability_status !== 'Available' ? ` [${room.availability_status}]` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-1.5">
                      Stay Dates
                    </label>
                    <DateRangePicker
                      checkIn={checkInDate}
                      checkOut={checkOutDate}
                      onChange={({ checkIn: ci, checkOut: co }) => {
                        setCheckInDate(ci);
                        setCheckOutDate(co);
                      }}
                      layout="row"
                      showPresets
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Number of Guests {selectedRoom ? `(Max ${selectedRoom.capacity})` : ''}
                    </label>
                    <div className="relative">
                      <Users className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="number"
                        min={1}
                        max={selectedRoom ? selectedRoom.capacity : 10}
                        required
                        value={numberOfGuests}
                        onChange={(e) => setNumberOfGuests(Number(e.target.value))}
                        className="w-full pl-9 pr-3 py-2.5 border border-stone-300 rounded-lg text-sm"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-stone-200">
                <h2 className="text-lg font-semibold text-slate-900 mb-4">2. Guest Information</h2>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Guest Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="Alex Morgan"
                      className="w-full px-3.5 py-2.5 border border-stone-300 rounded-lg text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Email Address
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="alex@example.com"
                      className="w-full px-3.5 py-2.5 border border-stone-300 rounded-lg text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Phone Number
                    </label>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+1 555-0192"
                      className="w-full px-3.5 py-2.5 border border-stone-300 rounded-lg text-sm"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={submitting || checkingAvail || (availability && !availability.available)}
                  className="btn-primary w-full py-3 rounded-lg font-medium text-sm"
                >
                  {submitting ? 'Preparing Checkout...' : 'Proceed to Payment Gateway'}
                </button>
              </div>
            </form>

            {/* Summary Sidebar */}
            <div>
              <div className="bg-white border border-stone-200 rounded-xl p-6 shadow-sm sticky top-24 space-y-4">
                <h2 className="text-lg font-semibold text-slate-900">Booking Summary</h2>

                {selectedRoom && (
                  <div className="border border-stone-200 rounded-lg overflow-hidden">
                    <img
                      src={selectedRoom.room_image || '/images/room-classic.jpg'}
                      alt={selectedRoom.room_name}
                      className="w-full h-40 object-cover"
                      onError={(e) => {
                        e.currentTarget.src = '/images/room-classic.jpg';
                      }}
                    />
                    <div className="p-3.5 bg-stone-50">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-slate-900">{selectedRoom.room_name}</p>
                        <StatusBadge status={selectedRoom.availability_status} />
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        {formatCurrency(selectedRoom.price_per_night)} / night &middot; Max {selectedRoom.capacity} guests
                      </p>
                    </div>
                  </div>
                )}

                {checkingAvail ? (
                  <p className="text-sm text-slate-500">Checking availability...</p>
                ) : availability && !availability.available ? (
                  <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <span>{availability.reason}</span>
                  </div>
                ) : availability?.available ? (
                  <div className="space-y-2.5 text-sm border-t border-stone-200 pt-4">
                    <div className="flex justify-between text-slate-600">
                      <span>Check-in / Check-out</span>
                      <span className="font-medium text-slate-900">
                        {checkInDate} &rarr; {checkOutDate}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Number of Nights</span>
                      <span className="font-medium text-slate-900">{availability.nights}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Price per Night</span>
                      <span className="font-medium text-slate-900">
                        {formatCurrency(availability.pricePerNight)}
                      </span>
                    </div>
                    {availability.seasonalRuleName && availability.seasonalMultiplier !== 1 && (
                      <div className="text-xs px-2.5 py-1.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800">
                        Seasonal rate applied: <strong>{availability.seasonalRuleName}</strong> ({availability.seasonalMultiplier}x)
                      </div>
                    )}
                    <div className="flex justify-between text-slate-600">
                      <span>Subtotal</span>
                      <span>{formatCurrency(availability.subtotal)}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Tax ({availability.taxPercentage}%)</span>
                      <span>{formatCurrency(availability.taxAmount)}</span>
                    </div>
                    <div className="pt-3 border-t border-stone-200 flex justify-between text-base font-bold text-slate-900">
                      <span>Total Estimated Price</span>
                      <span className="text-theme-primary">{formatCurrency(availability.totalPrice)}</span>
                    </div>
                  </div>
                ) : null}

                <div className="pt-2 border-t border-stone-100 text-xs text-slate-500 flex items-center gap-2">
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>
                    Standard check-in {settings.check_in_time}, check-out {settings.check_out_time}.
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    </PublicLayout>
  );
}

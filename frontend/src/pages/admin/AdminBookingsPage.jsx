import { useEffect, useState } from 'react';
import {
  CalendarCheck,
  Search,
  Trash2,
  CheckCircle2,
  AlertCircle,
  LogIn,
  LogOut,
  XCircle,
} from 'lucide-react';
import { api } from '../../services/api';
import { useHotel } from '../../context/HotelContext';
import AdminLayout from '../../components/AdminLayout';
import StatusBadge from '../../components/StatusBadge';

const STATUS_FILTERS = ['All', 'Pending', 'Confirmed', 'Checked In', 'Checked Out', 'Cancelled'];
const BOOKING_STATUSES = ['Pending', 'Confirmed', 'Checked In', 'Checked Out', 'Cancelled'];

export default function AdminBookingsPage() {
  const { formatCurrency } = useHotel();

  const [bookings, setBookings] = useState([]);
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadBookings = async (activeStatus = statusFilter, query = search) => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (activeStatus && activeStatus !== 'All') params.status = activeStatus;
      if (query.trim()) params.search = query.trim();
      const data = await api.getBookings(params, 'admin');
      setBookings(data);
    } catch (err) {
      setError(err.message || 'Failed to load bookings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBookings(statusFilter, search);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    loadBookings(statusFilter, search);
  };

  const handleStatusChange = async (booking, nextStatus) => {
    if (booking.booking_status === nextStatus) return;
    setError('');
    setNotice('');
    setUpdatingId(booking.id);
    try {
      await api.updateBookingStatus(booking.id, nextStatus, 'admin');
      setNotice(
        `Booking ${booking.booking_reference || `#${booking.id}`} updated to "${nextStatus}".` +
          (nextStatus === 'Checked Out' ? ' Room marked Dirty for housekeeping.' : '')
      );
      await loadBookings(statusFilter, search);
    } catch (err) {
      setError(err.message || 'Could not update booking status');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDelete = async (booking) => {
    if (!window.confirm(`Permanently delete booking ${booking.booking_reference || `#${booking.id}`}?`)) {
      return;
    }
    setError('');
    setNotice('');
    try {
      await api.deleteBooking(booking.id);
      setNotice(`Deleted booking ${booking.booking_reference || `#${booking.id}`}.`);
      await loadBookings(statusFilter, search);
    } catch (err) {
      setError(err.message || 'Failed to delete booking');
    }
  };

  return (
    <AdminLayout title="Booking Management">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-6">
        <div className="flex flex-wrap gap-1.5">
          {STATUS_FILTERS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium border transition-all ${
                statusFilter === s
                  ? 'btn-primary border-transparent'
                  : 'bg-white border-stone-300 text-slate-700 hover:bg-stone-50'
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        <form onSubmit={handleSearchSubmit} className="flex gap-2 w-full lg:w-auto">
          <div className="relative flex-1 lg:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Ref, guest, email, or room..."
              className="w-full pl-9 pr-3 py-2 border border-stone-300 rounded-lg text-sm bg-white"
            />
          </div>
          <button type="submit" className="btn-primary px-4 py-2 rounded-lg text-sm font-medium">
            Search
          </button>
        </form>
      </div>

      {notice && (
        <div className="mb-5 p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2 animate-alert-in">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="mb-5 p-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2 animate-alert-in">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="h-64 rounded-xl border border-stone-200 skeleton-shimmer" />
      ) : bookings.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-xl p-12 text-center">
          <CalendarCheck className="w-10 h-10 text-stone-400 mx-auto mb-3" />
          <p className="font-medium text-slate-900">No bookings match this filter</p>
          <p className="text-sm text-slate-500 mt-1">
            Try switching the status filter or clearing your search query.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-stone-200 rounded-xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-stone-50 text-slate-600 text-xs uppercase border-b border-stone-200">
                <tr>
                  <th className="px-4 py-3.5 font-semibold">Reference</th>
                  <th className="px-4 py-3.5 font-semibold">Guest</th>
                  <th className="px-4 py-3.5 font-semibold">Room &amp; Dates</th>
                  <th className="px-4 py-3.5 font-semibold">Total</th>
                  <th className="px-4 py-3.5 font-semibold">Status</th>
                  <th className="px-4 py-3.5 font-semibold text-right">Quick Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {bookings.map((b) => (
                  <tr key={b.id} className="hover:bg-stone-50/70 transition-colors">
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-slate-900">{b.booking_reference || `#${b.id}`}</p>
                      <p className="text-[11px] text-slate-500">
                        Payment: <StatusBadge status={b.payment_status || 'Pending'} />
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-slate-900">{b.guest_name}</p>
                      <p className="text-xs text-slate-500">{b.email}</p>
                      <p className="text-xs text-slate-400">{b.phone}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-slate-800">{b.room_name}</p>
                      <p className="text-xs text-slate-500">
                        {b.check_in_date} &rarr; {b.check_out_date} ({b.number_of_nights}n, {b.number_of_guests}g)
                      </p>
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-slate-900">
                      {formatCurrency(b.total_price)}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={b.booking_status} />
                        <select
                          aria-label={`Change status for ${b.booking_reference || b.id}`}
                          disabled={updatingId === b.id}
                          value={b.booking_status}
                          onChange={(e) => handleStatusChange(b, e.target.value)}
                          className="text-xs border border-stone-300 rounded-md px-2 py-1 bg-white text-slate-700"
                        >
                          {BOOKING_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {b.booking_status === 'Pending' && (
                          <button
                            type="button"
                            disabled={updatingId === b.id}
                            onClick={() => handleStatusChange(b, 'Confirmed')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700"
                          >
                            Confirm
                          </button>
                        )}
                        {b.booking_status === 'Confirmed' && (
                          <button
                            type="button"
                            disabled={updatingId === b.id}
                            onClick={() => handleStatusChange(b, 'Checked In')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-600 text-white text-xs font-medium hover:bg-sky-700"
                          >
                            <LogIn className="w-3.5 h-3.5" /> Check In
                          </button>
                        )}
                        {b.booking_status === 'Checked In' && (
                          <button
                            type="button"
                            disabled={updatingId === b.id}
                            onClick={() => handleStatusChange(b, 'Checked Out')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 text-white text-xs font-medium hover:bg-slate-900"
                          >
                            <LogOut className="w-3.5 h-3.5" /> Check Out
                          </button>
                        )}
                        {(b.booking_status === 'Pending' || b.booking_status === 'Confirmed') && (
                          <button
                            type="button"
                            disabled={updatingId === b.id}
                            onClick={() => handleStatusChange(b, 'Cancelled')}
                            className="p-1.5 rounded-md border border-amber-200 text-amber-700 hover:bg-amber-50"
                            title="Cancel booking"
                          >
                            <XCircle className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDelete(b)}
                          className="p-1.5 rounded-md border border-red-200 text-red-600 hover:bg-red-50"
                          title="Delete booking"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}

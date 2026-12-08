import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  Coins,
  CalendarCheck,
  CreditCard,
  User,
  Bell,
  Download,
  QrCode,
  LogOut,
  Award,
  X,
  CheckCircle2,
  AlertCircle,
  Star,
} from 'lucide-react';
import { api } from '../../services/api';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import { useHotel } from '../../context/HotelContext';
import PublicLayout from '../../components/PublicLayout';
import StatusBadge from '../../components/StatusBadge';

export default function CustomerDashboardPage() {
  const { customer, loading, logout, refreshDashboard } = useCustomerAuth();
  const { formatCurrency } = useHotel();
  const navigate = useNavigate();

  const [tab, setTab] = useState('bookings');
  const [data, setData] = useState(null);
  const [qrModal, setQrModal] = useState(null);
  const [reviewModal, setReviewModal] = useState(null);
  const [reviewForm, setReviewForm] = useState({ rating: 5, comment: '' });
  const [profileForm, setProfileForm] = useState({ full_name: '', phone: '' });
  const [pwForm, setPwForm] = useState({ current_password: '', new_password: '' });
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadData = async () => {
    try {
      const res = await api.getCustomerDashboard();
      setData(res);
      setProfileForm({ full_name: res.customer.full_name || '', phone: res.customer.phone || '' });
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    if (customer) loadData();
  }, [customer]);

  if (loading) {
    return (
      <PublicLayout>
        <div className="max-w-5xl mx-auto px-4 py-16 text-center text-sm text-slate-600">Loading your account...</div>
      </PublicLayout>
    );
  }
  if (!customer) {
    return <Navigate to="/login" state={{ from: '/account' }} replace />;
  }

  const handleCancelBooking = async (booking) => {
    if (!window.confirm(`Cancel reservation ${booking.booking_reference}?`)) return;
    setError('');
    setNotice('');
    try {
      await api.cancelCustomerBooking(booking.id);
      setNotice(`Booking ${booking.booking_reference} cancelled.`);
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleReviewSubmit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api.submitReview({
        room_id: reviewModal.room_id,
        booking_id: reviewModal.id,
        rating: reviewForm.rating,
        comment: reviewForm.comment,
      });
      setNotice('Thank you! Your verified guest review has been published.');
      setReviewModal(null);
      setReviewForm({ rating: 5, comment: '' });
    } catch (err) {
      setError(err.message);
    }
  };

  const handleProfileSave = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await api.updateCustomerProfile(profileForm);
      await refreshDashboard();
      await loadData();
      setNotice('Profile updated successfully.');
    } catch (err) {
      setError(err.message);
    }
  };

  const handlePasswordSave = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await api.changeCustomerPassword(pwForm);
      setPwForm({ current_password: '', new_password: '' });
      setNotice('Password updated successfully.');
    } catch (err) {
      setError(err.message);
    }
  };

  const wallet = data?.wallet || { balance: 0, lifetime_earned: 0, lifetime_redeemed: 0 };
  const rules = data?.loyaltyRules;

  return (
    <PublicLayout>
      <section className="bg-white border-b border-stone-200 py-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">{customer.full_name}</h1>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                <Award className="w-3.5 h-3.5" /> {customer.vip_tier || 'Standard'} Member
              </span>
            </div>
            <p className="text-sm text-slate-500 mt-1">{customer.email}</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="px-4 py-2 rounded-xl bg-stone-50 border border-stone-200 text-right">
              <p className="text-[11px] uppercase font-semibold text-slate-500">Loyalty Credits</p>
              <p className="text-xl font-bold text-theme-primary flex items-center gap-1.5">
                <Coins className="w-4 h-4 text-theme-secondary" /> {wallet.balance} pts
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                logout();
                navigate('/');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium border border-red-200 text-red-600 hover:bg-red-50"
            >
              <LogOut className="w-4 h-4" /> Logout
            </button>
          </div>
        </div>
      </section>

      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
        <div className="flex flex-wrap gap-2 mb-6">
          {[
            { id: 'bookings', label: 'My Bookings', icon: CalendarCheck },
            { id: 'loyalty', label: 'Loyalty Wallet', icon: Coins },
            { id: 'payments', label: 'Payment History', icon: CreditCard },
            { id: 'notifications', label: 'Notifications', icon: Bell },
            { id: 'profile', label: 'Profile & Password', icon: User },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-colors ${
                  tab === t.id ? 'btn-primary border-transparent' : 'bg-white border-stone-200 text-slate-700 hover:bg-stone-50'
                }`}
              >
                <Icon className="w-4 h-4" /> {t.label}
              </button>
            );
          })}
        </div>

        {notice && (
          <div className="mb-4 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="mb-4 p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {tab === 'bookings' && (
          <div className="space-y-4">
            {(data?.bookings || []).length === 0 ? (
              <div className="bg-white border border-stone-200 rounded-xl p-10 text-center">
                <p className="font-medium text-slate-900 mb-2">No reservations yet</p>
                <Link to="/rooms" className="btn-primary inline-block px-5 py-2 rounded-lg text-sm font-medium">
                  Browse Available Rooms
                </Link>
              </div>
            ) : (
              data.bookings.map((b) => (
                <div
                  key={b.id}
                  className="bg-white border border-stone-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 card-hover"
                >
                  <div className="flex items-start gap-4">
                    <img
                      src={b.room_image || '/images/room-classic.jpg'}
                      alt={b.room_name}
                      className="w-24 h-20 rounded-lg object-cover border border-stone-200 shrink-0 hidden sm:block"
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-900">{b.booking_reference}</span>
                        <StatusBadge status={b.booking_status} />
                        <span className="text-xs px-2 py-0.5 rounded bg-stone-100 text-slate-700">
                          Payment: {b.payment_status || 'Pending'}
                        </span>
                      </div>
                      <p className="font-semibold text-slate-800 mt-1">{b.room_name}</p>
                      <p className="text-xs text-slate-500">
                        {b.check_in_date} &rarr; {b.check_out_date} &middot; {b.number_of_nights} nights &middot;{' '}
                        {b.number_of_guests} guests
                      </p>
                      <p className="text-sm font-bold text-theme-primary mt-1">{formatCurrency(b.total_price)}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {b.payment_status !== 'Paid' && b.booking_status !== 'Cancelled' && (
                      <Link
                        to={`/payment?bookingId=${b.id}`}
                        className="btn-primary px-3.5 py-2 rounded-lg text-xs font-medium"
                      >
                        Complete Payment
                      </Link>
                    )}
                    {b.qr_code && (
                      <button
                        type="button"
                        onClick={() => setQrModal(b)}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-medium border border-stone-300 text-slate-700 hover:bg-stone-50"
                      >
                        <QrCode className="w-3.5 h-3.5" /> QR Pass
                      </button>
                    )}
                    <a
                      href={api.getInvoiceUrl(b.id)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-medium border border-stone-300 text-slate-700 hover:bg-stone-50"
                    >
                      <Download className="w-3.5 h-3.5" /> Invoice PDF
                    </a>
                    {b.booking_status === 'Checked Out' && (
                      <button
                        type="button"
                        onClick={() => setReviewModal(b)}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-medium border border-amber-300 text-amber-800 hover:bg-amber-50"
                      >
                        <Star className="w-3.5 h-3.5" /> Review Stay
                      </button>
                    )}
                    {(b.booking_status === 'Pending' || b.booking_status === 'Confirmed') && (
                      <button
                        type="button"
                        onClick={() => handleCancelBooking(b)}
                        className="px-3 py-2 rounded-lg text-xs font-medium border border-red-200 text-red-600 hover:bg-red-50"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'loyalty' && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="bg-white border border-stone-200 rounded-xl p-5">
                <p className="text-xs uppercase font-semibold text-slate-500">Available Credits</p>
                <p className="text-3xl font-bold text-theme-primary mt-1">{wallet.balance} pts</p>
                {rules && (
                  <p className="text-xs text-slate-500 mt-1">
                    1 pt = {formatCurrency(rules.point_value_npr)} (max {rules.max_redeem_percent}% off checkout)
                  </p>
                )}
              </div>
              <div className="bg-white border border-stone-200 rounded-xl p-5">
                <p className="text-xs uppercase font-semibold text-slate-500">Lifetime Earned</p>
                <p className="text-3xl font-bold text-emerald-700 mt-1">{wallet.lifetime_earned} pts</p>
                {rules && (
                  <p className="text-xs text-slate-500 mt-1">
                    Earn {rules.points_per_unit} pts per {formatCurrency(rules.spend_unit)} spent
                  </p>
                )}
              </div>
              <div className="bg-white border border-stone-200 rounded-xl p-5">
                <p className="text-xs uppercase font-semibold text-slate-500">Lifetime Redeemed</p>
                <p className="text-3xl font-bold text-slate-900 mt-1">{wallet.lifetime_redeemed} pts</p>
              </div>
            </div>

            <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-stone-200 font-semibold text-slate-900">
                Loyalty Transaction Ledger
              </div>
              {(data?.loyaltyTransactions || []).length === 0 ? (
                <p className="p-6 text-sm text-slate-500">
                  Complete your first verified booking payment to earn loyalty credits and first-booking bonus points!
                </p>
              ) : (
                <div className="divide-y divide-stone-200">
                  {data.loyaltyTransactions.map((tx) => (
                    <div key={tx.id} className="px-5 py-3.5 flex items-center justify-between text-sm">
                      <div>
                        <p className="font-medium text-slate-900">{tx.description}</p>
                        <p className="text-xs text-slate-500">
                          {tx.type} &middot; {tx.created_at}
                        </p>
                      </div>
                      <span
                        className={`font-bold ${tx.points >= 0 ? 'text-emerald-700' : 'text-red-600'}`}
                      >
                        {tx.points >= 0 ? `+${tx.points}` : tx.points} pts
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'payments' && (
          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-stone-50 text-xs uppercase text-slate-600 border-b border-stone-200">
                  <tr>
                    <th className="px-4 py-3">Transaction ID</th>
                    <th className="px-4 py-3">Booking</th>
                    <th className="px-4 py-3">Method</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200">
                  {(data?.payments || []).map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-mono text-xs">{p.transaction_id}</td>
                      <td className="px-4 py-3">{p.booking_reference} ({p.room_name})</td>
                      <td className="px-4 py-3 uppercase text-xs font-semibold">{p.provider}</td>
                      <td className="px-4 py-3 font-semibold">{formatCurrency(p.amount)}</td>
                      <td className="px-4 py-3"><StatusBadge status={p.status} /></td>
                      <td className="px-4 py-3 text-xs text-slate-500">{p.created_at}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'notifications' && (
          <div className="bg-white border border-stone-200 rounded-xl divide-y divide-stone-200">
            {(data?.notifications || []).length === 0 ? (
              <p className="p-6 text-sm text-slate-500">No notifications yet.</p>
            ) : (
              data.notifications.map((n) => (
                <div key={n.id} className="p-4">
                  <div className="flex justify-between">
                    <p className="font-semibold text-sm text-slate-900">{n.title}</p>
                    <span className="text-xs text-slate-400">{n.created_at}</span>
                  </div>
                  <p className="text-sm text-slate-600 mt-1">{n.message}</p>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'profile' && (
          <div className="grid gap-6 md:grid-cols-2">
            <form onSubmit={handleProfileSave} className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
              <h2 className="font-semibold text-slate-900">Personal Details</h2>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={profileForm.full_name}
                  onChange={(e) => setProfileForm((f) => ({ ...f, full_name: e.target.value }))}
                  className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Phone</label>
                <input
                  type="text"
                  value={profileForm.phone}
                  onChange={(e) => setProfileForm((f) => ({ ...f, phone: e.target.value }))}
                  className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
                />
              </div>
              <button type="submit" className="btn-primary px-5 py-2 rounded-lg text-sm font-medium">
                Save Profile
              </button>
            </form>

            <form onSubmit={handlePasswordSave} className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
              <h2 className="font-semibold text-slate-900">Change Password</h2>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Current Password</label>
                <input
                  type="password"
                  required
                  value={pwForm.current_password}
                  onChange={(e) => setPwForm((f) => ({ ...f, current_password: e.target.value }))}
                  className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">New Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={pwForm.new_password}
                  onChange={(e) => setPwForm((f) => ({ ...f, new_password: e.target.value }))}
                  className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
                />
              </div>
              <button type="submit" className="btn-primary px-5 py-2 rounded-lg text-sm font-medium">
                Update Password
              </button>
            </form>
          </div>
        )}
      </section>

      {/* QR Pass Modal */}
      {qrModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 animate-modal-backdrop">
          <div className="bg-white rounded-xl shadow-xl max-w-sm w-full p-6 text-center space-y-4 animate-modal-panel">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-slate-900">Check-In QR Pass</h3>
              <button type="button" onClick={() => setQrModal(null)}><X className="w-5 h-5" /></button>
            </div>
            <img src={qrModal.qr_code} alt="Booking QR Code" className="mx-auto w-48 h-48 border border-stone-200 rounded-lg p-2" />
            <p className="font-mono font-bold text-lg text-theme-primary">{qrModal.booking_reference}</p>
            <p className="text-xs text-slate-500">Show this QR pass at reception for instant check-in verification.</p>
          </div>
        </div>
      )}

      {/* Review Modal */}
      {reviewModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 animate-modal-backdrop">
          <form onSubmit={handleReviewSubmit} className="bg-white rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 animate-modal-panel">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-slate-900">Review {reviewModal.room_name}</h3>
              <button type="button" onClick={() => setReviewModal(null)}><X className="w-5 h-5" /></button>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Rating</label>
              <select
                value={reviewForm.rating}
                onChange={(e) => setReviewForm((f) => ({ ...f, rating: Number(e.target.value) }))}
                className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm bg-white"
              >
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>{n} Star{n > 1 ? 's' : ''}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Your Review</label>
              <textarea
                rows={4}
                required
                value={reviewForm.comment}
                onChange={(e) => setReviewForm((f) => ({ ...f, comment: e.target.value }))}
                placeholder="Share your experience..."
                className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
              />
            </div>
            <button type="submit" className="btn-primary w-full py-2.5 rounded-lg text-sm font-medium">
              Submit Verified Review
            </button>
          </form>
        </div>
      )}
    </PublicLayout>
  );
}

import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  LogOut,
  CheckCircle2,
  AlertCircle,
  ClipboardList,
  CalendarCheck,
  CreditCard,
  KeyRound,
  Bell,
  QrCode,
  Sparkles,
  BedDouble,
  Users,
  Search,
  Trash2,
  Lock,
  RefreshCw,
  Wrench,
  UtensilsCrossed,
  Clock,
  TrendingUp,
  DoorClosed,
  LogIn,
} from 'lucide-react';
import { api } from '../../services/api';
import { useStaffAuth } from '../../context/StaffAuthContext';
import { useHotel } from '../../context/HotelContext';
import BrandLogo from '../../components/BrandLogo';
import ThemeToggle from '../../components/ThemeToggle';
import StatusBadge from '../../components/StatusBadge';
import ManagerRoomsPanel from '../../components/staff/ManagerRoomsPanel';
import ManagerStaffPanel from '../../components/staff/ManagerStaffPanel';
import StaffOperationsPanel from '../../components/staff/StaffOperationsPanel';

const BOOKING_FILTERS = ['All', 'Pending', 'Confirmed', 'Checked In', 'Checked Out', 'Cancelled'];
const BOOKING_STATUSES = ['Pending', 'Confirmed', 'Checked In', 'Checked Out', 'Cancelled'];
const CLEANING_FILTERS = ['All', 'Dirty', 'In Progress', 'Clean', 'Inspected'];

function getGreeting() {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good Morning';
  if (hr < 18) return 'Good Afternoon';
  return 'Good Evening';
}

export default function StaffDashboardPage() {
  const { staff, loading, logout } = useStaffAuth();
  const { formatCurrency } = useHotel();
  const navigate = useNavigate();

  const [tab, setTab] = useState('overview');
  const [nowLabel, setNowLabel] = useState(() =>
    new Date().toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  );
  const [profileData, setProfileData] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [frontDesk, setFrontDesk] = useState(null);
  const [allBookings, setAllBookings] = useState([]);
  const [bookingFilter, setBookingFilter] = useState('All');
  const [bookingSearch, setBookingSearch] = useState('');
  const [housekeeping, setHousekeeping] = useState(null);
  const [cleaningFilter, setCleaningFilter] = useState('All');
  const [maintForm, setMaintForm] = useState({ room_id: '', issue: '', priority: 'Medium' });
  const [paymentsData, setPaymentsData] = useState(null);

  const [qrInput, setQrInput] = useState('');
  const [qrResult, setQrResult] = useState(null);
  const [pwForm, setPwForm] = useState({ current_password: '', new_password: '' });
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const timer = setInterval(() => {
      setNowLabel(
        new Date().toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
      );
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  const loadBookingsList = async (status = bookingFilter, search = bookingSearch) => {
    try {
      const params = {};
      if (status && status !== 'All') params.status = status;
      if (search.trim()) params.search = search.trim();
      const rows = await api.getBookings(params, 'staff');
      setAllBookings(rows);
    } catch (err) {
      setError(err.message || 'Failed to load bookings');
    }
  };

  const loadRoleData = async (role) => {
    try {
      const prof = await api.getStaffProfile();
      setProfileData(prof);
      setNotifications(prof.notifications || []);

      if (role === 'Receptionist' || role === 'Manager') {
        const [fd, rows] = await Promise.all([
          api.getFrontDesk('staff'),
          api.getBookings(
            {
              ...(bookingFilter !== 'All' ? { status: bookingFilter } : {}),
              ...(bookingSearch.trim() ? { search: bookingSearch.trim() } : {}),
            },
            'staff'
          ),
        ]);
        setFrontDesk(fd);
        setAllBookings(rows);
      }
      if (role === 'Housekeeping' || role === 'Manager' || role === 'Receptionist') {
        const hk = await api.getHousekeeping('staff');
        setHousekeeping(hk);
      }
      if (role === 'Accountant' || role === 'Manager') {
        const pay = await api.listPayments('staff');
        setPaymentsData(pay);
      }
    } catch (err) {
      setError(err.message || 'Failed to load staff workspace');
    }
  };

  useEffect(() => {
    if (staff?.role) {
      loadRoleData(staff.role);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staff?.role]);

  // Real-time booking & operational notifications polling
  useEffect(() => {
    if (!staff?.role) return undefined;
    const pollMs = staff.role === 'Manager' ? 4000 : 15000;
    const interval = setInterval(async () => {
      try {
        const res = await api.getStaffNotifications();
        if (Array.isArray(res?.notifications)) {
          setNotifications(res.notifications);
        }
      } catch {
        // Silent background poll failure
      }
    }, pollMs);

    return () => clearInterval(interval);
  }, [staff?.role]);

  useEffect(() => {
    if (staff?.role === 'Receptionist' || staff?.role === 'Manager') {
      loadBookingsList(bookingFilter, bookingSearch);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingFilter]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-600">
        Loading staff portal...
      </div>
    );
  }
  if (!staff) {
    return <Navigate to="/staff-portal" replace />;
  }

  const isManager = staff.role === 'Manager';
  const isAccountant = staff.role === 'Accountant';
  const isHousekeeping = staff.role === 'Housekeeping';
  const canManageBookings = staff.role === 'Receptionist' || isManager;
  const canHousekeeping = isHousekeeping || isManager || staff.role === 'Receptionist';
  const canOperations = isManager || staff.role === 'Receptionist' || isHousekeeping;
  const canFinance = isAccountant || isManager;

  const handleRefreshNotifications = async () => {
    try {
      const res = await api.getStaffNotifications();
      setNotifications(res.notifications || []);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCleaningStatus = async (roomId, status) => {
    setError('');
    setNotice('');
    try {
      await api.updateRoomCleaningStatus(roomId, status, staff.id, 'staff');
      setNotice(`Room cleaning status set to ${status}.`);
      await loadRoleData(staff.role);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleAddMaintenance = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await api.createMaintenanceRequest(maintForm, 'staff');
      setMaintForm({ room_id: '', issue: '', priority: 'Medium' });
      setNotice('Maintenance request submitted.');
      await loadRoleData(staff.role);
    } catch (err) {
      setError(err.message || 'Failed to log maintenance request');
    }
  };

  const handleMaintenanceStatus = async (id, status) => {
    setError('');
    setNotice('');
    try {
      await api.updateMaintenanceStatus(id, status, 'staff');
      setNotice(`Maintenance request marked as ${status}.`);
      await loadRoleData(staff.role);
    } catch (err) {
      setError(err.message || 'Failed to update maintenance request');
    }
  };

  const handleQrLookup = async (e) => {
    e.preventDefault();
    setError('');
    setQrResult(null);
    if (!qrInput.trim()) return;
    try {
      const res = await api.verifyBookingQr(qrInput.trim(), 'staff');
      setQrResult(res);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleBookingStatus = async (booking, nextStatus) => {
    if (booking.booking_status === nextStatus) return;
    setError('');
    setNotice('');
    try {
      const updated = await api.updateBookingStatus(booking.id, nextStatus, 'staff');
      if (qrResult && qrResult.id === booking.id) {
        setQrResult(updated);
      }
      setNotice(`Booking ${booking.booking_reference || `#${booking.id}`} updated to ${nextStatus}.`);
      await loadRoleData(staff.role);
    } catch (err) {
      setError(err.message || 'Failed to update booking status');
    }
  };

  const handleDeleteBooking = async (booking) => {
    if (!window.confirm(`Permanently delete booking ${booking.booking_reference || `#${booking.id}`}?`)) return;
    setError('');
    setNotice('');
    try {
      await api.deleteBooking(booking.id, 'staff');
      setNotice(`Deleted booking ${booking.booking_reference || `#${booking.id}`}.`);
      await loadRoleData(staff.role);
    } catch (err) {
      setError(err.message || 'Failed to delete booking');
    }
  };

  const handleRefund = async (paymentId) => {
    const reason = window.prompt('Enter refund reason:');
    if (!reason) return;
    setError('');
    setNotice('');
    try {
      await api.refundPayment(paymentId, reason, 'staff');
      setNotice('Refund processed and loyalty credits reversed.');
      await loadRoleData(staff.role);
    } catch (err) {
      setError(err.message);
    }
  };

  const handlePasswordUpdate = async (e) => {
    e.preventDefault();
    if (isManager) {
      setError('Managers are not permitted to change their account password.');
      return;
    }
    setError('');
    setNotice('');
    try {
      await api.changeStaffPassword(pwForm);
      setNotice('Password changed successfully.');
      setPwForm({ current_password: '', new_password: '' });
    } catch (err) {
      setError(err.message);
    }
  };

  // Compute live role KPIs
  const dirtyRoomsCount = (housekeeping?.rooms || []).filter((r) => r.cleaning_status === 'Dirty').length;
  const inProgressRoomsCount = (housekeeping?.rooms || []).filter((r) => r.cleaning_status === 'In Progress').length;
  const cleanRoomsCount = (housekeeping?.rooms || []).filter((r) => ['Clean', 'Inspected'].includes(r.cleaning_status || 'Clean')).length;
  const openMaintenanceCount = (housekeeping?.maintenance || []).filter((m) => m.status !== 'Resolved').length;
  const completedPayments = (paymentsData?.payments || []).filter((p) => p.status === 'Completed');
  const verifiedRevenue = completedPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const refundedTotal = (paymentsData?.refunds || []).reduce((sum, r) => sum + Number(r.amount || 0), 0);
  const pendingBookingsCount = allBookings.filter((b) => b.booking_status === 'Pending').length;

  const kpiCards = isAccountant
    ? [
        { label: 'Verified Revenue', value: formatCurrency(verifiedRevenue), icon: TrendingUp },
        { label: 'Completed Payments', value: completedPayments.length, icon: CreditCard },
        { label: 'Total Transactions', value: (paymentsData?.payments || []).length, icon: ClipboardList },
        { label: 'Total Refunded', value: formatCurrency(refundedTotal), icon: AlertCircle },
      ]
    : isHousekeeping
      ? [
          { label: 'Dirty Rooms', value: dirtyRoomsCount, icon: Sparkles },
          { label: 'In Progress', value: inProgressRoomsCount, icon: Clock },
          { label: 'Ready / Clean', value: cleanRoomsCount, icon: CheckCircle2 },
          { label: 'Open Maintenance', value: openMaintenanceCount, icon: Wrench },
        ]
      : isManager
        ? [
            { label: "Today's Arrivals", value: frontDesk?.arrivals?.length ?? 0, icon: LogIn },
            { label: 'In-House Guests', value: frontDesk?.inHouse?.length ?? 0, icon: DoorClosed },
            { label: 'Dirty Rooms / Issues', value: `${dirtyRoomsCount} / ${openMaintenanceCount}`, icon: Sparkles },
            { label: 'Verified Revenue', value: formatCurrency(verifiedRevenue), icon: TrendingUp },
          ]
        : [
            { label: "Today's Arrivals", value: frontDesk?.arrivals?.length ?? 0, icon: LogIn },
            { label: "Today's Departures", value: frontDesk?.departures?.length ?? 0, icon: LogOut },
            { label: 'Currently In-House', value: frontDesk?.inHouse?.length ?? 0, icon: DoorClosed },
            { label: 'Pending Confirmations', value: pendingBookingsCount, icon: CalendarCheck },
          ];

  const tabs = [
    { id: 'overview', label: 'Daily Overview', icon: ClipboardList, show: true },
    { id: 'bookings', label: 'Bookings & Front Desk', icon: CalendarCheck, badge: allBookings.length || null, show: canManageBookings },
    { id: 'rooms', label: 'Rooms & Availability', icon: BedDouble, show: isManager },
    { id: 'staff', label: 'Staff & Activity Logs', icon: Users, show: isManager },
    {
      id: 'housekeeping',
      label: 'Housekeeping & Maintenance',
      icon: Sparkles,
      badge: dirtyRoomsCount + openMaintenanceCount > 0 ? dirtyRoomsCount + openMaintenanceCount : null,
      show: canHousekeeping,
    },
    { id: 'operations', label: 'Room Service & Supplies', icon: UtensilsCrossed, show: canOperations },
    { id: 'finance', label: 'Payments & Billing', icon: CreditCard, show: canFinance },
    { id: 'profile', label: isManager ? 'Account Info' : 'Profile & Security', icon: KeyRound, show: true },
  ].filter((t) => t.show);

  const visibleHousekeepingRooms = (housekeeping?.rooms || []).filter((r) =>
    cleaningFilter === 'All' ? true : (r.cleaning_status || 'Clean') === cleaningFilter
  );

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: 'var(--color-bg)', color: 'var(--color-text)' }}>
      <header className="bg-white/95 backdrop-blur-md border-b border-stone-200 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo textClass="text-base font-semibold text-slate-900 truncate" />
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
              {staff.role}
            </span>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="hidden md:inline-flex items-center gap-1.5 text-xs text-slate-500 bg-stone-50 border border-stone-200 px-2.5 py-1.5 rounded-lg">
              <Clock className="w-3.5 h-3.5 text-theme-secondary" /> {nowLabel}
            </span>
            <ThemeToggle />
            <button
              type="button"
              onClick={() => loadRoleData(staff.role)}
              className="p-2 rounded-lg border border-stone-200 bg-white text-slate-600 hover:bg-stone-100"
              title="Refresh workspace"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                logout();
                navigate('/staff-portal');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-red-600 border border-red-200 hover:bg-red-50"
            >
              <LogOut className="w-3.5 h-3.5" /> Logout
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-7 animate-page-enter space-y-6">
        {/* Executive Welcome Header & Quick Shortcuts */}
        <div className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-theme-secondary">
              {staff.role} Workspace
            </p>
            <h1 className="text-2xl font-bold text-slate-900 mt-0.5">
              {getGreeting()}, {staff.full_name}
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Signed in as <code className="px-1.5 py-0.5 rounded bg-stone-100 font-mono">@{staff.username}</code>
              {isManager && ' · Live booking alerts active'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canManageBookings && (
              <button
                type="button"
                onClick={() => setTab('bookings')}
                className="btn-primary px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5"
              >
                <QrCode className="w-3.5 h-3.5" /> Front Desk &amp; QR
              </button>
            )}
            {isManager && (
              <>
                <button
                  type="button"
                  onClick={() => setTab('rooms')}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium border border-stone-300 bg-stone-50 text-slate-700 hover:bg-stone-100 inline-flex items-center gap-1.5"
                >
                  <BedDouble className="w-3.5 h-3.5" /> Manage Rooms
                </button>
                <button
                  type="button"
                  onClick={() => setTab('staff')}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium border border-stone-300 bg-stone-50 text-slate-700 hover:bg-stone-100 inline-flex items-center gap-1.5"
                >
                  <Users className="w-3.5 h-3.5" /> Staff &amp; Logs
                </button>
              </>
            )}
            {isHousekeeping && (
              <button
                type="button"
                onClick={() => setTab('housekeeping')}
                className="btn-primary px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" /> Room Cleaning ({dirtyRoomsCount} Dirty)
              </button>
            )}
            {isAccountant && (
              <button
                type="button"
                onClick={() => setTab('finance')}
                className="btn-primary px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5"
              >
                <CreditCard className="w-3.5 h-3.5" /> Payments &amp; Refunds
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setNotice('');
                  setError('');
                }}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-medium border transition-all ${
                  active
                    ? 'btn-primary border-transparent shadow-sm'
                    : 'bg-white border-stone-200 text-slate-700 hover:bg-stone-50'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{t.label}</span>
                {t.badge != null && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                      active ? 'bg-white/20 text-white' : 'bg-stone-100 text-slate-700'
                    }`}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {notice && (
          <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2 animate-alert-in">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2 animate-alert-in">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* ==================== OVERVIEW TAB ==================== */}
        {tab === 'overview' && (
          <div className="space-y-6">
            {/* Role KPI Summary Cards */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {kpiCards.map((card, idx) => {
                const Icon = card.icon;
                return (
                  <div
                    key={card.label}
                    className={`bg-white border border-stone-200 rounded-xl p-4 shadow-sm flex items-center justify-between card-hover animate-fade-up stagger-${Math.min(6, idx + 1)}`}
                  >
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        {card.label}
                      </p>
                      <p className="text-2xl font-bold text-slate-900 mt-1">{card.value}</p>
                    </div>
                    <div
                      className="w-10 h-10 rounded-lg flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: 'var(--color-primary)' }}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid gap-6 lg:grid-cols-3">
              <div className="lg:col-span-2 bg-white border border-stone-200 rounded-xl p-6 space-y-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-slate-900">
                    {isAccountant
                      ? 'Recent Payment & Billing Activity'
                      : isManager
                        ? 'Recent Staff Activity'
                        : 'Recent Activity'}
                  </h2>
                  {isAccountant && (
                    <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-stone-100 text-slate-600">
                      Payments &amp; Billing Only
                    </span>
                  )}
                  {isManager && (
                    <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-stone-100 text-slate-600">
                      Staff Activities Only
                    </span>
                  )}
                </div>

                {(profileData?.activities || []).length === 0 ? (
                  <p className="text-xs text-slate-500">
                    {isAccountant
                      ? 'No payment or billing transactions recorded yet.'
                      : 'No recent activity recorded yet.'}
                  </p>
                ) : (
                  <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                    {profileData.activities.slice(0, 12).map((a) => (
                      <div
                        key={a.id}
                        className="text-xs p-3 rounded-lg bg-stone-50 border border-stone-200 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isAccountant && a.status && <StatusBadge status={a.status} />}
                          {isManager && a.staff_name && (
                            <span className="font-semibold text-slate-900">
                              {a.staff_name}{' '}
                              <span className="font-normal text-slate-500">({a.staff_role})</span>:
                            </span>
                          )}
                          <span>
                            <strong>{a.action}</strong> — {a.details}
                          </span>
                        </div>
                        <span className="text-slate-400 shrink-0">{a.created_at}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="pt-3 border-t border-stone-200">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                    Assigned Permissions
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(staff.permissions || []).map((p) => (
                      <span key={p} className="px-2 py-0.5 rounded-md text-[11px] bg-stone-100 text-slate-700 font-mono">
                        {p}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Live Notification Panel */}
              <div className="bg-white border border-stone-200 rounded-xl p-6 flex flex-col shadow-sm">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <Bell className="w-4 h-4 text-theme-secondary" />
                    Notifications
                    {notifications.length > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-stone-100 text-slate-700">
                        {notifications.length}
                      </span>
                    )}
                  </h3>
                  <div className="flex items-center gap-2">
                    {isManager && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> Live Bookings
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={handleRefreshNotifications}
                      className="p-1 rounded hover:bg-stone-100 text-slate-500"
                      title="Refresh notifications"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {notifications.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    {isManager
                      ? 'Listening for live hotel booking notifications...'
                      : 'No new notifications.'}
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                    {notifications.map((n) => (
                      <div key={n.id} className="p-3 rounded-lg bg-stone-50 border border-stone-200 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-semibold text-slate-900">{n.title}</p>
                          <span className="text-[10px] text-slate-400 shrink-0">
                            {n.created_at?.slice(5, 16)}
                          </span>
                        </div>
                        <p className="text-slate-600 mt-0.5">{n.message}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ==================== BOOKINGS & FRONT DESK TAB ==================== */}
        {tab === 'bookings' && canManageBookings && (
          <div className="space-y-6">
            <form onSubmit={handleQrLookup} className="bg-white border border-stone-200 rounded-xl p-5 flex flex-wrap gap-3 items-center shadow-sm">
              <QrCode className="w-5 h-5 text-theme-primary" />
              <input
                type="text"
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
                placeholder="Verify Booking Reference / QR code (e.g. GH-1001)"
                className="flex-1 min-w-[220px] px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
              />
              <button type="submit" className="btn-primary px-4 py-2 rounded-lg text-sm font-medium">
                Verify Booking
              </button>
              {qrResult && (
                <div className="w-full p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2 animate-alert-in">
                  <span>
                    <strong>{qrResult.booking_reference}</strong> — {qrResult.guest_name} ({qrResult.room_name}) |{' '}
                    {qrResult.check_in_date} &rarr; {qrResult.check_out_date} | Status: <strong>{qrResult.booking_status}</strong>
                  </span>
                  <div className="flex gap-1.5">
                    {qrResult.booking_status === 'Pending' && (
                      <button
                        type="button"
                        onClick={() => handleBookingStatus(qrResult, 'Confirmed')}
                        className="px-2.5 py-1 rounded bg-emerald-600 text-white font-medium hover:bg-emerald-700"
                      >
                        Confirm
                      </button>
                    )}
                    {qrResult.booking_status === 'Confirmed' && (
                      <button
                        type="button"
                        onClick={() => handleBookingStatus(qrResult, 'Checked In')}
                        className="px-2.5 py-1 rounded bg-sky-600 text-white font-medium hover:bg-sky-700"
                      >
                        Check In
                      </button>
                    )}
                    {qrResult.booking_status === 'Checked In' && (
                      <button
                        type="button"
                        onClick={() => handleBookingStatus(qrResult, 'Checked Out')}
                        className="px-2.5 py-1 rounded bg-slate-800 text-white font-medium hover:bg-slate-900"
                      >
                        Check Out
                      </button>
                    )}
                  </div>
                </div>
              )}
            </form>

            {frontDesk && (
              <div className="grid gap-4 sm:grid-cols-3">
                {[
                  { title: "Today's Arrivals", list: frontDesk.arrivals },
                  { title: "Today's Departures", list: frontDesk.departures },
                  { title: 'Currently Checked In', list: frontDesk.inHouse },
                ].map((col) => (
                  <div key={col.title} className="bg-white border border-stone-200 rounded-xl p-4 space-y-3 shadow-sm">
                    <div className="flex items-center justify-between">
                      <p className="text-xs text-slate-500 uppercase font-semibold">{col.title}</p>
                      <span className="text-lg font-bold text-slate-900">{col.list.length}</span>
                    </div>
                    {col.list.length === 0 ? (
                      <p className="text-xs text-slate-400">None scheduled.</p>
                    ) : (
                      <div className="space-y-2">
                        {col.list.map((b) => (
                          <div key={b.id} className="p-2.5 rounded-lg bg-stone-50 border border-stone-200 text-xs space-y-1.5">
                            <div className="flex justify-between items-center gap-2">
                              <strong className="truncate">{b.guest_name}</strong>
                              <StatusBadge status={b.booking_status} />
                            </div>
                            <p className="text-slate-600">{b.room_name} ({b.booking_reference})</p>
                            <div className="flex flex-wrap gap-1.5">
                              {b.booking_status === 'Pending' && (
                                <button
                                  type="button"
                                  onClick={() => handleBookingStatus(b, 'Confirmed')}
                                  className="px-2 py-1 rounded bg-emerald-600 text-white text-[11px] font-medium hover:bg-emerald-700"
                                >
                                  Confirm
                                </button>
                              )}
                              {b.booking_status === 'Confirmed' && (
                                <button
                                  type="button"
                                  onClick={() => handleBookingStatus(b, 'Checked In')}
                                  className="px-2 py-1 rounded bg-sky-600 text-white text-[11px] font-medium hover:bg-sky-700"
                                >
                                  Check In
                                </button>
                              )}
                              {b.booking_status === 'Checked In' && (
                                <button
                                  type="button"
                                  onClick={() => handleBookingStatus(b, 'Checked Out')}
                                  className="px-2 py-1 rounded bg-slate-800 text-white text-[11px] font-medium hover:bg-slate-900"
                                >
                                  Check Out
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Full Booking Management Table */}
            <div className="bg-white border border-stone-200 rounded-xl shadow-sm overflow-hidden">
              <div className="p-4 border-b border-stone-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap gap-1.5">
                  {BOOKING_FILTERS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setBookingFilter(s)}
                      className={`px-3 py-1 rounded-full text-xs font-medium border ${
                        bookingFilter === s
                          ? 'btn-primary border-transparent'
                          : 'bg-white border-stone-300 text-slate-700 hover:bg-stone-50'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    loadBookingsList(bookingFilter, bookingSearch);
                  }}
                  className="flex gap-2"
                >
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={bookingSearch}
                      onChange={(e) => setBookingSearch(e.target.value)}
                      placeholder="Search ref, guest, room..."
                      className="pl-8 pr-3 py-1.5 border border-stone-300 rounded-lg text-xs"
                    />
                  </div>
                  <button type="submit" className="btn-primary px-3 py-1.5 rounded-lg text-xs font-medium">
                    Search
                  </button>
                </form>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-stone-50 text-xs uppercase text-slate-600 border-b border-stone-200">
                    <tr>
                      <th className="px-4 py-3">Reference</th>
                      <th className="px-4 py-3">Guest</th>
                      <th className="px-4 py-3">Room &amp; Stay</th>
                      <th className="px-4 py-3">Total</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200">
                    {allBookings.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-6 text-center text-xs text-slate-500">
                          No reservations found for this filter.
                        </td>
                      </tr>
                    ) : (
                      allBookings.map((b) => (
                        <tr key={b.id} className="hover:bg-stone-50/60">
                          <td className="px-4 py-3 font-semibold text-slate-900">
                            {b.booking_reference || `#${b.id}`}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">{b.guest_name}</p>
                            <p className="text-xs text-slate-500">{b.email}</p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-800">{b.room_name}</p>
                            <p className="text-xs text-slate-500">
                              {b.check_in_date} &rarr; {b.check_out_date}
                            </p>
                          </td>
                          <td className="px-4 py-3 font-semibold">{formatCurrency(b.total_price)}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <StatusBadge status={b.booking_status} />
                              <select
                                value={b.booking_status}
                                onChange={(e) => handleBookingStatus(b, e.target.value)}
                                className="text-xs border border-stone-300 rounded px-2 py-1 bg-white"
                              >
                                {BOOKING_STATUSES.map((st) => (
                                  <option key={st} value={st}>{st}</option>
                                ))}
                              </select>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {b.booking_status === 'Confirmed' && (
                                <button
                                  type="button"
                                  onClick={() => handleBookingStatus(b, 'Checked In')}
                                  className="px-2 py-1 rounded bg-sky-600 text-white text-xs font-medium hover:bg-sky-700"
                                >
                                  Check In
                                </button>
                              )}
                              {b.booking_status === 'Checked In' && (
                                <button
                                  type="button"
                                  onClick={() => handleBookingStatus(b, 'Checked Out')}
                                  className="px-2 py-1 rounded bg-slate-800 text-white text-xs font-medium hover:bg-slate-900"
                                >
                                  Check Out
                                </button>
                              )}
                              {isManager && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteBooking(b)}
                                  className="p-1.5 rounded border border-red-200 text-red-600 hover:bg-red-50"
                                  title="Delete booking"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ==================== MANAGER ROOMS & AVAILABILITY TAB ==================== */}
        {tab === 'rooms' && isManager && (
          <ManagerRoomsPanel onMutate={() => loadRoleData(staff.role)} />
        )}

        {/* ==================== MANAGER STAFF & LOGS TAB ==================== */}
        {tab === 'staff' && isManager && (
          <ManagerStaffPanel currentStaffId={staff.id} />
        )}

        {/* ==================== HOUSEKEEPING & MAINTENANCE TAB ==================== */}
        {tab === 'housekeeping' && canHousekeeping && housekeeping && (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="bg-white border border-stone-200 rounded-xl shadow-sm overflow-hidden">
              <div className="p-4 border-b border-stone-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">Room Cleaning Schedule</span>
                  <span className="text-xs text-slate-500">{visibleHousekeepingRooms.length} rooms</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {CLEANING_FILTERS.map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setCleaningFilter(f)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium border ${
                        cleaningFilter === f
                          ? 'btn-primary border-transparent'
                          : 'bg-white border-stone-300 text-slate-600 hover:bg-stone-50'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>
              <div className="divide-y divide-stone-200 max-h-[520px] overflow-y-auto">
                {visibleHousekeepingRooms.map((r) => (
                  <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold text-slate-900">{r.room_name}</p>
                      <p className="text-xs text-slate-500">
                        {r.category} &middot; Room: {r.availability_status}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={r.cleaning_status || 'Clean'}
                        onChange={(e) => handleCleaningStatus(r.id, e.target.value)}
                        className="px-3 py-1.5 border border-stone-300 rounded-lg text-xs bg-white"
                      >
                        {['Clean', 'Dirty', 'In Progress', 'Inspected'].map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Maintenance Requests Panel */}
            <div className="bg-white border border-stone-200 rounded-xl p-5 shadow-sm space-y-4">
              <h3 className="font-semibold text-sm text-slate-900 flex items-center gap-2">
                <Wrench className="w-4 h-4 text-theme-primary" /> Maintenance Requests ({openMaintenanceCount} Open)
              </h3>
              <form onSubmit={handleAddMaintenance} className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <select
                    required
                    value={maintForm.room_id}
                    onChange={(e) => setMaintForm((f) => ({ ...f, room_id: e.target.value }))}
                    className="px-3 py-2 border border-stone-300 rounded-lg text-xs bg-white"
                  >
                    <option value="">Select Room</option>
                    {housekeeping.rooms.map((r) => (
                      <option key={r.id} value={r.id}>{r.room_name}</option>
                    ))}
                  </select>
                  <select
                    value={maintForm.priority}
                    onChange={(e) => setMaintForm((f) => ({ ...f, priority: e.target.value }))}
                    className="px-3 py-2 border border-stone-300 rounded-lg text-xs bg-white"
                  >
                    <option value="Low">Low Priority</option>
                    <option value="Medium">Medium Priority</option>
                    <option value="High">High Priority</option>
                  </select>
                </div>
                <input
                  type="text"
                  required
                  value={maintForm.issue}
                  onChange={(e) => setMaintForm((f) => ({ ...f, issue: e.target.value }))}
                  placeholder="Describe maintenance issue (e.g. AC leak, bulb out)..."
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg text-xs"
                />
                <button type="submit" className="btn-primary px-4 py-2 rounded-lg text-xs font-medium">
                  Report Maintenance Issue
                </button>
              </form>

              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {(housekeeping.maintenance || []).length === 0 ? (
                  <p className="text-xs text-slate-500">No maintenance requests logged.</p>
                ) : (
                  housekeeping.maintenance.map((m) => (
                    <div key={m.id} className="p-3 rounded-lg bg-stone-50 border border-stone-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-semibold text-slate-900">{m.room_name} — {m.issue}</p>
                        <p className="text-slate-500 mt-0.5">
                          Priority: {m.priority} &middot; Status: <strong>{m.status}</strong> &middot; By {m.reported_by || 'staff'}
                        </p>
                      </div>
                      {(isHousekeeping || isManager) && m.status !== 'Resolved' && (
                        <div className="flex gap-1.5">
                          {m.status === 'Open' && (
                            <button
                              type="button"
                              onClick={() => handleMaintenanceStatus(m.id, 'In Progress')}
                              className="px-2 py-1 rounded bg-amber-600 text-white text-[11px]"
                            >
                              Start
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleMaintenanceStatus(m.id, 'Resolved')}
                            className="px-2 py-1 rounded bg-emerald-600 text-white text-[11px]"
                          >
                            Resolve
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* ==================== ROOM SERVICE & SUPPLIES TAB ==================== */}
        {tab === 'operations' && canOperations && (
          <StaffOperationsPanel role={staff.role} rooms={housekeeping?.rooms || []} />
        )}

        {/* ==================== PAYMENTS & BILLING TAB ==================== */}
        {tab === 'finance' && canFinance && paymentsData && (
          <div className="space-y-5">
            <div className="bg-white border border-stone-200 rounded-xl shadow-sm overflow-hidden">
              <div className="p-4 border-b border-stone-200 flex items-center justify-between">
                <span className="font-semibold text-slate-900">Payments &amp; Billing</span>
                <span className="text-xs font-semibold text-theme-primary">
                  Verified Total: {formatCurrency(verifiedRevenue)}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-stone-50 text-xs uppercase text-slate-600 border-b border-stone-200">
                    <tr>
                      <th className="px-4 py-3">Transaction ID</th>
                      <th className="px-4 py-3">Booking</th>
                      <th className="px-4 py-3">Provider</th>
                      <th className="px-4 py-3">Amount</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200">
                    {paymentsData.payments.map((p) => (
                      <tr key={p.id}>
                        <td className="px-4 py-3 font-mono text-xs">{p.transaction_id}</td>
                        <td className="px-4 py-3">{p.booking_reference} ({p.guest_name})</td>
                        <td className="px-4 py-3 uppercase text-xs font-semibold">{p.provider}</td>
                        <td className="px-4 py-3 font-semibold">{formatCurrency(p.amount)}</td>
                        <td className="px-4 py-3"><StatusBadge status={p.status} /></td>
                        <td className="px-4 py-3 text-right">
                          {p.status === 'Completed' && isAccountant && (
                            <button
                              type="button"
                              onClick={() => handleRefund(p.id)}
                              className="px-2.5 py-1 rounded border border-red-200 text-red-600 text-xs hover:bg-red-50"
                            >
                              Refund
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {(paymentsData.refunds || []).length > 0 && (
              <div className="bg-white border border-stone-200 rounded-xl p-5 shadow-sm">
                <h3 className="font-semibold text-sm text-slate-900 mb-3">Processed Refunds</h3>
                <div className="space-y-2 text-xs">
                  {paymentsData.refunds.map((r) => (
                    <div key={r.id} className="p-3 rounded-lg bg-stone-50 border border-stone-200 flex justify-between">
                      <span>
                        <strong>{r.booking_reference}</strong> ({r.guest_name}) — {r.reason}
                      </span>
                      <span className="font-semibold text-red-600">-{formatCurrency(r.amount)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================== PROFILE / PASSWORD TAB ==================== */}
        {tab === 'profile' && (
          isManager ? (
            <div className="max-w-lg bg-white border border-stone-200 rounded-xl p-6 space-y-4 shadow-sm">
              <div className="flex items-center gap-2 text-slate-900">
                <Lock className="w-5 h-5 text-theme-primary" />
                <h2 className="text-base font-semibold">Manager Account Information</h2>
              </div>
              <div className="space-y-2 text-sm bg-stone-50 border border-stone-200 rounded-lg p-4">
                <p><span className="text-slate-500">Full Name:</span> <strong>{staff.full_name}</strong></p>
                <p><span className="text-slate-500">Username:</span> <code className="font-mono">{staff.username}</code></p>
                <p><span className="text-slate-500">Role:</span> <strong>{staff.role}</strong></p>
                {staff.email && <p><span className="text-slate-500">Email:</span> {staff.email}</p>}
              </div>
              <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                Password changes for Manager accounts are disabled for security. Please contact a System Administrator if your password needs to be reset.
              </div>
            </div>
          ) : (
            <form onSubmit={handlePasswordUpdate} className="max-w-md bg-white border border-stone-200 rounded-xl p-6 space-y-4 shadow-sm">
              <h2 className="text-base font-semibold text-slate-900">Change Your Password</h2>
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
          )
        )}
      </main>
    </div>
  );
}

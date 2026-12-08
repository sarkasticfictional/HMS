import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarCheck,
  BedDouble,
  CheckCircle2,
  DoorClosed,
  Users,
  Briefcase,
  CreditCard,
  XCircle,
  ArrowRight,
  TrendingUp,
} from 'lucide-react';
import { api } from '../../services/api';
import { useHotel } from '../../context/HotelContext';
import AdminLayout from '../../components/AdminLayout';
import StatusBadge from '../../components/StatusBadge';

export default function AdminDashboardPage() {
  const { formatCurrency } = useHotel();
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .getAnalytics('admin')
      .then((data) => setAnalytics(data))
      .catch((err) => setError(err.message || 'Failed to load dashboard overview'))
      .finally(() => setLoading(false));
  }, []);

  const ov = analytics?.overview;
  const statCards = ov
    ? [
        { label: 'Total Revenue', value: formatCurrency(ov.totalRevenue), icon: TrendingUp },
        { label: 'Total Bookings', value: ov.totalBookings, icon: CalendarCheck },
        { label: 'Registered Customers', value: ov.totalCustomers, icon: Users },
        { label: 'Registered Staff', value: ov.totalStaff, icon: Briefcase },
        { label: 'Available / Total Rooms', value: `${ov.availableRooms} / ${ov.totalRooms}`, icon: BedDouble },
        { label: 'Occupied Rooms', value: `${ov.occupiedRooms} (${ov.occupancyRate}%)`, icon: DoorClosed },
        { label: 'Completed / Pending Payments', value: `${ov.completedPayments} / ${ov.pendingPayments}`, icon: CreditCard },
        { label: "Today's Check-Ins / Outs", value: `${ov.todayCheckIns} / ${ov.todayCheckOuts}`, icon: CheckCircle2 },
        { label: 'Cancelled Bookings', value: ov.cancelledBookings, icon: XCircle },
      ]
    : [];

  return (
    <AdminLayout title="Dashboard Overview">
      {error && (
        <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm mb-6">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-28 border border-stone-200 rounded-xl skeleton-shimmer" />
          ))}
        </div>
      ) : (
        <div className="space-y-8">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {statCards.map((card, idx) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className={`bg-white border border-stone-200 rounded-xl p-5 flex items-center justify-between shadow-sm card-hover animate-fade-up stagger-${Math.min(6, idx + 1)}`}
                >
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      {card.label}
                    </p>
                    <p className="text-2xl font-bold text-slate-900 mt-1">{card.value}</p>
                  </div>
                  <div
                    className="w-11 h-11 rounded-lg flex items-center justify-center text-white shrink-0"
                    style={{ backgroundColor: 'var(--color-primary)' }}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="bg-white border border-stone-200 rounded-xl shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-stone-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Recent Reservations</h2>
              <div className="flex items-center gap-4">
                <Link
                  to="/admin-portal/bookings"
                  className="text-sm font-medium text-theme-primary hover:underline inline-flex items-center gap-1"
                >
                  Manage Bookings <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/admin-portal/reports"
                  className="text-sm font-medium text-slate-600 hover:text-slate-900 hover:underline inline-flex items-center gap-1"
                >
                  Full Analytics <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>

            {analytics?.recentBookings?.length === 0 ? (
              <div className="p-6 text-sm text-slate-500">No bookings recorded yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-stone-50 text-slate-600 text-xs uppercase border-b border-stone-200">
                    <tr>
                      <th className="px-6 py-3 font-semibold">Reference</th>
                      <th className="px-6 py-3 font-semibold">Guest</th>
                      <th className="px-6 py-3 font-semibold">Room</th>
                      <th className="px-6 py-3 font-semibold">Dates</th>
                      <th className="px-6 py-3 font-semibold">Total</th>
                      <th className="px-6 py-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200">
                    {analytics.recentBookings.map((b) => (
                      <tr key={b.id} className="hover:bg-stone-50/70">
                        <td className="px-6 py-3.5 font-medium text-slate-900">
                          {b.booking_reference || `#${b.id}`}
                        </td>
                        <td className="px-6 py-3.5 text-slate-700">{b.guest_name}</td>
                        <td className="px-6 py-3.5 text-slate-700">{b.room_name}</td>
                        <td className="px-6 py-3.5 text-slate-600">
                          {b.check_in_date} &rarr; {b.check_out_date}
                        </td>
                        <td className="px-6 py-3.5 font-medium text-slate-900">
                          {formatCurrency(b.total_price)}
                        </td>
                        <td className="px-6 py-3.5">
                          <StatusBadge status={b.booking_status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </AdminLayout>
  );
}

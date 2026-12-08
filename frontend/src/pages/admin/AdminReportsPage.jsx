import { useEffect, useState } from 'react';
import { Download, Database, ShieldCheck, BarChart3, CheckCircle2, AlertCircle } from 'lucide-react';
import { api, API_BASE } from '../../services/api';
import { useHotel } from '../../context/HotelContext';
import AdminLayout from '../../components/AdminLayout';

export default function AdminReportsPage() {
  const { formatCurrency } = useHotel();
  const [analytics, setAnalytics] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api.getAnalytics('admin'), api.getAuditLogs()])
      .then(([a, logs]) => {
        setAnalytics(a);
        setAuditLogs(logs);
      })
      .catch((err) => setError(err.message));
  }, []);

  const handleDownload = async (type) => {
    const token = localStorage.getItem('hms_admin_token');
    try {
      const res = await fetch(`${API_BASE}/operations/reports/export/${type}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = type === 'csv' ? 'hotel-bookings-report.csv' : 'hotel-operations-report.pdf';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleBackup = async () => {
    setError('');
    setNotice('');
    try {
      const res = await api.createDatabaseBackup();
      setNotice(`${res.message} (${res.filename})`);
    } catch (err) {
      setError(err.message);
    }
  };

  const maxMonthly = Math.max(1, ...(analytics?.monthlyRevenue || []).map((m) => Number(m.revenue || 0)));

  return (
    <AdminLayout title="Reports, Analytics & System Audit">
      <div className="flex flex-wrap gap-3 mb-6">
        <button
          type="button"
          onClick={() => handleDownload('csv')}
          className="btn-primary inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium"
        >
          <Download className="w-4 h-4" /> Export Bookings CSV
        </button>
        <button
          type="button"
          onClick={() => handleDownload('pdf')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border border-stone-300 bg-white text-slate-700 hover:bg-stone-50"
        >
          <Download className="w-4 h-4" /> Export Operations PDF
        </button>
        <button
          type="button"
          onClick={handleBackup}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
        >
          <Database className="w-4 h-4" /> Backup SQLite Database
        </button>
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

      {analytics && (
        <div className="space-y-6">
          {/* Monthly Revenue Bar Chart */}
          <div className="bg-white border border-stone-200 rounded-xl p-6 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2 mb-4">
              <BarChart3 className="w-4 h-4 text-theme-primary" /> Monthly Verified Revenue
            </h2>
            {(analytics.monthlyRevenue || []).length === 0 ? (
              <p className="text-sm text-slate-500">No verified payments recorded yet.</p>
            ) : (
              <div className="space-y-3">
                {analytics.monthlyRevenue.map((m) => (
                  <div key={m.month} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-slate-700">{m.month}</span>
                      <span className="font-semibold text-slate-900">
                        {formatCurrency(m.revenue)} ({m.count} payments)
                      </span>
                    </div>
                    <div className="h-3 bg-stone-100 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${Math.max(4, Math.round((Number(m.revenue) / maxMonthly) * 100))}%`,
                          backgroundColor: 'var(--color-primary)',
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            {/* Popular Categories */}
            <div className="bg-white border border-stone-200 rounded-xl p-6 shadow-sm">
              <h2 className="text-base font-semibold text-slate-900 mb-4">Room Category Performance</h2>
              <div className="space-y-2.5 text-sm">
                {(analytics.categoryPopularity || []).map((c) => (
                  <div key={c.category} className="flex justify-between p-2.5 rounded-lg bg-stone-50 border border-stone-200">
                    <span className="font-medium text-slate-900">{c.category}</span>
                    <span className="text-slate-600">
                      {c.bookings} bookings &middot; <strong>{formatCurrency(c.revenue)}</strong>
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Payment Methods & Loyalty Summary */}
            <div className="bg-white border border-stone-200 rounded-xl p-6 shadow-sm space-y-4">
              <h2 className="text-base font-semibold text-slate-900">Payment Methods &amp; Loyalty Credits</h2>
              <div className="space-y-2 text-xs">
                {(analytics.paymentMethodStats || []).map((pm) => (
                  <div key={pm.provider} className="flex justify-between p-2.5 rounded-lg bg-stone-50 border border-stone-200">
                    <span className="uppercase font-semibold">{pm.provider}</span>
                    <span>
                      {pm.count} tx &middot; <strong>{formatCurrency(pm.total)}</strong>
                    </span>
                  </div>
                ))}
              </div>
              {analytics.loyaltySummary && (
                <div className="pt-3 border-t border-stone-200 grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200">
                    <p className="text-amber-800">Active Balance</p>
                    <p className="font-bold text-base text-amber-900">{analytics.loyaltySummary.total_balance}</p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                    <p className="text-emerald-800">Total Earned</p>
                    <p className="font-bold text-base text-emerald-900">{analytics.loyaltySummary.total_earned}</p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-stone-100 border border-stone-200">
                    <p className="text-slate-600">Redeemed</p>
                    <p className="font-bold text-base text-slate-900">{analytics.loyaltySummary.total_redeemed}</p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Audit Logs */}
          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden shadow-sm">
            <div className="px-6 py-4 border-b border-stone-200 font-semibold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-theme-primary" /> Security &amp; Activity Audit Logs
            </div>
            <div className="divide-y divide-stone-200 max-h-80 overflow-y-auto text-xs">
              {auditLogs.length === 0 ? (
                <p className="p-5 text-slate-500">No audit events recorded yet.</p>
              ) : (
                auditLogs.map((log) => (
                  <div key={log.id} className="px-6 py-3 flex flex-wrap justify-between gap-2">
                    <div>
                      <span className="font-semibold text-slate-900">{log.action}</span> by{' '}
                      <span className="font-mono">{log.actor_name}</span> ({log.actor_role})
                      {log.details && <span className="text-slate-500"> — {log.details}</span>}
                    </div>
                    <span className="text-slate-400">{log.created_at}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}

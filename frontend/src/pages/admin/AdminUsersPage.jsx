import { useEffect, useState } from 'react';
import { Eye, EyeOff, Copy, CheckCircle2, AlertCircle, UserCheck, Shield, Search, Coins } from 'lucide-react';
import { api } from '../../services/api';
import AdminLayout from '../../components/AdminLayout';

export default function AdminUsersPage() {
  const [customers, setCustomers] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [onlyLoggedIn, setOnlyLoggedIn] = useState(false);
  const [revealedKeys, setRevealedKeys] = useState({});
  const [revealAll, setRevealAll] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const [u, s] = await Promise.all([api.listAdminUsers(), api.listStaff('admin')]);
      setCustomers(u || []);
      setStaffList(s || []);
    } catch (err) {
      setError(err.message || 'Failed to load user accounts');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const toggleKey = (key) => {
    setRevealedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const copyPassword = (label, pw) => {
    if (!pw) return;
    navigator.clipboard?.writeText(pw);
    setNotice(`Copied password for ${label}.`);
    setTimeout(() => setNotice(''), 2500);
  };

  const term = search.trim().toLowerCase();
  const filteredCustomers = customers.filter((u) => {
    if (onlyLoggedIn && !u.is_logged_in) return false;
    if (!term) return true;
    return (
      (u.full_name || '').toLowerCase().includes(term) ||
      (u.email || '').toLowerCase().includes(term)
    );
  });

  const filteredStaff = staffList.filter((s) => {
    if (onlyLoggedIn && !s.last_login) return false;
    if (!term) return true;
    return (
      (s.full_name || '').toLowerCase().includes(term) ||
      (s.username || '').toLowerCase().includes(term) ||
      (s.role || '').toLowerCase().includes(term)
    );
  });

  const loggedInCustomerCount = customers.filter((u) => u.is_logged_in).length;
  const loggedInStaffCount = staffList.filter((s) => Boolean(s.last_login)).length;

  return (
    <AdminLayout title="Logged-In Users & Credentials">
      <div className="grid gap-4 sm:grid-cols-3 mb-6">
        <div className="bg-white border border-stone-200 rounded-xl p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Logged-In Customers</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">
            {loggedInCustomerCount} <span className="text-xs font-normal text-slate-500">/ {customers.length} total</span>
          </p>
        </div>
        <div className="bg-white border border-stone-200 rounded-xl p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Logged-In Staff</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">
            {loggedInStaffCount} <span className="text-xs font-normal text-slate-500">/ {staffList.length} total</span>
          </p>
        </div>
        <div className="bg-white border border-stone-200 rounded-xl p-4 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Password Visibility</p>
            <p className="text-xs text-slate-500 mt-1">Admin-only credentials monitor</p>
          </div>
          <button
            type="button"
            onClick={() => setRevealAll((v) => !v)}
            className="btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium"
          >
            {revealAll ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {revealAll ? 'Hide All' : 'Show All'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, email, username, role..."
            className="w-full pl-9 pr-3 py-2 border border-stone-300 rounded-lg text-sm bg-white"
          />
        </div>
        <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={onlyLoggedIn}
            onChange={(e) => setOnlyLoggedIn(e.target.checked)}
          />
          Show logged-in accounts only
        </label>
      </div>

      {notice && (
        <div className="mb-4 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2 animate-alert-in">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="mb-4 p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2 animate-alert-in">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="h-64 rounded-xl border border-stone-200 skeleton-shimmer" />
      ) : (
        <div className="space-y-6">
          {/* Customer Accounts */}
          <div className="bg-white border border-stone-200 rounded-xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-theme-primary" /> Customer Accounts ({filteredCustomers.length})
              </h2>
            </div>
            {filteredCustomers.length === 0 ? (
              <p className="p-6 text-sm text-slate-500">No customer accounts found.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-stone-50 text-xs uppercase text-slate-600 border-b border-stone-200">
                    <tr>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Session</th>
                      <th className="px-4 py-3">Loyalty Wallet</th>
                      <th className="px-4 py-3">Last Login</th>
                      <th className="px-4 py-3">Password</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200">
                    {filteredCustomers.map((u) => {
                      const key = `cust-${u.id}`;
                      const shown = revealAll || Boolean(revealedKeys[key]);
                      return (
                        <tr key={u.id} className="hover:bg-stone-50/60">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900">{u.full_name}</p>
                            <p className="text-xs text-slate-500">{u.email}</p>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                                u.is_logged_in
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-stone-100 text-slate-600 border-stone-200'
                              }`}
                            >
                              {u.is_logged_in ? 'Logged In' : 'Not Logged In'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className="inline-flex items-center gap-1 font-semibold text-theme-primary">
                              <Coins className="w-3.5 h-3.5 text-theme-secondary" /> {u.loyalty_balance} pts
                            </span>
                            <span className="block text-[11px] text-slate-500">{u.vip_tier} &middot; {u.booking_count} booking(s)</span>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-500">
                            {u.last_login ? u.last_login.replace('T', ' ').slice(0, 16) : 'Never'}
                          </td>
                          <td className="px-4 py-3">
                            {u.visible_password ? (
                              <div className="inline-flex items-center gap-1.5">
                                <code className="px-2 py-1 rounded bg-stone-100 text-xs font-mono text-slate-800">
                                  {shown ? u.visible_password : '••••••••'}
                                </code>
                                <button
                                  type="button"
                                  onClick={() => toggleKey(key)}
                                  className="p-1 rounded hover:bg-stone-100 text-slate-600"
                                  title={shown ? 'Hide password' : 'Show password'}
                                >
                                  {shown ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => copyPassword(u.email, u.visible_password)}
                                  className="p-1 rounded hover:bg-stone-100 text-slate-600"
                                  title="Copy password"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400 italic">Recorded on next login</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Staff Accounts */}
          <div className="bg-white border border-stone-200 rounded-xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-stone-200">
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <Shield className="w-4 h-4 text-theme-secondary" /> Staff Accounts ({filteredStaff.length})
              </h2>
            </div>
            {filteredStaff.length === 0 ? (
              <p className="p-6 text-sm text-slate-500">No staff accounts found.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-stone-50 text-xs uppercase text-slate-600 border-b border-stone-200">
                    <tr>
                      <th className="px-4 py-3">Staff Member</th>
                      <th className="px-4 py-3">Username</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3">Last Login</th>
                      <th className="px-4 py-3">Password</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200">
                    {filteredStaff.map((s) => {
                      const key = `staff-${s.id}`;
                      const shown = revealAll || Boolean(revealedKeys[key]);
                      return (
                        <tr key={s.id} className="hover:bg-stone-50/60">
                          <td className="px-4 py-3 font-semibold text-slate-900">{s.full_name}</td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-700">{s.username}</td>
                          <td className="px-4 py-3">
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-stone-100 text-slate-700 border border-stone-200">
                              {s.role}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-500">
                            {s.last_login ? s.last_login.replace('T', ' ').slice(0, 16) : 'Never'}
                          </td>
                          <td className="px-4 py-3">
                            {s.visible_password ? (
                              <div className="inline-flex items-center gap-1.5">
                                <code className="px-2 py-1 rounded bg-stone-100 text-xs font-mono text-slate-800">
                                  {shown ? s.visible_password : '••••••••'}
                                </code>
                                <button
                                  type="button"
                                  onClick={() => toggleKey(key)}
                                  className="p-1 rounded hover:bg-stone-100 text-slate-600"
                                  title={shown ? 'Hide password' : 'Show password'}
                                >
                                  {shown ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => copyPassword(s.username, s.visible_password)}
                                  className="p-1 rounded hover:bg-stone-100 text-slate-600"
                                  title="Copy password"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400 italic">Recorded on next login</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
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

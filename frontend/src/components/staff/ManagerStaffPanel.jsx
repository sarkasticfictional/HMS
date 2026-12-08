import { useEffect, useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  KeyRound,
  History,
  X,
  CheckCircle2,
  AlertCircle,
  Power,
  Copy,
  Activity,
} from 'lucide-react';
import { api } from '../../services/api';

const STAFF_ROLES = ['Receptionist', 'Housekeeping', 'Manager', 'Accountant'];

const EMPTY_FORM = {
  full_name: '',
  username: '',
  email: '',
  phone: '',
  role: 'Receptionist',
  password: '',
  is_active: true,
};

export default function ManagerStaffPanel({ currentStaffId }) {
  const [staffList, setStaffList] = useState([]);
  const [teamLogs, setTeamLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [credentialsBanner, setCredentialsBanner] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [activityModal, setActivityModal] = useState(null);
  const [activityLogs, setActivityLogs] = useState([]);

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const [list, logs] = await Promise.all([
        api.listStaff('staff'),
        api.getAllStaffActivityLogs('staff'),
      ]);
      setStaffList(list);
      setTeamLogs(logs);
    } catch (err) {
      setError(err.message || 'Failed to load staff accounts and logs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const openAdd = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (member) => {
    setEditingId(member.id);
    setForm({
      full_name: member.full_name,
      username: member.username,
      email: member.email || '',
      phone: member.phone || '',
      role: member.role,
      password: '',
      is_active: Boolean(member.is_active),
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      if (editingId) {
        await api.updateStaff(
          editingId,
          {
            full_name: form.full_name,
            email: form.email,
            phone: form.phone,
            role: form.role,
            is_active: form.is_active,
          },
          'staff'
        );
        setNotice(`Updated staff account for ${form.full_name}.`);
      } else {
        const res = await api.createStaff(form, 'staff');
        setNotice(`Created staff account for ${res.full_name}.`);
        setCredentialsBanner(res.generated_credentials);
      }
      setModalOpen(false);
      await loadAll();
    } catch (err) {
      setError(err.message || 'Failed to save staff account');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (member) => {
    setError('');
    setNotice('');
    try {
      await api.updateStaff(member.id, { is_active: !member.is_active }, 'staff');
      setNotice(`${member.full_name} has been ${member.is_active ? 'deactivated' : 'activated'}.`);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleResetPassword = async (member) => {
    if (member.id === currentStaffId) {
      setError('Managers cannot reset or change their own password. Contact an administrator.');
      return;
    }
    const custom = window.prompt(
      `Enter a new password for ${member.username} (min 6 chars), or leave blank to auto-generate:`
    );
    if (custom === null) return;
    setError('');
    setNotice('');
    try {
      const res = await api.resetStaffPassword(member.id, custom.trim() || undefined, 'staff');
      setCredentialsBanner({ username: res.username, password: res.new_password });
      setNotice(`Password reset for ${member.full_name}.`);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async (member) => {
    if (member.id === currentStaffId) {
      setError('You cannot delete your own account.');
      return;
    }
    if (!window.confirm(`Delete staff account "${member.full_name}" (${member.username})?`)) return;
    setError('');
    setNotice('');
    try {
      await api.deleteStaff(member.id, 'staff');
      setNotice(`Deleted staff account ${member.full_name}.`);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const openActivity = async (member) => {
    setActivityModal(member);
    setActivityLogs([]);
    try {
      const logs = await api.getStaffActivity(member.id, 'staff');
      setActivityLogs(logs);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Staff Management &amp; Team Activity Logs</h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Create staff accounts, manage team roles, and review staff operational logs (Admin logs are private).
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="btn-primary inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" /> Create Staff Account
        </button>
      </div>

      {credentialsBanner && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm flex flex-wrap items-center justify-between gap-3 animate-scale-in">
          <div>
            <p className="font-semibold">Staff Login Credentials (Share Securely)</p>
            <p className="mt-1">
              Portal: <code>/staff-portal</code> &middot; Username:{' '}
              <strong className="font-mono">{credentialsBanner.username}</strong> &middot; Password:{' '}
              <strong className="font-mono">{credentialsBanner.password}</strong>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                navigator.clipboard?.writeText(
                  `Staff Portal: ${window.location.origin}/staff-portal\nUsername: ${credentialsBanner.username}\nPassword: ${credentialsBanner.password}`
                )
              }
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-medium hover:bg-amber-100"
            >
              <Copy className="w-3.5 h-3.5" /> Copy
            </button>
            <button
              type="button"
              onClick={() => setCredentialsBanner(null)}
              className="p-1.5 rounded-lg hover:bg-amber-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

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

      {loading ? (
        <div className="h-56 rounded-xl border border-stone-200 skeleton-shimmer" />
      ) : (
        <>
          <div className="bg-white border border-stone-200 rounded-xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-stone-50 text-slate-600 text-xs uppercase border-b border-stone-200">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Staff Member</th>
                    <th className="px-4 py-3 font-semibold">Username</th>
                    <th className="px-4 py-3 font-semibold">Role</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Last Login</th>
                    <th className="px-4 py-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200">
                  {staffList.map((m) => {
                    const isSelf = m.id === currentStaffId;
                    return (
                      <tr key={m.id} className="hover:bg-stone-50/60">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">
                            {m.full_name} {isSelf && <span className="text-[11px] font-normal text-slate-500">(You)</span>}
                          </p>
                          <p className="text-xs text-slate-500">{m.email || m.phone || '—'}</p>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-700">{m.username}</td>
                        <td className="px-4 py-3">
                          <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-stone-100 text-slate-800 border border-stone-200">
                            {m.role}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                              m.is_active
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-red-50 text-red-700 border-red-200'
                            }`}
                          >
                            {m.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">
                          {m.last_login ? m.last_login.replace('T', ' ').slice(0, 16) : 'Never'}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openActivity(m)}
                              className="p-1.5 rounded-lg border border-stone-300 text-slate-700 hover:bg-stone-100"
                              title="View Activity Logs"
                            >
                              <History className="w-4 h-4" />
                            </button>
                            {!isSelf && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleResetPassword(m)}
                                  className="p-1.5 rounded-lg border border-stone-300 text-slate-700 hover:bg-stone-100"
                                  title="Reset Staff Password"
                                >
                                  <KeyRound className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleActive(m)}
                                  className="p-1.5 rounded-lg border border-stone-300 text-slate-700 hover:bg-stone-100"
                                  title={m.is_active ? 'Deactivate' : 'Activate'}
                                >
                                  <Power className="w-4 h-4" />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => openEdit(m)}
                              className="p-1.5 rounded-lg border border-stone-300 text-slate-700 hover:bg-stone-100"
                              title="Edit"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            {!isSelf && (
                              <button
                                type="button"
                                onClick={() => handleDelete(m)}
                                className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                                title="Delete"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* All Staff Activity Logs (Strictly Staff Only — No Admin Logs) */}
          <div className="bg-white border border-stone-200 rounded-xl shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-stone-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Activity className="w-4 h-4 text-theme-primary" /> Staff Team Activity Logs ({teamLogs.length})
              </h3>
              <span className="text-[11px] text-slate-500">Staff activities only</span>
            </div>
            <div className="divide-y divide-stone-200 max-h-80 overflow-y-auto text-xs">
              {teamLogs.length === 0 ? (
                <p className="p-5 text-slate-500">No staff activity recorded yet.</p>
              ) : (
                teamLogs.map((log) => (
                  <div key={log.id} className="px-5 py-3 flex flex-wrap justify-between gap-2">
                    <div>
                      <span className="font-semibold text-slate-900">{log.staff_name}</span>{' '}
                      <span className="px-1.5 py-0.5 rounded bg-stone-100 text-slate-600 text-[10px] font-medium">
                        {log.staff_role}
                      </span>{' '}
                      &middot; <span className="font-semibold text-theme-primary">{log.action}</span>
                      {log.details && <span className="text-slate-600"> — {log.details}</span>}
                    </div>
                    <span className="text-slate-400">{log.created_at}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}

      {/* Create / Edit Staff Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 animate-modal-backdrop">
          <div className="bg-white border border-stone-200 rounded-xl shadow-xl max-w-md w-full animate-modal-panel">
            <div className="px-6 py-4 border-b border-stone-200 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">
                {editingId ? 'Edit Staff Account' : 'Create Staff Account'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 rounded hover:bg-stone-100">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={form.full_name}
                  onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))}
                  placeholder="Ramesh Thapa"
                  className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
                />
              </div>
              {!editingId && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Username</label>
                  <input
                    type="text"
                    required
                    value={form.username}
                    onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
                    placeholder="reception1"
                    className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Role</label>
                  <select
                    value={form.role}
                    onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
                    className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm bg-white"
                  >
                    {STAFF_ROLES.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Phone</label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                    placeholder="+977 98..."
                    className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  placeholder="staff@hotel.com"
                  className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
                />
              </div>
              {!editingId && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Password <span className="text-xs text-slate-400">(leave blank to auto-generate)</span>
                  </label>
                  <input
                    type="text"
                    value={form.password}
                    onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                    placeholder="Min 6 characters or auto-generate"
                    className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                </div>
              )}
              <div className="pt-3 border-t border-stone-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-sm border border-stone-300 text-slate-700 hover:bg-stone-50"
                >
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="btn-primary px-5 py-2 rounded-lg text-sm font-medium">
                  {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create & Generate Login'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Individual Staff Activity Modal */}
      {activityModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 animate-modal-backdrop">
          <div className="bg-white border border-stone-200 rounded-xl shadow-xl max-w-lg w-full animate-modal-panel">
            <div className="px-6 py-4 border-b border-stone-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Activity History — {activityModal.full_name} ({activityModal.role})
              </h3>
              <button type="button" onClick={() => setActivityModal(null)} className="p-1 rounded hover:bg-stone-100">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 max-h-96 overflow-y-auto space-y-2.5 text-sm">
              {activityLogs.length === 0 ? (
                <p className="text-slate-500">No staff activity recorded yet.</p>
              ) : (
                activityLogs.map((log) => (
                  <div key={log.id} className="p-3 rounded-lg bg-stone-50 border border-stone-200">
                    <div className="flex justify-between items-center">
                      <span className="font-semibold text-xs text-slate-800">{log.action}</span>
                      <span className="text-[11px] text-slate-400">{log.created_at}</span>
                    </div>
                    {log.details && <p className="text-xs text-slate-600 mt-1">{log.details}</p>}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

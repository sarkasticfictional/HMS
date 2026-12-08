import { useEffect, useState } from 'react';
import { Upload, Save, RotateCcw, CheckCircle2, AlertCircle, CreditCard } from 'lucide-react';
import { api } from '../../services/api';
import { useHotel } from '../../context/HotelContext';
import AdminLayout from '../../components/AdminLayout';
import StatusBadge from '../../components/StatusBadge';

export default function AdminPaymentsPage() {
  const { formatCurrency } = useHotel();

  const [tab, setTab] = useState('customize');
  const [settings, setSettings] = useState({
    banner_image: '',
    payment_image: '',
    qr_image: '',
    instructions: '',
    bank_details: '',
    notice: '',
    khalti_enabled: 1,
    esewa_enabled: 1,
    bank_qr_enabled: 1,
    stripe_enabled: 0,
    paypal_enabled: 0,
  });
  const [payments, setPayments] = useState([]);
  const [refunds, setRefunds] = useState([]);
  const [uploadingField, setUploadingField] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadAll = async () => {
    try {
      const [ps, list] = await Promise.all([api.getPaymentSettings(), api.listPayments('admin')]);
      setSettings(ps);
      setPayments(list.payments || []);
      setRefunds(list.refunds || []);
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleUpload = async (field, file) => {
    if (!file) return;
    setUploadingField(field);
    setError('');
    try {
      const res = await api.uploadImage(file);
      setSettings((s) => ({ ...s, [field]: res.url }));
      setNotice('Image uploaded. Click "Save Payment Page Settings" to publish.');
    } catch (err) {
      setError(err.message);
    } finally {
      setUploadingField('');
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const updated = await api.updatePaymentSettings(settings);
      setSettings(updated);
      setNotice('Payment gateway settings & uploaded images saved and live on /payment!');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleRefund = async (payment) => {
    const reason = window.prompt(`Enter refund reason for ${payment.transaction_id}:`);
    if (!reason) return;
    setError('');
    setNotice('');
    try {
      await api.refundPayment(payment.id, reason, 'admin');
      setNotice(`Refunded ${payment.transaction_id} and reversed loyalty credits.`);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <AdminLayout title="Payment Gateway & Refunds">
      <div className="flex gap-2 mb-6">
        <button
          type="button"
          onClick={() => setTab('customize')}
          className={`px-4 py-2 rounded-lg text-sm font-medium border ${
            tab === 'customize' ? 'btn-primary border-transparent' : 'bg-white border-stone-200 text-slate-700'
          }`}
        >
          Customize Payment Page
        </button>
        <button
          type="button"
          onClick={() => setTab('transactions')}
          className={`px-4 py-2 rounded-lg text-sm font-medium border ${
            tab === 'transactions' ? 'btn-primary border-transparent' : 'bg-white border-stone-200 text-slate-700'
          }`}
        >
          Transactions &amp; Refunds ({payments.length})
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

      {tab === 'customize' && (
        <form onSubmit={handleSaveSettings} className="space-y-6">
          <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-5 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-theme-primary" /> Payment Page Images (Auto-Displayed on /payment)
            </h2>

            {[
              { key: 'payment_image', label: 'Payment Graphic / Instruction Image' },
              { key: 'qr_image', label: 'Official Payment QR Code Image (Fonepay / Bank / eSewa QR)' },
              { key: 'banner_image', label: 'Payment Page Top Banner Image' },
            ].map((item) => (
              <div key={item.key} className="space-y-2">
                <label className="block text-sm font-medium text-slate-700">{item.label}</label>
                <div className="flex flex-col sm:flex-row gap-2 items-start sm:items-center">
                  {settings[item.key] && (
                    <img
                      src={settings[item.key]}
                      alt={item.label}
                      className="w-16 h-16 rounded-lg object-cover border border-stone-200 shrink-0"
                    />
                  )}
                  <input
                    type="text"
                    value={settings[item.key] || ''}
                    onChange={(e) => setSettings((s) => ({ ...s, [item.key]: e.target.value }))}
                    placeholder="Upload an image or paste image URL"
                    className="flex-1 w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-300 text-sm font-medium text-slate-700 hover:bg-stone-50 cursor-pointer shrink-0">
                    <Upload className="w-4 h-4" />
                    {uploadingField === item.key ? 'Uploading...' : 'Upload Image'}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleUpload(item.key, e.target.files?.[0])}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">Instructions, Bank Details &amp; Enabled Methods</h2>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Payment Instructions</label>
              <textarea
                rows={2}
                value={settings.instructions || ''}
                onChange={(e) => setSettings((s) => ({ ...s, instructions: e.target.value }))}
                className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Bank Account Details</label>
              <textarea
                rows={3}
                value={settings.bank_details || ''}
                onChange={(e) => setSettings((s) => ({ ...s, bank_details: e.target.value }))}
                className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Payment Policy Notice</label>
              <input
                type="text"
                value={settings.notice || ''}
                onChange={(e) => setSettings((s) => ({ ...s, notice: e.target.value }))}
                className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3 pt-2">
              {[
                { key: 'khalti_enabled', label: 'Khalti (Nepal)' },
                { key: 'esewa_enabled', label: 'eSewa (Nepal)' },
                { key: 'bank_qr_enabled', label: 'QR / Bank Transfer' },
                { key: 'stripe_enabled', label: 'Stripe (Global)' },
                { key: 'paypal_enabled', label: 'PayPal (Global)' },
              ].map((m) => (
                <label
                  key={m.key}
                  className="flex items-center gap-2.5 p-3 rounded-lg border border-stone-200 bg-stone-50/50 cursor-pointer text-sm"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(settings[m.key])}
                    onChange={(e) => setSettings((s) => ({ ...s, [m.key]: e.target.checked ? 1 : 0 }))}
                  />
                  <span>{m.label}</span>
                </label>
              ))}
            </div>

            <div className="pt-2 flex justify-end">
              <button type="submit" disabled={saving} className="btn-primary inline-flex items-center gap-2 px-6 py-2.5 rounded-lg text-sm font-medium">
                <Save className="w-4 h-4" />
                {saving ? 'Saving...' : 'Save Payment Page Settings'}
              </button>
            </div>
          </div>
        </form>
      )}

      {tab === 'transactions' && (
        <div className="space-y-6">
          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-stone-50 text-xs uppercase text-slate-600 border-b border-stone-200">
                  <tr>
                    <th className="px-4 py-3">Transaction ID</th>
                    <th className="px-4 py-3">Booking</th>
                    <th className="px-4 py-3">Provider</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-mono text-xs">{p.transaction_id}</td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{p.booking_reference}</p>
                        <p className="text-xs text-slate-500">{p.guest_name} &middot; {p.room_name}</p>
                      </td>
                      <td className="px-4 py-3 uppercase text-xs font-semibold">{p.provider}</td>
                      <td className="px-4 py-3 font-semibold">{formatCurrency(p.amount)}</td>
                      <td className="px-4 py-3"><StatusBadge status={p.status} /></td>
                      <td className="px-4 py-3 text-right">
                        {p.status === 'Completed' && (
                          <button
                            type="button"
                            onClick={() => handleRefund(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-red-200 text-red-600 text-xs hover:bg-red-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Refund
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {refunds.length > 0 && (
            <div className="bg-white border border-stone-200 rounded-xl p-5">
              <h3 className="font-semibold text-sm text-slate-900 mb-3">Processed Refunds</h3>
              <div className="space-y-2 text-xs">
                {refunds.map((r) => (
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
    </AdminLayout>
  );
}

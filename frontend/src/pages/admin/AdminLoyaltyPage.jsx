import { useEffect, useState } from 'react';
import { Coins, Tag, CalendarRange, Save, Plus, Trash2, CheckCircle2, AlertCircle } from 'lucide-react';
import { api } from '../../services/api';
import { useHotel } from '../../context/HotelContext';
import AdminLayout from '../../components/AdminLayout';

export default function AdminLoyaltyPage() {
  const { formatCurrency } = useHotel();
  const [rules, setRules] = useState(null);
  const [wallets, setWallets] = useState([]);
  const [coupons, setCoupons] = useState([]);
  const [seasons, setSeasons] = useState([]);

  const [couponForm, setCouponForm] = useState({
    code: '',
    discount_type: 'percentage',
    discount_value: 10,
    min_booking_amount: 0,
    max_uses: 100,
    expires_at: '',
  });
  const [seasonForm, setSeasonForm] = useState({
    name: '',
    room_category: 'All',
    start_date: '',
    end_date: '',
    multiplier: 1.2,
  });

  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadAll = async () => {
    try {
      const [r, w, c, s] = await Promise.all([
        api.getLoyaltyRules(),
        api.getLoyaltyWallets(),
        api.listCoupons(),
        api.listSeasonalPricing(),
      ]);
      setRules(r);
      setWallets(w);
      setCoupons(c);
      setSeasons(s);
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSaveRules = async (e) => {
    e.preventDefault();
    setNotice('');
    setError('');
    try {
      const updated = await api.updateLoyaltyRules(rules);
      setRules(updated);
      setNotice('Loyalty program rules updated successfully.');
    } catch (err) {
      setError(err.message);
    }
  };

  const handleAdjustWallet = async (wallet) => {
    const raw = window.prompt(
      `Enter credit adjustment for ${wallet.full_name} (positive to add, negative to deduct, e.g. 100 or -50):`
    );
    if (!raw) return;
    const reason = window.prompt('Reason for adjustment:', 'Promotional bonus') || 'Manual adjustment';
    setError('');
    try {
      await api.adjustLoyaltyCredits({ user_id: wallet.user_id, points: Number(raw), reason });
      setNotice(`Adjusted credits for ${wallet.full_name}.`);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleAddCoupon = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api.createCoupon(couponForm);
      setCouponForm({ code: '', discount_type: 'percentage', discount_value: 10, min_booking_amount: 0, max_uses: 100, expires_at: '' });
      setNotice('Coupon created successfully.');
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleAddSeason = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api.createSeasonalPricing(seasonForm);
      setSeasonForm({ name: '', room_category: 'All', start_date: '', end_date: '', multiplier: 1.2 });
      setNotice('Seasonal pricing rule added.');
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <AdminLayout title="Loyalty Credits, Coupons & Dynamic Pricing">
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

      <div className="space-y-8">
        {/* Loyalty Rules */}
        {rules && (
          <form onSubmit={handleSaveRules} className="bg-white border border-stone-200 rounded-xl p-6 shadow-sm space-y-4">
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Coins className="w-5 h-5 text-theme-secondary" /> Loyalty Program Configuration
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Points Earned</label>
                <input
                  type="number"
                  min={0}
                  value={rules.points_per_unit}
                  onChange={(e) => setRules((r) => ({ ...r, points_per_unit: Number(e.target.value) }))}
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Per Spend Unit</label>
                <input
                  type="number"
                  min={1}
                  value={rules.spend_unit}
                  onChange={(e) => setRules((r) => ({ ...r, spend_unit: Number(e.target.value) }))}
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">First Booking Bonus</label>
                <input
                  type="number"
                  min={0}
                  value={rules.first_booking_bonus}
                  onChange={(e) => setRules((r) => ({ ...r, first_booking_bonus: Number(e.target.value) }))}
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Repeat Guest Bonus</label>
                <input
                  type="number"
                  min={0}
                  value={rules.repeat_booking_bonus}
                  onChange={(e) => setRules((r) => ({ ...r, repeat_booking_bonus: Number(e.target.value) }))}
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Value per Point</label>
                <input
                  type="number"
                  step="0.1"
                  min={0.1}
                  value={rules.point_value_npr}
                  onChange={(e) => setRules((r) => ({ ...r, point_value_npr: Number(e.target.value) }))}
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Max Checkout Redeem (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={rules.max_redeem_percent}
                  onChange={(e) => setRules((r) => ({ ...r, max_redeem_percent: Number(e.target.value) }))}
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Expiry (Days)</label>
                <input
                  type="number"
                  min={1}
                  value={rules.expiry_days}
                  onChange={(e) => setRules((r) => ({ ...r, expiry_days: Number(e.target.value) }))}
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700 self-end pb-2">
                <input
                  type="checkbox"
                  checked={Boolean(rules.is_active)}
                  onChange={(e) => setRules((r) => ({ ...r, is_active: e.target.checked ? 1 : 0 }))}
                />
                Loyalty Active
              </label>
            </div>
            <div className="flex justify-end">
              <button type="submit" className="btn-primary inline-flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-medium">
                <Save className="w-4 h-4" /> Save Loyalty Rules
              </button>
            </div>
          </form>
        )}

        {/* Customer Wallets */}
        <div className="bg-white border border-stone-200 rounded-xl overflow-hidden shadow-sm">
          <div className="px-6 py-4 border-b border-stone-200 font-semibold text-slate-900">
            Customer Loyalty Wallets ({wallets.length})
          </div>
          {wallets.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No registered customers yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-stone-50 text-xs uppercase text-slate-600 border-b border-stone-200">
                  <tr>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">VIP Tier</th>
                    <th className="px-4 py-3">Balance</th>
                    <th className="px-4 py-3">Earned / Redeemed</th>
                    <th className="px-4 py-3 text-right">Adjust</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200">
                  {wallets.map((w) => (
                    <tr key={w.user_id}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{w.full_name}</p>
                        <p className="text-xs text-slate-500">{w.email}</p>
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold">{w.vip_tier}</td>
                      <td className="px-4 py-3 font-bold text-theme-primary">{w.balance} pts</td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        +{w.lifetime_earned} / -{w.lifetime_redeemed}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleAdjustWallet(w)}
                          className="px-3 py-1 rounded-lg border border-stone-300 text-xs font-medium hover:bg-stone-50"
                        >
                          Add / Deduct
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Coupons & Seasonal Pricing */}
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="bg-white border border-stone-200 rounded-xl p-6 shadow-sm space-y-4">
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Tag className="w-4 h-4 text-theme-primary" /> Discount Coupons
            </h2>
            <form onSubmit={handleAddCoupon} className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                placeholder="Code (e.g. FESTIVE20)"
                value={couponForm.code}
                onChange={(e) => setCouponForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                className="px-3 py-2 border border-stone-300 rounded-lg text-xs uppercase"
              />
              <select
                value={couponForm.discount_type}
                onChange={(e) => setCouponForm((f) => ({ ...f, discount_type: e.target.value }))}
                className="px-3 py-2 border border-stone-300 rounded-lg text-xs bg-white"
              >
                <option value="percentage">Percentage (%)</option>
                <option value="fixed">Fixed Amount</option>
              </select>
              <input
                type="number"
                required
                min={1}
                placeholder="Discount value"
                value={couponForm.discount_value}
                onChange={(e) => setCouponForm((f) => ({ ...f, discount_value: Number(e.target.value) }))}
                className="px-3 py-2 border border-stone-300 rounded-lg text-xs"
              />
              <input
                type="date"
                value={couponForm.expires_at}
                onChange={(e) => setCouponForm((f) => ({ ...f, expires_at: e.target.value }))}
                className="px-3 py-2 border border-stone-300 rounded-lg text-xs"
              />
              <button type="submit" className="col-span-2 btn-primary py-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1">
                <Plus className="w-3.5 h-3.5" /> Add Coupon
              </button>
            </form>
            <div className="space-y-2">
              {coupons.map((c) => (
                <div key={c.id} className="flex items-center justify-between p-3 rounded-lg bg-stone-50 border border-stone-200 text-xs">
                  <div>
                    <strong className="font-mono">{c.code}</strong> —{' '}
                    {c.discount_type === 'percentage' ? `${c.discount_value}% off` : `${formatCurrency(c.discount_value)} off`}
                    <span className="text-slate-500 ml-2">
                      ({c.used_count}/{c.max_uses} used)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      api
                        .deleteCoupon(c.id)
                        .then(() => {
                          setNotice(`Deleted coupon ${c.code}.`);
                          return loadAll();
                        })
                        .catch((err) => setError(err.message || 'Failed to delete coupon'))
                    }
                    className="text-red-600 hover:bg-red-50 p-1 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-stone-200 rounded-xl p-6 shadow-sm space-y-4">
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <CalendarRange className="w-4 h-4 text-theme-primary" /> Seasonal Pricing Rules
            </h2>
            <form onSubmit={handleAddSeason} className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                placeholder="Season name (e.g. Dashain Peak)"
                value={seasonForm.name}
                onChange={(e) => setSeasonForm((f) => ({ ...f, name: e.target.value }))}
                className="px-3 py-2 border border-stone-300 rounded-lg text-xs"
              />
              <input
                type="number"
                step="0.05"
                min={0.5}
                max={3}
                value={seasonForm.multiplier}
                onChange={(e) => setSeasonForm((f) => ({ ...f, multiplier: Number(e.target.value) }))}
                placeholder="Multiplier (1.2)"
                className="px-3 py-2 border border-stone-300 rounded-lg text-xs"
              />
              <input
                type="date"
                required
                value={seasonForm.start_date}
                onChange={(e) => setSeasonForm((f) => ({ ...f, start_date: e.target.value }))}
                className="px-3 py-2 border border-stone-300 rounded-lg text-xs"
              />
              <input
                type="date"
                required
                value={seasonForm.end_date}
                onChange={(e) => setSeasonForm((f) => ({ ...f, end_date: e.target.value }))}
                className="px-3 py-2 border border-stone-300 rounded-lg text-xs"
              />
              <button type="submit" className="col-span-2 btn-primary py-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1">
                <Plus className="w-3.5 h-3.5" /> Add Seasonal Rule
              </button>
            </form>
            <div className="space-y-2">
              {seasons.map((s) => (
                <div key={s.id} className="flex items-center justify-between p-3 rounded-lg bg-stone-50 border border-stone-200 text-xs">
                  <div>
                    <strong>{s.name}</strong> ({s.multiplier}x) &middot; {s.start_date} &rarr; {s.end_date}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      api
                        .deleteSeasonalPricing(s.id)
                        .then(() => {
                          setNotice(`Deleted seasonal rule "${s.name}".`);
                          return loadAll();
                        })
                        .catch((err) => setError(err.message || 'Failed to delete seasonal rule'))
                    }
                    className="text-red-600 hover:bg-red-50 p-1 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}

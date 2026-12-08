import { useEffect, useState } from 'react';
import { UtensilsCrossed, Package, Plus, CheckCircle2, AlertCircle } from 'lucide-react';
import { api } from '../../services/api';
import { useHotel } from '../../context/HotelContext';

export default function StaffOperationsPanel({ role, rooms = [] }) {
  const { formatCurrency } = useHotel();
  const canRestaurant = role === 'Manager' || role === 'Receptionist';
  const canInventory = role === 'Manager' || role === 'Housekeeping';
  const isManager = role === 'Manager';

  const [menu, setMenu] = useState([]);
  const [orders, setOrders] = useState([]);
  const [inventory, setInventory] = useState({ items: [], transactions: [] });
  const [orderForm, setOrderForm] = useState({ guest_name: '', room_id: '', menu_item_id: '', qty: 1 });
  const [invForm, setInvForm] = useState({ name: '', category: 'Housekeeping', quantity: 10, unit: 'pcs', min_stock: 10 });
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const promises = [];
      if (canRestaurant) {
        promises.push(api.getRestaurantMenu().then(setMenu));
        promises.push(api.getRestaurantOrders('staff').then(setOrders));
      }
      if (canInventory) {
        promises.push(api.getInventory('staff').then(setInventory));
      }
      await Promise.all(promises);
    } catch (err) {
      setError(err.message || 'Failed to load operations data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  const handleCreateOrder = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const item = menu.find((m) => String(m.id) === String(orderForm.menu_item_id));
    if (!item) {
      setError('Please select a menu item.');
      return;
    }
    try {
      await api.createRestaurantOrder(
        {
          guest_name: orderForm.guest_name.trim(),
          room_id: orderForm.room_id ? Number(orderForm.room_id) : null,
          items: [{ id: item.id, name: item.name, price: item.price, qty: Math.max(1, Number(orderForm.qty || 1)) }],
        },
        'staff'
      );
      setOrderForm({ guest_name: '', room_id: '', menu_item_id: '', qty: 1 });
      setNotice('Room service order created.');
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not place order');
    }
  };

  const handleOrderStatus = async (orderId, nextStatus) => {
    setError('');
    setNotice('');
    try {
      await api.updateRestaurantOrderStatus(orderId, nextStatus, 'staff');
      setNotice(`Order #${orderId} updated to ${nextStatus}.`);
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleAddInventory = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await api.addInventoryItem(invForm, 'staff');
      setInvForm({ name: '', category: 'Housekeeping', quantity: 10, unit: 'pcs', min_stock: 10 });
      setNotice('Supply item added.');
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleStockAdjust = async (item, type) => {
    const qty = window.prompt(`Enter ${type === 'PURCHASE' ? 'quantity added' : 'quantity used'} for ${item.name}:`);
    if (!qty) return;
    setError('');
    setNotice('');
    try {
      await api.adjustInventory(item.id, { type, quantity_change: Number(qty), notes: `${type} via Staff Portal` }, 'staff');
      setNotice(`Updated stock for ${item.name}.`);
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  if (loading) {
    return <div className="h-56 rounded-xl border border-stone-200 skeleton-shimmer" />;
  }

  return (
    <div className="space-y-6">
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

      {canRestaurant && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="bg-white border border-stone-200 rounded-xl p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <UtensilsCrossed className="w-4 h-4 text-theme-primary" /> Place Room Service Order
            </h3>
            <form onSubmit={handleCreateOrder} className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={orderForm.guest_name}
                  onChange={(e) => setOrderForm((f) => ({ ...f, guest_name: e.target.value }))}
                  placeholder="Guest Name"
                  className="px-3 py-2 border border-stone-300 rounded-lg text-xs"
                />
                <select
                  value={orderForm.room_id}
                  onChange={(e) => setOrderForm((f) => ({ ...f, room_id: e.target.value }))}
                  className="px-3 py-2 border border-stone-300 rounded-lg text-xs bg-white"
                >
                  <option value="">Dining / Walk-In</option>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>{r.room_name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <select
                  required
                  value={orderForm.menu_item_id}
                  onChange={(e) => setOrderForm((f) => ({ ...f, menu_item_id: e.target.value }))}
                  className="col-span-2 px-3 py-2 border border-stone-300 rounded-lg text-xs bg-white"
                >
                  <option value="">Select Menu Item</option>
                  {menu.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({formatCurrency(m.price)})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={orderForm.qty}
                  onChange={(e) => setOrderForm((f) => ({ ...f, qty: Number(e.target.value) }))}
                  className="px-3 py-2 border border-stone-300 rounded-lg text-xs"
                />
              </div>
              <button type="submit" className="btn-primary w-full py-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5">
                <Plus className="w-3.5 h-3.5" /> Create Order
              </button>
            </form>
          </div>

          <div className="bg-white border border-stone-200 rounded-xl p-5 shadow-sm space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Active Room Service Orders ({orders.length})</h3>
            {orders.length === 0 ? (
              <p className="text-xs text-slate-500">No room-service orders recorded yet.</p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {orders.map((o) => (
                  <div key={o.id} className="p-3 rounded-lg bg-stone-50 border border-stone-200 text-xs flex flex-wrap justify-between items-center gap-2">
                    <div>
                      <p className="font-semibold text-slate-900">
                        {o.guest_name} <span className="text-slate-500 font-normal">({o.room_name || 'Dining'})</span>
                      </p>
                      <p className="text-slate-500 mt-0.5">
                        {(o.items || []).map((i) => `${i.qty || 1}x ${i.name}`).join(', ')} &middot;{' '}
                        <strong>{formatCurrency(o.total_amount)}</strong> &middot; {o.status}
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      {o.status === 'Pending' && (
                        <button
                          type="button"
                          onClick={() => handleOrderStatus(o.id, 'Preparing')}
                          className="px-2 py-1 rounded bg-amber-600 text-white text-[11px]"
                        >
                          Prepare
                        </button>
                      )}
                      {o.status !== 'Delivered' && o.status !== 'Cancelled' && (
                        <button
                          type="button"
                          onClick={() => handleOrderStatus(o.id, 'Delivered')}
                          className="px-2 py-1 rounded bg-emerald-600 text-white text-[11px]"
                        >
                          Deliver
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {canInventory && (
        <div className="bg-white border border-stone-200 rounded-xl shadow-sm overflow-hidden">
          <div className="p-4 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Package className="w-4 h-4 text-theme-primary" /> Hotel Supplies &amp; Inventory ({inventory.items.length})
            </h3>
            <span className="text-xs text-slate-500">
              {inventory.items.filter((i) => i.quantity <= i.min_stock).length} low stock alert(s)
            </span>
          </div>

          {isManager && (
            <form onSubmit={handleAddInventory} className="p-4 bg-stone-50/70 border-b border-stone-200 grid gap-2.5 sm:grid-cols-5">
              <input
                type="text"
                required
                placeholder="New supply item..."
                value={invForm.name}
                onChange={(e) => setInvForm((f) => ({ ...f, name: e.target.value }))}
                className="sm:col-span-2 px-3 py-2 border border-stone-300 rounded-lg text-xs"
              />
              <input
                type="number"
                min={0}
                placeholder="Qty"
                value={invForm.quantity}
                onChange={(e) => setInvForm((f) => ({ ...f, quantity: Number(e.target.value) }))}
                className="px-3 py-2 border border-stone-300 rounded-lg text-xs"
              />
              <input
                type="number"
                min={1}
                placeholder="Min Stock"
                value={invForm.min_stock}
                onChange={(e) => setInvForm((f) => ({ ...f, min_stock: Number(e.target.value) }))}
                className="px-3 py-2 border border-stone-300 rounded-lg text-xs"
              />
              <button type="submit" className="btn-primary py-2 rounded-lg text-xs font-medium">
                + Add Supply
              </button>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-stone-50 text-xs uppercase text-slate-600 border-b border-stone-200">
                <tr>
                  <th className="px-4 py-3">Item</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">In Stock</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Adjust</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {inventory.items.map((item) => {
                  const low = item.quantity <= item.min_stock;
                  return (
                    <tr key={item.id}>
                      <td className="px-4 py-3 font-medium text-slate-900">{item.name}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{item.category}</td>
                      <td className="px-4 py-3 font-semibold">{item.quantity} {item.unit}</td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${low ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}`}>
                          {low ? 'Low Stock' : 'Healthy'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleStockAdjust(item, 'PURCHASE')}
                          className="px-2.5 py-1 rounded border border-emerald-200 text-emerald-700 text-xs hover:bg-emerald-50"
                        >
                          + Restock
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStockAdjust(item, 'USAGE')}
                          className="px-2.5 py-1 rounded border border-stone-300 text-slate-700 text-xs hover:bg-stone-50"
                        >
                          - Use
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

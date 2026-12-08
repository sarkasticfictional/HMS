import { useEffect, useState } from 'react';
import {
  QrCode,
  Sparkles,
  UtensilsCrossed,
  Package,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Wrench,
} from 'lucide-react';
import { api } from '../../services/api';
import { useHotel } from '../../context/HotelContext';
import AdminLayout from '../../components/AdminLayout';
import StatusBadge from '../../components/StatusBadge';

export default function AdminOperationsPage() {
  const { formatCurrency } = useHotel();
  const [tab, setTab] = useState('frontdesk');
  const [frontDesk, setFrontDesk] = useState(null);
  const [housekeeping, setHousekeeping] = useState(null);
  const [menu, setMenu] = useState([]);
  const [orders, setOrders] = useState([]);
  const [inventory, setInventory] = useState({ items: [], transactions: [] });

  const [qrRef, setQrRef] = useState('');
  const [qrResult, setQrResult] = useState(null);
  const [maintForm, setMaintForm] = useState({ room_id: '', issue: '', priority: 'Medium' });
  const [menuForm, setMenuForm] = useState({ name: '', category: 'Main Course', price: '', description: '' });
  const [invForm, setInvForm] = useState({ name: '', category: 'Housekeeping', quantity: 10, unit: 'pcs', min_stock: 10 });

  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadAll = async () => {
    try {
      const [fd, hk, m, o, inv] = await Promise.all([
        api.getFrontDesk('admin'),
        api.getHousekeeping('admin'),
        api.getRestaurantMenu(),
        api.getRestaurantOrders('admin'),
        api.getInventory('admin'),
      ]);
      setFrontDesk(fd);
      setHousekeeping(hk);
      setMenu(m);
      setOrders(o);
      setInventory(inv);
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleQrVerify = async (e) => {
    e.preventDefault();
    setError('');
    setQrResult(null);
    try {
      setQrResult(await api.verifyBookingQr(qrRef.trim(), 'admin'));
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCleanChange = async (roomId, status) => {
    try {
      await api.updateRoomCleaningStatus(roomId, status, null, 'admin');
      setNotice(`Room cleaning updated to ${status}.`);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleAddMaintenance = async (e) => {
    e.preventDefault();
    try {
      await api.createMaintenanceRequest(maintForm, 'admin');
      setMaintForm({ room_id: '', issue: '', priority: 'Medium' });
      setNotice('Maintenance request logged.');
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleAddMenu = async (e) => {
    e.preventDefault();
    try {
      await api.addMenuItem({ ...menuForm, price: Number(menuForm.price) }, 'admin');
      setMenuForm({ name: '', category: 'Main Course', price: '', description: '' });
      setNotice('Menu item added.');
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleAddInventory = async (e) => {
    e.preventDefault();
    try {
      await api.addInventoryItem(invForm, 'admin');
      setInvForm({ name: '', category: 'Housekeeping', quantity: 10, unit: 'pcs', min_stock: 10 });
      setNotice('Inventory item added.');
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleBookingStatus = async (booking, nextStatus) => {
    setError('');
    setNotice('');
    try {
      const updated = await api.updateBookingStatus(booking.id, nextStatus, 'admin');
      if (qrResult && qrResult.id === booking.id) {
        setQrResult(updated);
      }
      setNotice(`Booking ${booking.booking_reference || `#${booking.id}`} marked as ${nextStatus}.`);
      await loadAll();
    } catch (err) {
      setError(err.message || 'Failed to update booking status');
    }
  };

  const handleDeleteMenu = async (item) => {
    setError('');
    setNotice('');
    try {
      await api.deleteMenuItem(item.id, 'admin');
      setNotice(`Removed "${item.name}" from menu.`);
      await loadAll();
    } catch (err) {
      setError(err.message || 'Failed to delete menu item');
    }
  };

  const handleStockAdjust = async (item, type) => {
    const qty = window.prompt(`Enter ${type === 'PURCHASE' ? 'quantity purchased' : 'quantity used'} for ${item.name}:`);
    if (!qty) return;
    try {
      await api.adjustInventory(item.id, { type, quantity_change: Number(qty), notes: `${type} via Admin` }, 'admin');
      setNotice(`Stock updated for ${item.name}.`);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <AdminLayout title="Hotel Operations Management">
      <div className="flex flex-wrap gap-2 mb-6">
        {[
          { id: 'frontdesk', label: 'Front Desk & QR', icon: QrCode },
          { id: 'housekeeping', label: 'Housekeeping & Maintenance', icon: Sparkles },
          { id: 'restaurant', label: 'Restaurant & Room Service', icon: UtensilsCrossed },
          { id: 'inventory', label: 'Inventory', icon: Package },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setNotice('');
                setError('');
              }}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border ${
                tab === t.id ? 'btn-primary border-transparent' : 'bg-white border-stone-200 text-slate-700'
              }`}
            >
              <Icon className="w-4 h-4" /> {t.label}
            </button>
          );
        })}
      </div>

      {notice && (
        <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {tab === 'frontdesk' && frontDesk && (
        <div className="space-y-6">
          <form onSubmit={handleQrVerify} className="bg-white border border-stone-200 rounded-xl p-5 flex flex-wrap gap-3 items-center">
            <QrCode className="w-5 h-5 text-theme-primary" />
            <input
              type="text"
              value={qrRef}
              onChange={(e) => setQrRef(e.target.value)}
              placeholder="Scan / Enter Booking Reference (e.g. GH-1001)"
              className="flex-1 min-w-[220px] px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
            />
            <button type="submit" className="btn-primary px-4 py-2 rounded-lg text-sm font-medium">
              Verify QR / Reference
            </button>
            {qrResult && (
              <div className="w-full p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>{qrResult.booking_reference}</strong> — {qrResult.guest_name} | {qrResult.room_name} |{' '}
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

          <div className="grid gap-4 md:grid-cols-3">
            {[
              { title: `Today's Arrivals (${frontDesk.today})`, list: frontDesk.arrivals },
              { title: `Today's Departures (${frontDesk.today})`, list: frontDesk.departures },
              { title: 'In-House Guests', list: frontDesk.inHouse },
            ].map((col) => (
              <div key={col.title} className="bg-white border border-stone-200 rounded-xl p-5">
                <h3 className="font-semibold text-sm text-slate-900 mb-3">
                  {col.title} ({col.list.length})
                </h3>
                {col.list.length === 0 ? (
                  <p className="text-xs text-slate-500">None scheduled.</p>
                ) : (
                  <div className="space-y-2.5">
                    {col.list.map((b) => (
                      <div key={b.id} className="p-3 rounded-lg bg-stone-50 border border-stone-200 text-xs space-y-2">
                        <div className="flex justify-between items-center gap-2">
                          <strong>{b.guest_name}</strong>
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
        </div>
      )}

      {tab === 'housekeeping' && housekeeping && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-stone-200 font-semibold text-sm text-slate-900">
              Room Cleaning Status
            </div>
            <div className="divide-y divide-stone-200">
              {housekeeping.rooms.map((r) => (
                <div key={r.id} className="px-5 py-3 flex items-center justify-between gap-2 text-sm">
                  <div>
                    <p className="font-medium text-slate-900">{r.room_name}</p>
                    <p className="text-xs text-slate-500">{r.category}</p>
                  </div>
                  <select
                    value={r.cleaning_status || 'Clean'}
                    onChange={(e) => handleCleanChange(r.id, e.target.value)}
                    className="px-2.5 py-1.5 border border-stone-300 rounded-lg text-xs bg-white"
                  >
                    {['Clean', 'Dirty', 'In Progress', 'Inspected'].map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
            <h3 className="font-semibold text-sm text-slate-900 flex items-center gap-2">
              <Wrench className="w-4 h-4 text-theme-primary" /> Maintenance Requests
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
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                </select>
              </div>
              <input
                type="text"
                required
                value={maintForm.issue}
                onChange={(e) => setMaintForm((f) => ({ ...f, issue: e.target.value }))}
                placeholder="Describe maintenance issue..."
                className="w-full px-3 py-2 border border-stone-300 rounded-lg text-xs"
              />
              <button type="submit" className="btn-primary px-4 py-2 rounded-lg text-xs font-medium">
                Log Maintenance Request
              </button>
            </form>
            <div className="space-y-2">
              {housekeeping.maintenance.map((m) => (
                <div key={m.id} className="p-3 rounded-lg bg-stone-50 border border-stone-200 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{m.room_name} — {m.issue}</p>
                    <p className="text-slate-500">Priority: {m.priority} &middot; {m.status}</p>
                  </div>
                  {m.status !== 'Resolved' && (
                    <button
                      type="button"
                      onClick={() =>
                        api
                          .updateMaintenanceStatus(m.id, 'Resolved', 'admin')
                          .then(() => {
                            setNotice('Maintenance request marked Resolved.');
                            return loadAll();
                          })
                          .catch((err) => setError(err.message || 'Failed to update maintenance status'))
                      }
                      className="px-2.5 py-1 rounded bg-emerald-600 text-white"
                    >
                      Resolve
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'restaurant' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
            <h3 className="font-semibold text-sm text-slate-900">Food &amp; Beverage Menu ({menu.length})</h3>
            <form onSubmit={handleAddMenu} className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                placeholder="Dish / Drink name"
                value={menuForm.name}
                onChange={(e) => setMenuForm((f) => ({ ...f, name: e.target.value }))}
                className="px-3 py-2 border border-stone-300 rounded-lg text-xs"
              />
              <input
                type="number"
                required
                min={1}
                placeholder="Price"
                value={menuForm.price}
                onChange={(e) => setMenuForm((f) => ({ ...f, price: e.target.value }))}
                className="px-3 py-2 border border-stone-300 rounded-lg text-xs"
              />
              <button type="submit" className="col-span-2 btn-primary py-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1">
                <Plus className="w-3.5 h-3.5" /> Add Menu Item
              </button>
            </form>
            <div className="divide-y divide-stone-200">
              {menu.map((item) => (
                <div key={item.id} className="py-2.5 flex justify-between items-center gap-2 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{item.name}</p>
                    <p className="text-slate-500">{item.category}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-theme-primary">{formatCurrency(item.price)}</span>
                    <button
                      type="button"
                      onClick={() => handleDeleteMenu(item)}
                      className="p-1 rounded text-red-600 hover:bg-red-50"
                      title="Delete menu item"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
            <h3 className="font-semibold text-sm text-slate-900">Room Service Orders ({orders.length})</h3>
            {orders.length === 0 ? (
              <p className="text-xs text-slate-500">No active room-service orders.</p>
            ) : (
              orders.map((o) => (
                <div key={o.id} className="p-3 rounded-lg bg-stone-50 border border-stone-200 text-xs flex justify-between items-center">
                  <div>
                    <p className="font-semibold">{o.guest_name} ({o.room_name || 'Dining'})</p>
                    <p className="text-slate-500">{formatCurrency(o.total_amount)} &middot; {o.status}</p>
                  </div>
                  {o.status !== 'Delivered' && (
                    <button
                      type="button"
                      onClick={() =>
                        api
                          .updateRestaurantOrderStatus(o.id, 'Delivered', 'admin')
                          .then(() => {
                            setNotice('Order marked as Delivered.');
                            return loadAll();
                          })
                          .catch((err) => setError(err.message || 'Failed to update order status'))
                      }
                      className="px-2.5 py-1 rounded bg-emerald-600 text-white"
                    >
                      Mark Delivered
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'inventory' && (
        <div className="space-y-6">
          <form onSubmit={handleAddInventory} className="bg-white border border-stone-200 rounded-xl p-5 grid gap-3 sm:grid-cols-5">
            <input
              type="text"
              required
              placeholder="Supply item name"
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
              Add Supply
            </button>
          </form>

          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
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
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${low ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>
                          {low ? 'Low Stock' : 'Healthy'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-x-1.5">
                        <button
                          type="button"
                          onClick={() => handleStockAdjust(item, 'PURCHASE')}
                          className="px-2.5 py-1 rounded border border-emerald-200 text-emerald-700 text-xs hover:bg-emerald-50"
                        >
                          + Purchase
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStockAdjust(item, 'USAGE')}
                          className="px-2.5 py-1 rounded border border-stone-300 text-slate-700 text-xs hover:bg-stone-50"
                        >
                          - Usage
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
    </AdminLayout>
  );
}

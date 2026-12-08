import { useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, X, Upload, AlertCircle, CheckCircle2 } from 'lucide-react';
import { api } from '../../services/api';
import { useHotel } from '../../context/HotelContext';
import AdminLayout from '../../components/AdminLayout';
import StatusBadge from '../../components/StatusBadge';

const EMPTY_FORM = {
  room_name: '',
  category: 'Standard',
  description: '',
  price_per_night: '',
  capacity: 2,
  room_image: '/images/room-classic.jpg',
  amenities: [],
  availability_status: 'Available',
};

const ROOM_CATEGORIES = [
  'Standard',
  'Deluxe',
  'Super Deluxe',
  'Executive',
  'Suite',
  'Family',
  'Presidential Suite',
];
const ROOM_STATUSES = ['Available', 'Occupied', 'Unavailable', 'Under Maintenance', 'Out of Service'];

export default function AdminRoomsPage() {
  const { formatCurrency } = useHotel();

  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingRoomId, setEditingRoomId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [newAmenity, setNewAmenity] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const loadRooms = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getRooms();
      setRooms(data);
    } catch (err) {
      setError(err.message || 'Failed to load rooms');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRooms();
  }, []);

  const openAddModal = () => {
    setEditingRoomId(null);
    setForm(EMPTY_FORM);
    setNewAmenity('');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (room) => {
    setEditingRoomId(room.id);
    setForm({
      room_name: room.room_name,
      category: room.category || 'Standard',
      description: room.description || '',
      price_per_night: room.price_per_night,
      capacity: room.capacity,
      room_image: room.room_image || '/images/room-classic.jpg',
      amenities: Array.isArray(room.amenities) ? room.amenities : [],
      availability_status: room.availability_status || 'Available',
    });
    setNewAmenity('');
    setFormError('');
    setModalOpen(true);
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setFormError('');
    try {
      const res = await api.uploadImage(file);
      setForm((prev) => ({ ...prev, room_image: res.url }));
    } catch (err) {
      setFormError(err.message || 'Image upload failed');
    } finally {
      setUploading(false);
    }
  };

  const addAmenity = () => {
    const val = newAmenity.trim();
    if (!val) return;
    if (!form.amenities.includes(val)) {
      setForm((prev) => ({ ...prev, amenities: [...prev.amenities, val] }));
    }
    setNewAmenity('');
  };

  const removeAmenity = (item) => {
    setForm((prev) => ({
      ...prev,
      amenities: prev.amenities.filter((a) => a !== item),
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setFormError('');
    setNotice('');

    if (!form.room_name.trim()) {
      setFormError('Room name is required.');
      return;
    }
    if (Number(form.price_per_night) <= 0) {
      setFormError('Price per night must be greater than 0.');
      return;
    }
    if (Number(form.capacity) < 1) {
      setFormError('Capacity must be at least 1.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...form,
        room_name: form.room_name.trim(),
        price_per_night: Number(form.price_per_night),
        capacity: Number(form.capacity),
      };

      if (editingRoomId) {
        await api.updateRoom(editingRoomId, payload);
        setNotice(`Updated "${payload.room_name}" successfully.`);
      } else {
        await api.createRoom(payload);
        setNotice(`Added "${payload.room_name}" successfully.`);
      }

      setModalOpen(false);
      await loadRooms();
    } catch (err) {
      setFormError(err.message || 'Failed to save room');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (room) => {
    setError('');
    setNotice('');
    if (!window.confirm(`Delete "${room.room_name}"? This cannot be undone.`)) {
      return;
    }
    try {
      await api.deleteRoom(room.id);
      setNotice(`Deleted "${room.room_name}".`);
      await loadRooms();
    } catch (err) {
      setError(err.message || 'Could not delete room');
    }
  };

  const handleQuickStatusChange = async (room, status) => {
    setError('');
    setNotice('');
    try {
      await api.updateRoom(room.id, { availability_status: status });
      setNotice(`"${room.room_name}" marked as ${status}.`);
      await loadRooms();
    } catch (err) {
      setError(err.message || 'Failed to update status');
    }
  };

  return (
    <AdminLayout title="Room Management">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <p className="text-sm text-slate-600">
          Add, edit, price, and control availability for all hotel rooms. Changes update the public website immediately.
        </p>
        <button
          type="button"
          onClick={openAddModal}
          className="btn-primary inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" /> Add New Room
        </button>
      </div>

      {notice && (
        <div className="mb-5 p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="mb-5 p-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="h-64 bg-white border border-stone-200 rounded-xl animate-pulse" />
      ) : (
        <div className="bg-white border border-stone-200 rounded-xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-stone-50 text-slate-600 text-xs uppercase border-b border-stone-200">
                <tr>
                  <th className="px-5 py-3.5 font-semibold">Room</th>
                  <th className="px-5 py-3.5 font-semibold">Category</th>
                  <th className="px-5 py-3.5 font-semibold">Price / Night</th>
                  <th className="px-5 py-3.5 font-semibold">Capacity</th>
                  <th className="px-5 py-3.5 font-semibold">Status</th>
                  <th className="px-5 py-3.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {rooms.map((room) => (
                  <tr key={room.id} className="hover:bg-stone-50/60">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <img
                          src={room.room_image || '/images/room-classic.jpg'}
                          alt={room.room_name}
                          className="w-14 h-10 rounded-md object-cover border border-stone-200 shrink-0"
                          onError={(e) => {
                            e.currentTarget.src = '/images/room-classic.jpg';
                          }}
                        />
                        <div>
                          <p className="font-semibold text-slate-900">{room.room_name}</p>
                          <p className="text-xs text-slate-500 line-clamp-1 max-w-xs">
                            {room.amenities?.join(', ')}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-4 text-slate-700">{room.category}</td>
                    <td className="px-5 py-4 font-semibold text-slate-900">
                      {formatCurrency(room.price_per_night)}
                    </td>
                    <td className="px-5 py-4 text-slate-700">{room.capacity} guests</td>
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-2">
                        <select
                          aria-label={`Status for ${room.room_name}`}
                          value={room.availability_status}
                          onChange={(e) => handleQuickStatusChange(room, e.target.value)}
                          className="text-xs border border-stone-300 rounded-md px-2 py-1 bg-white text-slate-700"
                        >
                          {ROOM_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                        <StatusBadge status={room.availability_status} />
                      </div>
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(room)}
                          className="p-2 rounded-lg border border-stone-300 text-slate-700 hover:bg-stone-100"
                          title="Edit room"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(room)}
                          className="p-2 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                          title="Delete room"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Room Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto animate-modal-backdrop">
          <div className="bg-white border border-stone-200 rounded-xl shadow-xl max-w-xl w-full max-h-[90vh] overflow-y-auto animate-modal-panel">
            <div className="px-6 py-4 border-b border-stone-200 flex items-center justify-between sticky top-0 bg-white">
              <h2 className="text-lg font-semibold text-slate-900">
                {editingRoomId ? 'Edit Room' : 'Add New Room'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-stone-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
                  {formError}
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700 mb-1">Room Name</label>
                  <input
                    type="text"
                    required
                    value={form.room_name}
                    onChange={(e) => setForm((f) => ({ ...f, room_name: e.target.value }))}
                    placeholder="e.g., Deluxe Ocean Suite"
                    className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Category</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                    className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm bg-white"
                  >
                    {ROOM_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Availability Status
                  </label>
                  <select
                    value={form.availability_status}
                    onChange={(e) => setForm((f) => ({ ...f, availability_status: e.target.value }))}
                    className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm bg-white"
                  >
                    {ROOM_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Price per Night
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={form.price_per_night}
                    onChange={(e) => setForm((f) => ({ ...f, price_per_night: e.target.value }))}
                    className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Guest Capacity
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="20"
                    required
                    value={form.capacity}
                    onChange={(e) => setForm((f) => ({ ...f, capacity: e.target.value }))}
                    className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Describe the room's layout, views, and comfort features..."
                  className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Room Image</label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={form.room_image}
                    onChange={(e) => setForm((f) => ({ ...f, room_image: e.target.value }))}
                    placeholder="/images/room-classic.jpg or image URL"
                    className="flex-1 px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                  <label className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-300 text-sm font-medium text-slate-700 hover:bg-stone-50 cursor-pointer shrink-0">
                    <Upload className="w-4 h-4" />
                    {uploading ? 'Uploading...' : 'Upload File'}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Amenities</label>
                <div className="flex gap-2 mb-2">
                  <input
                    type="text"
                    value={newAmenity}
                    onChange={(e) => setNewAmenity(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addAmenity();
                      }
                    }}
                    placeholder="e.g., Free Wi-Fi, Balcony"
                    className="flex-1 px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
                  />
                  <button
                    type="button"
                    onClick={addAmenity}
                    className="px-4 py-2 rounded-lg border border-stone-300 text-sm font-medium hover:bg-stone-50"
                  >
                    Add
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {form.amenities.map((item) => (
                    <span
                      key={item}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs bg-stone-100 text-slate-700"
                    >
                      {item}
                      <button
                        type="button"
                        onClick={() => removeAmenity(item)}
                        className="text-slate-500 hover:text-red-600"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-stone-200 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-sm font-medium border border-stone-300 text-slate-700 hover:bg-stone-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="btn-primary px-5 py-2 rounded-lg text-sm font-medium"
                >
                  {saving ? 'Saving...' : editingRoomId ? 'Save Changes' : 'Create Room'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}

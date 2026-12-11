import { useEffect, useState } from 'react';
import {
  Save,
  Upload,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Palette,
  Building2,
  SlidersHorizontal,
} from 'lucide-react';
import { api } from '../../services/api';
import { useHotel } from '../../context/HotelContext';
import AdminLayout from '../../components/AdminLayout';
import { DEFAULT_PUBLIC_LOGO } from '../../components/BrandLogo';

const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'INR', 'NPR', 'JPY', 'SGD', 'AED'];

export default function AdminSettingsPage() {
  const { settings, refreshSettings } = useHotel();

  const [form, setForm] = useState({
    hotel_name: '',
    logo: '',
    description: '',
    address: '',
    phone: '',
    email: '',
    primary_color: '#1e3a5f',
    secondary_color: '#c59b49',
    background_color: '#faf9f6',
    text_color: '#1f2937',
    website_title: '',
    check_in_time: '14:00',
    check_out_time: '11:00',
    currency: 'USD',
    tax_percentage: 10,
    facilities: [],
  });

  const [newFacilityName, setNewFacilityName] = useState('');
  const [newFacilityDesc, setNewFacilityDesc] = useState('');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (settings) {
      setForm({
        hotel_name: settings.hotel_name || '',
        logo: settings.logo || '',
        description: settings.description || '',
        address: settings.address || '',
        phone: settings.phone || '',
        email: settings.email || '',
        primary_color: settings.primary_color || '#1e3a5f',
        secondary_color: settings.secondary_color || '#c59b49',
        background_color: settings.background_color || '#faf9f6',
        text_color: settings.text_color || '#1f2937',
        website_title: settings.website_title || settings.hotel_name || '',
        check_in_time: settings.check_in_time || '14:00',
        check_out_time: settings.check_out_time || '11:00',
        currency: settings.currency || 'USD',
        tax_percentage: settings.tax_percentage ?? 10,
        facilities: Array.isArray(settings.facilities)
          ? settings.facilities.map((f) =>
              typeof f === 'string' ? { name: f, description: '' } : f
            )
          : [],
      });
    }
  }, [settings]);

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    setError('');
    try {
      const res = await api.uploadImage(file);
      setForm((prev) => ({ ...prev, logo: res.url }));
    } catch (err) {
      setError(err.message || 'Logo upload failed');
    } finally {
      setUploadingLogo(false);
      e.target.value = '';
    }
  };

  const addFacility = () => {
    const name = newFacilityName.trim();
    if (!name) return;
    setForm((prev) => ({
      ...prev,
      facilities: [...prev.facilities, { name, description: newFacilityDesc.trim() }],
    }));
    setNewFacilityName('');
    setNewFacilityDesc('');
  };

  const removeFacility = (index) => {
    setForm((prev) => ({
      ...prev,
      facilities: prev.facilities.filter((_, idx) => idx !== index),
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setNotice('');
    setError('');

    if (!form.hotel_name.trim()) {
      setError('Hotel name cannot be empty.');
      return;
    }

    setSaving(true);
    try {
      await api.updateSettings({
        ...form,
        tax_percentage: Number(form.tax_percentage),
      });
      await refreshSettings();
      setNotice('Hotel settings and theme updated across the entire website!');
    } catch (err) {
      setError(err.message || 'Failed to update hotel settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminLayout title="Hotel Customization & Theme Settings">
      <form onSubmit={handleSubmit} className="space-y-6">
        {notice && (
          <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {error && (
          <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Section 1: Hotel Information */}
        <div className="bg-white border border-stone-200 rounded-xl p-6 shadow-sm space-y-5">
          <div className="flex items-center gap-2 pb-3 border-b border-stone-200">
            <Building2 className="w-5 h-5 text-theme-primary" />
            <h2 className="text-base font-semibold text-slate-900">Hotel Information</h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Hotel Name</label>
              <input
                type="text"
                required
                value={form.hotel_name}
                onChange={(e) => setForm((f) => ({ ...f, hotel_name: e.target.value }))}
                className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Website Title</label>
              <input
                type="text"
                value={form.website_title}
                onChange={(e) => setForm((f) => ({ ...f, website_title: e.target.value }))}
                placeholder="Browser tab title"
                className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Public Website Logo &amp; Browser Tab SVG
              </label>
              <p className="text-xs text-slate-500 mb-2.5">
                Used as both the public website header/footer logo and the public browser tab icon (SVG, PNG, JPG, WEBP). Admin &amp; Staff portals keep their own icons.
              </p>
              <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
                <img
                  src={form.logo?.trim() || DEFAULT_PUBLIC_LOGO}
                  alt="Public Website Logo Preview"
                  onError={(e) => {
                    if (!e.currentTarget.dataset.fallbackApplied) {
                      e.currentTarget.dataset.fallbackApplied = '1';
                      e.currentTarget.src = DEFAULT_PUBLIC_LOGO;
                    }
                  }}
                  className="w-12 h-12 rounded-lg object-contain p-1 border border-stone-200 bg-white shrink-0"
                />
                <input
                  type="text"
                  value={form.logo}
                  onChange={(e) => setForm((f) => ({ ...f, logo: e.target.value }))}
                  placeholder="Upload SVG/image or paste URL (leave blank for default hotel SVG)"
                  className="flex-1 w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
                />
                <div className="flex gap-2 shrink-0">
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-300 text-sm font-medium text-slate-700 hover:bg-stone-50 cursor-pointer">
                    <Upload className="w-4 h-4" />
                    {uploadingLogo ? 'Uploading...' : 'Upload SVG / Image'}
                    <input
                      type="file"
                      accept="image/*,.svg"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                  </label>
                  {form.logo && (
                    <button
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, logo: '' }))}
                      className="px-3 py-2 rounded-lg border border-stone-300 text-xs font-medium text-slate-600 hover:bg-stone-50"
                    >
                      Reset Default
                    </button>
                  )}
                </div>
              </div>

              {/* Synced Browser Tab + Navbar Logo Preview */}
              <div className="mt-3 flex flex-wrap items-center gap-4 p-3 rounded-lg bg-stone-50 border border-stone-200 text-xs text-slate-600">
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-t-md bg-white border border-stone-200 shadow-2xs">
                  <img
                    src={form.logo?.trim() || DEFAULT_PUBLIC_LOGO}
                    alt="Tab Icon Preview"
                    onError={(e) => {
                      if (!e.currentTarget.dataset.fallbackApplied) {
                        e.currentTarget.dataset.fallbackApplied = '1';
                        e.currentTarget.src = DEFAULT_PUBLIC_LOGO;
                      }
                    }}
                    className="w-4 h-4 rounded-xs object-contain"
                  />
                  <span className="font-medium text-slate-800 max-w-44 truncate">
                    {form.website_title || form.hotel_name || 'Grand Horizon Hotel'}
                  </span>
                </div>
                <span className="text-slate-500">
                  Synced preview: both the public browser tab icon and website logo update together on save.
                </span>
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">Hotel Description</label>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">Address</label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Phone Number</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Email Address</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Website Appearance & Theme Colors */}
        <div className="bg-white border border-stone-200 rounded-xl p-6 shadow-sm space-y-5">
          <div className="flex items-center gap-2 pb-3 border-b border-stone-200">
            <Palette className="w-5 h-5 text-theme-primary" />
            <h2 className="text-base font-semibold text-slate-900">Website Appearance &amp; Theme</h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { key: 'primary_color', label: 'Primary Accent Color' },
              { key: 'secondary_color', label: 'Secondary Accent Color' },
              { key: 'background_color', label: 'Background Color' },
              { key: 'text_color', label: 'Text Color' },
            ].map((field) => (
              <div key={field.key} className="p-3.5 rounded-lg border border-stone-200 bg-stone-50/50">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2">
                  {field.label}
                </label>
                <div className="flex items-center gap-2.5">
                  <input
                    type="color"
                    aria-label={field.label}
                    value={form[field.key]}
                    onChange={(e) => setForm((f) => ({ ...f, [field.key]: e.target.value }))}
                    className="w-10 h-10 rounded cursor-pointer border border-stone-300 bg-white p-0.5"
                  />
                  <input
                    type="text"
                    value={form[field.key]}
                    onChange={(e) => setForm((f) => ({ ...f, [field.key]: e.target.value }))}
                    className="flex-1 min-w-0 px-2.5 py-1.5 border border-stone-300 rounded-md text-xs font-mono bg-white"
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Live Theme Preview */}
          <div
            className="p-5 rounded-xl border border-stone-200"
            style={{ backgroundColor: form.background_color, color: form.text_color }}
          >
            <p className="text-xs font-semibold uppercase tracking-wider mb-1" style={{ color: form.secondary_color }}>
              Live Theme Preview
            </p>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <img
                  src={form.logo?.trim() || DEFAULT_PUBLIC_LOGO}
                  alt="Preview Logo"
                  onError={(e) => {
                    if (!e.currentTarget.dataset.fallbackApplied) {
                      e.currentTarget.dataset.fallbackApplied = '1';
                      e.currentTarget.src = DEFAULT_PUBLIC_LOGO;
                    }
                  }}
                  className="w-10 h-10 rounded-lg object-contain bg-white/95 p-0.5 border border-stone-200 shrink-0"
                />
                <div>
                  <h3 className="text-lg font-bold">{form.hotel_name || 'Your Hotel Name'}</h3>
                  <p className="text-sm opacity-80">
                    Logo, tab icon, buttons, and page colors update immediately after saving.
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <span
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-white"
                  style={{ backgroundColor: form.primary_color }}
                >
                  Primary Action
                </span>
                <span
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-white"
                  style={{ backgroundColor: form.secondary_color }}
                >
                  Secondary Badge
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Section 3: General Settings & Facilities */}
        <div className="bg-white border border-stone-200 rounded-xl p-6 shadow-sm space-y-5">
          <div className="flex items-center gap-2 pb-3 border-b border-stone-200">
            <SlidersHorizontal className="w-5 h-5 text-theme-primary" />
            <h2 className="text-base font-semibold text-slate-900">General Settings &amp; Facilities</h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Check-In Time</label>
              <input
                type="time"
                value={form.check_in_time}
                onChange={(e) => setForm((f) => ({ ...f, check_in_time: e.target.value }))}
                className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Check-Out Time</label>
              <input
                type="time"
                value={form.check_out_time}
                onChange={(e) => setForm((f) => ({ ...f, check_out_time: e.target.value }))}
                className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Currency</label>
              <select
                value={form.currency}
                onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value }))}
                className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm bg-white"
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Tax Percentage (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={form.tax_percentage}
                onChange={(e) => setForm((f) => ({ ...f, tax_percentage: e.target.value }))}
                className="w-full px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
              />
            </div>
          </div>

          {/* Facilities Editor */}
          <div className="pt-2">
            <label className="block text-sm font-medium text-slate-700 mb-2">
              Hotel Facilities &amp; Amenities
            </label>
            <div className="grid gap-2 sm:grid-cols-5 mb-3">
              <input
                type="text"
                value={newFacilityName}
                onChange={(e) => setNewFacilityName(e.target.value)}
                placeholder="Facility name (e.g. Spa)"
                className="sm:col-span-2 px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
              />
              <input
                type="text"
                value={newFacilityDesc}
                onChange={(e) => setNewFacilityDesc(e.target.value)}
                placeholder="Short description (optional)"
                className="sm:col-span-2 px-3.5 py-2 border border-stone-300 rounded-lg text-sm"
              />
              <button
                type="button"
                onClick={addFacility}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-stone-300 text-sm font-medium text-slate-700 hover:bg-stone-50"
              >
                <Plus className="w-4 h-4" /> Add
              </button>
            </div>

            <div className="space-y-2">
              {form.facilities.map((fac, idx) => (
                <div
                  key={`${fac.name}-${idx}`}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-stone-50 border border-stone-200"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900">{fac.name}</p>
                    {fac.description && <p className="text-xs text-slate-500">{fac.description}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() => removeFacility(idx)}
                    className="p-1.5 rounded text-slate-500 hover:text-red-600 hover:bg-red-50"
                    title="Remove facility"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving || uploadingLogo}
            className="btn-primary inline-flex items-center gap-2 px-6 py-3 rounded-lg text-sm font-medium"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving Settings...' : 'Save All Settings'}
          </button>
        </div>
      </form>
    </AdminLayout>
  );
}

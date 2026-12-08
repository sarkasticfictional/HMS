import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lock, User, AlertCircle, ArrowLeft, Briefcase } from 'lucide-react';
import { useStaffAuth } from '../../context/StaffAuthContext';
import { useHotel } from '../../context/HotelContext';
import BrandLogo from '../../components/BrandLogo';
import ThemeToggle from '../../components/ThemeToggle';

export default function StaffLoginPage() {
  const { staff, login } = useStaffAuth();
  const { settings } = useHotel();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (staff) {
      navigate('/staff-portal/dashboard', { replace: true });
    }
  }, [staff, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(username.trim(), password);
      navigate('/staff-portal/dashboard', { replace: true });
    } catch (err) {
      setError(err.message || 'Invalid staff credentials');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="min-h-screen relative flex flex-col justify-center items-center px-4 py-12"
      style={{ backgroundColor: 'var(--color-bg)', color: 'var(--color-text)' }}
    >
      <div className="absolute top-4 right-4">
        <ThemeToggle showLabel />
      </div>
      <div className="w-full max-w-md animate-scale-in">
        <div className="text-center mb-8">
          <div className="flex justify-center mb-3">
            <BrandLogo textClass="text-xl font-bold text-slate-900" />
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-stone-200 text-slate-700">
            <Briefcase className="w-3.5 h-3.5" /> Staff Operations Portal
          </span>
        </div>

        <form
          onSubmit={handleSubmit}
          className="bg-white border border-stone-200 rounded-xl shadow-sm p-6 sm:p-8 space-y-5"
        >
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Staff Sign In</h1>
            <p className="text-xs text-slate-500 mt-1">
              Use the username and password issued by your {settings.hotel_name} administrator.
            </p>
          </div>

          {error && (
            <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Staff Username</label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. reception1"
                className="w-full pl-9 pr-3.5 py-2.5 border border-stone-300 rounded-lg text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Password</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-9 pr-3.5 py-2.5 border border-stone-300 rounded-lg text-sm"
              />
            </div>
          </div>

          <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5 rounded-lg text-sm font-medium">
            {submitting ? 'Signing in...' : 'Sign In to Staff Portal'}
          </button>
        </form>

        <div className="mt-6 text-center">
          <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900">
            <ArrowLeft className="w-4 h-4" /> Return to Hotel Website
          </Link>
        </div>
      </div>
    </div>
  );
}

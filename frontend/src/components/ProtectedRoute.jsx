import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function ProtectedRoute({ children }) {
  const { admin, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-stone-50 text-slate-600 text-sm">
        Verifying admin session...
      </div>
    );
  }

  if (!admin) {
    return <Navigate to="/admin-portal" state={{ from: location }} replace />;
  }

  return children;
}

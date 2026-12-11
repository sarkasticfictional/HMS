import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { HotelProvider } from './context/HotelContext';
import { AuthProvider } from './context/AuthContext';
import { CustomerAuthProvider } from './context/CustomerAuthContext';
import { StaffAuthProvider } from './context/StaffAuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import ScrollToTop from './components/ScrollToTop';
import RouteFavicon from './components/RouteFavicon';

// Public & Customer Pages
import HomePage from './pages/HomePage';
import RoomsPage from './pages/RoomsPage';
import RoomDetailsPage from './pages/RoomDetailsPage';
import BookingPage from './pages/BookingPage';
import PaymentPage from './pages/PaymentPage';
import AboutPage from './pages/AboutPage';
import ContactPage from './pages/ContactPage';
import CustomerAuthPage from './pages/customer/CustomerAuthPage';
import CustomerDashboardPage from './pages/customer/CustomerDashboardPage';

// Staff Portal Pages
import StaffLoginPage from './pages/staff/StaffLoginPage';
import StaffDashboardPage from './pages/staff/StaffDashboardPage';

// Private Admin Portal Pages
import AdminLoginPage from './pages/admin/AdminLoginPage';
import AdminDashboardPage from './pages/admin/AdminDashboardPage';
import AdminBookingsPage from './pages/admin/AdminBookingsPage';
import AdminRoomsPage from './pages/admin/AdminRoomsPage';
import AdminStaffPage from './pages/admin/AdminStaffPage';
import AdminUsersPage from './pages/admin/AdminUsersPage';
import AdminPaymentsPage from './pages/admin/AdminPaymentsPage';
import AdminLoyaltyPage from './pages/admin/AdminLoyaltyPage';
import AdminOperationsPage from './pages/admin/AdminOperationsPage';
import AdminReportsPage from './pages/admin/AdminReportsPage';
import AdminSettingsPage from './pages/admin/AdminSettingsPage';
import AdminMessagesPage from './pages/admin/AdminMessagesPage';

export default function App() {
  return (
    <ThemeProvider>
      <HotelProvider>
      <AuthProvider>
        <CustomerAuthProvider>
          <StaffAuthProvider>
            <BrowserRouter>
              <ScrollToTop />
              <RouteFavicon />
              <Routes>
                {/* Public Customer Website */}
                <Route path="/" element={<HomePage />} />
                <Route path="/rooms" element={<RoomsPage />} />
                <Route path="/rooms/:id" element={<RoomDetailsPage />} />
                <Route path="/booking" element={<BookingPage />} />
                <Route path="/payment" element={<PaymentPage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/contact" element={<ContactPage />} />

                {/* Customer Authentication (Gmail OTP) & Account Dashboard */}
                <Route path="/login" element={<CustomerAuthPage initialMode="login" />} />
                <Route path="/register" element={<CustomerAuthPage initialMode="register" />} />
                <Route path="/forgot-password" element={<CustomerAuthPage initialMode="forgot" />} />
                <Route path="/account" element={<CustomerDashboardPage />} />

                {/* Staff Operations Portal */}
                <Route path="/staff-portal" element={<StaffLoginPage />} />
                <Route path="/staff-portal/dashboard" element={<StaffDashboardPage />} />

                {/* Private Hidden Admin Portal (No links on public website) */}
                <Route path="/admin-portal" element={<AdminLoginPage />} />
                <Route
                  path="/admin-portal/dashboard"
                  element={
                    <ProtectedRoute>
                      <AdminDashboardPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin-portal/bookings"
                  element={
                    <ProtectedRoute>
                      <AdminBookingsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin-portal/rooms"
                  element={
                    <ProtectedRoute>
                      <AdminRoomsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin-portal/staff"
                  element={
                    <ProtectedRoute>
                      <AdminStaffPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin-portal/users"
                  element={
                    <ProtectedRoute>
                      <AdminUsersPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin-portal/payments"
                  element={
                    <ProtectedRoute>
                      <AdminPaymentsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin-portal/loyalty"
                  element={
                    <ProtectedRoute>
                      <AdminLoyaltyPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin-portal/operations"
                  element={
                    <ProtectedRoute>
                      <AdminOperationsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin-portal/reports"
                  element={
                    <ProtectedRoute>
                      <AdminReportsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin-portal/settings"
                  element={
                    <ProtectedRoute>
                      <AdminSettingsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin-portal/messages"
                  element={
                    <ProtectedRoute>
                      <AdminMessagesPage />
                    </ProtectedRoute>
                  }
                />

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </BrowserRouter>
          </StaffAuthProvider>
        </CustomerAuthProvider>
      </AuthProvider>
    </HotelProvider>
    </ThemeProvider>
  );
}

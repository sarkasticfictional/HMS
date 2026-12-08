export const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

function getStoredToken(role) {
  if (role === 'customer') return localStorage.getItem('hms_customer_token');
  if (role === 'staff') return localStorage.getItem('hms_staff_token');
  if (role === 'admin' || role === true) return localStorage.getItem('hms_admin_token');
  return null;
}

async function request(path, options = {}) {
  const token = options.token || getStoredToken(options.auth);
  const headers = {
    ...(options.isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const response = await fetch(`${API_BASE}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.isFormData
      ? options.body
      : options.body !== undefined
        ? JSON.stringify(options.body)
        : undefined,
  });

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const message =
      (typeof data === 'object' && data?.error) ||
      `Request failed with status ${response.status}`;
    const err = new Error(message);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

export const api = {
  // Public
  getHealth: () => request('/health'),
  getSettings: () => request('/settings'),
  getRooms: (params = {}) => {
    const search = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') search.set(k, String(v));
    });
    const qs = search.toString();
    return request(`/rooms${qs ? `?${qs}` : ''}`);
  },
  getRoomById: (id) => request(`/rooms/${id}`),
  checkAvailability: (id, checkIn, checkOut, guests) => {
    const search = new URLSearchParams({ checkIn, checkOut });
    if (guests) search.set('guests', String(guests));
    return request(`/rooms/${id}/availability?${search.toString()}`);
  },
  createBooking: (payload) =>
    request('/bookings', {
      method: 'POST',
      body: payload,
      auth: localStorage.getItem('hms_customer_token') ? 'customer' : false,
    }),
  submitContact: (payload) => request('/contact', { method: 'POST', body: payload }),
  getRoomReviews: (roomId) => request(`/operations/reviews/${roomId}`),

  // Customer Auth & Dashboard
  registerCustomer: (payload) => request('/customers/register', { method: 'POST', body: payload }),
  loginCustomer: (payload) => request('/customers/login', { method: 'POST', body: payload }),
  resetCustomerPassword: (payload) => request('/customers/reset-password', { method: 'POST', body: payload }),
  getCustomerDashboard: () => request('/customers/dashboard', { auth: 'customer' }),
  updateCustomerProfile: (payload) => request('/customers/profile', { method: 'PUT', body: payload, auth: 'customer' }),
  changeCustomerPassword: (payload) => request('/customers/password', { method: 'PUT', body: payload, auth: 'customer' }),
  cancelCustomerBooking: (id) => request(`/bookings/${id}/cancel`, { method: 'POST', auth: 'customer' }),
  submitReview: (payload) => request('/operations/reviews', { method: 'POST', body: payload, auth: 'customer' }),

  // Payment Gateway
  getPaymentSettings: () => request('/payments/settings'),
  updatePaymentSettings: (payload) => request('/payments/settings', { method: 'PUT', body: payload, auth: 'admin' }),
  getPaymentBookingSummary: (bookingId) =>
    request(`/payments/booking/${bookingId}`, {
      auth: localStorage.getItem('hms_customer_token') ? 'customer' : false,
    }),
  applyCoupon: (code, amount) => request('/payments/apply-coupon', { method: 'POST', body: { code, amount } }),
  initiatePayment: (payload) =>
    request('/payments/initiate', {
      method: 'POST',
      body: payload,
      auth: localStorage.getItem('hms_customer_token') ? 'customer' : false,
    }),
  verifyPayment: (payload) => request('/payments/verify', { method: 'POST', body: payload }),
  getInvoiceUrl: (bookingId) => `${API_BASE}/payments/invoice/${bookingId}`,

  // Admin Auth
  loginAdmin: (credentials) => request('/auth/login', { method: 'POST', body: credentials }),
  getCurrentAdmin: () => request('/auth/me', { auth: 'admin' }),

  // Admin Protected
  getDashboardStats: () => request('/bookings/stats', { auth: 'admin' }),
  getAnalytics: (role = 'admin') => request('/operations/analytics', { auth: role }),
  listAdminUsers: () => request('/customers/admin/users', { auth: 'admin' }),

  getBookings: (params = {}, role = 'admin') => {
    const search = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') search.set(k, String(v));
    });
    const qs = search.toString();
    return request(`/bookings${qs ? `?${qs}` : ''}`, { auth: role });
  },
  updateBookingStatus: (id, booking_status, role = 'admin') =>
    request(`/bookings/${id}/status`, {
      method: 'PATCH',
      body: { booking_status },
      auth: role,
    }),
  deleteBooking: (id, role = 'admin') => request(`/bookings/${id}`, { method: 'DELETE', auth: role }),

  createRoom: (payload, role = 'admin') => request('/rooms', { method: 'POST', body: payload, auth: role }),
  updateRoom: (id, payload, role = 'admin') => request(`/rooms/${id}`, { method: 'PUT', body: payload, auth: role }),
  deleteRoom: (id, role = 'admin') => request(`/rooms/${id}`, { method: 'DELETE', auth: role }),

  updateSettings: (payload) => request('/settings', { method: 'PUT', body: payload, auth: 'admin' }),
  getContactMessages: () => request('/contact', { auth: 'admin' }),
  deleteContactMessage: (id) => request(`/contact/${id}`, { method: 'DELETE', auth: 'admin' }),

  uploadImage: (file, role = 'admin') => {
    const formData = new FormData();
    formData.append('image', file);
    return request('/upload', { method: 'POST', body: formData, isFormData: true, auth: role });
  },

  // Staff Management (Admin & Manager) & Staff Portal
  listStaff: (role = 'admin') => request('/staff', { auth: role }),
  createStaff: (payload, role = 'admin') => request('/staff', { method: 'POST', body: payload, auth: role }),
  updateStaff: (id, payload, role = 'admin') => request(`/staff/${id}`, { method: 'PUT', body: payload, auth: role }),
  resetStaffPassword: (id, password, role = 'admin') =>
    request(`/staff/${id}/reset-password`, { method: 'POST', body: { password }, auth: role }),
  deleteStaff: (id, role = 'admin') => request(`/staff/${id}`, { method: 'DELETE', auth: role }),
  getStaffActivity: (id, role = 'admin') => request(`/staff/${id}/activity`, { auth: role }),
  getAllStaffActivityLogs: (role = 'staff') => request('/staff/logs/all', { auth: role }),

  loginStaff: (payload) => request('/staff/login', { method: 'POST', body: payload }),
  getStaffProfile: () => request('/staff/me', { auth: 'staff' }),
  getStaffNotifications: () => request('/staff/me/notifications', { auth: 'staff' }),
  changeStaffPassword: (payload) => request('/staff/me/password', { method: 'PUT', body: payload, auth: 'staff' }),

  // Loyalty & Coupons
  getLoyaltyRules: () => request('/loyalty/rules'),
  updateLoyaltyRules: (payload) => request('/loyalty/rules', { method: 'PUT', body: payload, auth: 'admin' }),
  getLoyaltyWallets: () => request('/loyalty/wallets', { auth: 'admin' }),
  adjustLoyaltyCredits: (payload) => request('/loyalty/adjust', { method: 'POST', body: payload, auth: 'admin' }),
  listCoupons: () => request('/operations/coupons', { auth: 'admin' }),
  createCoupon: (payload) => request('/operations/coupons', { method: 'POST', body: payload, auth: 'admin' }),
  deleteCoupon: (id) => request(`/operations/coupons/${id}`, { method: 'DELETE', auth: 'admin' }),
  listSeasonalPricing: () => request('/operations/seasonal-pricing', { auth: 'admin' }),
  createSeasonalPricing: (payload) => request('/operations/seasonal-pricing', { method: 'POST', body: payload, auth: 'admin' }),
  deleteSeasonalPricing: (id) => request(`/operations/seasonal-pricing/${id}`, { method: 'DELETE', auth: 'admin' }),

  // Payments & Refunds (Admin / Accountant)
  listPayments: (role = 'admin') => request('/payments', { auth: role }),
  refundPayment: (id, reason, role = 'admin') =>
    request(`/payments/${id}/refund`, { method: 'POST', body: { reason }, auth: role }),

  // Operations (Admin / Staff)
  getFrontDesk: (role = 'admin') => request('/operations/frontdesk', { auth: role }),
  verifyBookingQr: (ref, role = 'admin') =>
    request(`/operations/frontdesk/verify-qr/${encodeURIComponent(ref)}`, { auth: role }),
  getHousekeeping: (role = 'admin') => request('/operations/housekeeping', { auth: role }),
  createHousekeepingTask: (payload, role = 'admin') =>
    request('/operations/housekeeping/tasks', { method: 'POST', body: payload, auth: role }),
  updateRoomCleaningStatus: (roomId, cleaning_status, staff_id, role = 'admin') =>
    request(`/operations/housekeeping/rooms/${roomId}`, {
      method: 'PATCH',
      body: { cleaning_status, staff_id },
      auth: role,
    }),
  createMaintenanceRequest: (payload, role = 'admin') =>
    request('/operations/maintenance', { method: 'POST', body: payload, auth: role }),
  updateMaintenanceStatus: (id, status, role = 'admin') =>
    request(`/operations/maintenance/${id}`, { method: 'PATCH', body: { status }, auth: role }),

  getRestaurantMenu: () => request('/operations/restaurant/menu'),
  addMenuItem: (payload, role = 'admin') =>
    request('/operations/restaurant/menu', { method: 'POST', body: payload, auth: role }),
  deleteMenuItem: (id, role = 'admin') =>
    request(`/operations/restaurant/menu/${id}`, { method: 'DELETE', auth: role }),
  getRestaurantOrders: (role = 'admin') => request('/operations/restaurant/orders', { auth: role }),
  createRestaurantOrder: (payload, role = 'admin') =>
    request('/operations/restaurant/orders', { method: 'POST', body: payload, auth: role }),
  updateRestaurantOrderStatus: (id, status, role = 'admin') =>
    request(`/operations/restaurant/orders/${id}`, { method: 'PATCH', body: { status }, auth: role }),

  getInventory: (role = 'admin') => request('/operations/inventory', { auth: role }),
  addInventoryItem: (payload, role = 'admin') =>
    request('/operations/inventory', { method: 'POST', body: payload, auth: role }),
  adjustInventory: (id, payload, role = 'admin') =>
    request(`/operations/inventory/${id}/adjust`, { method: 'POST', body: payload, auth: role }),

  getAuditLogs: () => request('/operations/audit-logs', { auth: 'admin' }),
  getAdminNotifications: () => request('/operations/notifications/admin', { auth: 'admin' }),
  createDatabaseBackup: () => request('/operations/backup', { method: 'POST', auth: 'admin' }),
};

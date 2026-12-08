import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../services/api';

const CustomerAuthContext = createContext({
  customer: null,
  wallet: null,
  loading: true,
  login: async () => {},
  completeSession: () => {},
  refreshDashboard: async () => {},
  logout: () => {},
});

export function CustomerAuthProvider({ children }) {
  const [customer, setCustomer] = useState(null);
  const [wallet, setWallet] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshDashboard = useCallback(async () => {
    const token = localStorage.getItem('hms_customer_token');
    if (!token) {
      setCustomer(null);
      setWallet(null);
      setLoading(false);
      return null;
    }
    try {
      const data = await api.getCustomerDashboard();
      setCustomer(data.customer);
      setWallet(data.wallet);
      return data;
    } catch {
      localStorage.removeItem('hms_customer_token');
      localStorage.removeItem('hms_customer_refresh_token');
      setCustomer(null);
      setWallet(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshDashboard();
  }, [refreshDashboard]);

  const completeSession = useCallback((res) => {
    if (res.token) localStorage.setItem('hms_customer_token', res.token);
    if (res.refreshToken) localStorage.setItem('hms_customer_refresh_token', res.refreshToken);
    if (res.customer) setCustomer(res.customer);
    refreshDashboard();
  }, [refreshDashboard]);

  const login = useCallback(
    async (email, password) => {
      const res = await api.loginCustomer({ email, password });
      completeSession(res);
      return res;
    },
    [completeSession]
  );

  const logout = useCallback(() => {
    localStorage.removeItem('hms_customer_token');
    localStorage.removeItem('hms_customer_refresh_token');
    setCustomer(null);
    setWallet(null);
  }, []);

  return (
    <CustomerAuthContext.Provider
      value={{ customer, wallet, loading, login, completeSession, refreshDashboard, logout }}
    >
      {children}
    </CustomerAuthContext.Provider>
  );
}

export function useCustomerAuth() {
  return useContext(CustomerAuthContext);
}

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../services/api';

const StaffAuthContext = createContext({
  staff: null,
  loading: true,
  login: async () => {},
  logout: () => {},
});

export function StaffAuthProvider({ children }) {
  const [staff, setStaff] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('hms_staff_token');
    if (!token) {
      setLoading(false);
      return;
    }
    api
      .getStaffProfile()
      .then((res) => setStaff(res.staff))
      .catch(() => {
        localStorage.removeItem('hms_staff_token');
        setStaff(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (username, password) => {
    const res = await api.loginStaff({ username, password });
    localStorage.setItem('hms_staff_token', res.token);
    setStaff(res.staff);
    return res.staff;
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('hms_staff_token');
    setStaff(null);
  }, []);

  return (
    <StaffAuthContext.Provider value={{ staff, loading, login, logout }}>
      {children}
    </StaffAuthContext.Provider>
  );
}

export function useStaffAuth() {
  return useContext(StaffAuthContext);
}

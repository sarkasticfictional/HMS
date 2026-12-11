import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../services/api';

const DEFAULT_SETTINGS = {
  hotel_name: 'Grand Horizon Hotel',
  logo: '',
  description: '',
  address: '',
  phone: '',
  email: '',
  primary_color: '#1e3a5f',
  secondary_color: '#c59b49',
  background_color: '#faf9f6',
  text_color: '#1f2937',
  website_title: 'Grand Horizon Hotel',
  check_in_time: '14:00',
  check_out_time: '11:00',
  currency: 'USD',
  tax_percentage: 10,
  facilities: [],
};

const HotelContext = createContext({
  settings: DEFAULT_SETTINGS,
  loading: true,
  refreshSettings: async () => {},
  formatCurrency: (amount) => `$${Number(amount || 0).toFixed(2)}`,
});

function applyThemeVariables(settings) {
  const root = document.documentElement;
  root.style.setProperty('--color-primary', settings.primary_color || '#1e3a5f');
  root.style.setProperty('--color-secondary', settings.secondary_color || '#c59b49');
  root.style.setProperty('--color-bg', settings.background_color || '#faf9f6');
  root.style.setProperty('--color-text', settings.text_color || '#1f2937');
  try {
    if (settings.logo && settings.logo.trim()) {
      localStorage.setItem('hms_public_logo', settings.logo.trim());
    } else {
      localStorage.removeItem('hms_public_logo');
    }
  } catch {
    // ignore storage restrictions
  }
}

export function HotelProvider({ children }) {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);

  const refreshSettings = useCallback(async () => {
    try {
      const data = await api.getSettings();
      setSettings(data);
      applyThemeVariables(data);
      return data;
    } catch (err) {
      console.error('Failed to load hotel settings:', err);
      applyThemeVariables(DEFAULT_SETTINGS);
      return DEFAULT_SETTINGS;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSettings();
  }, [refreshSettings]);

  const formatCurrency = useCallback(
    (amount) => {
      const num = Number(amount || 0);
      const code = settings.currency || 'USD';
      try {
        return new Intl.NumberFormat('en-US', {
          style: 'currency',
          currency: code,
          maximumFractionDigits: num % 1 === 0 ? 0 : 2,
        }).format(num);
      } catch {
        return `${code} ${num.toFixed(2)}`;
      }
    },
    [settings.currency]
  );

  return (
    <HotelContext.Provider value={{ settings, loading, refreshSettings, formatCurrency }}>
      {children}
    </HotelContext.Provider>
  );
}

export function useHotel() {
  return useContext(HotelContext);
}

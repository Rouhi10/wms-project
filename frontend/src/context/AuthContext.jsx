import { createContext, useContext, useEffect, useState } from 'react';
import apiClient, { setAccessToken } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const initAuth = async () => {
      const refreshToken = sessionStorage.getItem('wms_refresh_token');
      if (!refreshToken) {
        setLoading(false);
        return;
      }
      try {
        const refreshRes = await apiClient.post('/auth/refresh/', {
          refresh: refreshToken,
        });
        setAccessToken(refreshRes.data.access);
        const meRes = await apiClient.get('/auth/me/');
        setUser(meRes.data);
      } catch {
        sessionStorage.removeItem('wms_refresh_token');
        setAccessToken(null);
        setUser(null);
      } finally {
        setLoading(false);
      }
    };
    initAuth();
  }, []);

  const login = async (username, password) => {
    const res = await apiClient.post('/auth/login/', { username, password });
    setAccessToken(res.data.access);
    sessionStorage.setItem('wms_refresh_token', res.data.refresh);
    const meRes = await apiClient.get('/auth/me/');
    setUser(meRes.data);
  };

  const logout = () => {
    sessionStorage.removeItem('wms_refresh_token');
    setAccessToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

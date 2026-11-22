import { api } from './api.js';

export const auth = {
  getUser() {
    const raw = localStorage.getItem('blood_emergency_user');
    try {
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  setUser(user) {
    if (user) {
      localStorage.setItem('blood_emergency_user', JSON.stringify(user));
    } else {
      localStorage.removeItem('blood_emergency_user');
    }
  },

  async login(email, password) {
    const data = await api.post('/auth/login', { email, password });
    api.setToken(data.token);
    this.setUser({
      id: data.id,
      email: data.email,
      fullName: data.fullName,
      role: data.role,
      phone: data.phone,
    });
    return data;
  },

  async register(registrationData) {
    const data = await api.post('/auth/register', registrationData);
    api.setToken(data.token);
    this.setUser({
      id: data.id,
      email: data.email,
      fullName: data.fullName,
      role: data.role,
      phone: data.phone,
    });
    return data;
  },

  async fetchMe() {
    try {
      const user = await api.get('/auth/me');
      this.setUser(user);
      return user;
    } catch {
      this.logout();
      return null;
    }
  },

  logout() {
    api.setToken(null);
    this.setUser(null);
    window.location.reload();
  },
};

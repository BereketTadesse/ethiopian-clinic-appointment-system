'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import API from '../lib/api';
import { useHydrated } from '../lib/useHydrated';

const AuthContext = createContext(null);

// What the UI needs to remember about the logged-in user. An allow-list, so nothing sensitive the
// API might return ends up in localStorage (older versions stored the password hash there).
const USER_FIELDS = ['_id', 'id', 'name', 'email', 'phoneNumber', 'gender', 'birthDate', 'profilePicture', 'role', 'address', 'isActive', 'isVerified', 'createdAt'];
const toStoredUser = (user) =>
  Object.fromEntries(USER_FIELDS.filter((key) => user?.[key] !== undefined).map((key) => [key, user[key]]));

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const savedUser = localStorage.getItem('user');
    if (savedUser) {
      try {
        const stored = toStoredUser(JSON.parse(savedUser));
        localStorage.setItem('user', JSON.stringify(stored)); // drops secrets saved by older versions
        setUser(stored);
      } catch (e) {
        localStorage.removeItem('user');
      }
    }
  }, []);

  const login = async (email, password) => {
    const { data } = await API.post('/users/login', { email, password });
    if (data.accessToken) {
      localStorage.setItem('accessToken', data.accessToken);
    }
    if (data.user) {
      const stored = toStoredUser(data.user);
      localStorage.setItem('user', JSON.stringify(stored));
      setUser(stored);
    }
    return data;
  };

  const register = async (userData) => {
    const { data } = await API.post('/users/register', userData);
    return data;
  };

  const logout = async () => {
    try {
      await API.post('/users/logout');
    } catch (e) {
      console.error('Logout error', e);
    } finally {
      localStorage.removeItem('accessToken');
      localStorage.removeItem('user');
      setUser(null);
    }
  };

  const updateUserState = (updatedUser) => {
    const stored = toStoredUser(updatedUser);
    localStorage.setItem('user', JSON.stringify(stored));
    setUser(stored);
  };

  return (
    <AuthContext.Provider value={{ user, login, register, logout, updateUserState, mounted }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  const hydrated = useHydrated();
  return hydrated || !context ? context : { ...context, user: null, mounted: false };
};

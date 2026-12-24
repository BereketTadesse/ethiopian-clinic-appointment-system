'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { clinicApi } from '../lib/api';
import { useHydrated } from '../lib/useHydrated';

const ClinicContext = createContext(null);

// Shown until the clinic profile loads. Missing details stay empty rather than showing
// a made-up phone number or address to patients.
const DEFAULT_CLINIC = {
  name: 'Clinic',
  description: '',
  phoneNumber: '',
  email: '',
  website: '',
  logo: '',
  coverImage: '',
  location: {},
  workingHours: {},
  services: []
};

// The clinic's name and logo from the last visit, so they show at once instead of the defaults
const BRAND_KEY = 'clinic-brand';

export const ClinicProvider = ({ children }) => {
  const [clinic, setClinic] = useState(DEFAULT_CLINIC);
  const [loadingClinic, setLoadingClinic] = useState(true);

  const fetchClinicProfile = useCallback(async () => {
    try {
      const res = await clinicApi.get('/');
      if (res.data?.success && res.data?.data) {
        const d = res.data.data;
        const normalized = {
          _id: d._id || '',
          name: d.name || DEFAULT_CLINIC.name,
          description: d.description || DEFAULT_CLINIC.description,
          phoneNumber: d.phoneNumber || DEFAULT_CLINIC.phoneNumber,
          email: d.email || DEFAULT_CLINIC.email,
          website: d.website || DEFAULT_CLINIC.website,
          logo: d.media?.logo || '',
          coverImage: d.media?.coverImage || '',
          location: d.location || DEFAULT_CLINIC.location,
          workingHours: d.workingHours || DEFAULT_CLINIC.workingHours,
          services: Array.isArray(d.services) && d.services.length > 0 ? d.services : DEFAULT_CLINIC.services
        };
        setClinic(normalized);
        try { localStorage.setItem(BRAND_KEY, JSON.stringify({ name: normalized.name, logo: normalized.logo })); } catch { /* storage is full or blocked */ }
      }
    } catch (err) {
      console.warn('Could not load global clinic profile, using defaults:', err.message);
    } finally {
      setLoadingClinic(false);
    }
  }, []);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(BRAND_KEY));
      if (saved?.name) setClinic((current) => ({ ...current, name: saved.name, logo: saved.logo || '' }));
    } catch { /* nothing usable saved */ }
    fetchClinicProfile();
  }, [fetchClinicProfile]);

  return (
    <ClinicContext.Provider
      value={{
        clinic,
        clinicName: clinic?.name || DEFAULT_CLINIC.name,
        clinicLogo: clinic?.logo || '',
        clinicCover: clinic?.coverImage || '',
        loadingClinic,
        refreshClinic: fetchClinicProfile
      }}
    >
      {children}
    </ClinicContext.Provider>
  );
};

export const useClinic = () => {
  const context = useContext(ClinicContext);
  const hydrated = useHydrated();
  if (!context) {
    return {
      clinic: DEFAULT_CLINIC,
      clinicName: DEFAULT_CLINIC.name,
      clinicLogo: '',
      clinicCover: '',
      loadingClinic: false,
      refreshClinic: async () => {}
    };
  }
  if (!hydrated) return { ...context, clinic: DEFAULT_CLINIC, clinicName: DEFAULT_CLINIC.name, clinicLogo: '', clinicCover: '', loadingClinic: true };
  return context;
};

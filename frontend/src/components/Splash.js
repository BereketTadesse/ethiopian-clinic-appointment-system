'use client';

import { useEffect, useState } from 'react';
import { useClinic } from '@/context/ClinicContext';
import { LogoLoader } from './Logo';

const SHOW_AT_LEAST = 700; // ms since the page was opened, so the logo does not just flicker
const SHOW_AT_MOST = 2500; // never keep people waiting for a slow server
const FADE = 250;

/** Covers the page with the logo when the site is first opened, until the clinic's details are in. */
export default function Splash() {
  const { clinicName, loadingClinic } = useClinic();
  const [phase, setPhase] = useState('on'); // 'on' | 'leaving' | 'off'

  useEffect(() => {
    if (phase === 'off') return undefined;
    const delay = phase === 'leaving' ? FADE : (loadingClinic ? SHOW_AT_MOST : SHOW_AT_LEAST) - performance.now();
    const timer = setTimeout(() => setPhase(phase === 'on' ? 'leaving' : 'off'), Math.max(0, delay));
    return () => clearTimeout(timer);
  }, [phase, loadingClinic]);

  if (phase === 'off') return null;
  return (
    <div className={`splash ${phase}`} role="status">
      <LogoLoader />
      <span className="splash-name">{clinicName === 'Clinic' ? '' : clinicName}</span>
      <span className="sr-only">Loading</span>
    </div>
  );
}

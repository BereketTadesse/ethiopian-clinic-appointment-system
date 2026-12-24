'use client';

import { useClinic } from '@/context/ClinicContext';

const PETAL = 'M17 11a7 7 0 0 1 14 0v4.500L27.066 19.434a5.500 5.500 0 0 0-6.132 0L17 15.500z';

/** The standard logo: a medical cross made of four petals, after the adey abeba flower. Also in app/icon.svg. */
export function LogoMark({ size = 26, animated }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" className={animated ? 'logo-animated' : undefined}>
      {[0, 90, 180, 270].map((angle) => (
        <g key={angle} transform={`rotate(${angle} 24 24)`}><path d={PETAL} fill="currentColor" /></g>
      ))}
      <circle cx="24" cy="24" r="4" fill="var(--brand-accent)" />
    </svg>
  );
}

/** The clinic's uploaded logo, or the standard one, in a small square. */
export function LogoTile() {
  const { clinicLogo } = useClinic();
  return (
    <span className={`brand-mark ${clinicLogo ? 'has-logo' : ''}`}>
      {clinicLogo ? <img src={clinicLogo} alt="" /> : <LogoMark />}
    </span>
  );
}

/** The logo in motion, for whole-page loading. */
export function LogoLoader() {
  const { clinicLogo } = useClinic();
  return (
    <span className="logo-loader">
      {clinicLogo ? <img src={clinicLogo} alt="" /> : <LogoMark size={88} animated />}
    </span>
  );
}

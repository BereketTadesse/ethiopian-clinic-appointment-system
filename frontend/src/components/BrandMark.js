'use client';

import Link from 'next/link';
import { useClinic } from '../context/ClinicContext';
import { LogoTile } from './Logo';

/** Clinic logo (or the standard one until a logo is uploaded) with the clinic name. */
export default function BrandMark({ href = '/', sub, onClick }) {
  const { clinicName } = useClinic();
  return (
    <Link href={href} className="brand" onClick={onClick}>
      <LogoTile />
      <span style={{ minWidth: 0 }}>
        <span className="brand-name" style={{ display: 'block' }}>{clinicName}</span>
        {sub && <span className="brand-sub" style={{ display: 'block' }}>{sub}</span>}
      </span>
    </Link>
  );
}

'use client';

import { useClinic } from '../context/ClinicContext';
import BookingPreview from './BookingPreview';
import BrandMark from './BrandMark';

/** Centred two-part layout shared by sign in, registration and the password and email pages. */
export default function AuthLayout({ title, lead, wide, children }) {
  const { clinic } = useClinic();
  return (
    <div className="auth">
      <div className="auth-shell">
        <aside className="auth-side">
          <BrandMark sub="Appointments" />
          <div className="pitch">
            <h2>Your clinic visits, arranged before you leave home</h2>
            <p>Choose a doctor and an exact time, for you or your family.</p>
            <BookingPreview compact />
          </div>
          {clinic?.phoneNumber && <div className="meta">Need help? Call {clinic.phoneNumber}</div>}
        </aside>
        <main className="auth-main">
          <div className={`auth-box ${wide ? 'wide' : ''}`}>
            <h1>{title}</h1>
            {lead && <p className="lead">{lead}</p>}
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

'use client';

import Link from 'next/link';
import { useClinic } from '@/context/ClinicContext';
import { formatClinicRange } from '@/lib/time';
import BookingPreview from '@/components/BookingPreview';
import Navbar from '@/components/Navbar';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** ['Monday', …, 'Friday'] -> "Monday to Friday"; days with gaps are listed one by one. */
const describeDays = (openDays = []) => {
  const idx = DAYS.map((d, i) => (openDays.includes(d) ? i : -1)).filter((i) => i >= 0);
  if (idx.length === 0) return '';
  if (idx.length === 7) return 'Every day';
  const unbroken = idx[idx.length - 1] - idx[0] === idx.length - 1;
  return unbroken && idx.length > 2 ? `${DAYS[idx[0]]} to ${DAYS[idx[idx.length - 1]]}` : idx.map((i) => DAYS[i]).join(', ');
};

export default function HomePage() {
  const { clinicName, clinic } = useClinic();
  const { workingHours: hours, location, phoneNumber, email, services = [] } = clinic || {};
  const address = [location?.fullAddress, location?.subCity, location?.city].filter(Boolean).join(', ');

  const visit = [
    hours?.openTime && ['Opening hours', <>{describeDays(hours.openDays)}<br />{formatClinicRange(hours.openTime, hours.closeTime)}</>],
    address && ['Address', address],
    phoneNumber && ['Phone', <a href={`tel:${phoneNumber.replace(/\s/g, '')}`}>{phoneNumber}</a>]
  ].filter(Boolean);

  return (
    <div className="site">
      <Navbar />
      <main>
        <section className="hero">
          <div className="container hero-grid">
            <div>
              <h1>Book your doctor’s visit{clinic?._id ? ` at ${clinicName}` : ' online'}</h1>
              <p className="hero-lead">Pick your doctor, choose an exact time and get your queue number straight away.</p>
              <div className="hero-cta">
                <Link href="/register" className="btn btn-on-dark btn-lg">Book an appointment</Link>
                <Link href="/login" className="btn btn-outline-dark btn-lg">Sign in</Link>
              </div>
            </div>
            <BookingPreview />
          </div>
        </section>

        {visit.length > 0 && (
          <section className="visit-band">
            <dl className="container">{visit.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          </section>
        )}

        <section className="section">
          <div className="container how">
            <h2>From your phone to the doctor’s room in four steps</h2>
            <ol className="steps">
              <li><h3>Say who the visit is for</h3><p>Yourself, or someone in your family.</p></li>
              <li><h3>Choose a doctor</h3><p>Filter by specialty and see who is free.</p></li>
              <li><h3>Pick a time</h3><p>Visits are 40 minutes. You get the exact start time.</p></li>
              <li><h3>Come in and pay at reception</h3><p>Nothing is charged online.</p></li>
            </ol>
          </div>
        </section>

        <section className="section tinted">
          <div className="container feature">
            <div>
              <h2>One account for the whole family</h2>
              <p>Add your children, partner or parents once, then book for any of them. Each person keeps their own patient card and visit history, so the doctor sees the right record.</p>
              <Link href="/register" className="btn btn-primary btn-lg">Create an account</Link>
            </div>
            <div className="family-preview" role="img" aria-label="Example of a family list, each person with their own card">
              {[['AT', 'Almaz', 'You'], ['NT', 'Nahom', 'Son'], ['WA', 'Worknesh', 'Mother']].map(([i, name, rel]) => (
                <div key={name} className="person" aria-hidden="true">
                  <span className="avatar">{i}</span>
                  <div style={{ flex: 1 }}><div className="cell-main">{name}</div><div className="cell-sub">{rel}</div></div>
                  <span className="badge plain info">Own card</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {services.length > 0 && (
          <section className="section">
            <div className="container how">
              <h2>Services</h2>
              <ul className="service-list">{services.map((s) => <li key={s}>{s}</li>)}</ul>
            </div>
          </section>
        )}
      </main>

      <footer className="site-foot">
        <div className="container">
          <div><strong>{clinicName}</strong>{address && <><br />{address}</>}</div>
          <div>{phoneNumber}{email && <><br /><a href={`mailto:${email}`}>{email}</a></>}</div>
          <div><Link href="/login">Staff and patient sign in</Link></div>
        </div>
      </footer>
    </div>
  );
}

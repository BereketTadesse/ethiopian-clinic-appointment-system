import { toEthiopianTime, toInternationalTime } from '@/lib/time';

const TIMES = ['08:30', '09:10', '09:50', '10:30', '13:30', '14:10'];
const PICKED = '09:50';

/** A still picture of the booking screen, drawn in HTML so it follows the brand colours. Sample data only. */
export default function BookingPreview({ compact }) {
  return (
    <div className={`preview ${compact ? 'compact' : ''}`} role="img" aria-label="Example of the booking screen: a doctor, open times and a queue number">
      <div className="preview-main" aria-hidden="true">
        <div className="person">
          <span className="avatar">MT</span>
          <div style={{ flex: 1 }}><div className="cell-main">Dr. Meron</div><div className="cell-sub">Pediatrics</div></div>
          <span className="badge ok">6 open times</span>
        </div>
        {!compact && (
          <div className="preview-days">
            {[['Mon', 12], ['Tue', 13], ['Wed', 14], ['Thu', 15], ['Fri', 16]].map(([d, n]) => <span key={d} className={d === 'Tue' ? 'on' : ''}>{d}<strong>{n}</strong></span>)}
          </div>
        )}
        <div className="preview-times">
          {TIMES.slice(0, compact ? 3 : 6).map((t) => <span key={t} className={t === PICKED ? 'on' : ''}>{toEthiopianTime(t)}<small>{toInternationalTime(t)}</small></span>)}
        </div>
      </div>
      <div className="preview-ticket" aria-hidden="true">
        <div><small>Your queue number</small><strong>3</strong></div>
        <div className="when">Tuesday<br />{toEthiopianTime(PICKED)}<small>{toInternationalTime(PICKED)}</small></div>
      </div>
    </div>
  );
}

'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { CircleHelp } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import API from '@/lib/api';
import { guideFor, welcomeSteps } from '@/lib/guides';

const onScreen = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
const find = (selector) => selector && [...document.querySelectorAll(selector)].find(onScreen);
const MAX_WAIT = 8000; // ms for a slow page; after that the guide starts with what is there

/** The Guide button in the top bar. Opens by itself on a person's first visit to a page. */
export default function PageGuide() {
  const { user } = useAuth();
  const pathname = usePathname();
  const tab = useSearchParams()?.get('tab');
  const userId = user?._id || user?.id;
  const guide = user ? guideFor(pathname, tab, user.role) : null;
  const key = guide?.key;

  const [seen, setSeen] = useState(null); // { userId, list }; null until the server has answered
  const [running, setRunning] = useState(null); // { key, steps }
  const seenList = seen?.userId === userId ? seen?.list : null;

  // If this fails, nothing opens by itself: better no guide than the same guide every time
  useEffect(() => {
    if (!userId) return undefined;
    let current = true;
    API.get('/users/me/guides').then(({ data }) => { if (current) setSeen({ userId, list: data.data || [] }); }).catch(() => {});
    return () => { current = false; };
  }, [userId]);

  const open = (steps) => {
    const visible = steps.filter(([selector]) => !selector || find(selector));
    if (visible.length > 0) setRunning({ key, steps: visible });
  };

  // First visit: wait until the page has loaded and no other window is open
  const isNew = Boolean(key && seenList && !seenList.includes('all') && !seenList.includes(key));
  useEffect(() => {
    if (!isNew) return undefined;
    const started = Date.now();
    const timer = setInterval(() => {
      if (document.hidden || document.querySelector('.splash, dialog[open]')) return;
      const loading = !find('main h1') || find('main .loading');
      if (loading && Date.now() - started < MAX_WAIT) return;
      clearInterval(timer);
      open(seenList.length === 0 ? [...welcomeSteps(user), ...guide.steps] : guide.steps);
    }, 300);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNew, key]);

  const finish = (turnOff) => {
    const mark = turnOff ? 'all' : running.key;
    setRunning(null);
    if (!seenList?.includes(mark)) {
      setSeen({ userId, list: [...(seenList || []), mark] });
      API.post('/users/me/guides', { guide: mark }).catch(() => {}); // shown once more next time at worst
    }
  };

  if (!guide) return null;
  return (
    <>
      <button type="button" className="btn btn-quiet btn-sm" onClick={() => open(guide.steps)} title="Show the guide for this page">
        <CircleHelp size={17} aria-hidden="true" /> Guide
      </button>
      {running?.key === key && <GuideDialog steps={running.steps} canTurnOff={!seenList?.includes('all')} onFinish={finish} />}
    </>
  );
}

/** Where the lit part and the card go. Tall parts are lit from their top, so there is always room for the card. */
const place = (selector) => {
  const el = find(selector);
  if (!el) return { light: null, card: { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' } };
  const { innerWidth: vw, innerHeight: vh } = window;
  const r = el.getBoundingClientRect();
  const top = Math.max(6, r.top - 6);
  const left = Math.max(6, r.left - 6);
  const width = Math.min(vw - 6, r.right + 6) - left;
  const fullHeight = Math.min(vh - 6, r.bottom + 6) - top;
  const height = Math.min(fullHeight, vh * 0.4);
  const light = { top, left, width, height };
  const cardWidth = Math.min(360, vw - 32);
  if (left < 40 && left + width + cardWidth + 32 < vw && width < 320) return { light: { ...light, height: fullHeight }, card: { top: Math.max(16, top), left: left + width + 16 } };
  const cardLeft = Math.min(Math.max(16, left), vw - cardWidth - 16);
  const below = top + height + 14;
  return { light, card: vh - below > 240 || top < 240 ? { top: below, left: cardLeft } : { bottom: vh - top + 14, left: cardLeft } };
};

function GuideDialog({ steps, canTurnOff, onFinish }) {
  const ref = useRef(null);
  const nextRef = useRef(null);
  const [index, setIndex] = useState(0);
  const [position, setPosition] = useState(() => place(null));
  const [selector, title, text] = steps[index];
  const last = index === steps.length - 1;

  useEffect(() => {
    const el = ref.current;
    if (!el.open) el.showModal();
    return () => el.close();
  }, []);

  useEffect(() => {
    const el = find(selector);
    if (el && !el.closest('.sidebar, .topbar')) {
      // Below the fixed top bar, with space around it
      const { top, bottom } = el.getBoundingClientRect();
      if (top < 80 || bottom > window.innerHeight * 0.6) window.scrollBy(0, top - 100);
    }
    const update = () => setPosition(place(selector));
    update();
    nextRef.current?.focus();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [selector]);

  const finish = (turnOff) => { window.scrollTo(0, 0); onFinish(turnOff); };

  return (
    <dialog ref={ref} className="guide" aria-labelledby="guide-title" aria-describedby="guide-text" onCancel={(e) => { e.preventDefault(); finish(); }}>
      <div className={`guide-light ${position.light ? '' : 'none'}`} style={position.light || undefined} />
      <div className="guide-card" style={position.card}>
        <div aria-live="polite">
          {steps.length > 1 && <span className="guide-count num">{index + 1} of {steps.length}</span>}
          <h2 id="guide-title">{title}</h2>
          <p id="guide-text">{text}</p>
        </div>
        <div className="guide-foot">
          {!last && <button type="button" className="btn btn-quiet btn-sm" style={{ marginLeft: '-12px' }} onClick={() => finish()}>Skip</button>}
          {index > 0 && <button type="button" className="btn btn-secondary btn-sm" style={{ marginLeft: 'auto' }} onClick={() => setIndex(index - 1)}>Back</button>}
          <button ref={nextRef} type="button" className="btn btn-primary btn-sm" style={index > 0 ? undefined : { marginLeft: 'auto' }} onClick={() => (last ? finish() : setIndex(index + 1))}>{last ? 'Got it' : 'Next'}</button>
        </div>
        {canTurnOff && index === 0 && <div className="guide-off"><button type="button" className="link" onClick={() => finish(true)}>Don’t show guides on any page</button></div>}
      </div>
    </dialog>
  );
}

'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '../context/AuthContext';
import { HOME_BY_ROLE } from '../lib/useRequireRole';
import BrandMark from './BrandMark';


/** Header of the public landing page. Signed-in people get one link back to their own workspace. */
export default function Navbar() {
  const { user } = useAuth();
  const [isMounted, setIsMounted] = useState(false);
  useEffect(() => { setIsMounted(true); }, []);

  return (
    <header className="site-head">
      <div className="container">
        <BrandMark sub="Appointments" />
        <nav className="site-nav" aria-label="Account" suppressHydrationWarning>
          {isMounted && user ? (
            <Link href={HOME_BY_ROLE[user.role] || '/dashboard'} className="btn btn-primary">
              {user.role === 'patient' ? 'My appointments' : 'Open workspace'}
            </Link>
          ) : (
            <>
              <Link href="/login" className="btn btn-quiet">Sign in</Link>
              <Link href="/register" className="btn btn-primary">Register</Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}

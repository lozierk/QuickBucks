'use client';
// The signed-in frame for /review and /ledger: the signed-out redirect (US-04) and the
// header with the Log out button. /login, /signup and /auth/callback don't use it.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useSession } from '../providers.js';
import { getSupabase } from '../lib/client.js';

export default function AppShell({ children }) {
  const { session, user, loading, signOut } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (session) {
      setChecked(true);
      return;
    }
    // Ask the client once more before redirecting, in case a sign-in has just landed.
    getSupabase()
      .auth.getSession()
      .then(({ data }) => {
        if (data.session) setChecked(true);
        else router.replace('/login');
      });
  }, [loading, session, router]);

  async function logOut() {
    await signOut();
    router.replace('/login');
  }

  if (loading || !session || !checked) return <p className="page-loading">Loading…</p>;

  return (
    <div className="app">
      <header className="app-header">
        <div className="wordmark">QuickBucks</div>
        <nav className="app-nav">
          <Link href="/review" className={pathname === '/review' ? 'active' : ''} data-testid="nav-review">
            Review
          </Link>
          <Link href="/ledger" className={pathname === '/ledger' ? 'active' : ''} data-testid="nav-ledger">
            Ledger
          </Link>
        </nav>
        <div className="app-user">
          <span className="muted">{user && user.email}</span>
          <button type="button" className="btn" data-testid="logout-button" onClick={logOut}>
            Log out
          </button>
        </div>
      </header>
      <main className="app-main">{children}</main>
    </div>
  );
}

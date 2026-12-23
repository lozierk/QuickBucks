'use client';
// Completes Google sign-in with the browser client (L24, S9). Reachable while signed
// out: it is not wrapped in RequireSession. It waits for the session before routing,
// and shows a failure state if sign-in doesn't complete.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getSupabase } from '../../../lib/client.js';

export default function AuthCallbackPage() {
  const router = useRouter();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const sb = getSupabase();
    let done = false;
    const succeed = () => {
      if (done) return;
      done = true;
      router.replace('/review');
    };
    const fail = () => {
      if (done) return;
      done = true;
      setFailed(true);
    };

    // Google or Supabase reports a refusal in the query string or the hash.
    const search = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    if (search.get('error') || hash.get('error')) {
      fail();
      return undefined;
    }

    const { data } = sb.auth.onAuthStateChange((_event, session) => {
      if (session) succeed();
    });
    // getSession() resolves only after the client has finished exchanging the code in
    // the URL, so no session at that point means the sign-in didn't complete.
    sb.auth
      .getSession()
      .then(({ data: d }) => (d.session ? succeed() : fail()))
      .catch(fail);
    const timer = setTimeout(fail, 15000);

    return () => {
      clearTimeout(timer);
      data.subscription.unsubscribe();
    };
  }, [router]);

  return (
    <main className="auth-page">
      <div className="auth-card" data-testid="auth-callback">
        <div className="wordmark auth-wordmark">QuickBucks</div>
        {failed ? (
          <>
            <p className="form-error" role="alert" data-testid="auth-callback-failed">
              Sign-in didn&apos;t complete. Try again.
            </p>
            <Link href="/login" className="btn btn-primary btn-block" data-testid="auth-callback-login-link">
              Back to Log in
            </Link>
          </>
        ) : (
          <p className="muted">Finishing sign-in…</p>
        )}
      </div>
    </main>
  );
}

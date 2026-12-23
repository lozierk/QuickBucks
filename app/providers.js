'use client';
// Session context for every page (US-03). Hydrates from the stored Supabase session,
// stays in sync through onAuthStateChange, and exposes the sign-in methods.
// It never redirects: pages decide that, so /auth/callback stays reachable signed out (S9).

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { getSupabase } from './lib/client.js';

const SessionContext = createContext(null);

export function useSession() {
  return useContext(SessionContext);
}

export default function Providers({ children }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const sb = getSupabase();
    let alive = true;
    sb.auth.getSession().then(({ data }) => {
      if (!alive) return;
      setSession(data.session || null);
      setLoading(false);
    });
    const { data } = sb.auth.onAuthStateChange((_event, next) => {
      if (!alive) return;
      setSession(next || null);
      setLoading(false);
    });
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (email, password) => {
    const { data, error } = await getSupabase().auth.signInWithPassword({ email, password });
    if (error) throw error;
    setSession(data.session);
    return data.session;
  }, []);

  const signUp = useCallback(async (email, password) => {
    const { data, error } = await getSupabase().auth.signUp({ email, password });
    if (error) throw error;
    if (data.session) setSession(data.session);
    return data;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const { error } = await getSupabase().auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) throw error;
  }, []);

  const signOut = useCallback(async () => {
    await getSupabase().auth.signOut();
    setSession(null);
  }, []);

  const value = useMemo(
    () => ({
      session,
      user: session ? session.user : null,
      accessToken: session ? session.access_token : null,
      loading,
      signIn,
      signUp,
      signInWithGoogle,
      signOut,
    }),
    [session, loading, signIn, signUp, signInWithGoogle, signOut]
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

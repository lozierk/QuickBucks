'use client';
// No landing page (L21): / goes to /review when signed in and to /login when signed out.

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from '../providers.js';

export default function Home() {
  const { session, loading } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (!loading) router.replace(session ? '/review' : '/login');
  }, [loading, session, router]);

  return <p className="page-loading">Loading…</p>;
}

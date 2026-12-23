'use client';
// The email and password form shared by /login and /signup (US-01, US-02).

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from '../providers.js';

function loginMessage(err) {
  const code = err && err.code;
  const msg = (err && err.message) || '';
  if (code === 'invalid_credentials' || /invalid login credentials/i.test(msg)) return 'Email or password is incorrect';
  return msg || 'Something went wrong. Try again.';
}

function signupMessage(err) {
  const code = err && err.code;
  const msg = (err && err.message) || '';
  if (code === 'user_already_exists' || code === 'email_exists' || /already (registered|exists)/i.test(msg)) {
    return 'An account with this email already exists';
  }
  if (code === 'weak_password' || /at least 6 characters/i.test(msg)) return 'Password must be at least 6 characters';
  return msg || 'Something went wrong. Try again.';
}

export default function AuthForm({ mode }) {
  const isLogin = mode === 'login';
  const { session, loading, signIn, signUp, signInWithGoogle } = useSession();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Already signed in: every sign-in lands on /review.
  useEffect(() => {
    if (!loading && session) router.replace('/review');
  }, [loading, session, router]);

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (!isLogin && password.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }
    setBusy(true);
    try {
      if (isLogin) {
        await signIn(email.trim(), password);
      } else {
        const data = await signUp(email.trim(), password);
        if (!data.session) {
          // With email confirmation on, Supabase returns a user with no identities for a known email.
          const known = data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0;
          setError(known ? 'An account with this email already exists' : 'Check your email to confirm your account, then log in.');
          setBusy(false);
          return;
        }
      }
      router.replace('/review');
    } catch (err) {
      setError(isLogin ? loginMessage(err) : signupMessage(err));
      setBusy(false);
    }
  }

  async function google() {
    setError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err.message || "Sign-in didn't complete. Try again.");
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-card">
        <div className="wordmark auth-wordmark">QuickBucks</div>
        <h1>{isLogin ? 'Log in' : 'Sign up'}</h1>
        <form onSubmit={submit} noValidate>
          <label className="field">
            <span>Email</span>
            <input
              type="email"
              name="email"
              autoComplete="email"
              data-testid="email-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              type="password"
              name="password"
              autoComplete={isLogin ? 'current-password' : 'new-password'}
              data-testid="password-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          {error && (
            <p className="form-error" role="alert" data-testid="auth-error">
              {error}
            </p>
          )}
          <button
            type="submit"
            className="btn btn-primary btn-block"
            data-testid={isLogin ? 'login-button' : 'signup-button'}
            disabled={busy || !email.trim() || !password}
          >
            {isLogin ? 'Log in' : 'Sign up'}
          </button>
        </form>
        {isLogin && (
          <button type="button" className="btn btn-block" data-testid="google-signin-button" onClick={google}>
            Sign in with Google
          </button>
        )}
        <p className="auth-switch">
          {isLogin ? (
            <>
              No account yet?{' '}
              <Link href="/signup" data-testid="go-to-signup">
                Sign up
              </Link>
            </>
          ) : (
            <>
              Already have an account?{' '}
              <Link href="/login" data-testid="go-to-login">
                Log in
              </Link>
            </>
          )}
        </p>
      </div>
    </main>
  );
}

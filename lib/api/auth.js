// Verifies the Supabase access token on every API request (docs/api-contract.md, "Auth").
// The token is checked against the project's JWKS, accepting RS256 and ES256 (this
// project signs with ES256, L7). Chose `jose` because it verifies both key types from
// a remote JWKS in one call and caches the keys.

import { createRemoteJWKSet, jwtVerify } from 'jose';
import { ApiError } from './http.js';

let jwks = null;

function keySet() {
  if (!jwks) {
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!base) throw new Error('NEXT_PUBLIC_SUPABASE_URL is not set.');
    jwks = createRemoteJWKSet(new URL('/auth/v1/.well-known/jwks.json', base));
  }
  return jwks;
}

// Returns { id, email } for the signed-in user, or throws 401 not_signed_in.
export async function requireUser(request) {
  const header = request.headers.get('authorization') || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) throw notSignedIn();
  try {
    const { payload } = await jwtVerify(match[1].trim(), keySet(), {
      algorithms: ['RS256', 'ES256'],
      audience: 'authenticated',
    });
    if (!payload.sub) throw new Error('no subject');
    return { id: payload.sub, email: payload.email || '' };
  } catch {
    throw notSignedIn();
  }
}

function notSignedIn() {
  return new ApiError(401, 'not_signed_in', 'You are not signed in.');
}

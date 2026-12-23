// Small helpers every route handler uses: the error type, JSON replies, and the
// wrapper that checks the token first and turns any error into the contract's shape
// { error, message } (docs/api-contract.md, "Conventions").

import { requireUser } from './auth.js';

export class ApiError extends Error {
  constructor(status, code, message, extra = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export function json(body, status = 200) {
  return Response.json(body, { status });
}

export function errorBody(code, message, extra = null) {
  return { error: code, message, ...(extra || {}) };
}

// Wraps a handler: verifies the Bearer token (401 on every route), awaits the
// dynamic params (a promise in this Next.js version), and maps errors.
export function route(handler) {
  return async (request, context) => {
    try {
      const user = await requireUser(request);
      const params = context && context.params ? await context.params : {};
      return await handler({ request, user, params, url: new URL(request.url) });
    } catch (err) {
      if (err instanceof ApiError) return json(errorBody(err.code, err.message, err.extra), err.status);
      console.error('Unexpected API error:', err && err.message ? err.message : err);
      return json(errorBody('server_error', 'Something went wrong. Try again.'), 500);
    }
  };
}

// A handler for a method the contract refuses with 405, after the token check.
export function methodNotAllowed(message) {
  return route(async () => {
    throw new ApiError(405, 'method_not_allowed', message);
  });
}

// Turns an error raised by one of the qb_* database functions into an ApiError.
// Each function raises the contract's error code as its message; `map` gives the
// HTTP status and message for the codes this call can raise.
export function rpcError(error, map) {
  const code = String((error && error.message) || '').trim();
  if (map[code]) {
    const [status, message] = map[code];
    return new ApiError(status, code, message);
  }
  return new Error(`database function failed: ${code || 'unknown error'}`);
}

// Throws on a Supabase query error, so handlers can read `data` directly.
export function must({ data, error }, what = 'query') {
  if (error) throw new Error(`${what} failed: ${error.message}`);
  return data;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(value) {
  return typeof value === 'string' && UUID.test(value);
}

// Reads a JSON body; an empty or broken body counts as {}.
export async function readJson(request) {
  try {
    const body = await request.json();
    return body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  } catch {
    return {};
  }
}

// Single HTTP layer: auth headers, transparent token refresh, readable errors.
import { config } from '../config/config.js';
import { getSession, setSession, clearSession, isTokenExpired } from './session.js';
import { eventBus } from './eventBus.js';

export class ApiError extends Error {
  constructor(status, message, detail = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

/** Turn FastAPI error bodies (string, object or 422 list) into one readable sentence. */
function errorMessage(status, body) {
  const detail = body?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    return detail
      .map((err) => {
        const field = Array.isArray(err.loc) ? err.loc.filter((part) => part !== 'body').join('.') : '';
        return field ? `${field}: ${err.msg}` : err.msg;
      })
      .join('; ');
  }
  if (detail && typeof detail === 'object' && detail.message) return detail.message;
  if (status >= 500) return 'The server had a problem. Please try again in a moment.';
  return `Request failed (${status})`;
}

async function parseBody(response) {
  if (response.status === 204) return null;
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function send(url, { method = 'GET', body, form, token } = {}) {
  const headers = {};
  let payload;
  if (form) {
    payload = form; // the browser sets the multipart boundary itself
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(url, { method, headers, body: payload });
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check your connection and try again.');
  }
  const data = await parseBody(response);
  if (!response.ok) throw new ApiError(response.status, errorMessage(response.status, data), data?.detail);
  return data;
}

// ------------------------------------------------------------------ tokens

let refreshInFlight = null;

/** Exchange the refresh token for new tokens. Concurrent callers share one request. */
function refreshTokens() {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const session = getSession();
      if (!session || isTokenExpired(session.refreshToken)) throw new ApiError(401, 'Session expired');
      const data = await send(`${config.API.auth}/refresh`, {
        method: 'POST',
        body: { refresh_token: session.refreshToken },
      });
      // Admin rights can be revoked while logged in: such a session ends here.
      if (!data.user.is_admin) throw new ApiError(403, 'Admin access was revoked');
      setSession({
        ...session,
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        user: { ...session.user, email: data.user.email, isAdmin: data.user.is_admin },
      });
      return data.access_token;
    })().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

function sessionExpired() {
  const wasLoggedIn = getSession() !== null;
  clearSession();
  if (wasLoggedIn) eventBus.emit('auth:expired');
  return new ApiError(401, 'Your session has expired. Please sign in again.');
}

async function validAccessToken() {
  const session = getSession();
  if (!session) throw sessionExpired();
  // Refresh slightly early so a request never races the expiry.
  if (!isTokenExpired(session.accessToken, 30)) return session.accessToken;
  try {
    return await refreshTokens();
  } catch {
    throw sessionExpired();
  }
}

/**
 * Call an API router.
 *   service: key of config.API ('products', 'orders', ...)
 *   auth:    send the access token (refreshing it when needed)
 */
export async function api(service, path, { method = 'GET', body, form, auth = false } = {}) {
  const url = `${config.API[service]}${path}`;
  if (!auth) return send(url, { method, body, form });

  const token = await validAccessToken();
  try {
    return await send(url, { method, body, form, token });
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    // Rejected anyway (clock skew, rotated secret...): refresh once and retry.
    let fresh;
    try {
      fresh = await refreshTokens();
    } catch {
      throw sessionExpired();
    }
    try {
      return await send(url, { method, body, form, token: fresh });
    } catch (retryError) {
      if (retryError instanceof ApiError && retryError.status === 401) throw sessionExpired();
      throw retryError;
    }
  }
}

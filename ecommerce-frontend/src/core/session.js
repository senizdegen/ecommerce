// The logged-in session: tokens + basic user info, persisted in localStorage.
import { eventBus } from './eventBus.js';

const SESSION_KEY = 'session';
// Older builds stored the session under this key without refresh support.
const LEGACY_KEY = 'auth_user';

function decodeJwt(token) {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(payload));
  } catch {
    return null;
  }
}

/** True if the JWT is missing, malformed or expires within `skewSeconds`. */
export function isTokenExpired(token, skewSeconds = 0) {
  const exp = token ? decodeJwt(token)?.exp : null;
  return !exp || exp * 1000 <= Date.now() + skewSeconds * 1000;
}

export function getSession() {
  localStorage.removeItem(LEGACY_KEY);
  try {
    const session = JSON.parse(localStorage.getItem(SESSION_KEY));
    return session?.accessToken && session?.refreshToken ? session : null;
  } catch {
    return null;
  }
}

export function setSession(session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  eventBus.emit('auth:changed', session.user);
}

/** Merge new fields into the stored user without touching the tokens. */
export function updateSessionUser(fields) {
  const session = getSession();
  if (session) setSession({ ...session, user: { ...session.user, ...fields } });
}

export function clearSession() {
  const hadSession = localStorage.getItem(SESSION_KEY) !== null;
  localStorage.removeItem(SESSION_KEY);
  if (hadSession) eventBus.emit('auth:changed', null);
}

/** Logged in = we hold a refresh token that can still produce access tokens. */
export function isLoggedIn() {
  const session = getSession();
  return session !== null && !isTokenExpired(session.refreshToken);
}

export function getUser() {
  return isLoggedIn() ? getSession().user : null;
}

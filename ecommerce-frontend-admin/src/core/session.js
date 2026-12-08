// The admin session: tokens + basic user info, persisted in localStorage.
import { eventBus } from './eventBus.js';

const SESSION_KEY = 'admin_session';
// Older builds stored a session without refresh support under this key.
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
    return session?.accessToken && session?.refreshToken && session?.user?.isAdmin ? session : null;
  } catch {
    return null;
  }
}

export function setSession(session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  eventBus.emit('auth:changed', session.user);
}

export function clearSession() {
  const hadSession = localStorage.getItem(SESSION_KEY) !== null;
  localStorage.removeItem(SESSION_KEY);
  if (hadSession) eventBus.emit('auth:changed', null);
}

/** Logged in = an admin session whose refresh token can still produce access tokens. */
export function isLoggedIn() {
  const session = getSession();
  return session !== null && !isTokenExpired(session.refreshToken);
}

export function getUser() {
  return isLoggedIn() ? getSession().user : null;
}

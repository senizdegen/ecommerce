import { api, ApiError } from '../core/api.js';
import { setSession, clearSession, getSession } from '../core/session.js';

/** Sign in; only admin accounts may use this panel. */
export async function login(email, password) {
  const data = await api('auth', '/login', { method: 'POST', body: { email, password } });
  if (!data.user.is_admin) throw new ApiError(403, 'This account does not have admin access.');

  setSession({
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    user: { uid: data.user.uid, email: data.user.email, isAdmin: true, firstName: '', lastName: '' },
  });

  // Names live in the users service; the panel works without them.
  try {
    const profile = await api('users', '/me', { auth: true });
    const session = getSession();
    if (session) {
      setSession({ ...session, user: { ...session.user, firstName: profile.first_name, lastName: profile.last_name } });
    }
  } catch {
    /* keep the session; the sidebar falls back to the email */
  }
}

export function logout() {
  clearSession();
}

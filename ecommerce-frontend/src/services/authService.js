import { api } from '../core/api.js';
import { clearSession, getSession, setSession, updateSessionUser } from '../core/session.js';

function sessionFrom(data) {
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    user: {
      uid: data.user.uid,
      email: data.user.email,
      isAdmin: data.user.is_admin,
      firstName: '',
      lastName: '',
    },
  };
}

/** Load first/last name from the users service into the session (best effort). */
export async function loadProfile() {
  try {
    const profile = await api('users', '/me', { auth: true });
    updateSessionUser({ firstName: profile.first_name, lastName: profile.last_name });
  } catch {
    // The profile is created asynchronously after signup; the names are optional UI sugar.
  }
}

export async function login(email, password) {
  const data = await api('auth', '/login', { method: 'POST', body: { email, password } });
  setSession(sessionFrom(data));
  await loadProfile();
  return getSession().user;
}

export async function register({ firstName, lastName, email, password }) {
  await api('auth', '/signup', {
    method: 'POST',
    body: { first_name: firstName, last_name: lastName, email, password },
  });
  const user = await login(email, password);
  if (!user.firstName) updateSessionUser({ firstName, lastName });
  return getSession().user;
}

export function logout() {
  clearSession();
}

export async function changePassword(currentPassword, newPassword) {
  await api('auth', '/me/password', {
    method: 'POST',
    auth: true,
    body: { current_password: currentPassword, new_password: newPassword },
  });
}

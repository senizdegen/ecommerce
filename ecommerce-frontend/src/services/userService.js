import { api } from '../core/api.js';
import { updateSessionUser } from '../core/session.js';

function normalize(profile) {
  return {
    uid: profile.uid,
    email: profile.email,
    firstName: profile.first_name,
    lastName: profile.last_name,
    createdAt: profile.created_at,
  };
}

export async function getMyProfile() {
  return normalize(await api('users', '/me', { auth: true }));
}

export async function updateMyProfile({ firstName, lastName }) {
  const profile = normalize(
    await api('users', '/me', {
      method: 'PATCH',
      auth: true,
      body: { first_name: firstName, last_name: lastName },
    }),
  );
  updateSessionUser({ firstName: profile.firstName, lastName: profile.lastName });
  return profile;
}

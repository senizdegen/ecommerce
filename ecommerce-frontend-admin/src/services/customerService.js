import { api, ApiError } from '../core/api.js';

function normalize(c) {
  return {
    id: c.uid,
    firstName: c.first_name ?? '',
    lastName: c.last_name ?? '',
    email: c.email,
    isAdmin: Boolean(c.is_admin),
    isVerified: Boolean(c.is_verified),
    createdAt: c.created_at ?? null,
  };
}

export function fullName(customer) {
  return `${customer.firstName} ${customer.lastName}`.trim() || customer.email;
}

export async function findAllCustomers() {
  return (await api('users', '/', { auth: true })).map(normalize);
}

/** Returns null when the customer does not exist. */
export async function findCustomerById(id) {
  try {
    return normalize(await api('users', `/${encodeURIComponent(id)}`, { auth: true }));
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 422)) return null;
    throw error;
  }
}

/**
 * Update a customer. Names are owned by the users service, email and admin
 * rights by the auth service (which then syncs the users service by event).
 */
export async function updateCustomer(customer, { firstName, lastName, email, isAdmin }) {
  const id = encodeURIComponent(customer.id);
  const updated = { ...customer };

  const account = {};
  if (email !== customer.email) account.email = email;
  if (isAdmin !== customer.isAdmin) account.is_admin = isAdmin;
  if (Object.keys(account).length > 0) {
    const data = await api('auth', `/users/${id}`, { method: 'PATCH', body: account, auth: true });
    updated.email = data.email;
    updated.isAdmin = data.is_admin;
  }

  if (firstName !== customer.firstName || lastName !== customer.lastName) {
    const data = await api('users', `/${id}`, {
      method: 'PATCH',
      body: { first_name: firstName, last_name: lastName },
      auth: true,
    });
    updated.firstName = data.first_name;
    updated.lastName = data.last_name;
  }
  return updated;
}

export async function deleteCustomer(id) {
  await api('auth', `/users/${encodeURIComponent(id)}`, { method: 'DELETE', auth: true });
}

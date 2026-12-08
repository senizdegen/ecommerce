import { api, ApiError } from '../core/api.js';

/** Status changes the backend accepts (mirrors orders/src/models.py TRANSITIONS). */
export const TRANSITIONS = {
  PENDING: ['PAID', 'CANCELLED'],
  PAID: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
};
export const STATUSES = Object.keys(TRANSITIONS);

function normalizeOrder({ order, items }) {
  return {
    id: order.uid,
    userUid: order.user_uid,
    status: order.status,
    totalAmount: Number(order.total_amount),
    createdAt: order.created_at,
    updatedAt: order.updated_at,
    items: items.map((item) => ({
      uid: item.uid,
      productUid: item.product_uid,
      name: item.product_name,
      quantity: item.quantity,
      priceSnapshot: Number(item.price_snapshot),
    })),
  };
}

/** All orders, newest first. */
export async function getAllOrders() {
  const data = await api('orders', '/admin', { auth: true });
  return data.map(normalizeOrder).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

/** Returns null when the order does not exist. */
export async function getOrder(id) {
  try {
    return normalizeOrder(await api('orders', `/admin/${encodeURIComponent(id)}`, { auth: true }));
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 422)) return null;
    throw error;
  }
}

export async function updateOrderStatus(id, status) {
  const data = await api('orders', `/admin/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: { status },
    auth: true,
  });
  return normalizeOrder(data);
}

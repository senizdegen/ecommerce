import { api, ApiError } from '../core/api.js';
import { loadCart } from './cartService.js';

function normalize(entry) {
  const { order, items } = entry;
  return {
    uid: order.uid,
    status: order.status,
    totalAmount: Number(order.total_amount),
    createdAt: order.created_at,
    updatedAt: order.updated_at,
    items: items.map((item) => ({
      uid: item.uid,
      productUid: item.product_uid,
      name: item.product_name || 'Product',
      quantity: item.quantity,
      priceSnapshot: Number(item.price_snapshot),
    })),
  };
}

export async function checkout() {
  try {
    return normalize(await api('orders', '/checkout', { method: 'POST', auth: true }));
  } finally {
    // The server empties the cart on success; on failure stock may have changed.
    await loadCart().catch(() => {});
  }
}

export async function getOrders() {
  return (await api('orders', '/', { auth: true })).map(normalize);
}

/** Returns null when the order does not exist or belongs to someone else. */
export async function getOrder(uid) {
  try {
    return normalize(await api('orders', `/${encodeURIComponent(uid)}`, { auth: true }));
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 422)) return null;
    throw error;
  }
}

export async function cancelOrder(uid) {
  return normalize(await api('orders', `/${uid}/cancel`, { method: 'POST', auth: true }));
}

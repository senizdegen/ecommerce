// Server-side cart with a local snapshot for instant badge/total rendering.
import { api } from '../core/api.js';
import { eventBus } from '../core/eventBus.js';
import { isLoggedIn } from '../core/session.js';
import { getByIds } from './productService.js';

let items = [];

function publish() {
  eventBus.emit('cart:updated', items);
}

/** Reload the cart and enrich lines with current product data from the feed. */
export async function loadCart() {
  if (!isLoggedIn()) {
    items = [];
    publish();
    return items;
  }
  const data = await api('cart', '/me', { auth: true });
  const products = await getByIds(data.items.map((line) => line.product_uid));
  const byId = new Map(products.map((p) => [p.id, p]));

  items = data.items.map((line) => {
    const product = byId.get(line.product_uid);
    return {
      itemUid: line.uid,
      productId: line.product_uid,
      qty: line.quantity,
      name: product?.name ?? 'Unavailable product',
      price: product?.price ?? 0,
      image: product?.image ?? null,
      availableQuantity: product?.availableQuantity ?? 0,
      available: Boolean(product),
    };
  });
  publish();
  return items;
}

export function getItems() {
  return items;
}

export function getCount() {
  return items.reduce((sum, item) => sum + item.qty, 0);
}

export function getSubtotal() {
  return items.reduce((sum, item) => sum + item.price * item.qty, 0);
}

export async function addToCart(productId, qty = 1) {
  await api('cart', '/items', { method: 'POST', auth: true, body: { product_uid: productId, quantity: qty } });
  return loadCart();
}

export async function updateQty(itemUid, qty) {
  if (qty <= 0) return removeItem(itemUid);
  await api('cart', `/items/${itemUid}`, { method: 'PATCH', auth: true, body: { quantity: qty } });
  return loadCart();
}

export async function removeItem(itemUid) {
  await api('cart', `/items/${itemUid}`, { method: 'DELETE', auth: true });
  return loadCart();
}

export async function clearCart() {
  await api('cart', '/me', { method: 'DELETE', auth: true });
  items = [];
  publish();
}

// Forget the cart when the user logs out or the session expires.
eventBus.on('auth:changed', (user) => {
  if (!user) {
    items = [];
    publish();
  }
});

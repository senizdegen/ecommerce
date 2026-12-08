// Wishlist kept in the browser, separately for each signed-in user.
import { eventBus } from '../core/eventBus.js';
import { getUser } from '../core/session.js';

function storageKey() {
  const user = getUser();
  return user ? `wishlist:${user.uid}` : null;
}

export function getWishlist() {
  const key = storageKey();
  if (!key) return [];
  try {
    const list = JSON.parse(localStorage.getItem(key));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function save(list) {
  const key = storageKey();
  if (!key) return;
  localStorage.setItem(key, JSON.stringify(list));
  eventBus.emit('wishlist:updated', list);
}

export function isInWishlist(productId) {
  return getWishlist().some((item) => item.productId === String(productId));
}

export function removeFromWishlist(productId) {
  save(getWishlist().filter((item) => item.productId !== String(productId)));
}

export function clearWishlist() {
  save([]);
}

/** Returns true if the product is now in the wishlist. */
export function toggleWishlist(product) {
  if (isInWishlist(product.id)) {
    removeFromWishlist(product.id);
    return false;
  }
  save([
    ...getWishlist(),
    {
      productId: String(product.id),
      name: product.name,
      price: product.price,
      image: product.image || null,
      categoryName: product.categoryName || null,
    },
  ]);
  return true;
}

export function getCount() {
  return getWishlist().length;
}

// Logging in/out switches to another user's list: let badges re-render.
eventBus.on('auth:changed', () => eventBus.emit('wishlist:updated', getWishlist()));

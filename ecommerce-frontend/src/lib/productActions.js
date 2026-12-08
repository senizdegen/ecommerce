// "Add to cart" / "wishlist" behaviour shared by the product grid, home page and detail page.
import { isLoggedIn } from '../core/session.js';
import { navigate, currentPath } from '../core/router.js';
import { addToCart } from '../services/cartService.js';
import { toggleWishlist } from '../services/wishlistService.js';
import { showToast } from '../components/toast.js';

function requireLogin(message) {
  if (isLoggedIn()) return true;
  showToast(message, 'info');
  navigate(`/login?redirect=${encodeURIComponent(currentPath())}`);
  return false;
}

/** Adds the product, showing progress on `button` (optional). */
export async function addProductToCart(product, qty = 1, button = null) {
  if (!requireLogin('Please sign in to add items to your cart')) return false;
  if (!product.inStock) {
    showToast('This product is out of stock', 'error');
    return false;
  }

  const originalHTML = button?.innerHTML;
  if (button) {
    button.disabled = true;
    button.textContent = 'Adding…';
  }
  try {
    await addToCart(product.id, qty);
    showToast(`${product.name} added to cart`, 'success');
    return true;
  } catch (error) {
    showToast(error.message, 'error');
    return false;
  } finally {
    if (button) {
      button.disabled = false;
      button.innerHTML = originalHTML;
    }
  }
}

/** Toggles the wishlist; returns the new state, or null if the user must sign in first. */
export function toggleProductWishlist(product) {
  if (!requireLogin('Please sign in to save items to your wishlist')) return null;
  const added = toggleWishlist(product);
  showToast(added ? `${product.name} saved to wishlist` : 'Removed from wishlist', added ? 'success' : 'info');
  return added;
}

/**
 * Wire click handling for a container of productCard()s. `findProduct(id)` returns the product.
 * Uses one delegated listener, so re-rendering the grid never stacks handlers.
 */
export function bindProductGrid(container, findProduct) {
  container.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action]');
    if (!button || !container.contains(button)) return;
    const product = findProduct(button.dataset.productId);
    if (!product) return;
    event.preventDefault();

    if (button.dataset.action === 'add-to-cart') {
      await addProductToCart(product, 1, button);
    } else if (button.dataset.action === 'toggle-wishlist') {
      const added = toggleProductWishlist(product);
      if (added === null) return;
      button.querySelector('svg')?.setAttribute('fill', added ? 'currentColor' : 'none');
      button.classList.toggle('text-red-500', added);
      button.classList.toggle('text-gray-300', !added);
      button.setAttribute('aria-label', added ? 'Remove from wishlist' : 'Add to wishlist');
    }
  });
}

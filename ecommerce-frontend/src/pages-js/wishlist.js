import { getWishlist, removeFromWishlist, clearWishlist } from '../services/wishlistService.js';
import { getByIds } from '../services/productService.js';
import { addProductToCart } from '../lib/productActions.js';
import { showToast } from '../components/toast.js';
import { escapeHtml, formatPrice } from '../lib/format.js';

export const template = `
  <div class="min-h-screen bg-gray-50">
    <div class="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div class="mb-8">
        <h1 class="text-2xl sm:text-3xl font-bold text-gray-900">My Wishlist</h1>
        <p id="wishlist-subtitle" class="text-gray-400 text-sm mt-1"></p>
      </div>
      <div id="wishlist-content">
        <div class="py-24 text-center text-sm text-gray-400">Loading…</div>
      </div>
    </div>
  </div>
`;

const EMPTY_HTML = `
  <div class="flex flex-col items-center justify-center py-24 text-center">
    <div class="w-24 h-24 rounded-full bg-red-50 flex items-center justify-center mb-6">
      <svg class="w-12 h-12 text-red-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"/>
      </svg>
    </div>
    <h2 class="text-xl font-semibold text-gray-700 mb-2">Your wishlist is empty</h2>
    <p class="text-gray-400 text-sm mb-8 max-w-xs">Tap the heart icon on any product to save it here for later.</p>
    <a href="#/products"
       class="inline-flex items-center gap-2 text-white font-semibold px-8 py-3.5 rounded-xl transition-all duration-200 hover:-translate-y-0.5"
       style="background:linear-gradient(135deg,#ef4444,#dc2626);box-shadow:0 6px 24px rgba(239,68,68,0.35);">
      Start Shopping
    </a>
  </div>
`;

function card(product) {
  const id = escapeHtml(product.id);
  const name = escapeHtml(product.name);
  return `
    <div class="group bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden hover:shadow-md transition-shadow duration-200">
      <div class="relative bg-gray-50 overflow-hidden" style="aspect-ratio:1/1;">
        <a href="#/product/${id}" class="block w-full h-full">
          ${product.image
            ? `<img src="${escapeHtml(product.image)}" alt="${name}" class="w-full h-full object-contain p-6 transition-transform duration-500 group-hover:scale-105"/>`
            : '<div class="w-full h-full"></div>'}
        </a>
        <button data-action="remove" data-product-id="${id}"
          class="absolute top-3 right-3 w-8 h-8 rounded-full bg-white border border-gray-100 shadow flex items-center justify-center text-gray-400 hover:text-red-500 hover:border-red-200 transition-all duration-200 sm:opacity-0 sm:group-hover:opacity-100"
          aria-label="Remove from wishlist" title="Remove">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" pointer-events="none">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
          </svg>
        </button>
      </div>
      <div class="p-4 space-y-3">
        ${product.categoryName ? `<span class="text-xs font-semibold text-red-500 uppercase tracking-wider">${escapeHtml(product.categoryName)}</span>` : ''}
        <a href="#/product/${id}" class="block text-sm font-semibold text-gray-800 hover:text-red-500 transition-colors leading-snug line-clamp-2">${name}</a>
        <p class="text-lg font-black text-gray-900">${formatPrice(product.price)}</p>
        ${product.inStock
          ? `<button data-action="add-to-cart" data-product-id="${id}"
               class="w-full h-10 rounded-xl bg-red-500 hover:bg-red-600 text-white text-xs font-semibold transition-all duration-200 hover:-translate-y-0.5"
               style="box-shadow:0 2px 12px rgba(239,68,68,0.25);">Add to Cart</button>`
          : '<div class="w-full h-10 rounded-xl bg-gray-100 text-gray-400 text-xs font-semibold flex items-center justify-center">Out of stock</div>'}
      </div>
    </div>`;
}

export async function init() {
  const content = document.getElementById('wishlist-content');
  const subtitle = document.getElementById('wishlist-subtitle');
  let products = [];

  function render() {
    subtitle.textContent = products.length === 0
      ? 'Your wishlist is empty'
      : `${products.length} item${products.length > 1 ? 's' : ''} saved`;
    if (products.length === 0) {
      content.innerHTML = EMPTY_HTML;
      return;
    }
    content.innerHTML = `
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
        ${products.map(card).join('')}
      </div>
      ${products.length > 1 ? `
        <div class="mt-8 flex justify-end">
          <button data-action="clear" class="text-sm text-gray-400 hover:text-red-500 transition-colors">Clear all</button>
        </div>` : ''}`;
  }

  // Refresh saved items with current price/stock; drop products that no longer exist.
  const saved = getWishlist();
  try {
    const current = await getByIds(saved.map((item) => item.productId));
    const byId = new Map(current.map((p) => [p.id, p]));
    products = saved.map((item) => byId.get(item.productId)).filter(Boolean);
    saved.filter((item) => !byId.has(item.productId)).forEach((item) => removeFromWishlist(item.productId));
  } catch {
    content.innerHTML = '<p class="py-24 text-center text-sm text-red-500">Could not load your wishlist. Please try again.</p>';
    return;
  }
  render();

  content.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const { action, productId } = button.dataset;

    if (action === 'clear') {
      clearWishlist();
      products = [];
      render();
    } else if (action === 'remove') {
      removeFromWishlist(productId);
      products = products.filter((p) => p.id !== productId);
      showToast('Removed from wishlist', 'info');
      render();
    } else if (action === 'add-to-cart') {
      const product = products.find((p) => p.id === productId);
      if (product) await addProductToCart(product, 1, button);
    }
  });
}

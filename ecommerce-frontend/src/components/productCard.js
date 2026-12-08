import { isInWishlist } from '../services/wishlistService.js';
import { escapeHtml, formatPrice } from '../lib/format.js';

const PLACEHOLDER_ICON = `
  <svg class="w-12 h-12" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>`;

export function productCard(product) {
  const id = escapeHtml(product.id);
  const name = escapeHtml(product.name);
  const wishlisted = isInWishlist(product.id);

  const imageHTML = product.image
    ? `<img src="${escapeHtml(product.image)}" alt="${name}" loading="lazy" class="w-full h-48 object-contain bg-gray-50 p-4 transition-transform duration-500 group-hover:scale-105" />`
    : `<div class="w-full h-48 bg-gray-50 flex items-center justify-center text-gray-300">${PLACEHOLDER_ICON}</div>`;

  const cartButton = product.inStock
    ? `<button
          class="absolute bottom-0 left-0 right-0 bg-gray-900 text-white text-xs py-2.5 font-semibold sm:opacity-0 sm:group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center gap-1.5"
          data-action="add-to-cart" data-product-id="${id}">
          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" pointer-events="none"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z"/></svg>
          Add To Cart
        </button>`
    : `<div class="absolute bottom-0 left-0 right-0 bg-gray-100 text-gray-500 text-xs py-2.5 font-semibold text-center">Out of stock</div>`;

  return `
    <div class="group bg-white rounded-2xl border border-gray-100 overflow-hidden hover:shadow-lg hover:-translate-y-0.5 hover:border-gray-200 transition-all duration-200">
      <div class="relative overflow-hidden bg-gray-50">
        <a href="#/product/${id}" class="block">${imageHTML}</a>
        <button
          class="absolute top-2.5 right-2.5 w-8 h-8 rounded-full flex items-center justify-center transition-all duration-200 shadow-sm bg-white
            ${wishlisted ? 'text-red-500' : 'text-gray-300 sm:opacity-0 sm:group-hover:opacity-100 hover:text-red-400'}"
          data-action="toggle-wishlist" data-product-id="${id}"
          aria-label="${wishlisted ? 'Remove from wishlist' : 'Add to wishlist'}">
          <svg class="w-4 h-4" fill="${wishlisted ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" pointer-events="none">
            <path stroke-linecap="round" stroke-linejoin="round" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"/>
          </svg>
        </button>
        ${cartButton}
      </div>
      <div class="p-3.5">
        ${product.categoryName ? `<p class="text-[11px] uppercase tracking-wide text-gray-400 mb-1">${escapeHtml(product.categoryName)}</p>` : ''}
        <a href="#/product/${id}" class="block">
          <h3 class="text-sm font-semibold text-gray-800 hover:text-red-500 transition-colors mb-2 line-clamp-2 leading-snug">${name}</h3>
        </a>
        <span class="text-red-500 font-bold text-base">${formatPrice(product.price)}</span>
      </div>
    </div>
  `;
}

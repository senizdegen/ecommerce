import { loadCart, getItems, getSubtotal, getCount, updateQty, removeItem, clearCart } from '../services/cartService.js';
import { cartItemHTML } from '../components/cartItem.js';
import { showToast } from '../components/toast.js';
import { showModal } from '../components/modal.js';
import { navigate } from '../core/router.js';
import { formatPrice } from '../lib/format.js';

export const template = `
  <div class="min-h-screen bg-gray-50">
    <div class="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <h1 class="text-xl sm:text-2xl font-bold text-gray-900 mb-8">Shopping Cart</h1>
      <div id="cart-content">
        <div class="py-24 text-center text-sm text-gray-400">Loading your cart…</div>
      </div>
    </div>
  </div>
`;

const EMPTY_HTML = `
  <div class="flex flex-col items-center justify-center py-24 text-center">
    <div class="w-28 h-28 rounded-full bg-gray-100 flex items-center justify-center mb-6">
      <svg class="w-14 h-14 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z"/>
      </svg>
    </div>
    <h2 class="text-xl font-semibold text-gray-700 mb-2">Your cart is empty</h2>
    <p class="text-gray-400 text-sm mb-8 max-w-xs">Looks like you haven't added anything yet. Start browsing and find something you love.</p>
    <a href="#/products"
       class="inline-flex items-center gap-2 text-white font-semibold px-8 py-3.5 rounded-xl transition-all duration-200 hover:-translate-y-0.5"
       style="background:linear-gradient(135deg,#ef4444,#dc2626);box-shadow:0 6px 24px rgba(239,68,68,0.35);">
      Browse Products
    </a>
  </div>
`;

function render() {
  const content = document.getElementById('cart-content');
  if (!content) return;

  const items = getItems();
  if (items.length === 0) {
    content.innerHTML = EMPTY_HTML;
    return;
  }

  const count = getCount();
  const subtotal = getSubtotal();
  const blocked = items.some((item) => !item.available || item.qty > item.availableQuantity);

  content.innerHTML = `
    <div class="flex flex-col lg:flex-row gap-8 items-start">
      <div class="flex-1 min-w-0">
        <div id="cart-items-list" class="space-y-3">
          ${items.map(cartItemHTML).join('')}
        </div>
        <div class="flex items-center justify-between mt-6 pt-5 border-t border-gray-200">
          <button id="clear-cart-btn" class="text-xs text-gray-400 hover:text-red-500 transition-colors">Clear cart</button>
          <a href="#/products" class="text-xs text-gray-500 hover:text-red-500 transition-colors">Continue shopping →</a>
        </div>
      </div>

      <div class="w-full lg:w-80 flex-shrink-0 lg:sticky lg:top-24">
        <div class="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div class="px-6 py-5 border-b border-gray-100">
            <h3 class="font-bold text-gray-900 text-base">Order Summary</h3>
          </div>
          <div class="px-6 py-5 space-y-5">
            <div class="space-y-3 text-sm">
              <div class="flex justify-between text-gray-600">
                <span>Subtotal <span class="text-gray-400">(${count} item${count !== 1 ? 's' : ''})</span></span>
                <span class="font-medium text-gray-900">${formatPrice(subtotal)}</span>
              </div>
              <div class="flex justify-between text-gray-600">
                <span>Shipping</span>
                <span class="text-emerald-600 font-medium">Free</span>
              </div>
            </div>
            <div class="border-t border-gray-100"></div>
            <div class="flex justify-between items-center">
              <span class="font-bold text-gray-900">Total</span>
              <span class="text-xl font-black text-gray-900">${formatPrice(subtotal)}</span>
            </div>
            ${blocked ? '<p class="text-xs text-amber-600">Some items are unavailable or exceed the stock. Adjust your cart to continue.</p>' : ''}
            <button id="checkout-btn" ${blocked ? 'disabled' : ''}
              class="w-full text-white font-semibold py-3.5 rounded-xl transition-all duration-200 hover:-translate-y-0.5 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0"
              style="background:linear-gradient(135deg,#ef4444,#dc2626);box-shadow:0 6px 24px rgba(239,68,68,0.35);">
              Proceed to Checkout
            </button>
          </div>
        </div>
      </div>
    </div>
  `;

  document.getElementById('checkout-btn').addEventListener('click', () => navigate('/checkout'));
  document.getElementById('clear-cart-btn').addEventListener('click', () => {
    showModal({
      title: 'Clear cart?',
      body: 'All items will be removed from your cart.',
      confirmLabel: 'Clear cart',
      danger: true,
      onConfirm: () => run(clearCart, 'Cart cleared'),
    });
  });
}

/** Run a cart mutation, then re-render; failures show the server's message. */
async function run(action, successMessage) {
  try {
    await action();
    if (successMessage) showToast(successMessage, 'info');
  } catch (error) {
    showToast(error.message, 'error');
    await loadCart().catch(() => {});
  }
  render();
}

export async function init() {
  const content = document.getElementById('cart-content');
  try {
    await loadCart();
  } catch (error) {
    content.innerHTML = `<div class="py-24 text-center text-sm text-red-500">${error.status === 401 ? '' : 'Could not load your cart. Please try again.'}</div>`;
    return;
  }
  render();

  // One delegated listener for all item buttons (the list is re-rendered on every change).
  content.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button || button.disabled) return;
    const item = getItems().find((i) => i.itemUid === button.dataset.itemUid);
    if (!item) return;

    button.disabled = true;
    if (button.dataset.action === 'remove-item') {
      run(() => removeItem(item.itemUid), 'Item removed');
    } else if (button.dataset.action === 'increase-qty') {
      run(() => updateQty(item.itemUid, item.qty + 1));
    } else if (button.dataset.action === 'decrease-qty') {
      run(() => updateQty(item.itemUid, item.qty - 1), item.qty <= 1 ? 'Item removed' : null);
    }
  });
}

import { loadCart, getItems, getSubtotal } from '../services/cartService.js';
import { checkout } from '../services/orderService.js';
import { showToast } from '../components/toast.js';
import { navigate } from '../core/router.js';
import { escapeHtml, formatPrice } from '../lib/format.js';

const STEP_DONE = `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M5 13l4 4L19 7"/></svg>`;

export const template = `
  <div class="min-h-screen bg-gray-50">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 py-8">

      <div class="flex items-center justify-center gap-0 mb-10">
        <div class="flex items-center gap-1.5">
          <div class="w-7 h-7 rounded-full bg-gray-200 text-gray-400 flex items-center justify-center">${STEP_DONE}</div>
          <span class="text-xs font-medium text-gray-400 hidden sm:inline">Cart</span>
        </div>
        <div class="w-8 sm:w-12 h-px bg-gray-300 mx-2 sm:mx-3"></div>
        <div class="flex items-center gap-1.5">
          <div class="w-7 h-7 rounded-full bg-red-500 text-white flex items-center justify-center text-xs font-bold">2</div>
          <span class="text-xs font-semibold text-gray-900">Checkout</span>
        </div>
        <div class="w-8 sm:w-12 h-px bg-gray-200 mx-2 sm:mx-3"></div>
        <div class="flex items-center gap-1.5">
          <div class="w-7 h-7 rounded-full bg-gray-100 text-gray-400 flex items-center justify-center text-xs font-bold">3</div>
          <span class="text-xs font-medium text-gray-400 hidden sm:inline">Confirmation</span>
        </div>
      </div>

      <div class="flex flex-col lg:flex-row gap-8 items-start">
        <div class="flex-1 min-w-0 space-y-6">
          <div class="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
            <div class="px-6 py-4 border-b border-gray-100">
              <h2 class="font-bold text-gray-900">Order Summary</h2>
            </div>
            <div id="order-summary" class="px-6 py-4">
              <p class="text-sm text-gray-400">Loading…</p>
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-gray-100 shadow-sm px-6 py-5">
            <h2 class="font-bold text-gray-900 mb-2">Payment</h2>
            <p class="text-sm text-gray-500 leading-relaxed">
              Your items are reserved as soon as you place the order. Payment is collected on delivery;
              you can cancel a pending order at any time from <a href="#/orders" class="text-red-500 hover:underline">My Orders</a>.
            </p>
          </div>
        </div>

        <div class="w-full lg:w-72 flex-shrink-0 lg:sticky lg:top-24">
          <div class="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
            <div class="px-6 py-4 border-b border-gray-100">
              <h2 class="font-bold text-gray-900">Total</h2>
            </div>
            <div class="px-6 py-5 space-y-4">
              <div id="total-display" class="space-y-2.5 text-sm"></div>
              <button id="place-order-btn" disabled
                      class="w-full text-white font-semibold py-3.5 rounded-xl transition-all duration-200 hover:-translate-y-0.5 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0"
                      style="background:linear-gradient(135deg,#ef4444,#dc2626);box-shadow:0 6px 24px rgba(239,68,68,0.35);">
                Place Order
              </button>
            </div>
          </div>
          <a href="#/cart" class="flex items-center justify-center gap-2 mt-4 text-xs text-gray-400 hover:text-gray-700 transition-colors">
            ← Back to Cart
          </a>
        </div>
      </div>
    </div>
  </div>
`;

export async function init() {
  const summaryEl = document.getElementById('order-summary');
  const totalEl = document.getElementById('total-display');
  const button = document.getElementById('place-order-btn');

  try {
    await loadCart();
  } catch {
    summaryEl.innerHTML = '<p class="text-sm text-red-500">Could not load your cart. Please try again.</p>';
    return;
  }

  const items = getItems();
  if (items.length === 0) {
    summaryEl.innerHTML = `
      <div class="text-center py-6">
        <p class="text-gray-400 text-sm mb-3">Your cart is empty.</p>
        <a href="#/products" class="text-sm font-semibold text-red-500 hover:underline">Browse products</a>
      </div>`;
    return;
  }

  const subtotal = getSubtotal();
  summaryEl.innerHTML = `
    <div class="space-y-3">
      ${items.map((item) => `
        <div class="flex items-center gap-3">
          <div class="w-12 h-12 rounded-xl bg-gray-50 border border-gray-100 flex-shrink-0 overflow-hidden">
            ${item.image ? `<img src="${escapeHtml(item.image)}" alt="" class="w-full h-full object-contain p-1" />` : ''}
          </div>
          <div class="flex-1 min-w-0">
            <p class="text-sm font-medium text-gray-800 truncate">${escapeHtml(item.name)}</p>
            <p class="text-xs text-gray-400">${item.qty} × ${formatPrice(item.price)}</p>
          </div>
          <p class="text-sm font-bold text-gray-900 flex-shrink-0">${formatPrice(item.price * item.qty)}</p>
        </div>`).join('')}
    </div>`;

  totalEl.innerHTML = `
    <div class="flex justify-between text-gray-600">
      <span>Subtotal</span><span class="font-medium text-gray-900">${formatPrice(subtotal)}</span>
    </div>
    <div class="flex justify-between text-gray-600">
      <span>Shipping</span><span class="text-emerald-600 font-medium">Free</span>
    </div>
    <div class="flex justify-between font-bold text-gray-900 border-t border-gray-100 pt-2.5 mt-1 text-base">
      <span>Total</span><span>${formatPrice(subtotal)}</span>
    </div>`;

  button.disabled = false;
  button.addEventListener('click', async () => {
    button.disabled = true;
    button.textContent = 'Placing order…';
    try {
      const order = await checkout();
      showToast('Order placed successfully!', 'success');
      navigate(`/orders/confirmation?uid=${encodeURIComponent(order.uid)}`);
    } catch (error) {
      showToast(error.message, 'error');
      button.disabled = false;
      button.textContent = 'Place Order';
    }
  });
}

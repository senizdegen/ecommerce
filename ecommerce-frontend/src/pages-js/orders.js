import { getOrders, cancelOrder } from '../services/orderService.js';
import { orderCard } from '../components/orderCard.js';
import { showModal } from '../components/modal.js';
import { showToast } from '../components/toast.js';

export const template = `
  <div class="min-h-screen bg-gray-50">
    <div class="max-w-3xl mx-auto px-4 sm:px-6 py-8">
      <div class="flex items-center gap-4 mb-8">
        <div class="w-11 h-11 rounded-2xl bg-red-50 flex items-center justify-center flex-shrink-0">
          <svg class="w-5 h-5 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"/>
          </svg>
        </div>
        <div>
          <h1 class="text-xl font-bold text-gray-900">My Orders</h1>
          <p class="text-sm text-gray-400 mt-0.5">Track and manage your purchases</p>
        </div>
      </div>
      <div id="orders-list"></div>
    </div>
  </div>
`;

export async function init() {
  const list = document.getElementById('orders-list');

  // Cancel buttons live inside the order cards; one delegated listener handles them.
  list.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action="cancel-order"]');
    if (!button) return;
    showModal({
      title: 'Cancel this order?',
      body: 'The reserved items will be released. This cannot be undone.',
      confirmLabel: 'Cancel order',
      danger: true,
      onConfirm: async () => {
        try {
          await cancelOrder(button.dataset.orderUid);
          showToast('Order cancelled', 'info');
          await renderOrders(list);
        } catch (error) {
          showToast(error.message, 'error');
        }
      },
    });
  });

  await renderOrders(list);
}

async function renderOrders(list) {
  list.innerHTML = `
    <div class="space-y-3">
      ${[...Array(3)].map(() => `<div class="h-20 rounded-2xl bg-gray-100 animate-pulse"></div>`).join('')}
    </div>`;

  try {
    const orders = await getOrders();

    if (orders.length === 0) {
      list.innerHTML = `
        <div class="bg-white rounded-2xl border border-gray-100 shadow-sm flex flex-col items-center py-20 text-center px-6">
          <div class="w-16 h-16 rounded-full bg-gray-100 flex items-center justify-center mb-4">
            <svg class="w-8 h-8 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"/>
            </svg>
          </div>
          <h2 class="text-gray-700 font-semibold mb-1">No orders yet</h2>
          <p class="text-sm text-gray-400 mb-6 max-w-xs">When you place an order, it will appear here.</p>
          <a href="#/products"
             class="inline-flex items-center gap-2 text-white font-semibold px-7 py-3 rounded-xl transition-all hover:-translate-y-0.5"
             style="background:linear-gradient(135deg,#ef4444,#dc2626);box-shadow:0 4px 16px rgba(239,68,68,0.3);">
            Start Shopping
          </a>
        </div>`;
      return;
    }

    // The API returns newest first.
    list.innerHTML = `<div class="space-y-3">${orders.map(orderCard).join('')}</div>`;
  } catch (err) {
    list.innerHTML = `
      <div class="bg-white rounded-2xl border border-red-100 shadow-sm p-6 text-center">
        <p class="text-red-500 text-sm font-medium">Failed to load orders. Please try again.</p>
      </div>`;
  }
}
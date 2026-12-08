import { getOrder, updateOrderStatus, TRANSITIONS } from '../services/orderService.js';
import { findCustomerById, fullName } from '../services/customerService.js';
import { showToast } from '../components/toast.js';
import { showModal } from '../components/modal.js';
import { escapeHtml, formatPrice, shortId } from '../lib/format.js';
import { statusBadge } from '../lib/ui.js';

export const template = `
  <div class="max-w-5xl mx-auto">
    <div id="order-detail-content">
      <div class="flex items-center justify-center py-20">
        <div class="animate-spin w-8 h-8 border-2 border-red-500 border-t-transparent rounded-full"></div>
      </div>
    </div>
  </div>
`;

/** What each status change does to stock, shown before confirming. */
const TRANSITION_NOTES = {
  PAID: 'The reserved stock is marked as sold.',
  SHIPPED: 'The order is marked as handed to the carrier.',
  DELIVERED: 'The order is marked as delivered. This is final.',
  CANCELLED: 'The order is cancelled and its items go back into stock. This is final.',
};

function formatDateTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export async function init({ id }) {
  const contentEl = document.getElementById('order-detail-content');
  if (!contentEl) return;

  let order;
  try {
    order = await getOrder(id);
  } catch (err) {
    contentEl.innerHTML = `<div class="text-center py-20"><p class="text-red-400">${escapeHtml(err.message)}</p></div>`;
    return;
  }
  if (!order) {
    contentEl.innerHTML = `
      <div class="text-center py-20">
        <p class="text-gray-400 mb-4">Order not found.</p>
        <a href="#/orders" class="text-red-500 hover:underline text-sm font-medium">← Back to Orders</a>
      </div>`;
    return;
  }

  const customer = await findCustomerById(order.userUid).catch(() => null);

  function statusControls() {
    const next = TRANSITIONS[order.status] ?? [];
    if (next.length === 0) return '<span class="text-xs text-gray-500">Final status</span>';
    return `
      <div class="flex items-center gap-2">
        <select id="status-select" aria-label="New status"
          class="border border-gray-600 rounded-xl px-3 py-2 text-sm bg-gray-700 text-white focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent transition-all">
          ${next.map((s) => `<option value="${s}">Mark as ${s}</option>`).join('')}
        </select>
        <button id="save-status-btn"
          class="flex items-center gap-1.5 bg-red-500 hover:bg-red-600 text-white px-4 py-2 rounded-xl text-sm font-semibold transition-colors disabled:opacity-60">
          Update
        </button>
      </div>`;
  }

  function customerCard() {
    if (!customer) {
      return `
        <div class="bg-gray-800 rounded-2xl border border-gray-700 shadow-sm p-5">
          <h3 class="font-semibold text-white mb-2 text-sm">Customer</h3>
          <p class="text-xs text-gray-500">This account no longer exists.</p>
          <p class="text-xs text-gray-500 font-mono mt-1 break-all">${escapeHtml(order.userUid)}</p>
        </div>`;
    }
    const name = fullName(customer);
    return `
      <div class="bg-gray-800 rounded-2xl border border-gray-700 shadow-sm p-5">
        <h3 class="font-semibold text-white mb-4 text-sm">Customer</h3>
        <div class="flex items-center gap-3 mb-4">
          <div class="w-10 h-10 rounded-full bg-red-500 text-white flex items-center justify-center font-bold text-sm flex-shrink-0">
            ${escapeHtml(name.charAt(0).toUpperCase())}
          </div>
          <div class="min-w-0">
            <p class="font-semibold text-white text-sm truncate">${escapeHtml(name)}</p>
            <p class="text-xs text-gray-400 truncate">${escapeHtml(customer.email)}</p>
          </div>
        </div>
        <a href="#/customers/${escapeHtml(customer.id)}" class="flex items-center gap-1 text-xs text-red-500 hover:text-red-400 font-medium">
          View customer profile →
        </a>
      </div>`;
  }

  function render() {
    const units = order.items.reduce((sum, item) => sum + item.quantity, 0);

    contentEl.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2 mb-6">
        <a href="#/orders" class="flex items-center gap-2 text-gray-400 hover:text-red-500 transition-colors text-sm font-medium group">
          <svg class="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7"/>
          </svg>
          Back to Orders
        </a>
        <div class="flex flex-wrap items-center gap-3">
          ${statusBadge(order.status, true)}
          ${statusControls()}
        </div>
      </div>

      <div class="bg-gray-800 rounded-2xl border border-gray-700 shadow-sm p-6 mb-5">
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 class="text-xl font-bold text-white mb-1">Order #${shortId(order.id)}</h1>
            <p class="text-gray-400 text-sm">Placed ${formatDateTime(order.createdAt)}</p>
            ${order.updatedAt && order.updatedAt !== order.createdAt ? `<p class="text-gray-500 text-xs mt-0.5">Last updated ${formatDateTime(order.updatedAt)}</p>` : ''}
          </div>
          <div class="text-right">
            <p class="text-xs text-gray-500 uppercase tracking-wide mb-1">Total Amount</p>
            <p class="text-2xl font-bold text-white">${formatPrice(order.totalAmount)}</p>
          </div>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div class="lg:col-span-2 bg-gray-800 rounded-2xl border border-gray-700 shadow-sm overflow-hidden">
          <div class="px-6 py-4 border-b border-gray-700">
            <h3 class="font-semibold text-white">Order Items</h3>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-sm">
              <thead class="bg-gray-800/50 border-b border-gray-700">
                <tr>
                  <th class="text-left py-3 px-5 text-xs font-semibold text-gray-400 uppercase tracking-wide">Product</th>
                  <th class="text-center py-3 px-4 text-xs font-semibold text-gray-400 uppercase tracking-wide">Qty</th>
                  <th class="hidden sm:table-cell text-right py-3 px-4 text-xs font-semibold text-gray-400 uppercase tracking-wide">Unit Price</th>
                  <th class="text-right py-3 px-5 text-xs font-semibold text-gray-400 uppercase tracking-wide">Subtotal</th>
                </tr>
              </thead>
              <tbody>
                ${order.items.map((item) => `
                  <tr class="border-b border-gray-700/50">
                    <td class="py-4 px-5">
                      <a href="#/products/${escapeHtml(item.productUid)}" class="font-semibold text-white hover:text-red-400 transition-colors">${escapeHtml(item.name)}</a>
                      <p class="text-xs text-gray-500 font-mono mt-0.5">${shortId(item.productUid)}</p>
                    </td>
                    <td class="py-4 px-4 text-center">
                      <span class="bg-gray-700 text-gray-200 font-semibold px-2.5 py-1 rounded-lg text-sm">×${item.quantity}</span>
                    </td>
                    <td class="hidden sm:table-cell py-4 px-4 text-right text-gray-400">${formatPrice(item.priceSnapshot)}</td>
                    <td class="py-4 px-5 text-right font-bold text-white">${formatPrice(item.priceSnapshot * item.quantity)}</td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="space-y-4">
          ${customerCard()}
          <div class="bg-gray-800 rounded-2xl border border-gray-700 shadow-sm p-5">
            <h3 class="font-semibold text-white mb-4 text-sm">Order Summary</h3>
            <div class="space-y-2.5 text-sm">
              <div class="flex justify-between text-gray-400">
                <span>Items (${units})</span>
                <span>${formatPrice(order.totalAmount)}</span>
              </div>
              <div class="flex justify-between text-gray-400">
                <span>Shipping</span>
                <span>Free</span>
              </div>
              <div class="border-t border-gray-700 pt-2.5 flex justify-between font-bold text-white text-base">
                <span>Total</span>
                <span>${formatPrice(order.totalAmount)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    document.getElementById('save-status-btn')?.addEventListener('click', () => {
      const newStatus = document.getElementById('status-select').value;
      showModal({
        title: `Mark order as ${newStatus}?`,
        message: TRANSITION_NOTES[newStatus] ?? '',
        confirmLabel: `Mark as ${newStatus}`,
        tone: newStatus === 'CANCELLED' ? 'danger' : 'confirm',
        onConfirm: async () => {
          try {
            order = await updateOrderStatus(order.id, newStatus);
            showToast(`Order marked as ${newStatus}`, 'success');
            render();
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  }

  render();
}

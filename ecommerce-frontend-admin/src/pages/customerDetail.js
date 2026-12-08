import { findCustomerById, deleteCustomer, updateCustomer, fullName } from '../services/customerService.js';
import { getAllOrders } from '../services/orderService.js';
import { getUser } from '../core/session.js';
import { showToast } from '../components/toast.js';
import { showModal } from '../components/modal.js';
import { navigate } from '../core/router.js';
import { escapeHtml, formatDate, formatPrice, shortId } from '../lib/format.js';
import { statusBadge } from '../lib/ui.js';

export const template = `
  <div class="max-w-5xl mx-auto">
    <div id="customer-detail-content">
      <div class="flex items-center justify-center py-20">
        <div class="animate-spin w-8 h-8 border-2 border-red-500 border-t-transparent rounded-full"></div>
      </div>
    </div>
  </div>
`;

const AVATAR_GRADIENTS = [
  'from-orange-500 to-violet-600',
  'from-emerald-400 to-teal-600',
  'from-amber-400 to-orange-500',
  'from-pink-500 to-rose-600',
  'from-cyan-400 to-blue-600',
];

function avatarGradient(id) {
  let hash = 0;
  for (const ch of String(id)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length];
}

const INPUT_CLS = 'w-full px-3 py-2.5 bg-gray-700 border border-gray-600 rounded-xl text-white text-sm focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent transition-all';
const LABEL_CLS = 'block text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1.5';

export async function init({ id }) {
  const contentEl = document.getElementById('customer-detail-content');
  if (!contentEl) return;
  const isSelf = getUser()?.uid === id;

  let customer;
  let orders = [];
  try {
    [customer, orders] = await Promise.all([findCustomerById(id), getAllOrders().catch(() => [])]);
  } catch (err) {
    contentEl.innerHTML = `<div class="text-center py-20"><p class="text-red-400">${escapeHtml(err.message)}</p></div>`;
    return;
  }
  if (!customer) {
    contentEl.innerHTML = `
      <div class="text-center py-20">
        <p class="text-gray-400 mb-4">Customer not found.</p>
        <a href="#/customers" class="text-red-500 hover:underline text-sm font-medium">← Back to Customers</a>
      </div>`;
    return;
  }
  const customerOrders = orders.filter((o) => o.userUid === id); // newest first

  function render() {
    const c = customer;
    const name = fullName(c);
    const billable = customerOrders.filter((o) => o.status !== 'CANCELLED');
    const totalSpent = billable.reduce((s, o) => s + o.totalAmount, 0);
    const avgOrder = billable.length > 0 ? totalSpent / billable.length : 0;
    const completed = customerOrders.filter((o) => ['PAID', 'SHIPPED', 'DELIVERED'].includes(o.status)).length;

    const statCards = [
      { label: 'Total Orders', value: customerOrders.length, icon: 'bg-red-500/10 text-red-400', svg: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"/>' },
      { label: 'Total Spent', value: formatPrice(totalSpent), icon: 'bg-emerald-500/10 text-emerald-400', svg: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>' },
      { label: 'Avg Order', value: formatPrice(avgOrder), icon: 'bg-violet-500/10 text-violet-400', svg: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"/>' },
      { label: 'Paid Orders', value: completed, icon: 'bg-amber-500/10 text-amber-400', svg: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/>' },
    ];

    contentEl.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-3 mb-6">
        <a href="#/customers" class="flex items-center gap-2 text-gray-400 hover:text-red-400 transition-colors text-sm font-medium group">
          <svg class="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7"/>
          </svg>
          Back to Customers
        </a>
        <div class="flex items-center gap-2">
          <button id="edit-customer-btn"
            class="flex items-center gap-2 border border-gray-600 text-gray-300 hover:bg-gray-700 px-4 py-2 rounded-xl text-sm font-semibold transition-colors">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/>
            </svg>
            Edit
          </button>
          ${isSelf ? '' : `
          <button id="delete-customer-btn"
            class="flex items-center gap-2 border border-red-500/30 text-red-400 hover:bg-red-500/10 px-4 py-2 rounded-xl text-sm font-semibold transition-colors">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/>
            </svg>
            Delete
          </button>`}
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-3 gap-5 mb-5">
        <div class="bg-gray-800 rounded-2xl border border-gray-700 p-6">
          <div class="flex flex-col items-center text-center">
            <div class="w-20 h-20 rounded-2xl bg-gradient-to-br ${avatarGradient(c.id)} text-white flex items-center justify-center text-3xl font-bold mb-4 shadow-lg">
              ${escapeHtml(name.charAt(0).toUpperCase())}
            </div>
            <h2 class="text-xl font-bold text-white break-all">${escapeHtml(name)}</h2>
            <p class="text-gray-400 text-sm mt-1 break-all">${escapeHtml(c.email)}</p>
            <p class="text-xs text-gray-500 mt-1">Joined ${formatDate(c.createdAt)}</p>
            ${c.isAdmin ? '<span class="mt-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-500/10 text-red-400 ring-1 ring-red-500/30">Admin</span>' : ''}
          </div>
          <div class="border-t border-gray-700 mt-5 pt-5">
            <p class="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Customer ID</p>
            <p class="text-xs font-mono text-gray-400 break-all">${escapeHtml(c.id)}</p>
          </div>
        </div>

        <div class="lg:col-span-2 grid grid-cols-2 gap-3">
          ${statCards.map((s) => `
            <div class="bg-gray-800 rounded-2xl border border-gray-700 p-3 sm:p-5 flex items-center gap-2 sm:gap-4 min-w-0">
              <div class="w-8 h-8 sm:w-10 sm:h-10 rounded-xl ${s.icon} flex items-center justify-center flex-shrink-0">
                <svg class="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">${s.svg}</svg>
              </div>
              <div class="min-w-0">
                <p class="text-base sm:text-xl font-bold text-white leading-tight truncate">${s.value}</p>
                <p class="text-xs text-gray-500 truncate">${s.label}</p>
              </div>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="bg-gray-800 rounded-2xl border border-gray-700 overflow-hidden">
        <div class="px-6 py-4 border-b border-gray-700 flex items-center justify-between">
          <h3 class="font-semibold text-white">Order History</h3>
          <span class="text-sm text-gray-500">${customerOrders.length} order${customerOrders.length !== 1 ? 's' : ''}</span>
        </div>
        ${customerOrders.length === 0
          ? '<div class="p-12 text-center text-gray-500 text-sm">No orders yet.</div>'
          : `<div id="customer-orders" class="divide-y divide-gray-700/50">
              ${customerOrders.map((o) => `
                <div class="px-5 py-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-gray-700/40 transition-colors" data-order-id="${escapeHtml(o.id)}">
                  <div class="flex items-center gap-3 flex-wrap min-w-0">
                    <span class="font-mono text-xs font-semibold text-red-500 bg-red-500/10 px-2 py-0.5 rounded-md">#${shortId(o.id)}</span>
                    ${statusBadge(o.status)}
                    <span class="text-xs text-gray-500">${o.items.length} item${o.items.length !== 1 ? 's' : ''} · ${formatDate(o.createdAt)}</span>
                  </div>
                  <span class="font-bold text-white text-sm flex-shrink-0">${formatPrice(o.totalAmount)}</span>
                </div>
              `).join('')}
            </div>`}
      </div>
    `;

    document.getElementById('customer-orders')?.addEventListener('click', (e) => {
      const row = e.target.closest('[data-order-id]');
      if (row) navigate(`/orders/${row.dataset.orderId}`);
    });

    document.getElementById('edit-customer-btn').addEventListener('click', showEditModal);

    document.getElementById('delete-customer-btn')?.addEventListener('click', () => {
      showModal({
        title: 'Delete Customer',
        message: `Delete the account of ${name} (${c.email})? This cannot be undone.`,
        onConfirm: async () => {
          try {
            await deleteCustomer(c.id);
            showToast('Customer deleted', 'success');
            navigate('/customers');
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
    });
  }

  function showEditModal() {
    const c = customer;
    const container = document.getElementById('modal-container');
    container.innerHTML = `
      <div id="edit-modal-overlay" class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm px-4">
        <form id="edit-form" class="bg-gray-800 rounded-2xl border border-gray-700 shadow-2xl w-full max-w-md p-6" novalidate>
          <div class="flex items-center justify-between mb-6">
            <h3 class="text-lg font-bold text-white">Edit Customer</h3>
            <button type="button" id="edit-modal-close" class="text-gray-500 hover:text-white transition-colors p-1" aria-label="Close">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
              </svg>
            </button>
          </div>

          <div class="space-y-4">
            <div>
              <label class="${LABEL_CLS}" for="edit-first-name">First Name</label>
              <input id="edit-first-name" type="text" maxlength="50" value="${escapeHtml(c.firstName)}" class="${INPUT_CLS}" />
            </div>
            <div>
              <label class="${LABEL_CLS}" for="edit-last-name">Last Name</label>
              <input id="edit-last-name" type="text" maxlength="50" value="${escapeHtml(c.lastName)}" class="${INPUT_CLS}" />
            </div>
            <div>
              <label class="${LABEL_CLS}" for="edit-email">Email</label>
              <input id="edit-email" type="email" value="${escapeHtml(c.email)}" class="${INPUT_CLS}" />
            </div>
            <label class="flex items-center gap-3 py-1 ${isSelf ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}">
              <input type="checkbox" id="edit-is-admin" ${c.isAdmin ? 'checked' : ''} ${isSelf ? 'disabled' : ''} class="w-4 h-4 accent-red-500" />
              <span class="text-sm text-gray-300">Admin access${isSelf ? ' (you cannot remove your own)' : ''}</span>
            </label>
          </div>

          <p id="edit-error" class="hidden mt-3 text-sm text-red-400"></p>

          <div class="flex gap-3 mt-6">
            <button type="button" id="edit-cancel-btn"
              class="flex-1 py-2.5 border border-gray-600 text-gray-300 rounded-xl text-sm font-semibold hover:bg-gray-700 transition-colors">
              Cancel
            </button>
            <button type="submit" id="edit-save-btn"
              class="flex-1 py-2.5 bg-red-500 hover:bg-red-600 text-white rounded-xl text-sm font-semibold transition-colors disabled:opacity-60">
              Save Changes
            </button>
          </div>
        </form>
      </div>
    `;

    const $ = (elId) => document.getElementById(elId);
    let saving = false;
    const close = () => { if (!saving) container.innerHTML = ''; };
    $('edit-modal-close').addEventListener('click', close);
    $('edit-cancel-btn').addEventListener('click', close);
    $('edit-modal-overlay').addEventListener('click', (e) => { if (e.target.id === 'edit-modal-overlay') close(); });

    $('edit-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errorEl = $('edit-error');
      const showError = (message) => {
        errorEl.textContent = message;
        errorEl.classList.remove('hidden');
      };
      const firstName = $('edit-first-name').value.trim();
      const lastName = $('edit-last-name').value.trim();
      const email = $('edit-email').value.trim().toLowerCase();
      const isAdmin = $('edit-is-admin').checked;

      if (!firstName || !lastName) return showError('First and last name are required.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showError('Enter a valid email address.');

      const saveBtn = $('edit-save-btn');
      saving = true;
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving…';
      try {
        customer = await updateCustomer(customer, { firstName, lastName, email, isAdmin });
        saving = false;
        close();
        showToast('Customer updated', 'success');
        render();
      } catch (err) {
        saving = false;
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save Changes';
        showError(err.message || 'Failed to update the customer.');
      }
    });
  }

  render();
}

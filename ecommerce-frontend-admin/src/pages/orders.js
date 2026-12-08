import { getAllOrders, STATUSES } from '../services/orderService.js';
import { findAllCustomers, fullName } from '../services/customerService.js';
import { navigate } from '../core/router.js';
import { escapeHtml, formatDate, formatPrice, shortId } from '../lib/format.js';
import { STATUS_CONFIG, errorState, paginationHTML, statusBadge } from '../lib/ui.js';

export const template = `
  <div class="max-w-7xl mx-auto">
    <div class="flex flex-wrap items-center justify-between gap-y-2 mb-6">
      <div>
        <h1 class="text-2xl font-bold text-white">Orders</h1>
        <p id="orders-count" class="text-sm text-gray-400 mt-0.5"></p>
      </div>
    </div>

    <div class="bg-gray-800 rounded-2xl border border-gray-700 p-4 mb-5 flex flex-wrap gap-3 shadow-sm">
      <div class="relative flex-1 min-w-0">
        <svg class="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0"/>
        </svg>
        <input id="search-input" type="text" placeholder="Search order ID or customer..."
          class="w-full pl-9 pr-3 py-2 border border-gray-600 rounded-xl text-sm bg-gray-700 text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent transition-all" />
      </div>
      <select id="status-filter"
        class="w-full sm:w-auto border border-gray-600 rounded-xl px-3 py-2 text-sm text-gray-200 focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent transition-all bg-gray-700">
        <option value="">All Statuses</option>
        ${STATUSES.map(s => `<option value="${s}">${s}</option>`).join('')}
      </select>
    </div>

    <div id="status-summary" class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-5"></div>

    <div class="bg-gray-800 rounded-2xl border border-gray-700 overflow-hidden shadow-sm">
      <div id="orders-table"></div>
      <div id="pagination" class="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-gray-700"></div>
    </div>
  </div>
`;

export async function init() {
  const PAGE_SIZE = 10;
  const tableEl = document.getElementById('orders-table');
  const paginationEl = document.getElementById('pagination');
  const summaryEl = document.getElementById('status-summary');
  const filterEl = document.getElementById('status-filter');

  let allOrders = [];
  let customers = [];
  try {
    [allOrders, customers] = await Promise.all([getAllOrders(), findAllCustomers().catch(() => [])]);
  } catch (err) {
    tableEl.innerHTML = errorState('Failed to load orders', err.message);
    return;
  }

  const names = new Map(customers.map((c) => [c.id, fullName(c)]));
  const customerName = (uid) => names.get(uid) ?? `${shortId(uid)}…`;

  let statusFilter = '';
  let searchQuery = '';
  let currentPage = 1;

  function getFiltered() {
    const q = searchQuery.toLowerCase();
    return allOrders
      .filter((o) => !statusFilter || o.status === statusFilter)
      .filter((o) => !q || o.id.toLowerCase().includes(q) || customerName(o.userUid).toLowerCase().includes(q));
  }

  function renderStatusSummary() {
    summaryEl.innerHTML = STATUSES.map((s) => {
      const count = allOrders.filter((o) => o.status === s).length;
      return `
        <button type="button" data-status-quick="${s}"
          class="bg-gray-800 rounded-xl border px-3 py-3 flex items-center gap-2 shadow-sm text-left hover:border-red-500 transition-colors ${statusFilter === s ? 'border-red-500 ring-2 ring-red-900/40' : 'border-gray-700'}">
          <span class="w-2 h-2 rounded-full ${STATUS_CONFIG[s].dot} flex-shrink-0"></span>
          <span class="min-w-0">
            <span class="block text-base font-bold text-white leading-tight">${count}</span>
            <span class="block text-xs text-gray-400 truncate">${s}</span>
          </span>
        </button>`;
    }).join('');
  }

  function itemsLabel(o) {
    const units = o.items.reduce((sum, item) => sum + item.quantity, 0);
    return `${units} item${units !== 1 ? 's' : ''}`;
  }

  function renderTable() {
    const filtered = getFiltered();
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    currentPage = Math.min(currentPage, totalPages);
    const paginated = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

    document.getElementById('orders-count').textContent = `${allOrders.length} order${allOrders.length !== 1 ? 's' : ''}`;

    if (paginated.length === 0) {
      tableEl.innerHTML = `
        <div class="p-16 text-center">
          <svg class="w-10 h-10 text-gray-600 mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"/>
          </svg>
          <p class="text-gray-400 font-medium">No orders found</p>
        </div>`;
    } else {
      tableEl.innerHTML = `
        <div class="block md:hidden divide-y divide-gray-700/50">
          ${paginated.map((o) => `
            <div class="px-4 py-4 flex items-start justify-between gap-3 cursor-pointer hover:bg-gray-700/40 active:bg-gray-700/60 transition-colors" data-order-id="${escapeHtml(o.id)}">
              <div class="flex-1 min-w-0">
                <div class="flex items-center gap-2 flex-wrap mb-1.5">
                  <span class="font-mono text-xs font-semibold text-red-500 bg-red-500/10 px-2 py-0.5 rounded-md">#${shortId(o.id)}</span>
                  ${statusBadge(o.status)}
                </div>
                <p class="font-semibold text-white text-sm truncate">${escapeHtml(customerName(o.userUid))}</p>
                <p class="text-xs text-gray-400 mt-0.5">
                  <span class="font-semibold text-white">${formatPrice(o.totalAmount)}</span>
                  <span class="mx-1 text-gray-600">·</span>${itemsLabel(o)}
                  <span class="mx-1 text-gray-600">·</span>${formatDate(o.createdAt)}
                </p>
              </div>
              <svg class="w-4 h-4 text-gray-600 flex-shrink-0 mt-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"/>
              </svg>
            </div>`).join('')}
        </div>
        <div class="hidden md:block overflow-x-auto">
          <table class="w-full text-sm">
            <thead class="bg-gray-800/50 border-b border-gray-700">
              <tr>
                <th class="text-left py-3 px-5 text-xs font-semibold text-gray-400 uppercase tracking-wide">Order ID</th>
                <th class="text-left py-3 px-4 text-xs font-semibold text-gray-400 uppercase tracking-wide">Customer</th>
                <th class="text-left py-3 px-4 text-xs font-semibold text-gray-400 uppercase tracking-wide">Items</th>
                <th class="text-left py-3 px-4 text-xs font-semibold text-gray-400 uppercase tracking-wide">Total</th>
                <th class="text-left py-3 px-4 text-xs font-semibold text-gray-400 uppercase tracking-wide">Status</th>
                <th class="text-left py-3 px-4 text-xs font-semibold text-gray-400 uppercase tracking-wide">Date</th>
                <th class="py-3 px-4"></th>
              </tr>
            </thead>
            <tbody>
              ${paginated.map((o) => `
                <tr class="border-b border-gray-700/50 hover:bg-gray-700/50 transition-colors cursor-pointer" data-order-id="${escapeHtml(o.id)}">
                  <td class="py-3.5 px-5">
                    <span class="font-mono text-xs font-semibold text-red-500 bg-red-500/10 px-2.5 py-1 rounded-lg">#${shortId(o.id)}</span>
                  </td>
                  <td class="py-3.5 px-4 font-semibold text-white">${escapeHtml(customerName(o.userUid))}</td>
                  <td class="py-3.5 px-4 text-gray-400 text-xs">${itemsLabel(o)}</td>
                  <td class="py-3.5 px-4 font-bold text-white">${formatPrice(o.totalAmount)}</td>
                  <td class="py-3.5 px-4">${statusBadge(o.status)}</td>
                  <td class="py-3.5 px-4 text-gray-500 text-xs">${formatDate(o.createdAt)}</td>
                  <td class="py-3.5 px-4 text-right">
                    <svg class="w-4 h-4 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"/>
                    </svg>
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>`;
    }

    paginationEl.innerHTML = filtered.length === 0
      ? ''
      : paginationHTML({ page: currentPage, totalPages, total: filtered.length, pageSize: PAGE_SIZE, noun: 'order' });
  }

  function setStatusFilter(value) {
    statusFilter = value;
    filterEl.value = value;
    currentPage = 1;
    renderStatusSummary();
    renderTable();
  }

  // Listeners are attached once; the markup inside is re-rendered freely.
  tableEl.addEventListener('click', (e) => {
    const row = e.target.closest('[data-order-id]');
    if (row) navigate(`/orders/${row.dataset.orderId}`);
  });
  summaryEl.addEventListener('click', (e) => {
    const card = e.target.closest('[data-status-quick]');
    if (card) setStatusFilter(statusFilter === card.dataset.statusQuick ? '' : card.dataset.statusQuick);
  });
  paginationEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-page]');
    if (!btn || btn.disabled) return;
    currentPage = Number(btn.dataset.page);
    renderTable();
  });
  filterEl.addEventListener('change', (e) => setStatusFilter(e.target.value));
  document.getElementById('search-input').addEventListener('input', (e) => {
    searchQuery = e.target.value.trim();
    currentPage = 1;
    renderTable();
  });

  renderStatusSummary();
  renderTable();
}

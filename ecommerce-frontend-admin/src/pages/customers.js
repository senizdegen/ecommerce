import { findAllCustomers, deleteCustomer, fullName } from '../services/customerService.js';
import { getAllOrders } from '../services/orderService.js';
import { getUser } from '../core/session.js';
import { showToast } from '../components/toast.js';
import { showModal } from '../components/modal.js';
import { navigate } from '../core/router.js';
import { escapeHtml, formatDate, formatPrice } from '../lib/format.js';
import { avatarColor, errorState, paginationHTML } from '../lib/ui.js';

export const template = `
  <div class="max-w-7xl mx-auto">
    <!-- Header -->
    <div class="flex flex-wrap items-center justify-between gap-y-2 mb-6">
      <div>
        <h1 class="text-2xl font-bold text-white">Customers</h1>
        <p id="customers-count" class="text-sm text-gray-400 mt-0.5"></p>
      </div>
    </div>

    <!-- Search -->
    <div class="bg-gray-800 rounded-2xl border border-gray-700 p-4 mb-5 shadow-sm">
      <div class="relative">
        <svg class="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0"/>
        </svg>
        <input id="search-input" type="text" placeholder="Search by name or email..."
          class="w-full pl-9 pr-3 py-2 border border-gray-600 rounded-xl text-sm bg-gray-700 text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent transition-all" />
      </div>
    </div>

    <!-- Table -->
    <div class="bg-gray-800 rounded-2xl border border-gray-700 overflow-hidden shadow-sm">
      <div id="customers-table"></div>
      <div id="pagination" class="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-gray-700"></div>
    </div>
  </div>
`;

const TRASH_ICON = `
  <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" pointer-events="none">
    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/>
  </svg>`;

const ADMIN_BADGE = '<span class="ml-2 inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-500/10 text-red-400 ring-1 ring-red-500/30">Admin</span>';

export async function init() {
  const PAGE_SIZE = 10;
  const tableEl = document.getElementById('customers-table');
  const paginationEl = document.getElementById('pagination');
  const countEl = document.getElementById('customers-count');
  const me = getUser();

  let allCustomers = [];
  let allOrders = [];
  try {
    [allCustomers, allOrders] = await Promise.all([findAllCustomers(), getAllOrders().catch(() => [])]);
  } catch (err) {
    tableEl.innerHTML = errorState('Failed to load customers', err.message);
    return;
  }
  let searchQuery = '';
  let currentPage = 1;

  // Order count and spend per customer (cancelled orders are not spend).
  const stats = new Map();
  for (const order of allOrders) {
    const entry = stats.get(order.userUid) ?? { orderCount: 0, totalSpent: 0 };
    entry.orderCount += 1;
    if (order.status !== 'CANCELLED') entry.totalSpent += order.totalAmount;
    stats.set(order.userUid, entry);
  }
  const statsFor = (id) => stats.get(id) ?? { orderCount: 0, totalSpent: 0 };

  function getFiltered() {
    if (!searchQuery) return allCustomers;
    const q = searchQuery.toLowerCase();
    return allCustomers.filter((c) => fullName(c).toLowerCase().includes(q) || c.email.toLowerCase().includes(q));
  }

  // Admins cannot delete their own account from here.
  const deleteButton = (c, cls) => c.id === me?.uid ? '' : `
    <button data-action="delete" data-id="${escapeHtml(c.id)}" class="${cls}" aria-label="Delete customer">${TRASH_ICON}</button>`;

  function renderTable() {
    const filtered = getFiltered();
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    currentPage = Math.min(currentPage, totalPages);
    const paginated = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

    countEl.textContent = `${allCustomers.length} customer${allCustomers.length !== 1 ? 's' : ''}`;

    if (paginated.length === 0) {
      tableEl.innerHTML = `
        <div class="p-16 text-center">
          <svg class="w-10 h-10 text-gray-600 mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"/>
          </svg>
          <p class="text-gray-400 font-medium">No customers found</p>
        </div>`;
    } else {
      tableEl.innerHTML = `
        <div class="block md:hidden divide-y divide-gray-700/50">
          ${paginated.map((c) => {
            const { orderCount, totalSpent } = statsFor(c.id);
            return `
              <div class="px-4 py-4 flex items-center gap-3 cursor-pointer hover:bg-gray-700/40 active:bg-gray-700/60 transition-colors" data-customer-id="${escapeHtml(c.id)}">
                <div class="w-10 h-10 rounded-full ${avatarColor(c.id)} text-white flex items-center justify-center text-sm font-bold flex-shrink-0">
                  ${escapeHtml(fullName(c).charAt(0).toUpperCase())}
                </div>
                <div class="flex-1 min-w-0">
                  <p class="font-semibold text-white text-sm truncate">${escapeHtml(fullName(c))}${c.isAdmin ? ADMIN_BADGE : ''}</p>
                  <p class="text-xs text-gray-400 truncate">${escapeHtml(c.email)}</p>
                  <p class="text-xs text-gray-500 mt-0.5">
                    ${orderCount} order${orderCount !== 1 ? 's' : ''}
                    <span class="mx-1 text-gray-600">·</span>
                    <span class="text-white font-medium">${formatPrice(totalSpent)}</span> spent
                  </p>
                </div>
                ${deleteButton(c, 'text-gray-500 hover:text-red-400 transition-colors p-2 rounded-lg hover:bg-red-500/10 flex-shrink-0')}
              </div>`;
          }).join('')}
        </div>
        <div class="hidden md:block overflow-x-auto">
          <table class="w-full text-sm">
            <thead class="bg-gray-800/50 border-b border-gray-700">
              <tr>
                <th class="text-left py-3 px-4 text-xs font-semibold text-gray-400 uppercase tracking-wide">Customer</th>
                <th class="text-left py-3 px-4 text-xs font-semibold text-gray-400 uppercase tracking-wide">Email</th>
                <th class="text-left py-3 px-4 text-xs font-semibold text-gray-400 uppercase tracking-wide">Orders</th>
                <th class="text-left py-3 px-4 text-xs font-semibold text-gray-400 uppercase tracking-wide">Spent</th>
                <th class="hidden lg:table-cell text-left py-3 px-4 text-xs font-semibold text-gray-400 uppercase tracking-wide">Joined</th>
                <th class="py-3 px-4"></th>
              </tr>
            </thead>
            <tbody>
              ${paginated.map((c) => {
                const { orderCount, totalSpent } = statsFor(c.id);
                return `
                  <tr class="border-b border-gray-700/50 hover:bg-gray-700/50 transition-colors cursor-pointer" data-customer-id="${escapeHtml(c.id)}">
                    <td class="py-3.5 px-4">
                      <div class="flex items-center gap-3">
                        <div class="w-9 h-9 rounded-full ${avatarColor(c.id)} text-white flex items-center justify-center text-sm font-bold flex-shrink-0">
                          ${escapeHtml(fullName(c).charAt(0).toUpperCase())}
                        </div>
                        <p class="font-semibold text-white truncate">${escapeHtml(fullName(c))}${c.isAdmin ? ADMIN_BADGE : ''}</p>
                      </div>
                    </td>
                    <td class="py-3.5 px-4 text-gray-300 max-w-48 truncate">${escapeHtml(c.email)}</td>
                    <td class="py-3.5 px-4 font-semibold text-white">${orderCount}</td>
                    <td class="py-3.5 px-4 font-semibold text-white">${formatPrice(totalSpent)}</td>
                    <td class="hidden lg:table-cell py-3.5 px-4 text-gray-500 text-xs">${formatDate(c.createdAt)}</td>
                    <td class="py-3.5 px-4 text-right">
                      ${deleteButton(c, 'text-gray-500 hover:text-red-400 transition-colors p-1.5 rounded-lg hover:bg-red-500/10')}
                    </td>
                  </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>`;
    }

    paginationEl.innerHTML = filtered.length === 0
      ? ''
      : paginationHTML({ page: currentPage, totalPages, total: filtered.length, pageSize: PAGE_SIZE, noun: 'customer' });
  }

  // Listeners are attached once; the markup inside is re-rendered freely.
  tableEl.addEventListener('click', (e) => {
    const deleteBtn = e.target.closest('[data-action="delete"]');
    if (deleteBtn) {
      const customer = allCustomers.find((c) => c.id === deleteBtn.dataset.id);
      if (!customer) return;
      showModal({
        title: 'Delete Customer',
        message: `Delete the account of ${fullName(customer)} (${customer.email})? This cannot be undone.`,
        onConfirm: async () => {
          try {
            await deleteCustomer(customer.id);
            allCustomers = allCustomers.filter((c) => c.id !== customer.id);
            renderTable();
            showToast('Customer deleted', 'success');
          } catch (err) {
            showToast(err.message, 'error');
          }
        },
      });
      return;
    }
    const row = e.target.closest('[data-customer-id]');
    if (row) navigate(`/customers/${row.dataset.customerId}`);
  });

  paginationEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-page]');
    if (!btn || btn.disabled) return;
    currentPage = Number(btn.dataset.page);
    renderTable();
  });

  document.getElementById('search-input').addEventListener('input', (e) => {
    searchQuery = e.target.value.trim();
    currentPage = 1;
    renderTable();
  });

  renderTable();
}
